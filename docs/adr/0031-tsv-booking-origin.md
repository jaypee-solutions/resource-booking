# Use one TSV booking origin across resources

Use `https://buchen.tsv-blaichach.de` for the TSV application and `https://auth.tsv-blaichach.de`
for Pocket ID. The Sportbus is the first resource, not the name of the service. Adding sports
halls or equipment later should not change bookmarks or require new OIDC callback URLs.

Keep the original UUID namespace for the [Sportbus import](0029-migration-evidence.md).
Its URL is an identifier, not a network destination. Changing it would give the same records
new IDs on a repeat import.
