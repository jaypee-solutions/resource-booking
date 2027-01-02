# Resource Booking

Self-hosted resource reservations for one organization per installation. Sign in with Pocket ID
to book an authorized resource. See the [product plan](docs/PRD.md)
for booking workflows and the separate TSV deployment.

## Run locally

For a disposable installation with simulated Pocket ID, install `just`, `uv`, Node 24 (including
`npx`) and OpenSSL. Run `just dev` from the repository root. Open `https://127.0.0.1:8412`,
accept the local test certificate and sign in as `operators` to create a resource. Stop with
Ctrl-C to discard the database. No real Pocket ID client or global pnpm installation is needed.

`just test` runs pytest, Vitest and Playwright with a separate simulator on port 8413.
Use `just test-all` to include packaged acceptance with Podman, or `just test` followed by
`just smoke docker` for Docker. `just smoke` runs the packaged gate alone. It uses loopback
port 8414, synthetic accounts, a local mail sink and disposable volumes. It exercises the
runtime image, replaces the container, then restores an earlier snapshot with a later erasure.
It does not prove live identity, delivery or backup scheduling. Use the
[Sportbus cutover checklist](docs/deployments/tsv-cutover.md) for operator evidence.
Run `just` to list individual commands.

For a persistent API-only installation:

```bash
mkdir -p .data
RESOURCE_BOOKING_DATA_DIR="$PWD/.data" uv run --directory backend resource_booking
```

Set `RESOURCE_BOOKING_DATA_DIR` to an existing writable directory. Startup creates or opens
`bus-booking.sqlite3` there and enables WAL. `RESOURCE_BOOKING_HOST` defaults to `127.0.0.1` and
`RESOURCE_BOOKING_PORT` to `8000`. Logs go to stdout as JSON.

`curl -i http://127.0.0.1:8000/healthz` returns 200 when SQLite can acquire the writer lock in
WAL mode, or 503 if storage is unavailable or busy. A failed probe never creates a new database.

## Run in a container

```bash
docker build -f Containerfile --target app-run -t resource-booking .
docker run --rm -p 127.0.0.1:8000:8000 -v resource-booking-data:/data resource-booking
```

Run one container with one worker. Reuse the same volume at `/data` across replacements.
Mount the whole directory, not just the database file: SQLite keeps WAL files alongside it.
For bind mounts, grant write access to the container user (UID 1000).

## German start page

The calendar opens at `/`, with public resource information below it. Use **Neue Buchung** to
open the booking form when a resource is bookable. Use the sidebar or the bottom bar on
small screens to switch between the calendar, resources and booking history. Organization Admins
find administration pages under **Verwaltung** on desktop and **Menü** on mobile. Bookmark any
page. **Konto** shows your verified email address when available. Use it to confirm your
identity or sign out. The **Datenschutz** footer explains data use and local drafts.

The footer links to `/status` for a detailed availability check. A failed connection means
the status is unknown, not a confirmed outage. `/healthz` remains available to operators.

For local development start the backend as above. In `frontend/`, use Node 24 and the pnpm
version pinned in `package.json`:

```bash
pnpm install --frozen-lockfile
pnpm dev                     # Vite proxies /api to the local backend
pnpm generate                # refresh client types from FastAPI using uv
pnpm check:api               # reject contract drift
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm exec playwright install chromium --only-shell
pnpm test:identity           # built client, temporary HTTPS server and controlled Pocket ID
pnpm smoke                   # against the running image on port 8000, or set BASE_URL
```

To serve a local production build without a container, set `RESOURCE_BOOKING_FRONTEND_DIR` to
the absolute path of `frontend/dist` before launching FastAPI. Omit it for an API-only process.

## Upgrade from Bus Booking

1. Update existing clones with
   `git remote set-url origin https://github.com/jaypee-solutions/resource-booking.git`
   or the equivalent SSH URL. Build from the repository root; the Python project is in `backend/`.
