## ADDED Requirements

### Requirement: Show ESPN player availability

The private feed SHALL identify unrostered players confirmed on waivers by ESPN at the roster cutoff. Player Rankings and Compare Players SHALL distinguish those players from confirmed free agents, rostered players and players whose availability is unknown. Waiver and unknown players SHALL remain excluded from immediate free-agent proposals.

#### Scenario: Inspect a waiver player

- **WHEN** a manager inspects a player on waivers in the rankings or comparison picker, or previews replacing a rostered player with that player
- **THEN** the interface identifies the waiver status.

#### Scenario: Refresh transaction availability

- **WHEN** the next roster snapshot reports a waiver player as a free agent or on a team, or no longer confirms the player's status
- **THEN** the interface uses the new status and retains no earlier waiver designation.

#### Scenario: Open an older feed

- **WHEN** the snapshot has no waiver information
- **THEN** the interface retains its existing ownership labels and makes no waiver claim.
