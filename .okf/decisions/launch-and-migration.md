---
type: Decision
title: Launch and migration
description: Empty installation, explicit TSV provisioning and Sportbus cutover gates.
tags: [launch, migration, scope]
timestamp: "2026-12-28T00:00:00Z"
sources:
  - id: identity
    resource: https://github.com/jaypee-solutions/resource-booking/blob/main/docs/adr/0029-migration-evidence.md
    title: Require evidence for Sportbus ownership
  - id: deployment
    resource: https://github.com/jaypee-solutions/resource-booking/blob/main/docs/deployments/tsv-blaichach.md
    title: TSV Blaichach deployment
---

# Launch and migration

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

[^identity]: Require evidence for Sportbus ownership

[^deployment]: TSV Blaichach deployment
