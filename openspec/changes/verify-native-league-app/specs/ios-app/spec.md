## MODIFIED Requirements

### Requirement: Personal league data
The app SHALL retain preferences and imported snapshots across launches and use league ownership from the active snapshot.

#### Scenario: Refresh ownership
- **WHEN** an updated private snapshot loads
- **THEN** rosters follow its ESPN assignments

#### Scenario: Use a synced league on iPhone
- **WHEN** a manager launches the app with a league snapshot and its NBA schedule
- **THEN** Moves identifies the team and roster sync time, and the manager can open an add/drop or trade to compare its players
- **AND** the manager can change the scoring categories and half-life for rankings and comparisons, view category standings and open the scheduled matchup forecast

#### Scenario: Relaunch after an import
- **WHEN** a user imports a valid game-log snapshot and reopens the app
- **THEN** the app analyzes the imported snapshot until the user restores bundled data
