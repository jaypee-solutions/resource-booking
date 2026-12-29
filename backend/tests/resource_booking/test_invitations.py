"""Exercise the durable invitation queue through the admin and OIDC boundaries."""

from pathlib import Path
from threading import Event
from unittest import mock

import pytest
import requests
import sqlalchemy as sa

from fastapi.testclient import TestClient
from pydantic import SecretStr
from requests_mock import Mocker

from resource_booking import backup, identity, invitations
from resource_booking.application import Settings, create_app
from resource_booking.invitations import Provider, process
from resource_booking.mail import SMTP, DeliveryError
from resource_booking.retention import expire_invitations
from tests.resource_booking.test_identity import ISSUER, ORIGIN, sign_in
from tests.resource_booking.test_users import HEADERS, PROFILE, USERS

pytest_plugins = ['tests.resource_booking.test_identity']
API = ISSUER + '/api/admin/'
TOKENS = API + 'signup-tokens'
TOKEN_ID = 'e72ebc08-3632-41f2-933b-8264eb5bf5ee'
ADDRESS = 'guest@example.org'
SMTP_CONFIG = SMTP(host='relay', senders=['sender@example.org'])
PROVIDER = Provider(ISSUER, ORIGIN, SecretStr('management'))


def page(*addresses: str, number: int = 1, total: int | None = None) -> dict:
    count = len(addresses) if total is None else total
    size = max(1, len(addresses))
    return {
        'data': [{'id': f'{number}-{index}', 'email': email} for index, email in enumerate(addresses)],
        'pagination': {
            'currentPage': number,
            'totalPages': max(count // size, 1),
            'totalItems': count,
            'itemsPerPage': size,
        },
    }


@pytest.fixture(autouse=True)
def configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv('RESOURCE_BOOKING_INVITATION_API_KEY', 'management')
    monkeypatch.setenv('RESOURCE_BOOKING_SMTP', SMTP_CONFIG.model_dump_json())
    monkeypatch.setattr(invitations, 'send', mock.Mock())
    monkeypatch.setattr(invitations, 'process', mock.Mock())


@pytest.fixture
def engine(browser: TestClient, requests_mock: Mocker, tmp_path: Path) -> sa.Engine:
    browser.headers.update(HEADERS)
    sign_in(browser, requests_mock)
    return sa.create_engine(f'sqlite:///{tmp_path}/bus-booking.sqlite3', poolclass=sa.pool.NullPool)


def invite(browser: TestClient, *addresses: str) -> str:
    assert browser.post(USERS, json={**PROFILE, 'addresses': addresses}).status_code == 204
    row = browser.get(USERS).json()[0]
    assert row['invitation'] == 'queued'
    return f'{USERS}/{row["id"]}'


def status(browser: TestClient) -> str:
    return browser.get(USERS).json()[0]['invitation']


def test__invitations__mixed_batch(browser: TestClient, engine: sa.Engine, requests_mock: Mocker) -> None:
    invite(browser, ADDRESS, 'new@example.org')
    lookup = requests_mock.get(
        API + 'users?search=' + ADDRESS,
        [{'json': page('other@example.org', total=2)}, {'json': page(' GUEST@example.org ', number=2, total=2)}],
    )
    requests_mock.get(API + 'users?search=new@example.org', json=page())
    create = requests_mock.post(TOKENS, status_code=201, json={'id': TOKEN_ID, 'token': 'private-link'})
    with mock.patch.object(invitations, 'send') as mock_send:
        process(engine, PROVIDER, SMTP_CONFIG)
        messages = {call.args[1]['To']: call.args[1].get_content() for call in mock_send.call_args_list}
    assert lookup.last_request is not None and create.last_request is not None
    assert lookup.last_request.qs['pagination[page]'] == ['2']
    assert create.last_request.headers['X-API-Key'] == 'management'
    assert create.last_request.json() == {'email': 'new@example.org', 'usageLimit': 1, 'ttl': '24h'}
    assert 'registriere' not in messages[ADDRESS]
    assert 'registriere' in messages['new@example.org']
    assert all(ORIGIN in body and 'private-link' not in body for body in messages.values())
    rows = browser.get(USERS).json()
    assert [row['invitation'] for row in rows] == ['accepted', 'signup_accepted', None]
    assert TOKEN_ID not in str(rows)
    with engine.connect() as db:
        assert 'private-link' not in str(db.exec_driver_sql('SELECT * FROM invitations').all())
    sign_in(browser, requests_mock, sub='other', groups=[], email='other@example.org', email_verified=True)
    sign_in(browser, requests_mock)
    assert browser.get(USERS).json()[:2] == rows[:2]
    sign_in(browser, requests_mock, sub='new', groups=[], email='new@example.org', email_verified=True)
    assert browser.get('/api/v1/session').json()['state'] == 'unassigned'
    sign_in(browser, requests_mock)
    claimed = next(row for row in browser.get(USERS).json() if row['id'] == rows[1]['id'])
    assert not claimed['pending'] and claimed['invitation'] is None


@pytest.mark.parametrize(
    ('unicode_result', 'ascii_result', 'expected'),
    [
        (page(), page('guest@xn--bcher-kva.org'), 'accepted'),
        (page('guest@bücher.org'), page('guest@xn--bcher-kva.org'), 'accepted'),
        (page('guest@bücher.org'), page('other@example.org', 'guest@xn--bcher-kva.org'), 'lookup_failed'),
        (page('guest@bücher.org'), page(total=2), 'lookup_failed'),
    ],
)
def test__invitations__domain_aliases(
    browser: TestClient,
    engine: sa.Engine,
    requests_mock: Mocker,
    *,
    unicode_result: dict,
    ascii_result: dict,
    expected: str,
) -> None:
    invite(browser, 'guest@bücher.org')
    requests_mock.get(API + 'users?search=guest@bücher.org', json=unicode_result)
    requests_mock.get(API + 'users?search=guest@xn--bcher-kva.org', json=ascii_result)
    create = requests_mock.post(TOKENS, status_code=403)
    process(engine, PROVIDER, SMTP_CONFIG)
    assert status(browser) == expected
    assert not create.called


@pytest.mark.parametrize('bad', [page(ADDRESS, ADDRESS.upper()), page('invalid'), {}, page(number=2), page(total=2)])
def test__invitations__unsafe_lookup(browser: TestClient, engine: sa.Engine, requests_mock: Mocker, bad: dict) -> None:
    path = invite(browser, ADDRESS)
    requests_mock.get(API + 'users', [{'json': bad}, {'status_code': 503}, {'json': page()}])
    create = requests_mock.post(TOKENS, status_code=403)
    for _ in range(2):
        process(engine, PROVIDER, SMTP_CONFIG)
        assert status(browser) == 'lookup_failed'
        assert not create.called
        assert browser.post(path + '/retry').status_code == 204
        assert browser.post(path + '/retry').status_code == 409
    process(engine, PROVIDER, SMTP_CONFIG)
    assert status(browser) == 'create_failed'


@pytest.mark.parametrize(
    'response', [{'exc': requests.Timeout}, {'status_code': 502}, {'status_code': 201, 'json': {}}]
)
def test__invitations__uncertain_create(
    browser: TestClient, engine: sa.Engine, requests_mock: Mocker, response: dict
) -> None:
    path = invite(browser, ADDRESS)
    requests_mock.get(API + 'users', json=page())
    create = requests_mock.post(TOKENS, **response)
    process(engine, PROVIDER, SMTP_CONFIG)
    assert status(browser) == 'uncertain'
    assert browser.post(path + '/retry').status_code == 409
    assert browser.delete(path + '?version=1').status_code == 204
    invite(browser, ADDRESS)
    process(sa.create_engine(engine.url, poolclass=sa.pool.NullPool), PROVIDER, SMTP_CONFIG)
    assert create.call_count == 1
    with engine.begin() as db:
        db.exec_driver_sql("UPDATE invitations SET deadline=1 WHERE state='uncertain'")
    process(engine, PROVIDER, SMTP_CONFIG)
    assert create.call_count == 2


@pytest.mark.parametrize('registered', [True, False])
def test__invitations__retry_rechecks_account_without_replacing_link(
    browser: TestClient, engine: sa.Engine, requests_mock: Mocker, registered: bool
) -> None:
    path = invite(browser, ADDRESS)
    requests_mock.get(API + 'users', [{'json': page()}, {'json': page(ADDRESS) if registered else page()}])
    create = requests_mock.post(TOKENS, status_code=201, json={'id': TOKEN_ID})
    with mock.patch.object(invitations, 'send', side_effect=DeliveryError('connection')):
        process(engine, PROVIDER, SMTP_CONFIG)
    assert browser.get(USERS).json()[0]['can_retry_invitation']
    assert browser.post(path + '/retry').status_code == 204
    with mock.patch.object(invitations, 'send') as mock_send:
        process(engine, PROVIDER, SMTP_CONFIG)
    body = mock_send.call_args.args[1].get_content()
    assert ORIGIN in body
    assert ('registriere' in body) is not registered
    if not registered:
        assert '24 Stunden ab Erstellung' in body
    assert create.call_count == 1
    assert not browser.get(USERS).json()[0]['can_retry_invitation']
    assert browser.delete(path + '?version=1').status_code == 204
    revoke = requests_mock.delete(TOKENS + '/' + TOKEN_ID, status_code=204)
    process(engine, PROVIDER, SMTP_CONFIG)
    assert revoke.called


@pytest.mark.parametrize('withdraw', [True, False])
def test__invitations__retry_mail_and_revoke(
    browser: TestClient, engine: sa.Engine, requests_mock: Mocker, withdraw: bool
) -> None:
    path = invite(browser, ADDRESS)
    requests_mock.get(API + 'users', json=page())
    create = requests_mock.post(TOKENS, status_code=201, json={'id': TOKEN_ID})
    with mock.patch.object(invitations, 'send', side_effect=DeliveryError('connection')):
        process(engine, PROVIDER, SMTP_CONFIG)
    assert status(browser) == 'signup_mail_failed'
    assert browser.post(path + '/retry').status_code == 204
    process(engine, PROVIDER, SMTP_CONFIG)
    assert status(browser) == 'signup_accepted'
    assert create.call_count == 1
    if withdraw:
        assert browser.delete(path + '?version=1').status_code == 204
    else:
        with engine.begin() as db:
            db.exec_driver_sql('UPDATE users SET invited=1')
            assert expire_invitations(db)
    revoke = requests_mock.delete(TOKENS + '/' + TOKEN_ID, [{'status_code': 503}, {'status_code': 204}])
    for _ in range(3):
        process(engine, PROVIDER, SMTP_CONFIG)
    assert revoke.call_count == 2


def test__invitations__shutdown_leaves_unstarted_work_queued(
    browser: TestClient, engine: sa.Engine, requests_mock: Mocker
) -> None:
    path = invite(browser, ADDRESS)
    lookup = requests_mock.get(API + 'users', json=page())
    requests_mock.post(TOKENS, status_code=201, json={'id': TOKEN_ID})
    stop = Event()
    stop.set()
    process(engine, PROVIDER, SMTP_CONFIG, stop)
    assert not lookup.called
    process(engine, PROVIDER, SMTP_CONFIG)
    assert browser.delete(path + '?version=1').status_code == 204
    revoke = requests_mock.delete(TOKENS + '/' + TOKEN_ID, status_code=204)
    process(engine, PROVIDER, SMTP_CONFIG, stop)
    assert not revoke.called
    process(engine, PROVIDER, SMTP_CONFIG)
    assert revoke.call_count == 1


def test__invitations__expired_before_purge(browser: TestClient, engine: sa.Engine, requests_mock: Mocker) -> None:
    path = invite(browser, ADDRESS)
    lookup = requests_mock.get(API + 'users', status_code=503)
    process(engine, PROVIDER, SMTP_CONFIG)
    assert status(browser) == 'lookup_failed'
    with engine.begin() as db:
        db.exec_driver_sql('UPDATE users SET invited=1 WHERE subject IS NULL')
    assert not browser.get(USERS).json()[0]['can_retry_invitation']
    assert browser.post(path + '/retry').status_code == 409
    process(engine, PROVIDER, SMTP_CONFIG)
    assert lookup.call_count == 1
    with mock.patch.object(identity, 'expire_invitations', return_value=0):
        sign_in(browser, requests_mock, sub='new', groups=[], email=ADDRESS, email_verified=True)
        sign_in(browser, requests_mock)
        rows = [row for row in browser.get(USERS).json() if row['email'] == ADDRESS]
    assert [row['pending'] for row in rows] == [True, False]
    assert path == f'{USERS}/{rows[0]["id"]}'


@pytest.mark.parametrize('state', ['queued', 'sending'])
def test__invitations__restore_suppresses_outstanding_mail(
    browser: TestClient, engine: sa.Engine, requests_mock: Mocker, tmp_path: Path, state: str
) -> None:
    path = invite(browser, ADDRESS)
    with engine.begin() as db:
        db.exec_driver_sql('UPDATE invitations SET state=?', (state,))
    latest = tmp_path / 'latest.json'
    latest.write_text('[]')
    restored = tmp_path / 'restored'
    backup.backup(tmp_path, tmp_path / 'snapshot')
    backup.restore(tmp_path / 'snapshot', restored, latest)
    lookup = requests_mock.get(API + 'users', json=page(ADDRESS))
    restored_engine = sa.create_engine(f'sqlite:///{restored}/bus-booking.sqlite3', poolclass=sa.pool.NullPool)
    with mock.patch.object(invitations, 'send') as mock_send:
        process(restored_engine, PROVIDER, SMTP_CONFIG)
        mock_send.assert_not_called()
    assert not lookup.called
    with TestClient(
        create_app(Settings(data_dir=restored)), base_url=ORIGIN, headers=HEADERS, follow_redirects=False
    ) as client:
        sign_in(client, requests_mock)
        assert status(client) == 'uncertain'
        assert client.post(path + '/retry').status_code == 409


def test__invitations__configuration(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match='requires Pocket ID and SMTP'):
        create_app(Settings(data_dir=tmp_path, pocket_id=None))


def test__invitations__concurrent_processing(browser: TestClient, engine: sa.Engine, requests_mock: Mocker) -> None:
    path = invite(browser, ADDRESS)
    requests_mock.get(API + 'users', json=page())
    create = requests_mock.post(TOKENS, status_code=201, json={'id': TOKEN_ID})
    with mock.patch.object(Provider, 'exists', autospec=True) as mock_exists:

        def competing_worker(provider: Provider, email: str) -> bool:
            mock_exists.side_effect = None
            mock_exists.return_value = False
            process(sa.create_engine(engine.url, poolclass=sa.pool.NullPool), provider, SMTP_CONFIG)
            return False

        mock_exists.side_effect = competing_worker
        process(engine, PROVIDER, SMTP_CONFIG)
    assert create.call_count == 1
    assert status(browser) == 'signup_accepted'
    with engine.begin() as db:
        db.exec_driver_sql('UPDATE invitations SET deadline=1')
    process(engine, PROVIDER, SMTP_CONFIG)
    assert status(browser) == 'expired'
    assert browser.post(path + '/retry').status_code == 204
    process(engine, PROVIDER, SMTP_CONFIG)
    assert create.call_count == 2
    assert browser.delete(path + '?version=1').status_code == 204
    with engine.begin() as db:
        db.exec_driver_sql('UPDATE invitations SET deadline=1')
    process(engine, PROVIDER, SMTP_CONFIG)
    with engine.connect() as db:
        assert db.exec_driver_sql('SELECT * FROM invitations').all() == []


def test__invitations__withdraw_during_creation(browser: TestClient, engine: sa.Engine, requests_mock: Mocker) -> None:
    path = invite(browser, ADDRESS)
    requests_mock.get(API + 'users', json=page())

    def withdraw(request: object, context: object) -> dict:
        assert browser.delete(path + '?version=1').status_code == 204
        return {'id': TOKEN_ID}

    requests_mock.post(TOKENS, status_code=201, json=withdraw)
    revoke = requests_mock.delete(TOKENS + '/' + TOKEN_ID, [{'exc': requests.Timeout}, {'status_code': 404}])
    with mock.patch.object(invitations, 'send') as mock_send:
        for _ in range(3):
            process(engine, PROVIDER, SMTP_CONFIG)
        mock_send.assert_not_called()
    assert revoke.call_count == 2
