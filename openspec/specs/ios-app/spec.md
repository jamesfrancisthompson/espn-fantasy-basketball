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

### Requirement: Visible roster freshness
The shared web and iOS interface SHALL identify the active roster above each analysis. A private roster SHALL be current for the first 24 hours after its recorded sync and stale at or beyond 24 hours. The interface SHALL use the device clock and the roster's own timestamp, including for cached and imported snapshots.

#### Scenario: Example roster
- **WHEN** the manager opens a snapshot without a scheduled league
- **THEN** the analysis identifies the example league

#### Scenario: Navigate between analyses
- **WHEN** the manager switches analyses or returns from a comparison to the player rankings
- **THEN** the heading shows the active team's name and roster freshness, or a single example-league label for a sample snapshot
- **AND** returning to the rankings restores the reviewed player and the list filters

#### Scenario: A daily update is missed
- **WHEN** a current roster reaches 24 hours old while open, on returning to the foreground, or on an offline relaunch
- **THEN** the analysis shows a stale roster and the original sync time remains available

#### Scenario: Refresh the active roster
- **WHEN** the app loads a recently synced roster
- **THEN** the analysis shows a current roster
- **AND** fetching the same older snapshot again does not reset its age

#### Scenario: Uncertain sync time
- **WHEN** the scheduled roster's sync timestamp is missing, invalid, lacks a time zone or is in the future
- **THEN** the analysis reports unknown freshness

### Requirement: Preserve roster order on refresh

When consecutive web or packaged-app snapshots come from the same feed and season and have comparable roster sync times, Courtview SHALL retain the pair with the later sync time even when the game-log and fixture dates are unchanged.

#### Scenario: Delayed roster followed by recovery
- **WHEN** the active roster was synced at noon and a refresh returns an 08:00 roster from the same day
- **THEN** the active roster and its displayed sync time remain at noon, and the packaged app retains the noon pair for offline use
- **AND** a subsequent 13:00 roster from that feed can replace the noon roster
- **AND** the analysis heading shows the team and freshness of the retained roster after a delayed response and of the newer roster after recovery

#### Scenario: Switch hosted feeds
- **WHEN** the manager chooses another feed directory with compatible game logs and fixtures
- **THEN** the previous directory’s roster timestamp does not block the new feed
