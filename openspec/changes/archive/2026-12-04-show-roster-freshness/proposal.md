## Why

A manager opening a saved Courtview roster has to compare its sync timestamp against the clock before acting on a recommendation. [Issue #6](https://github.com/jamesfrancisthompson/espn-fantasy-basketball/issues/6) asks for a visible distinction between example, current and stale data.

## What Changes

Show the status of the active roster on each analysis screen. Use the collector's daily interval to identify a missed update. Keep the team, last sync time and game-log cutoff available.

## Capabilities

### Modified Capabilities

- `ios-app` — show roster freshness in the shared web and packaged interface.

## Impact

Changes the shared JavaScript interface and its tests.
