# Require S256 in Resource Booking for both Pocket ID client types

Keep confidential authentication by default. Allow an explicitly registered public client
to avoid distributing and rotating a shared secret. A missing confidential secret remains a
configuration error. This decision for [#62](https://github.com/jaypee-solutions/resource-booking/issues/62)
does not change the TSV rollout.

## Provider evidence

Pocket ID v3.5.0 [advertises](https://github.com/pocket-id/pocket-id/blob/v3.5.0/backend/internal/oidc/discovery_handler.go#L94-L118)
`none` for token endpoint authentication, browser logout and session-aware back-channel logout.
[Browser logout](https://github.com/pocket-id/pocket-id/blob/v3.5.0/backend/internal/oidc/end_session_service.go#L60-L108)
checks the ID token and authorized client. [Back-channel delivery](https://github.com/pocket-id/pocket-id/blob/v3.5.0/backend/internal/backchannellogout/service.go#L101-L105)
selects registered logout URLs. Neither path requires a client secret.

The [provider configuration](https://github.com/pocket-id/pocket-id/blob/v3.5.0/backend/internal/oidc/provider.go#L60-L61)
requires PKCE for public clients but explicitly enables `plain`. The
[client policy](https://github.com/pocket-id/pocket-id/blob/v3.5.0/backend/internal/oidc/authorization_service.go#L909-L919)
checks challenge presence, not the method. [Fosite v2.1.0](https://github.com/pocket-id/fosite/blob/v2.1.0/handler/pkce/handler.go#L88-L99)
accepts both `plain` and an omitted method under that configuration. This is a source review,
not a live test of the TSV provider.

## Trade-off

Removing the secret removes independent authentication of the backend at the token endpoint.
Anyone can initiate a request using a public client ID. PKCE binds redemption to a verifier,
not to the application's identity. Require exact HTTPS redirect registration without wildcards.
Keep the verifier and exchange on the backend, single-use browser-bound state, nonce, signed
claim checks and Secure HttpOnly cookies. Preserve [fresh proof](0015-session-proof.md).

Always generate a new S256 challenge, including for fresh proof. A provider that also supports
`plain` can still bind each code to its original method and challenge. Never negotiate down,
send the verifier to the authorization endpoint or retry a rejected exchange without PKCE.
A substituted challenge must fail redemption. Require PKCE even for requests not initiated
by Resource Booking, so omitting the challenge cannot produce an unbound code.

## Coordinated migration and rollback after v0.1.0

1. Deploy the new image to AX41 with the original confidential configuration. Keep the old
   registration and Vault secret available for rollback. On a separate public registration,
   match the exact callback, signed logout URL, scopes, RS256, group and passkey policies.
   Check the target provider rejects missing challenges and missing or incorrect verifiers.
   Confirm S256 works with `client_id` and no Basic credentials or secret.
2. With cutover approval, restrict ingress. Set the new `client_id` and
   `"token_endpoint_auth_method": "none"` together in `RESOURCE_BOOKING_POCKET_ID`, omitting
   `client_secret`. Restart the worker. Verify unchanged issuer and subjects, existing grants,
   rejection, fresh administrator proof, browser logout and signed back-channel logout.
   Stop if a new client changes subject identifiers. Do not relink accounts by email.
3. On failure, restore the original client ID, Basic authentication and matching secret on AX41.
   Restart, repeat the checks and disable the public registration before reopening.
4. After verified cutover and the rollback window, retire the confidential registration.
   Remove its OIDC secret injection from AX41 and delete only that secret from Vault.
   Preserve unrelated credentials. A later rollback requires a new confidential credential.
