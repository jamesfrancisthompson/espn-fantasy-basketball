# Scheduled league analysis

## Purpose
Keep Courtview's league data, paired proposals and forecast evaluation current on a timer.

## Requirements

### Requirement: Run unattended
A host scheduler SHALL run public NBA collection and private league analysis daily using ordinary scripts. Credentials SHALL stay on the host. Missing league settings SHALL leave public updates working. Failed private runs SHALL preserve the last complete private iOS feed.

#### Scenario: Complete a configured run
- WHEN the scheduled job has league access
- THEN it reads team ownership, player availability, matchup scores and settings, generates paired proposals for the manager and publishes the private season and schedule JSON files for iOS with the observation time. No proposals are submitted to ESPN.

#### Scenario: Preserve the last complete roster
- WHEN authentication fails, a team is missing, or ESPN returns missing, conflicting or duplicate roster identities
- THEN the collector reports the failure and retains the previous private feed, its sync time and its SQLite ownership history.

#### Scenario: Retry after ownership changes
- WHEN a complete sync observes an add, drop or trade
- THEN the private feed and its SQLite observation identify the new owners by ESPN ID. A retry at the same observation time updates one roster snapshot and a delayed older run cannot replace a newer one.

### Requirement: Record and evaluate forecasts
The job SHALL archive the inputs of forecasts made before a matchup ends and replay them against finalized ESPN category results. It SHALL report sample counts, Brier scores, a recent-average baseline and calibration by probability band. Duplicate runs SHALL count each matchup once.

#### Scenario: First run
- WHEN there are no eligible historical forecast snapshots
- THEN the report identifies that it is waiting for completed matchups and accumulates observations for future evaluations.

#### Scenario: Read the private feed
- WHEN the app loads a private scheduled season snapshot
- THEN it displays paired proposals in Moves, probabilities and backtest results in Matchup, and the synced teams in category standings.

### Requirement: Compare power-ranking start assumptions prospectively
Before the next scoring period, the job SHALL freeze paired category forecasts for the scheduled league matchups. Both models SHALL use the same rosters, dated game logs, half-life, scoring rules and simulation engine. The control assigns three starts per player with history. The challenger assigns daily eligible starters using the published fixtures and availability at issue.

#### Scenario: Issue before the week starts
- WHEN the next period has league pairings and usable fixtures
- THEN archive both probabilities, issue time and replay inputs together for every matchup. Skip a period without full team coverage. Never fill missing predictions using later results.

#### Scenario: Fixtures are unresolved
- WHEN the next week includes unassigned NBA opponents
- THEN freeze a separately labeled confirmed-games-only comparison. If the schedule becomes complete before the period starts, freeze one complete-schedule comparison. Keep the two samples separate.

#### Scenario: Grade the two models
- WHEN ESPN finalizes a predicted matchup after its scoring period
- THEN score the issued win, loss and tie probabilities against the same official category results. Show paired multiclass Brier scores overall and by category, sample counts and pending matchups on Power Rankings. Reruns and stat corrections update the same observations. The experiment does not change the published ranking.

### Requirement: Private iPhone browser access
Courtview SHALL serve the existing mobile interface and the latest completed private league snapshot through Tailscale Serve on the Mac. Only requests authenticated as the configured Tailscale user SHALL receive the app or its data. The browser SHALL show the published matchup outcomes, category odds, scoreline frequencies, and ranked paired moves.

#### Scenario: Open from Safari
- WHEN the manager opens the private URL while connected to their tailnet
- THEN the interface opens with both snapshots from the same successful run and the league sync time. Reopening the page loads the current run.

#### Scenario: Unauthenticated request
- WHEN a request has no matching Tailscale user identity
- THEN the service denies access without returning league data.

#### Scenario: Filter for blocks after the current lineup locks
- WHEN ESPN has advanced the transaction scoring period and the manager selects Blocks
- THEN Moves uses the roster and free-agent availability for that transaction period, screens for positive roster fit in blocks and orders eligible upgrades by average league matchup win-probability gain when available. A player still locked in the transaction period remains ineligible. The matchup forecast continues to use the current scoring period.

#### Scenario: Publish free-agent alternatives
- WHEN the scheduled run produces default 30-day half-life proposals
- THEN it uses the same trade-style roster-fit and matchup evaluation, category shifts, drop protections and five-upgrades-per-roster-player limit as the interactive filters.

#### Scenario: Change the half-life for a live matchup
- WHEN the manager adjusts Half-life for a published matchup
- THEN the remaining-game forecast uses that half-life and ESPN’s recorded scores stay fixed. The scheduled job archives its issued 30-day forecast with sufficient inputs to replay it.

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
