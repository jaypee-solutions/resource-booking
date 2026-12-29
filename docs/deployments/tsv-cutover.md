# TSV Blaichach — Sportbus cutover checklist

[Deployment procedure](tsv-blaichach.md) ·
[Recovery commands](../../README.md#privacy-and-recovery) ·
[Issue #42](https://github.com/jaypee-solutions/resource-booking/issues/42)

This is a blank operator record, not proof of live state. The decision is **NO-GO** until every
gate has evidence and the product owner and operator explicitly authorize opening. Unchecked,
unknown or failed items block launch. Keep completed records and their evidence in protected
storage. Put no names of members, addresses, claims, tokens or booking text in Git or the issue.

Check both [TSV origins](../adr/0031-tsv-booking-origin.md) independently. Evidence from a
previous hostname does not transfer. Do not bypass certificate verification.

## Owners

| Role | Responsibility | Assigned person |
|---|---|---|
| Product owner | Content and mapping approval, go/no-go, announcement, monthly sign-off | |
| Operator | Infrastructure, identity, mail, ingress, snapshots, restore, rollback execution | |
| Booking coordinator | Single intake for requests, delta log, call tally, double-booking reports | |
| Independent reviewer | Reconciliation, unassigned owners and delta comparison | |

## Automated evidence

Run from the repository root on the release commit. These gates use a simulated identity
provider and prove nothing about live DNS, Pocket ID or mail delivery.

- [ ] Run `just test-all` with Podman, or `just test` and `just smoke docker` with Docker.
  Require exit 0 for backend and component coverage, browser journeys and packaged acceptance.
  Verify that container replacement preserved bookings and restoring an older snapshot
  reapplied a later erasure and suppressed pending mail.
- [ ] In `backend/`, `uv run ruff format --check`, `uv run ruff check` and
  `uv run pyright --warnings` exit 0.
- [ ] In `frontend/`, `pnpm typecheck`, `pnpm lint` and `pnpm check:api` exit 0.
- [ ] Coverage of the #42 acceptance list is reviewed against the tests that ran: roles, blank
  installation, concurrent room and vehicle bookings, revocation, management, drafts,
  notification failures, privacy, keyboard and mobile. Record every gap.

| Commit | Deployed image digest | Command and exit status | Date | Evidence location |
|---|---|---|---|---|
| | | | | |

## Live checks

Use the [operator sign-off](tsv-blaichach.md#r1--operator-sign-off) for the detailed requirements.
Record date, checker, result and evidence location for each line.

- [ ] DNS, TLS and Traefik routing verify for `https://buchen.tsv-blaichach.de`.
  `https://buchen.tsv-blaichach.de/healthz` returns 200. One worker has persistent writable storage.
- [ ] Verify DNS and TLS for Pocket ID. The discovery document at
  `https://auth.tsv-blaichach.de/.well-known/openid-configuration` returns the exact
  `issuer` value `https://auth.tsv-blaichach.de`.
- [ ] Client registration matches the [sign-in contract](../../README.md#pocket-id-sign-in):
  callback `https://buchen.tsv-blaichach.de/admin/callback` and back-channel logout
  `https://buchen.tsv-blaichach.de/admin/backchannel-logout`.
- [ ] A real sign-in proves `sub`, `email`, boolean `email_verified` and the
  `bus-booking-admins` group. Personal administrators must use passkeys.
- [ ] Email-code choice for other users, invitation claim, denial, suspension, recovery and expiry.
- [ ] Fresh authentication with `auth_time`, **Abmelden** and provider-initiated logout.
- [ ] SPF, DKIM, DMARC alignment and real delivery of confirmations, changes, calendar
  attachments and a recovered failed delivery.
- [ ] Monitoring and alerts are received. No callback or logout queries appear in proxy logs.
- [ ] Encrypted off-site nightly backup, retention of at most 30 days, latest erasure ledger.
  A restore rehearsal meets one day to restore and at most 24 hours of data loss.
- [ ] Approved retention periods, public content, ten Nutzergruppen, identity mappings and
  exactly one Sportbus. Public occupancy discloses only date, time and Nutzergruppe.
- [ ] Real-device mobile and keyboard check of booking, change and cancellation.

**Before binding any identity**, complete the issuer and claim checks above. An account is bound to
issuer and subject. Do not switch the issuer of existing users: they would not keep their identity,
access or bookings. If any account is already bound to another issuer, stop and obtain a reviewed
migration plan.

## Freeze, delta and cutover

No channel confirms a booking during the freeze. All new, changed and cancelled trips, including
late ones, go to the booking coordinator and stay **pending** until applied in the new system.
The old CMS stays quarantined.

The coordinator keeps a protected delta log outside Git: sequence number, received time, action,
booking reference, requested values, state (pending, applied, rejected) and who was informed.
Apply retention and erasure rules to it.

1. [ ] Product owner announces the freeze. Record its start and the coordinator's intake route.
2. [ ] Coordinator enters all manual changes since the source extraction in the delta log.
3. [ ] Operator closes ingress, stops the service and takes a protected snapshot.
4. [ ] Operator runs the [offline commands](tsv-blaichach.md#offline-commands). All exit 0;
   40 baseline records match and the second import creates nothing. Reviewer signs off.
5. [ ] With ingress restricted to operators, apply the delta log in sequence in the application,
   including late arrivals. Changes can notify owners and administrators; review mail delivery.
6. [ ] Stop the service and reconcile again. On exit 1, keep ingress closed. Reviewer matches
   `differences` and `other_bookings` to the delta log. Record approved corrections separately
   from the original extract, then rerun reconciliation. Require exit 0 and 40 matches.
   Missing bookings, overlaps, unresolved changes and unexplained differences block launch.
7. [ ] Coordinator confirms no request is pending. Take another protected snapshot.
8. [ ] Product owner and operator sign the decision below, then open ingress.
9. [ ] Coordinator informs each pending requester of the result. Product owner announces
   `https://buchen.tsv-blaichach.de/` by email.

A request arriving after the last check is not confirmed by the delta log. Enter it in the opened
application, where the conflict check applies, or hold it with the coordinator until then.

## Rollback

The product owner or operator may stop the launch on any unresolved gate, unexplained difference,
overlap, identity, privacy or data-integrity failure.

1. Operator closes ingress. The coordinator resumes single intake; new requests stay pending.
2. Operator stops the service and preserves the current database and latest erasure ledger.
3. If bookings were accepted after opening, list them from that protected copy into the delta log.
4. Restore the chosen snapshot into a clean directory with the latest ledger, using the
   [recovery commands](../../README.md#privacy-and-recovery).
5. Reconcile, reapply the delta log in order and review suppressed mail manually.
6. Inform affected bookers. Repeat the failed gates and sign-off before reopening.

Never reactivate the quarantined CMS or repoint users to another issuer as a rollback.

## Decision

| Decision (GO or NO-GO) | Product owner | Operator | Date and time | Evidence location |
|---|---|---|---|---|
| NO-GO | | | | |

## Month one

Count from the recorded opening time to the same local time one month later, `Europe/Berlin`.
Record only aggregate tallies: no names, phone numbers or call notes.

- **N:** new Sportbus bookings created in the window. Take the count from **Änderungsprotokoll**.
  Include later cancelled bookings. Exclude edits, the legacy import and freeze delta entries.
- **P:** bookings among N that needed a phone call, whether the coordinator entered them or the
  Booker did after calling. The coordinator adds one tick when such a booking is created.
- **Self-service:** $(N - P) / N \times 100$. Target: at least 80%. If $N = 0$, record
  "not measurable", not a pass.
- **D:** incidents in which two parties were promised overlapping Sportbus time, including promises
  made outside the application. Count each incident once. Target: 0.

The coordinator records reports as they arrive and reviews the tallies weekly. An incident stops
informal confirmations and is escalated to the product owner and operator the same day.

| Window | N | P | Self-service % | D | Coordinator | Product owner sign-off |
|---|---|---|---|---|---|---|
| | | | | | | |
