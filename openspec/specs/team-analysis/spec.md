# Team analysis

## Purpose
Compare current fantasy rosters by category and project a head-to-head scoring week using NBA fixtures.

## Requirements

### Requirement: Identify fantasy teams
Fantasy teams and ownership SHALL come from the imported league snapshot. The ribbon SHALL omit roster editing. Unspecified legacy "other" ownership SHALL remain rostered elsewhere until assigned to a named team. A fresh example league SHALL include distinct opponent rosters.

#### Scenario: Open a saved league
- WHEN a manager opens a previously saved league
- THEN their ownership is retained and players with unknown teams are excluded from team comparisons and free agents.

### Requirement: Rank team categories
Each selected category SHALL rank rosters by their average simulated category result against comparable opponents. Wins count one, ties one-half, and losses zero. Shooting percentages use pooled makes and attempts within each trial. Zero-attempt percentages are unavailable. Fewer turnovers win.

#### Scenario: Compare category strengths
- WHEN a manager changes the half-life or category selection
- THEN the team standings reflect those filters, including ties and unavailable shooting percentages.

### Requirement: Rank overall team strength
Power Rankings SHALL simulate 1,000 schedule-neutral weeks between every pair of eligible rosters. Each player with history gets three starts per trial using the matchup simulator’s half-life-weighted box-score model. Rank by average matchup result across eligible opponents, with half credit for ties. Equal scores share a place.

#### Scenario: Score a neutral week
- WHEN the simulator compares two teams
- THEN both start level and the team winning more selected categories wins the matchup. Equal category wins produce a tie. Skip unavailable categories and trials without any comparable categories.

#### Scenario: Rank incomplete rosters
- WHEN a team lacks historical attempts for a selected shooting category or has no eligible opponent
- THEN it receives no overall rank. Measured categories can still be compared separately.

#### Scenario: Compare a proposed swap
- WHEN standings, scheduled reports or trade previews rank the same rosters with the same settings
- THEN all three use the same method. Player draws are reused across opponents and before and after a swap.

#### Scenario: Open Power Rankings
- WHEN the manager opens Power Rankings
- THEN the table shows each team’s overall rank, simulated matchup score and ranks and scores for the selected categories.
- WHEN the manager sorts by a category on a phone
- THEN its rank and score appear directly beside each team without horizontal scrolling. Team names remain visible while the manager scrolls to other categories.

#### Scenario: Change the scoring categories
- WHEN a category or half-life changes
- THEN the ranks reflect the selected categories and the player distributions fitted at the selected half-life.

### Requirement: Project a weekly matchup
Managers SHALL select two distinct fantasy teams and a scoring week. A synced ESPN matchup SHALL use official earned totals and count eligible remaining starts for both rosters. A projection without synced rules SHALL identify its assumptions.

#### Scenario: Open Matchup from the ribbon
- WHEN the current week is selected
- THEN the projector uses the current Eastern-time matchup. The manager can select another scoring week, and personal league opponents are remembered per week.
- WHEN a league snapshot supplies a current forecast
- THEN the manager sees win, loss and tie probabilities from their team's perspective before the category breakdown. Unscored outcomes remain distinct. The league forecast and custom matchup are selectable above the results, including when a forecast is unavailable.
- WHEN the manager changes a synced player's availability
- THEN the headline and category breakdown use the same recalculated starts. Returning to the league forecast preserves the adjustment for that scoring week.
- WHEN the manager selects two teams for a custom lineup projection
- THEN the headline identifies the first selected team's chance of winning.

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

### Requirement: Simulate weekly outcomes
For each included player, the projector SHALL fit statistical distributions from that player's season appearances using the shared calendar-day half-life for means, dispersion and shooting estimates and generate a new box score for every remaining scheduled game in each of 1,000 trials. It SHALL model points, shot mix, shooting volume and accuracy, rebounds, assists, steals, blocks and turnovers. Team totals SHALL combine these draws with recorded production.

#### Scenario: Generate a player-game
- WHEN the simulator draws a scoring line
- THEN points equal twice field goals made plus three-pointers made plus free throws made, threes cannot exceed field goals made, and makes cannot exceed attempts. Other counting stats are sampled separately and are nonnegative integers.

