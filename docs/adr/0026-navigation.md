# Separate booking navigation from administration

The calendar is the landing page. Keep published information there even when a resource has
no public plan. Link the availability indicator to `/status` rather than putting a diagnostic
screen before every booking.

Use the same destinations in a collapsible sidebar and a mobile bottom bar. On small screens,
put administration in a modal drawer. Use links for pages, buttons for actions and the account
menu for identity checks and sign-out. The six organization tools have explicit `/manage/`
URLs so reload and browser history work without taking over identity routes under `/admin/`.

Only mount organization tools for a current Organization Admin session. Resource Managers keep
scoped tools on individual resources. The shell hides controls on session failure or revocation;
API authorization remains authoritative. See [ADR 0007](0007-react-fastapi.md).