2. Stop the old worker. Back up the entire persistent directory, including SQLite sidecars.
   Keep the same writable directory or named volume, for example `-v bus-booking-data:/data`.
   **Do not use the fresh-install volume above.** An empty mount creates a new database.
3. Replace the `BUS_BOOKING_` prefix with `RESOURCE_BOOKING_` for `DATA_DIR`, `HOST`, `PORT` and
   `POCKET_ID` in service definitions and secret injection. Old names are not read. Use an
   absolute data path: `--directory backend` changes the working directory. Keep the filename,
   Pocket ID client, group and registered URLs unchanged. Add `admin_group` to the Pocket ID
   configuration and enable the `email` scope before starting the new version.
4. Replace `bus_booking` with `resource_booking` in start commands. Start one worker, verify
   `/healthz`, check the original data and sign in again. Test both logout directions.
   To roll back, stop the worker and restore the old image, command and configuration on the
   same volume. Startup adds account tables automatically. Older images do not enforce local
   suspension. Keep access closed until suspended accounts are blocked at the provider.

## Pocket ID sign-in

Without `RESOURCE_BOOKING_POCKET_ID`, public pages run without sign-in. Supply this setting
as a secret JSON object with `issuer` (Pocket ID HTTPS origin), `origin` (application HTTPS
origin), `client_id` and `admin_group` (exact group name). Use origins without trailing slashes.
Discovery must succeed at startup. Match the Pocket ID registration:

- **Confidential** (default): supply `client_secret`. The token endpoint uses
  `client_secret_basic`. Missing or empty secrets fail startup.
- **Public**: set `"token_endpoint_auth_method": "none"` and omit `client_secret`.
  Require PKCE in Pocket ID. Review the [trade-off and migration](docs/adr/0033-pocket-id-public-client.md)
  before switching. A public client does not make bookings or accounts public.

Both modes use server-side code exchange, S256 PKCE without fallback, RS256 and scopes
`openid email groups`. Register these exact paths under the public application origin:

- Callback: `/admin/callback`.
- Signed back-channel logout: `/admin/backchannel-logout`, reachable without a browser session.

Open `/` over HTTPS. Everyone uses **Mit Pocket ID anmelden**. Accounts without a grant see
**Kein Zugriff**. For TSV, set `admin_group` to `bus-booking-admins`. Verify Pocket ID requires
passkeys for these application administrators even when other users may use email codes.
Membership alone is not proof of a passkey.

Before launch test sign-in, rejection, **Abmelden**, signed logout and **Identität erneut
bestätigen** with the real provider. Fresh verification requires `max_age=0` and a signed
`auth_time` for the same account. Without that proof the challenge fails. Sessions end at ID
token expiry, logout or worker restart. Use a dedicated origin: logout clears browser storage.
Keep callback and logout query strings out of proxy logs.

## Manage users

Organization Admins open **Benutzer**. Paste up to 100 addresses separated by
commas, semicolons or newlines. Correct all numbered errors before retrying. An invitation
grants no permissions. By default it is local only. Set the name and internal note on the pending
entry. **Zurückziehen** withdraws an unclaimed invitation.

Only the first sign-in with a matching verified email can claim the invitation. Existing users
keep their local identity when their email changes. **Sperren** ends all sessions immediately.
To restore access, confirm your identity, reopen the list and choose **Freischalten**.
The user must sign in again. Before suspending yourself, have another administrator sign in.
Deleting a local account does not remove Pocket ID membership. Use suspension to block access.

### Optional Pocket ID invitation emails

