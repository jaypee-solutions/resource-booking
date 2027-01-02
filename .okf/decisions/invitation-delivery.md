---
type: Decision
title: Invitation delivery
tags: [identity, invitations, delivery]
description: Separate signup, booking instructions and verified access claims.
timestamp: "2026-12-29T00:00:00Z"
---

# Invitation delivery

Pocket ID signup is optional. Only `users:read` and `users:invite` are needed. A disposable
v3.5.0 instance with captured SMTP verified two booking messages, one provider message and
revocation for a mixed pair. Creation is not confirmation of delivery. A forwarded link does not
replace the [verified first claim](access-and-visibility.md).

After an uncertain POST, do not replay, even across a restart or re-invite. Wait out the 24-hour
link and five minutes of safety margin. Revoke known IDs, never guess from the recipient alone.
Search both Unicode and punycode domains before issuing a link. On retry, check the account
again and send sign-in instructions if registration has succeeded. Retries do not extend links.
If Pocket ID returned 201 but its mail never arrived, fix delivery and retry after expiry.
For earlier replacement, withdraw, confirm revocation, then re-invite and review lost grants.
Keep provider work separate from booking mail so outages cannot block booking notifications. See
[ADR 0034](https://github.com/jaypee-solutions/resource-booking/blob/main/docs/adr/0034-invitation-delivery.md).
