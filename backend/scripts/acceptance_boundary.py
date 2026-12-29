"""Disposable TLS front door, signed test issuer and SMTP sink for the packaged app only."""

import base64
import hashlib
import html
import json
import ssl
import threading
import time

from datetime import UTC, datetime, timedelta
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from ipaddress import IPv4Address
from pathlib import Path
from socketserver import StreamRequestHandler, TCPServer
from urllib.parse import parse_qs, urlencode, urlsplit
from uuid import uuid4

import jwt

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm

ORIGIN = 'https://127.0.0.1:8414'
ROLES = ('operators', 'guest', 'caretaker', 'unassigned', 'rejected')
SIGNING_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
CODES: dict[str, tuple[str, str, str, str]] = {}
BASIC = 'Basic ' + base64.b64encode(b'acceptance:simulation-only').decode()


def _tls() -> ssl.SSLContext:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, 'acceptance')])
    now = datetime.now(UTC)
    certificate = (
        x509.CertificateBuilder()
        .issuer_name(name)
        .subject_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(minutes=1))
        .not_valid_after(now + timedelta(hours=1))
        .add_extension(x509.SubjectAlternativeName([x509.IPAddress(IPv4Address('127.0.0.1'))]), critical=False)
        .sign(key, hashes.SHA256())
    )
    pem = serialization.Encoding.PEM
    cert = Path('/data/issuer.pem')
    cert.write_bytes(certificate.public_bytes(pem))
    private = Path('/tmp/issuer.key')
    private.write_bytes(key.private_bytes(pem, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert, private)
    private.unlink()
    return context


class Boundary(BaseHTTPRequestHandler):
    def log_message(self, *args: object, **kwargs: object) -> None:
        # Never log authorization codes or logout tokens.
        return

    def reply(self, body: str, content_type: str = 'text/html', status: int = 200) -> None:
        self.send_response(status)
        payload = body.encode()
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self) -> None:
        url = urlsplit(self.path)
        if url.path == '/.well-known/openid-configuration':
            metadata = {
                'issuer': ORIGIN,
                'authorization_endpoint': ORIGIN + '/authorize',
                'code_challenge_methods_supported': ['plain', 'S256'],
                'token_endpoint': ORIGIN + '/token',
                'jwks_uri': ORIGIN + '/keys',
                'end_session_endpoint': ORIGIN + '/end-session',
            }
            self.reply(json.dumps(metadata), 'application/json')
        elif url.path == '/keys':
            key = json.loads(RSAAlgorithm.to_jwk(SIGNING_KEY.public_key()))
            self.reply(json.dumps({'keys': [key | {'kid': 'one'}]}), 'application/json')
        elif url.path == '/authorize':
            params = parse_qs(url.query)
            if params.get('code_challenge_method') != ['S256'] or not params.get('code_challenge'):
                self.send_error(400)
                return
            client = params['client_id'][0]
            links = []
            for role in ROLES:
                nonce = 'wrong' if role == 'rejected' else params['nonce'][0]
                code = str(uuid4())
                CODES[code] = (client, role, nonce, params['code_challenge'][0])
                query = urlencode({'code': code, 'state': params['state'][0]})
                links.append(f'<a href="/admin/callback?{html.escape(query)}">{role}</a>')
            self.reply(' '.join(links))
        elif url.path == '/end-session':
            self.reply('Signed out', 'text/plain')
        else:
            self.forward()

    def do_POST(self) -> None:
        if self.path in {'/simulate/expire-guest', '/simulate/expire-guest-public'}:
            now = int(time.time())
            claims = {
                'iss': ORIGIN,
                'aud': 'acceptance-public' if self.path.endswith('-public') else 'acceptance',
                'sub': 'guest',
                'jti': str(uuid4()),
                'iat': now,
                'exp': now + 60,
                'events': {'http://schemas.openid.net/event/backchannel-logout': {}},
            }
            token = jwt.encode(claims, SIGNING_KEY, algorithm='RS256', headers={'kid': 'one', 'typ': 'logout+jwt'})
            self.reply(json.dumps({'logout_token': token}), 'application/json')
            return
        if self.path != '/token':
            self.forward()
            return
        params = parse_qs(self.rfile.read(int(self.headers['Content-Length'])).decode(), keep_blank_values=True)
        grant = CODES.pop(params['code'][0], None)
        if not grant or 'client_secret' in params:
            self.send_error(400)
            return
        client, role, nonce, challenge = grant
        if client == 'acceptance-public':
            authenticated = 'Authorization' not in self.headers and params.get('client_id') == [client]
        else:
            authenticated = client == 'acceptance' and self.headers.get('Authorization') == BASIC
        if not authenticated:
            self.send_error(401)
            return
        verifier = params.get('code_verifier', [''])[0]
        digest = hashlib.sha256(verifier.encode()).digest()
        if not verifier or base64.urlsafe_b64encode(digest).decode().rstrip('=') != challenge:
            self.reply('{"error":"invalid_grant"}', 'application/json', 400)
            return
        now = int(time.time())
        claims = {
            'iss': ORIGIN,
            'aud': client,
            'sub': role,
            'nonce': nonce,
            'groups': [role],
            'iat': now,
            'exp': now + 3600,
            'auth_time': now,
            'email': f'{role}@example.org',
            'email_verified': True,
        }
        token = jwt.encode(claims, SIGNING_KEY, algorithm='RS256', headers={'kid': 'one'})
        self.reply(
            json.dumps({'access_token': 'opaque', 'token_type': 'Bearer', 'id_token': token}), 'application/json'
        )

    def forward(self) -> None:
        upstream = HTTPConnection('127.0.0.1', 8000, timeout=15)
        try:
            body = self.rfile.read(int(self.headers.get('Content-Length', '0')))
            upstream.request(self.command, self.path, body, dict(self.headers.items()))
            response = upstream.getresponse()
            self.send_response_only(response.status)
            for name, value in response.getheaders():
                if name.lower() not in ('connection', 'transfer-encoding'):
                    self.send_header(name, value)
            payload = response.read()
            if response.chunked:
                self.send_header('Content-Length', str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        except ConnectionRefusedError:
            self.send_error(503)
        finally:
            upstream.close()

    do_PUT = do_DELETE = do_PATCH = do_HEAD = forward


class MailSink(StreamRequestHandler):
    rejected = False

    def handle(self) -> None:
        self.wfile.write(b'220 localhost\r\n')
        while line := self.rfile.readline():
            command = line.split()[0].upper()
            if command == b'QUIT':
                self.wfile.write(b'221 bye\r\n')
                return
            if command == b'RCPT' and b'queued@example.org' in line.lower():
                self.wfile.write(b'451 defer until after snapshot\r\n')
                continue
            if command == b'RCPT' and not MailSink.rejected:
                MailSink.rejected = True
                self.wfile.write(b'550 simulated permanent rejection\r\n')
                continue
            if command == b'DATA':
                self.wfile.write(b'354 send message\r\n')
                while self.rfile.readline() not in (b'.\r\n', b''):
                    pass
            self.wfile.write(b'250 OK\r\n')


if __name__ == '__main__':
    with TCPServer(('127.0.0.1', 2525), MailSink) as relay, ThreadingHTTPServer(('0.0.0.0', 8414), Boundary) as server:
        server.socket = _tls().wrap_socket(server.socket, server_side=True)
        threading.Thread(target=relay.serve_forever, daemon=True).start()
        server.serve_forever()
