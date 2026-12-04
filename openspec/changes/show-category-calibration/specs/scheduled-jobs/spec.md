## ADDED Requirements

### Requirement: Inspect category forecast calibration

Matchup SHALL show the overall and each available category’s home-win calibration for the displayed backtest. Each probability band SHALL show its graded count, mean issued home-win probability and observed home-win rate.

#### Scenario: Inspect a graded category
- **WHEN** a manager opens a category in Forecast backtesting
- **THEN** its table uses that category’s archived counts and probabilities, including a measured 0% when none of the graded home teams won and a dash for rates in an empty band.

#### Scenario: Read an older or pending report
- **WHEN** a graded feed has only overall bands
- **THEN** the manager can read the overall matchup table without any category tables.
- **WHEN** no archived matchup has settled
- **THEN** the report shows the pending state without calculated rates.
