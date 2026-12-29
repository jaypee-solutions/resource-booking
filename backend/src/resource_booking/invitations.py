"""Opt-in signup and booking instructions. Never persist provider response bodies."""

import hashlib

from dataclasses import dataclass
from threading import Event
from typing import Literal
from uuid import UUID

import requests
import sqlalchemy as sa

from pydantic import BaseModel, Field, SecretStr

from resource_booking.addresses import address, search_addresses
from resource_booking.mail import SMTP, DeliveryError, compose, send

# Pocket ID rounds creation to a whole second. Allow for transit and clock skew too.
LINK_WINDOW = 24 * 3600 + 300

type Status = Literal[
    'queued',
    'lookup_failed',
    'create_failed',
    'uncertain',
    'mail_failed',
    'signup_mail_failed',
    'accepted',
    'signup_accepted',
    'expired',
    'sending',
    'signup_sending',
]


class _Account(BaseModel):
    id: str = Field(min_length=1)
    email: str | None


class _Pagination(BaseModel):
    currentPage: int
    totalPages: int = Field(ge=1, le=100)
    itemsPerPage: int = Field(ge=1, le=100)
    totalItems: int = Field(ge=0)


class _Page(BaseModel):
    data: list[_Account]
    pagination: _Pagination


class _Created(BaseModel):
    id: UUID


