## ADDED Requirements

### Requirement: Visible roster freshness
The shared web and iOS interface SHALL identify the active roster above each analysis. A private roster SHALL be current for the first 24 hours after its recorded sync and stale at or beyond 24 hours. The interface SHALL use the device clock and the roster's own timestamp, including for cached and imported snapshots.

#### Scenario: Example roster
- **WHEN** the manager opens a snapshot without a scheduled league
- **THEN** the analysis identifies the example league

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
