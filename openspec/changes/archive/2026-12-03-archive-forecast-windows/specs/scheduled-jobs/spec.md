## ADDED Requirements

### Requirement: Grade each issued half-life separately

The collector SHALL freeze the manager’s published half-life forecasts, simulation inputs and recent-average baselines at the cutoff of the first archived forecast for the matchup. The replay command and Matchup report SHALL evaluate each window against the official results with its own sample counts, Brier scores, probability bands and overconfidence flags.

#### Scenario: Retry after a roster or score changes
- **WHEN** another observation arrives for a previously archived matchup
- **THEN** the issued windows and baselines stay frozen, each window counts the matchup once, and an official correction updates its score against the same prediction.

#### Scenario: Select a half-life
- **WHEN** the manager selects a half-life in Matchup
- **THEN** the backtest identifies that window and its matchup population and shows only its own results or pending state.

#### Scenario: Open a legacy archive or feed
- **WHEN** a saved archive or feed contains only the original 30-day history
- **THEN** that history remains available for the 30-day selection and other windows report no archived sample. Later runs do not add new variants to an older forecast.
