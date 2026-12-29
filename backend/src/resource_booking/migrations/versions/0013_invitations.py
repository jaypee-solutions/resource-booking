"""Keep revocation intent even after withdrawal, expiry or erasure deletes the local account."""

from alembic import op

revision = '0013_invitations'
down_revision = '0012_defaults'


def upgrade() -> None:
    op.execute("""CREATE TABLE invitations (
        user_id TEXT PRIMARY KEY NOT NULL, issuer TEXT NOT NULL, address_hash BLOB NOT NULL,
        state TEXT NOT NULL DEFAULT 'queued', token_id TEXT, deadline INTEGER NOT NULL DEFAULT 0,
        lease INTEGER NOT NULL DEFAULT 0)""")
    op.execute('CREATE INDEX invitation_address ON invitations(address_hash)')
    op.execute("""CREATE VIEW open_invitations AS
        SELECT id, email FROM users WHERE subject IS NULL
        AND invited > unixepoch() - 86400 * (SELECT invitation_days FROM retention_policy)""")
