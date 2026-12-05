## ADDED Requirements

### Requirement: Preserve roster order on refresh

When consecutive web or packaged-app snapshots come from the same feed and season and have comparable roster sync times, Courtview SHALL retain the pair with the later sync time even when the game-log and fixture dates are unchanged.

#### Scenario: Delayed roster followed by recovery
- **WHEN** the active roster was synced at noon and a refresh returns an 08:00 roster from the same day
- **THEN** the active roster and its displayed sync time remain at noon, and the packaged app retains the noon pair for offline use
- **AND** a subsequent 13:00 roster from that feed can replace the noon roster

#### Scenario: Switch hosted feeds
- **WHEN** the manager chooses another feed directory with compatible game logs and fixtures
- **THEN** the previous directory’s roster timestamp does not block the new feed
