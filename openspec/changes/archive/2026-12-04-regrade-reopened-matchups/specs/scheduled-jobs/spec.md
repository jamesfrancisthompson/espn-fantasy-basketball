## ADDED Requirements

### Requirement: Reconcile withdrawn matchup grades
The scheduled job SHALL remove a withdrawn ESPN grade from Matchup backtesting and both Power Rankings comparison samples without changing the issued forecasts or their replay inputs.

#### Scenario: ESPN reopens and then finalizes a matchup
- **WHEN** a later observation after the scoring period explicitly reports the same matchup and both teams as UNDECIDED
- **THEN** its forecast is pending and contributes no grades, Brier scores or calibration samples. Repeating that observation keeps it pending. A subsequent complete final grades the original forecast exactly once.

#### Scenario: The observation is inconclusive
- **WHEN** the matchup is absent, its teams differ, its winner status is unrecognized, or a final omits a required category result
- **THEN** the previously verified grade is retained.
