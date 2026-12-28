# Require evidence for Sportbus ownership

The [Sportbus migration](../deployments/tsv-blaichach.md) is a fixed reconciliation, not a
configurable bulk importer. Require 40 distinct booking IDs and 14 distinct reviewed addresses,
including rejections. Counts cannot prove provenance: operators must compare the protected inputs
with the approved extract. Reject raw timestamps that would discard offsets or sub-minute precision.
Require every correction to reference an extracted booking. For interval changes, require both
whole-minute timestamps with explicit offsets and an explicit kind. Defaulting to `timed` could
change an open or all-day booking without reconciliation detecting the change.

A verified address alone does not establish an [invitation claim](0008-user-access.md). Require
a retained claim for the current address, with no later address change. Registration alone does
not qualify, even for an administrator. Missing evidence leaves the booking managed and occupied.
The reviewing administrator's latest identity event must be an unexpired administrator sign-in
or successful reauthentication. Recorded local and provider logouts end offline authority.
The stopped service cannot observe a subsequent provider logout. If the session ends or is
uncertain after shutdown, restart and sign in again before the next offline assignment.

Reconciliation checks assigned owners against the same approved mapping and claim evidence.
Report mismatches by booking ID, never by address. Do not repair ownership automatically or
require a match for an unassigned booking.
