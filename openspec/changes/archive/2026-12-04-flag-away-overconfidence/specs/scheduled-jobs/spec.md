## ADDED Requirements

### Requirement: Detect overconfidence for either side

For the overall matchup and each category in the selected half-life, the backtest SHALL independently compare each side's issued win probabilities with that side's settled wins. It SHALL flag bands starting at 60% or higher when at least 20 outcomes have settled and the mean forecast exceeds the upper end of the observed win rate's 95% Wilson interval. Each warning SHALL identify the side, outcome, band and graded count.

#### Scenario: Away favorites tie repeatedly

- **WHEN** twenty settled forecasts in a window give the away side an 80% chance of winning Points and every result is a tie
- **THEN** Matchup shows the away-win warning for Points in the 80–100% band with twenty graded outcomes. Ties count as graded outcomes with zero away wins.

#### Scenario: Limited or well-calibrated evidence

- **WHEN** a different window has fewer than twenty settled forecasts in the band or its observed results support the issued probability
- **THEN** its report omits that warning.

#### Scenario: Every certain favorite wins

- **WHEN** all twenty forecasts in a band give the same side a 100% win probability and every one wins
- **THEN** the backtest shows no overconfidence warning for that side.

#### Scenario: Read an older report

- **WHEN** a feed includes only the original home-win warnings
- **THEN** Matchup identifies those warnings as home wins.
