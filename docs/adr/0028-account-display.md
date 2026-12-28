# Show the current account without exposing provider identifiers

Role alone cannot distinguish two administrators on a shared device. Include the current
account's verified address, when available, in the non-cacheable session response. Read it
from the local account so changes at sign-in also reach existing sessions on refresh. Do not
fall back to a provider subject, user ID, unverified claim or the administrator's user list.

This adds a local lookup for administrators. The address is for display, not authorization.
[Identity binding](0008-user-access.md) and fresh administrative proof remain unchanged.