#### Scenario: Fit a short history
- WHEN only one game is available
- THEN the projector uses that player's observed rates with count-model variability. A category with zero observed production can remain zero.

#### Scenario: Score a draw
- WHEN both teams’ totals have been sampled
- THEN the projector computes shooting percentages from team makes and attempts, awards turnovers to the lower total, and scores the selected categories. A percentage with zero attempts on either side is unavailable.

#### Scenario: Inspect the simulated outcomes
- WHEN a matchup has remaining fixtures and usable data
- THEN the manager sees both teams’ win chances, the tie chance, the most frequent scoreline, the frequency and probability of every observed scoreline, and category probabilities. Each trial counts exactly once. Unavailable categories are distinguished from ties, and a trial with no comparable categories has no result. Identical inputs produce reproducible estimates.

#### Scenario: Review a completed week
- WHEN the entire scoring week precedes or ends on the analysis date
- THEN the projector shows recorded category totals and the recorded result.

#### Scenario: Input data is unavailable
- WHEN schedule coverage, assigned rosters or usable rates are missing
- THEN the interface identifies the limitation and avoids presenting an unsupported matchup result.

### Requirement: Adjust weekly availability
The projector SHALL list players without usable history and omit their future production. Managers SHALL be able to sit an individual player for the remainder of a scoring week.

#### Scenario: A player is ruled out midweek
- WHEN the manager sits that player
- THEN their recorded stats remain and their remaining games contribute zero to the forecast.

### Requirement: Evaluate a proposed trade across the league
For both sides of each qualifying swap, Courtview SHALL recompute category power rankings and compare the manager’s matchup win probability against each opponent before and after the exchange. Each comparison SHALL use 1,000 paired draws with the same game dates and the same player distributions. It SHALL show the forecast period, league scoring categories, current opponent when known and any unavailable estimate.

#### Scenario: Inspect a simulated trade
- WHEN the manager opens a trade in Compare Players
- THEN each opponent has a before and after win probability, including the trading partner with its changed roster. Both teams start level for the prospective comparison.

#### Scenario: Inspect the category shifts for a roster move
- WHEN a manager opens a free-agent replacement or trade in Compare Players
- THEN each selected category shows the manager’s league rank and simulated category score before and after, including declines, ties and unavailable results. The category score uses the Power Rankings model. If there is no comparable opponent, show the roster-fit changes.

#### Scenario: Simulate an add/drop
- WHEN a free agent replaces a roster player
- THEN the same scheduled trials, lineup rules, league scoring and opponent baselines used for trades evaluate the new lineup. All opponents retain their original rosters. Missing schedule or free-agent eligibility data leaves matchup probabilities unavailable and the roster-fit ordering available.

### Requirement: Compare a replacement on the manager’s actual schedule
Compare Players SHALL show the manager’s chance of winning the current ESPN matchup before and after a replacement, with the change in percentage points. The before probability SHALL match the current Matchup forecast at the selected half-life. Both rosters retain their official scored totals and starts locked before the move can take effect. A trade changes both teams from the effective date.

#### Scenario: Compare a move using the synced lineup
- WHEN Compare Players uses a synced current matchup with supported league rules
- THEN its unchanged roster replays the same modeled starts as Matchup at the selected half-life. After the effective date, a replacement competes for eligible starts using the same lineup priorities. Earned totals, earlier starts, already locked players on the current day and a locked weekly lineup are preserved.

#### Scenario: Compare a move late in the week
- WHEN the first actionable date is after the current matchup ends
- THEN both current win probabilities are identical, and the replacement still applies to future matchups.

#### Scenario: Compare category outcomes across scheduled matchups
- WHEN the manager compares a pair in either order
- THEN each league scoring category shows its before and after win chances and the chance of a strictly better result across the current and remaining scheduled matchups with known opponents. Sample each matchup equally, including repeated opponents on their own dates, with 1,000 paired trials and shared player-game draws. A loss becoming a tie or win and a tie becoming a win count as improvements. Unchanged results count zero. Omit unscored pairs for that category and identify missing coverage.

#### Scenario: Missing forecast inputs
- WHEN a league snapshot lacks the schedule, an official current score, eligible lineups or complete fixtures for a period
- THEN identify unavailable projections and show the coverage for any remaining usable matchups. Older snapshots retain the existing roster comparison.
