## Why

A manager can see whether overall matchup forecasts were well calibrated. The feed also contains category-level results, but the app gives the manager no way to inspect those bands when deciding how much weight to give a category forecast.

## What Changes

- Show each published category’s home-win calibration in Matchup → Forecast backtesting alongside the overall matchup table.
- Keep the existing pending state and support older snapshots that contain only overall bands.

## Capabilities

### Modified Capabilities

- `scheduled-jobs` displays the calibration already published in a graded league report.

## Impact

The web and packaged iPhone interfaces share the report view. Issue #17 tracks this part of #7.
