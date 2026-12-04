## Why

A manager sees a warning when a model repeatedly overestimates home wins. The same errors for away favorites pass unnoticed in the backtest. Issue #20 tracks this part of #7.

## What Changes

- Grade away-win forecasts against settled away wins under the same rule as home wins.
- Show the affected side, outcome, band and sample count for the selected half-life.

## Capabilities

### Modified Capabilities

- `scheduled-jobs` evaluates forecast overconfidence for either side.

## Impact

The collector, offline replay and shared Matchup view use the existing forecast archive.
