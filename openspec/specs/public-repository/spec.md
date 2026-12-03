# Public repository privacy

## Purpose

Keep private commit identities, league data, and credentials out of Courtview's public history.

## Requirements

### Requirement: Verify outgoing history before publishing
Courtview SHALL provide a local pre-push hook that checks every outgoing commit's author and committer email, annotated tagger emails, private file paths, and secrets. It SHALL accept GitHub no-reply addresses and reject missing scan dependencies. Diagnostics SHALL omit matched private values.

#### Scenario: A later commit removes a private value
- WHEN an outgoing commit contains private material and a later commit removes it
- THEN the push is blocked until the outgoing history passes verification.

#### Scenario: A commit comes from a different client
- WHEN a branch or tag is published through another client
- THEN CI checks its reachable history using the same privacy rules.