1. Configure [sign-in](#pocket-id-sign-in) and the [booking SMTP relay](#delivery-and-monitoring).
   On Pocket ID configure its own SMTP, token-only signup (`ALLOW_USER_SIGNUPS=withToken`) and
   required email verification (`EMAIL_VERIFICATION=required`). Test both senders.
2. On that same issuer create an expiring personal API key for a dedicated administrator with
   **only** `users:read` and `users:invite`. Never use the static instance key or OIDC secret.
   Inject `RESOURCE_BOOKING_INVITATION_API_KEY` separately as a protected backend environment
   secret and restart. Keep API bodies, headers and signup URLs out of proxy and debug logs.
   Only new invitations enter the queue. Rotate the key before it expires.
3. Under **Benutzer**, check each address after saving. Existing users receive a German message
   with the booking URL. New users also get a separate single-use Pocket ID link valid for
   24 hours. They must register, verify the invited address, then sign in at the booking URL.
   Neither link creation nor SMTP acceptance confirms receipt. Check both relays if mail is missing.
4. **Versand erneut versuchen** retries a failed recipient, not the batch. With a recorded link,
   only the booking instructions are retried. The account is checked again: someone who has
   already registered gets sign-in instructions. A retry never extends the original link.
   After an uncertain creation, wait 24 hours plus
   five minutes before retrying. Do not manually issue another link. Withdrawing, claiming or
   expiring an invitation queues revocation of any known link, not account deletion. If the
   response was lost, there is no safe ID to revoke: the provider expires the link automatically.
   After a restore reconcile outstanding provider links before reopening access.
5. **Link created but no Pocket ID email:** HTTP 201 only confirms creation. Fix provider
   delivery first. Wait for the link to expire (24 hours plus the five-minute safety margin),
   then retry the open invitation. To replace it sooner, record the intended grants, withdraw
   the invitation, verify revocation in Pocket ID, then invite again. Withdrawal removes the
   local invitation and its grants. Review and reapply only the access still needed.
6. Before disabling, withdraw unneeded invitations and verify revocation at Pocket ID. Removing
   the key pauses processing, including revocation. Keep the same issuer until links expire.
   Remove the secret, restart, then revoke the old key.

Before any rollout, repeat the [isolated checks](docs/adr/0034-invitation-delivery.md) using
disposable addresses. This feature does not enable delivery on TSV.

## Manage Booking Groups

Open **Nutzergruppen** as an Organization Admin. Create groups, select a user or
pending invitation, check the permitted groups and optionally choose one as the default.
Save with **Zuordnung speichern**. This grants no resource access.

Groups start disabled and empty. Use **Pflicht aktivieren** after assigning memberships:
a Booker without an eligible group cannot make a new booking while the requirement is active.
Disabling hides affiliations without deleting them. Renaming updates linked displays.
Deactivating removes that group's assignments and defaults, not historical links. Reassign
members explicitly after reactivation.

## Delegate resource access

As an Organization Admin, choose **Konto → Identität erneut bestätigen**, then **Berechtigungen**.
Grant **Buchen** or **Verwalten** on one resource to a user or a **Zugriffsgruppe**.
Unlike **Nutzergruppen**, these groups give members access to resources. Invitations
take effect only once claimed. Add members manually or map an exact Pocket ID group name.
New mappings apply at next sign-in. Removing a mapping does not remove manual memberships.

Check all direct and inherited paths before revoking access. The last removal takes effect on
the next request. Under **Meine Ressourcen**, managers can change the assigned timezone and see
counts of retained commitments whose owners lost access. Revocation never cancels a booking.

## Manage resources

Open **Ressourcen** as an Organization Admin. Set **Sprache und Region** and
**Zeitzone** for the installation. German regional formats are available for Germany, Austria
and Switzerland. The initial timezone is UTC.

1. Choose **Fahrzeug**, **Raum**, **Gerät** or **Eigener Typ** and save an editable type name.
2. Create a resource with a permanent URL name such as `studio`. Bookmark `/resources/studio`.
   Renaming the type or resource preserves the address. Deletion never frees it for reuse.
3. Open the draft, optionally override the timezone, and select **Aktiv** to allow new bookings
   subject to permission. Activation does not publish the page or grant access.
4. Choose **Inaktiv** to stop new bookings without disturbing commitments. Archiving is final.
   Resolve current and future reservations first. Retained bookings prevent deletion.

## Publish resource information

On the resource page, open **Veröffentlichung verwalten** as an Organization Admin or assigned
Resource Manager. Add descriptions, locations, instructions, contacts and HTTPS links. Choose
who may read each item. Only active resources can appear publicly.

- **Privat** keeps the resource off the public start page.
- **Öffentlich gelistet** shows the name and public items, not occupancy.
- **Öffentlich gelistet mit Belegungsplan** also shows current and upcoming occupied intervals
  and applicable Booking Group names.

Use **Veröffentlichung speichern** and check `/resources/<slug>` in a signed-out browser.
Owner-only items need current access and an uncancelled booking. Set the lead time in hours
(default 24, zero for access from the start). Access ends at the booking's exclusive end.

## Configure booking fields

Open **Zusatzfelder** under a resource type to define fields shared by all its resources.
For example, add **Fahrer** as a required text field on the vehicle type. On a resource page,
open **Zusatzfelder** to add local fields or preview the form as a Booker or manager.
Inherited fields can only be edited on the type. **Eingaben prüfen** validates sample answers
without saving them or reserving the resource.

Use one choice per line for dropdowns. Text limits count characters; number limits are inclusive.
A required checkbox must be checked. Administrative fields appear only in the management preview.
Fields start restricted and personal. Public visibility also requires **Öffentlich freigeben**
on each resource, again after every edit. This does not publish an occupancy plan.

## Browse the calendar

Open **Kalender** to see available plans. Switch between **Monat**, **Woche**, **Tag** and
**Agenda**. Small screens start with the agenda. Signed-in filters follow your account.
**Nur meine Buchungen** hides other entries without making occupied time available.

Select a free hour in **Tag** or choose **Neue Buchung**. Adjust the dates and times in the same
form as the booking details. The calendar flags known conflicts, even for filtered-out bookings.
Selecting a time does not reserve it.

## Book a resource

Open an active resource under **Meine Ressourcen** and choose **Buchen**. Enter the purpose,
any required Nutzergruppe and the resource-specific fields. Use the displayed resource timezone.
Enter `DD.MM.YYYY` or `DD.MM.` for the current local year; `DD.MM.YY` means 20YY.
Leave the end date blank for the same day. Times use `HH:MM`.

**Ganztägig** covers whole local days. Select the open-end checkbox, leave the end time blank
or enter `23:59` to reserve through the end of the last day.
Other end times leave that exact minute free for the next
booking. Choose another time if the clock change skips or repeats the time you entered.

Choose **Verbindlich buchen**. A conflict keeps your entries; adjust the interval and submit
again. The confirmation replaces the form. Choose **Weitere Buchung** to start afresh.
Check **Meine Buchungen** before retrying an uncertain submission. Email delivery is separate
from confirmation.

## Change or cancel a booking

Open **Buchungsverlauf**. Search by purpose or Nutzergruppe, or show only current and upcoming
bookings. Before the start, an owner with current access can edit a booking or
confirm its cancellation. Managers can also correct past bookings, book for verified users or
leave ownership empty. Give a reason for overrides. A cancelled booking remains in the history.

Unfinished forms stay in this browser profile for up to 24 hours. After signing in again, open
the same resource and form. Review the entries and submit explicitly. If a revision changed,
discard the old draft and start again. On a shared device use separate browser profiles and
sign out when finished. Signing out clears drafts across tabs.

## Delivery and monitoring

Set `RESOURCE_BOOKING_SMTP` to a JSON object in protected runtime configuration, for example
`{"host":"smtp.example.org","port":587,"security":"starttls","senders":["office@example.org"]}`.
Use `tls` for implicit TLS. Supply `username` and `password` together over encrypted transport.
Without SMTP, events remain queued. Review pending work before enabling transport.

Under **Benachrichtigungen**, choose a permitted sender, delivery history period and recipients.
Resource Managers can override recipients on their resources. Owners receive private calendar
updates. Check failed deliveries and use **Erneut senden** after correcting the cause.
A lost SMTP acknowledgement can result in duplicate mail, not a duplicate reservation.
Use **Änderungsprotokoll** for filtered audit history; managers see only their own scope.

Set a random `RESOURCE_BOOKING_METRICS_TOKEN` to enable `/metrics`. Restrict it to your monitoring
network and send the token as a Bearer credential over TLS. Monitor storage readiness, request
failures, contention, outbox failures and cleanup. Inspect JSON logs on stdout. Do not log request
queries, credentials or message contents at the reverse proxy.

## Privacy and recovery

Under **Datenschutz**, review the retention periods before importing. Defaults: three years from
scheduled end for booking details, three years from the event for other audit, 90 days for sign-in
and delivery history, 30 days for invitations and 35 days for recovery markers. Cleanup runs at
startup and hourly. For erasure, verify the person, review contacts and freed slots, confirm your
identity again and enter the requested confirmation. Remove associated external mapping and
migration inputs under the same policy. Existing backups age out; erasure is reapplied on restore.

Use absolute paths and the service account. Start the installation once before backing it up.
Schedule a protected nightly snapshot, encrypt it off site and rotate within 30 days. Replicate
the latest `privacy/ledger.json` separately after each change. Treat it as sensitive data.

```bash
uv run --directory backend python -m resource_booking.backup backup "$DATA" "$SNAPSHOT"
# Stop the old service and secure the latest ledger before restoring.
uv run --directory backend python -m resource_booking.backup restore "$SNAPSHOT" "$NEW_DATA" \
  --ledger "$LATEST_LEDGER"
```

Both destinations must be new or empty directories with existing parents, not mount points.
Use a snapshot younger than 30 days. Never substitute its ledger for the latest protected copy.
Keep traffic closed on failure. After successful restoration point `RESOURCE_BOOKING_DATA_DIR`
at the new directory, start one worker and check health, expected occupancy, erasures and mail
status before reopening. Restored pending mail is suppressed; reconcile it manually.
Rehearse within a one-day recovery window and verify at most 24 hours of data loss.

For Sportbus provisioning, see the [TSV deployment procedure](docs/deployments/tsv-blaichach.md).

## Development

This project uses [uv](https://docs.astral.sh/uv/) for environments and dependencies. Run every
command through it — never a bare `python`, `pytest` or `ruff`.

```bash
cd backend
uv sync --locked             # install dependencies and create .venv
uv run pytest --cov          # tests, behind a 100% branch coverage gate
uv run ruff format           # format
uv run ruff check --fix      # lint
uv run pyright               # type check
../scripts/run-all-checks.sh # all of the above, in order
```

From the repository root, install or refresh hooks after migration with
`uv run --directory backend pre-commit install`. Use
`uv run --directory backend pre-commit run --all-files --hook-stage manual` to run them on demand.

## Releasing

Pushing a tag creates a GitHub release with generated notes. A new `vX.Y.Z` tag on a commit
reachable from `main` also runs the independent image workflow.
It publishes the tested Linux amd64 `app-run` image to
`ghcr.io/jaypee-solutions/resource-booking:vX.Y.Z`. Allow the repository's Actions token to
write the package and protect release tags. For a private package grant the AX41 host read
access. Copy the digest from the workflow summary into the AX41 deployment review.
[Publishing does not deploy](docs/adr/0032-image-promotion.md).

## Agent instructions

Conventions for coding agents live in [AGENTS.md](AGENTS.md). Every tool-specific file
(`CLAUDE.md`, `.github/copilot-instructions.md`, `.cursor/rules/`, `.windsurfrules`,
`.clinerules`, `.junie/guidelines.md`) is a stub pointing at it.

`.okf/` holds an [Open Knowledge Format](https://github.com/open-knowledge-format) knowledge
bundle — durable project knowledge in markdown that both humans and agents read. Start at
`.okf/index.md`.

## Template updates

Generated from
[jaypee-solutions/python-template](https://github.com/jaypee-solutions/python-template) and tracked
via `.copier-answers.yml`. Pull later template improvements with:

```bash
uvx copier update --trust
```
