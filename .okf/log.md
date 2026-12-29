# Update Log

## 2026-12-29

* Updated [invitation delivery](decisions/invitation-delivery.md) for domain aliases, account
  rechecks, independent booking mail and recovery after missing provider email.

* Recorded [invitation delivery](decisions/invitation-delivery.md), isolated verification and
  retry safety after an uncertain Pocket ID response.

* Documented [optional public Pocket ID clients](decisions/access-and-visibility.md):
  require PKCE at the provider and always use S256 in the application.

* Removed template PyPI publishing from the [release process](decisions/launch-and-migration.md).

* Recorded [tested image publication and AX41 promotion](decisions/launch-and-migration.md).

* Recorded [TSV branding](decisions/launch-and-migration.md), local preview and separation from
  generic installations.

* Chose `buchen.tsv-blaichach.de` as the [TSV booking origin](decisions/launch-and-migration.md)
  and kept the migration UUID namespace independent of the public URL.

## 2026-12-28

* Recorded [packaged acceptance and cutover](decisions/launch-and-migration.md), including
  recovery after erasure, approval gates, freeze handling and month-one measurements.

* Clarified [Sportbus corrections](decisions/launch-and-migration.md): require known IDs,
  paired endpoints and explicit kinds. Documented the provider logout limit after shutdown.

* Recorded [Sportbus migration evidence](decisions/launch-and-migration.md) for baseline counts,
  timestamp corrections, invitation claims, logout and ownership reconciliation.

* Kept only `okf_version` in the [root index](index.md) frontmatter for compatibility with the
  v0.1 checker. The title and description remain in the body.

* Clarified [receipt visibility and conflict refresh](decisions/reservation-storage.md).

* Recorded [verified account display](decisions/access-and-visibility.md).

* Recorded [one booking form and advisory availability](decisions/reservation-storage.md).

## 2026-12-22

* Recorded [calendar-first navigation](decisions/resource-platform.md), dedicated administration
  pages and the distinction between organization and resource controls.

## 2026-12-21

* Recorded [draft recovery and booking changes](decisions/reservation-storage.md),
  [privacy ledger and restore](decisions/privacy-and-retention.md) and
  [offline Sportbus reconciliation](decisions/launch-and-migration.md).

* Recorded [calendar disclosure](decisions/access-and-visibility.md), saved filters and
  availability independent of display filters.

* Recorded [booking confirmation](decisions/reservation-storage.md), including the final clock
  check, duplicate attempts, versioned answers and atomic notification intent.

* Recorded [resource publication](decisions/access-and-visibility.md), shared URLs, separate
  occupancy controls and the confirmed owner's access window.

* Recorded [Booking Group eligibility](decisions/booking-groups.md), including defaults on
  invitations, deactivation and preserved historical links.

* Recorded [booking field revisions](decisions/resource-platform.md), inheritance safeguards,
  role-specific preview validation and resource approval for each public revision.

* Recorded [resource permissions](decisions/access-and-visibility.md): independent grant paths,
  provider refresh, live revocation and retained commitments.

* Recorded [permanent resource URLs and lifecycle](decisions/resource-platform.md), including
  archival, deletion protection and timezone inheritance.

* Recorded [invitation binding and suspension](decisions/access-and-visibility.md), including
  fresh proof for reactivation and the second administrator sign-in safeguard.

* Recorded [unified sign-in](decisions/access-and-visibility.md) and fresh proof. The
  [prototype review](decisions/resource-platform.md) selected A (Tagesplan) for keyboard and
  touch; real booking flows still require accessibility verification.

* Recorded the [prototype review boundary](decisions/resource-platform.md) and how to replay
  the keyboard and touch journeys separately from the packaged application.

* Added the [browser contract](decisions/resource-platform.md) generation and packaged status
  page check. Browser paths are explicit; unknown API and identity routes remain errors.

* Recorded the [backend cutover](decisions/backend-cutover.md): new project and configuration
  names, unchanged database and Pocket ID registration.

## 2026-12-20

* Split the [Resource Booking](project.md) release contract from TSV cutover. Recorded Pocket ID
  for all users, scoped grants, resource configuration, privacy, outbox and deployment decisions.

* Defined the [resource booking platform](decisions/resource-platform.md), Sportbus-only launch
  and React frontend served alongside FastAPI.

## 2026-12-19

* Recorded [Pocket ID access](decisions/access-and-visibility.md) and both logout directions.

## 2026-12-18

* Updated [project status](project.md) for the service entry point, SQLite WAL and `/healthz`.

## 2026-12-16

* Migrated the bundle to OKF v0.3. Converted references to named sources and footnotes.
  Linked to the PRD for legacy details because `legacy-bus-module.md` is absent.

## 2026-10-23
* **PRD review decisions**: Added `GLOSSARY.md`, four ADRs in `docs/adr/`, and six decision
  concepts. Updated project status and decision indexes for the reviewed PRD and outstanding
  launch prerequisites.
* **Creation**: `legacy-bus-module.md` from the tk-cms code and the database
  dump; PRD in `docs/PRD.md`. [project](project.md) now describes the actual goal.
* **Initialization**: Established the bundle. Created [project](project.md) from the
  [python-template](https://github.com/jaypee-solutions/python-template) scaffold. No project
  knowledge captured yet.
