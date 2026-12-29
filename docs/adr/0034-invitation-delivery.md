# Keep signup links at Pocket ID and access decisions in Resource Booking

An invitation must also work for someone without an identity. Opt in separately from OIDC with
`users:read` and `users:invite`. Commit local invitations before contacting the provider. Check
all pages for both Unicode and ASCII domain spellings. Count each matching account ID once
across searches. Fail closed on ambiguous or malformed results, even after an exact match.
Only a complete negative lookup permits a 24-hour single-use signup request without groups.

Pocket ID [sends asynchronously](https://github.com/pocket-id/pocket-id/blob/v3.5.0/backend/internal/usersignup/service.go#L436-L450).
It [does not bind the signup address](https://github.com/pocket-id/pocket-id/blob/v3.5.0/backend/internal/usersignup/service.go#L62-L128).
Never treat registration, link possession or search results as access. Keep the
[verified first claim](0016-invitation-binding.md) and separate grants. Send the application URL
and German instructions independently. Report relay acceptance, never inbox delivery.

## Failure boundary

The provider does not offer an idempotency key. Reserve the create attempt durably before POST.
After a lost response or crash, prefer delayed onboarding over issuing another active link.
Keep the exclusion for the provider lifetime plus five minutes for transit and clock skew.
Use an address digest to enforce it across withdrawal and immediate re-invitation. Keep clocks
synchronized. A signup ID is not a bearer token; retain it for revocation, never the secret.
A matching recipient alone cannot prove ownership of a token created by another administrator.
Without an ID rely on provider expiry. Retry known revocations until removed or expired.

Keep provider work and bulk revocations on a separate worker so booking mail can continue.
Never hold the account transaction across network calls. Use the same invitation expiry cutoff
for delivery, first claim and cleanup. Recheck the account on every retry: send sign-in
instructions if registration has since succeeded, but keep the link ID for revocation.
Retrying failed instructions reuses the message ID; an SMTP acknowledgement
lost after acceptance can still duplicate instructions. Restoring an older snapshot cannot
recover later token IDs. Suppress queued attempts and reconcile the provider before resuming.

## Isolated checks

Use a checksum-verified Pocket ID v3.5.0 release with empty temporary storage, a loopback-only
listener, a disposable administrator and a local capture relay for both senders. Use `localhost`
as the provider hostname for WebAuthn. Create a personal key restricted to the two scopes above.
Invite one existing and one absent address. Expect two booking instructions and just one
provider email. Inspect metadata only: one use, no groups. Withdraw the new invitation and
verify the token disappears while the existing account remains. Destroy storage and messages.
Exercise mismatched verified claims, API outages and lost responses with the simulated provider.
