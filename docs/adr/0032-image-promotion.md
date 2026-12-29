# Promote the tested runtime image by digest

Release tags `vX.Y.Z` on commits reachable from `main` publish to GHCR. Run packaged acceptance
against the versioned `app-run` build and push that exact local image, not a second build.
The tag identifies a release for people; the registry digest identifies its contents for AX41.
Distribute the application as a container, not a PyPI package. The GitHub release and image
workflows run independently. Neither has production host credentials.

Review digest changes in AX41. Do not follow a moving tag or enable unattended updates. Provision
behind restricted ingress before testing live dependencies. Opening traffic requires separate
[cutover approval](../deployments/tsv-cutover.md). A previous digest alone cannot undo a database
migration: preserve a compatible snapshot and the latest separate erasure ledger.
