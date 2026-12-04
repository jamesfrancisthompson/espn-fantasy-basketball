## MODIFIED Requirements

### Requirement: Project a weekly matchup
Managers SHALL select two distinct fantasy teams and a scoring week. A synced ESPN matchup SHALL use official earned totals and count eligible remaining starts for both rosters. A projection without synced rules SHALL identify its assumptions.

#### Scenario: Open Matchup from the ribbon
- WHEN the current week is selected
- THEN the projector uses the current Eastern-time matchup. Personal league opponents are selected and remembered per week.

#### Scenario: Forecast an in-progress week
- WHEN a synced roster has more scheduled players than available active slots
- THEN locked starters retain their slots and locked bench players stay on the bench that day. Fit other available players into eligible daily slots. Show each player's counted dates for both teams.

#### Scenario: Rank eligible players for a contested slot
- WHEN two unlocked players qualify for the same remaining start
- THEN the collector and Matchup view use the selected categories and the same fixture-based availability estimate through the analysis date to prioritize them. Locked assignments and earned totals still apply.

#### Scenario: Sit an uncertain player
- WHEN a manager sits a player for the week
- THEN recompute eligible future starts and keep the official earned totals. Ruled-out players and injured-reserve slots contribute no projected games.

#### Scenario: Reach the matchup games limit
- WHEN a team begins a day below its ESPN matchup games-played limit
- THEN all eligible starts on that day count. Later days at or above the limit contribute no starts. If required limit data is unavailable, identify the missing inputs.

#### Scenario: Explore an upcoming scoring week
- WHEN two synced rosters are selected for a future seven-day projection
- THEN apply the snapshot’s eligibility, injuries and slot rules to that week’s fixtures. Start the hypothetical matchup with zero earned stats and a fresh games limit. Daily locks from the current week expire.
