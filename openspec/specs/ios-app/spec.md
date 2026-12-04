# iOS app

## Purpose

Make Courtview's fantasy basketball analysis available on an iPhone or iPad offline.

## Requirements

### Requirement: Offline iOS interface
Courtview SHALL ship a single iOS interface with bundled season box scores and a matching schedule. Moves, player rankings, matchup and standings SHALL open directly in the app. A scheduled league snapshot SHALL supply paired moves, current forecasts and backtesting results without a separate report page.

#### Scenario: First launch without a connection
- **WHEN** the user opens the installed app offline
- **THEN** the app opens with the packaged data and displays its analysis date

#### Scenario: Read the app offline
- **WHEN** the packaged app opens without a network connection
- **THEN** headings, player names, controls and statistics use the app’s bundled typefaces.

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

### Requirement: Hosted snapshot updates
The iOS app SHALL accept a hosted HTTPS data directory in Data Manager, check it on launch and foreground after six hours, and offer an immediate refresh. A successful check SHALL cache the validated season and schedule together. A manual game-log import SHALL keep priority until the user switches back to managed game logs.

#### Scenario: Updated or corrected data
- **WHEN** the configured host supplies compatible game logs and fixtures at least as recent as the installed data
- **THEN** the app saves the pair for offline use and updates the app using the user's existing analysis preferences

#### Scenario: Interrupted refresh
- **WHEN** either download fails or contains stale or invalid data
- **THEN** both previously usable snapshots remain available and Data Manager reports the failed check

### Requirement: iPhone Home Screen icon
Courtview SHALL use the approved heron artwork for its native iOS icon and Safari Home Screen shortcut.

#### Scenario: Save Courtview from Safari
- **WHEN** the user adds the private Courtview site to their Home Screen
- **THEN** the shortcut displays the heron artwork.
