## ADDED Requirements

### Requirement: Grade overall forecasts against the official matchup winner
For a complete ESPN final, the collector SHALL score the overall forecast and baseline against the reported home win, away win or tie. It SHALL score each category against its reported category result.

#### Scenario: The category count is tied and ESPN names a winner
- **WHEN** a settled matchup has one win for each team across two forecast categories and ESPN reports a home win
- **THEN** the overall grade is a home win and the two category grades retain their individual results.

#### Scenario: ESPN revises only the overall result
- **WHEN** the collector sees the same category results with a corrected official winner or tie
- **THEN** the backtest and replay use the corrected overall grade once and preserve the original forecast and category grades.
