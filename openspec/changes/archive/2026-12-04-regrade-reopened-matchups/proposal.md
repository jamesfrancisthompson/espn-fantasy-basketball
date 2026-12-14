## Why

Matchup and Power Rankings keep scoring an archived forecast after ESPN explicitly reopens its matchup. A withdrawn grade distorts the sample count, Brier scores and calibration.

## What Changes

Return the issued forecast to pending when ESPN reports the same matchup as undecided. Regrade it on the next complete final.

## Capabilities

### New Capabilities

### Modified Capabilities

- `scheduled-jobs` reconciles archived grades with explicit ESPN settlement changes.

## Impact

Affects the two scheduled backtests and their SQLite result fields. The existing archive format supports pending results.
