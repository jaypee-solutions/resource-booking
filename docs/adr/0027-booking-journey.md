# Keep time selection and booking details in one form

A free hour or a calendar date prefills the same editable interval as a direct booking. Move
focus to the interval on entry and to the receipt after confirmation. Starting another booking
is explicit so the previous interval cannot be submitted again by accident.

Use the [unfiltered calendar](0023-calendar-projection.md) for early overlap feedback. Show only
period and group, never the other booking's private details. A projection can be stale, so a
warning is advisory, not a hold or a veto. The [server](0022-booking-confirmation.md) still
validates and confirms the booking. Keep the draft on rejection or uncertain delivery.

Refresh occupancy after a server conflict. Keep a receipt tied to the active booking so that
later edits and visibility changes apply to it. When it leaves the active list, stop displaying
its details. Show history confirmations outside the filtered list so they survive a row disappearing.
