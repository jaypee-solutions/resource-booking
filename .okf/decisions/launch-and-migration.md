---
type: Decision
title: Launch and migration
description: Empty installation, explicit TSV provisioning and Sportbus cutover gates.
tags: [launch, migration, scope]
timestamp: "2026-12-29T00:00:00Z"
sources:
  - id: promotion
    resource: https://github.com/jaypee-solutions/resource-booking/blob/main/docs/adr/0032-image-promotion.md
    title: Promote the tested runtime image by digest
  - id: origin
    resource: https://github.com/jaypee-solutions/resource-booking/blob/main/docs/adr/0031-tsv-booking-origin.md
    title: Use one TSV booking origin across resources
  - id: acceptance
    resource: https://github.com/jaypee-solutions/resource-booking/blob/main/docs/adr/0030-packaged-acceptance.md
    title: Exercise the release image without test hooks
  - id: cutover
    resource: https://github.com/jaypee-solutions/resource-booking/blob/main/docs/deployments/tsv-cutover.md
    title: Sportbus cutover checklist
  - id: identity
    resource: https://github.com/jaypee-solutions/resource-booking/blob/main/docs/adr/0029-migration-evidence.md
    title: Require evidence for Sportbus ownership
  - id: deployment
    resource: https://github.com/jaypee-solutions/resource-booking/blob/main/docs/deployments/tsv-blaichach.md
    title: TSV Blaichach deployment
---

# Launch and migration

New `vX.Y.Z` tags on `main` history publish the packaged acceptance image to GHCR.
GitHub releases carry release notes; no Python package is published.
Promote by digest in AX41. Publication, restricted provisioning and authorization to launch
are separate steps.[^promotion]

Use `https://buchen.tsv-blaichach.de` for all TSV resources, including the Sportbus at
`/resources/sportbus`. Both OIDC return paths belong on the booking origin. Pocket ID issues
identities at `https://auth.tsv-blaichach.de`. The legacy UUID seed is independent of DNS and
must not change when moving the service.[^origin]

Only the booking hostname selects TSV branding by default. Preview it locally with
`VITE_BOOKING_THEME=tsv just dev`. The crest, backdrop, Barlow Condensed headings and DM Sans
text are served locally. Pocket ID appearance changes do not propagate automatically.[^deployment]

Fresh installations contain no club records. An explicit idempotent TSV initialization command
must create only the Sportbus and approved configuration, without resetting administrator edits.
The legacy import is separate. A room is a test fixture, never a deployment seed.[^deployment]

Review identity and Nutzergruppe mappings. Unmatched reservations remain managed and occupied;
unknown groups and active overlaps block cutover. Reconcile all baseline records and subsequent
changes. Require live Pocket ID, mail, accessibility, backup and restore checks before opening the
service. Announce the standalone URL directly.[^deployment]

Run `backend/scripts/tsv.py` offline, outside the generic image. Review all 14 candidates
without granting access. Import 40 baseline records by stable ID, repeat, then reconcile.
The service and deployment tool share an exclusive local volume lock. Synthetic acceptance is
not launch approval.[^deployment]

Require 40 distinct IDs and 14 distinct normalized addresses, including rejections. Invite before
first sign-in. Registration or a later email change does not prove a claim for that address.
A recorded logout ends assignment authority. After shutdown the service cannot observe provider
logout. If the session ends or is uncertain, restart and sign in again. Reconcile assigned
owners against the same claim and mapping; review unassigned bookings separately.[^identity]

Only correct IDs present in the extract. Correct both endpoints and the booking kind together.
Require whole minutes and explicit offsets before parsing to avoid silently truncating fractions
or interpreting epoch numbers. Open and all-day bookings end at exclusive Berlin midnight.
All-day bookings also start at Berlin midnight.[^identity]

Run `just smoke` (Podman) or `just smoke docker` against the packaged application on loopback
port 8414. Test replacement on the same volume and restore on a fresh one. A pre-erasure
snapshot must respect the later ledger and must not resend queued mail.[^acceptance]

Keep sign-off evidence outside Git. Approve the issuer before binding accounts. Reconcile
the protected freeze log, including late changes, before opening. Track first-month calls
and double bookings as aggregate tallies, not member-level analytics.[^cutover]

[^origin]: Use one TSV booking origin across resources

[^acceptance]: Exercise the release image without test hooks

[^cutover]: Sportbus cutover checklist

[^identity]: Require evidence for Sportbus ownership

[^deployment]: TSV Blaichach deployment
[^promotion]: Promote the tested runtime image by digest
