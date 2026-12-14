## ADDED Requirements

### Requirement: Account for rostered players without game logs
The private feed SHALL identify every player on the synced ESPN transaction rosters by player ID and fantasy team. Power Rankings SHALL identify rostered players with no game logs and Compare Players SHALL show their ownership. A player with no recorded appearances SHALL contribute no projected statistics.

#### Scenario: Reconcile the league at the sync cutoff
- **WHEN** ESPN lists a player on a team and the season snapshot has no game log for that player
- **THEN** the private feed contains one record for the player with an empty game log, Power Rankings names the player and team, and the player is available as an unranked comparison

#### Scenario: Refresh the roster or game history
- **WHEN** a later sync changes the player's team or contains their first game log
- **THEN** the feed uses the latest team and the real game record, and the list of players without game logs reflects that observation
