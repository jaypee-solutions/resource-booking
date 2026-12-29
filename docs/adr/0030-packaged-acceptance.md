# Exercise the release image without test hooks

Serving copied assets from a test process cannot prove that the installed service handles sign-in,
mail, volume replacement or recovery. Run the unmodified runtime image on disposable volumes.
A separate test process terminates HTTPS on loopback, signs simulated identity events and accepts
or rejects mail without forwarding it. Never add simulator routes or credentials to the application.

Take a snapshot before erasure. Replace the container on its original volume, erase through the
application, then restore into a fresh volume using the later ledger. Check the restored service
through its API, including unrelated bookings and suppressed mail. The order distinguishes a
working restore from accidentally serving either the original volume or an empty installation.

This gate cannot verify the live issuer, passkey policy, mail alignment or off-site backups.
Require separate [operator evidence](../deployments/tsv-cutover.md) before opening traffic.