@dataclass(frozen=True)
class Provider:
    issuer: str
    origin: str
    key: SecretStr

    def request(
        self, method: str, path: str, *, params: dict | None = None, body: dict | None = None
    ) -> requests.Response:
        return requests.request(
            method,
            self.issuer + '/api/admin/' + path,
            params=params,
            json=body,
            headers={'X-API-Key': self.key.get_secret_value()},
            timeout=5,
            allow_redirects=False,
        )

    def exists(self, email: str) -> bool:
        matches: set[str] = set()
        for search in search_addresses(email):
            matches.update(self._matching_ids(search, email))
        if len(matches) > 1:
            raise ValueError
        return bool(matches)

    def _matching_ids(self, search: str, email: str) -> set[str]:
        seen: set[str] = set()
        matches: set[str] = set()
        number = 1
        total, size = 0, 0
        while True:
            response = self.request('GET', 'users', params={'search': search, 'pagination[page]': number})
            if response.status_code != 200:
                raise ValueError
            page = _Page.model_validate_json(response.content, strict=True)
            info = page.pagination
            if number == 1:
                total, size = info.totalItems, info.itemsPerPage
            if (
                info.currentPage != number
                or info.totalItems != total
                or info.itemsPerPage != size
                or info.totalPages != max(1, (total + size - 1) // size)
                or len(page.data) != min(size, total - len(seen))
            ):
                raise ValueError
            for user in page.data:
                normalized = address(user.email) if user.email is not None else None
                if user.id in seen or (user.email is not None and not normalized):
                    raise ValueError
                seen.add(user.id)
                if normalized == email:
                    matches.add(user.id)
            if number == info.totalPages:
                return matches
            number += 1


def enqueue(db: sa.Connection, user_id: str, issuer: str, email: str) -> None:
    # A withdrawn and immediately re-invited address must respect the old link's lifetime too.
    db.exec_driver_sql(
        'INSERT INTO invitations(user_id,issuer,address_hash) VALUES (?,?,?)',
        (user_id, issuer, hashlib.sha256(email.encode()).digest()),
    )


def retry(db: sa.Connection, user_id: str, issuer: str) -> bool:
    return bool(
        db.exec_driver_sql(
            """UPDATE invitations SET state='queued'
        WHERE user_id=? AND issuer=? AND user_id IN (SELECT id FROM open_invitations)
        AND state IN ('lookup_failed','create_failed','mail_failed','signup_mail_failed','expired')""",
            (user_id, issuer),
        ).rowcount
    )


def _prepare(engine: sa.Engine, provider: Provider, row: sa.Row) -> bool:
    if row.token_id:
        return True
    try:
        exists = provider.exists(row.email)
    except requests.RequestException, ValueError:
        with engine.begin() as db:
            db.exec_driver_sql(
                "UPDATE invitations SET state='lookup_failed' WHERE user_id=? AND state='queued'", (row.user_id,)
            )
        return False
    if exists:
        return True
    return _create(engine, provider, row)


def _create(engine: sa.Engine, provider: Provider, row: sa.Row) -> bool:
    # Commit BEFORE the non-idempotent call. A crash or lost response leaves the same
    # exclusion window as a timeout, including after withdrawal and a new local invite.
    with engine.begin() as db:
        if not db.exec_driver_sql(
            """UPDATE invitations SET state='uncertain',deadline=unixepoch()+?
            WHERE user_id=? AND state='queued' AND token_id IS NULL AND user_id IN (SELECT id FROM open_invitations)""",
            (LINK_WINDOW, row.user_id),
        ).rowcount:
            return False
    try:
        response = provider.request('POST', 'signup-tokens', body={'email': row.email, 'usageLimit': 1, 'ttl': '24h'})
        if response.status_code == 201:
            token_id = str(_Created.model_validate_json(response.content, strict=True).id)
        elif response.status_code in (400, 401, 403, 422):
            with engine.begin() as db:
                db.exec_driver_sql(
                    "UPDATE invitations SET state='create_failed',deadline=0 WHERE user_id=?", (row.user_id,)
                )
            return False
        else:
            return False
    except requests.RequestException, ValueError:
        return False
    with engine.begin() as db:
        db.exec_driver_sql(
            "UPDATE invitations SET state='queued',token_id=?,deadline=unixepoch()+? WHERE user_id=?",
            (token_id, LINK_WINDOW, row.user_id),
        )
    return True


def _instructions(engine: sa.Engine, smtp: SMTP, origin: str, user_id: str) -> None:
    with engine.begin() as db:
        row = db.exec_driver_sql(
            """UPDATE invitations SET lease=unixepoch()+300,
            state=CASE WHEN token_id IS NULL THEN 'sending' ELSE 'signup_sending' END
            WHERE user_id=? AND state='queued' AND user_id IN (SELECT id FROM open_invitations)
            RETURNING token_id,(SELECT email FROM users WHERE id=user_id) AS email""",
            (user_id,),
        ).first()
        if not row:
            return
        settings = db.exec_driver_sql('SELECT sender,sender_name FROM mail_settings').one()
    body = f'Melde dich mit Pocket ID und der bestätigten Adresse {row.email} an:\n{origin}/'
    if row.token_id:
        body = (
            f'Öffne den einmaligen Link in der separaten E-Mail von Pocket ID (24 Stunden gültig), '
            f'registriere dich und bestätige {row.email}. Gib den Link nicht weiter.\n\n' + body
        )
    message = compose(
        sender=settings.sender if settings.sender in smtp.senders else smtp.senders[0],
        sender_name=settings.sender_name,
        recipient=row.email,
        subject='Einladung zur Ressourcenbuchung',
        body=body,
        key=user_id,
        calendar=None,
    )
    try:
        send(smtp, message)
        state = 'accepted'
    except DeliveryError:
        state = 'mail_failed'
    with engine.begin() as db:
        db.exec_driver_sql(
            'UPDATE invitations SET state=? WHERE user_id=?', ('signup_' + state if row.token_id else state, user_id)
        )


def process(engine: sa.Engine, provider: Provider, smtp: SMTP, stop: Event | None = None) -> None:
    """One pass. No provider or SMTP I/O under an authorization lock or SQLite transaction."""
    with engine.begin() as db:
        db.exec_driver_sql("""UPDATE invitations SET state=replace(state,'sending','mail_failed')
            WHERE state IN ('sending','signup_sending') AND lease<=unixepoch()""")
        db.exec_driver_sql("""UPDATE invitations SET state='expired',token_id=NULL,deadline=0
            WHERE deadline>0 AND deadline<=unixepoch() AND user_id IN (SELECT id FROM open_invitations)""")
        db.exec_driver_sql("""DELETE FROM invitations WHERE user_id NOT IN (SELECT id FROM open_invitations)
            AND deadline<=unixepoch()""")
        revoke = db.exec_driver_sql(
            """SELECT user_id,token_id FROM invitations WHERE issuer=? AND token_id IS NOT NULL
            AND user_id NOT IN (SELECT id FROM open_invitations)""",
            (provider.issuer,),
        ).all()
    for user_id, token_id in revoke:
        if stop and stop.is_set():
            return
        try:
            response = provider.request('DELETE', 'signup-tokens/' + token_id)
        except requests.RequestException:
            continue
        if response.status_code in (204, 404):
            with engine.begin() as db:
                db.exec_driver_sql('DELETE FROM invitations WHERE user_id=?', (user_id,))
    with engine.connect() as db:
        queue = db.exec_driver_sql(
            """SELECT i.user_id,i.token_id,u.email FROM invitations i
            JOIN open_invitations u ON u.id=i.user_id WHERE i.issuer=? AND i.state='queued'
            AND NOT EXISTS (SELECT 1 FROM invitations old WHERE old.address_hash=i.address_hash
                AND old.user_id!=i.user_id AND old.deadline>unixepoch())""",
            (provider.issuer,),
        ).all()
    for row in queue:
        if stop and stop.is_set():
            return
        if _prepare(engine, provider, row):
            _instructions(engine, smtp, provider.origin, row.user_id)
