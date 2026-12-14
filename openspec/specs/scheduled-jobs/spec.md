# Scheduled league analysis

## Purpose
Keep Courtview's league data, paired proposals and forecast evaluation current on a timer.

## Requirements

### Requirement: Run unattended
A host scheduler SHALL run public NBA collection and private league analysis daily using ordinary scripts. Credentials SHALL stay on the host. Missing league settings SHALL leave public updates working. Failed private runs SHALL preserve the last complete private iOS feed.

#### Scenario: Complete a configured run
- WHEN the scheduled job has league access
- THEN it reads team ownership, player availability, matchup scores and settings, generates paired proposals for the manager and publishes the private season and schedule JSON files for iOS with the observation time. No proposals are submitted to ESPN.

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

### Requirement: Deploy web features from main
While the Mac is online and the user is logged in, the private web host SHALL check the project's main branch at login and every five minutes. It SHALL test each new revision and its private web routes before activation, retain the working release on failure, and keep league data and access settings outside releases.

#### Scenario: A web change reaches main
- WHEN a new main revision passes its tests and web checks
- THEN the Mac serves that revision at the existing private address, and a release-aware open page reloads on its next foreground or five-minute check.

#### Scenario: An update fails
- WHEN fetching, testing, or starting a release fails
- THEN the previous working release remains available or is restored and the scheduler retries. An unchanged healthy release requires no restart.

#### Scenario: Migrate an existing web service
- WHEN installation replaces a loaded LaunchAgent definition
- THEN it waits for the old service to unload and registers its replacement before reporting success.

### Requirement: Reconcile withdrawn matchup grades
The scheduled job SHALL remove a withdrawn ESPN grade from Matchup backtesting and both Power Rankings comparison samples without changing the issued forecasts or their replay inputs.

#### Scenario: ESPN reopens and then finalizes a matchup
- **WHEN** a later observation after the scoring period explicitly reports the same matchup and both teams as UNDECIDED
- **THEN** its forecast is pending and contributes no grades, Brier scores or calibration samples. Repeating that observation keeps it pending. A subsequent complete final grades the original forecast exactly once.

#### Scenario: The observation is inconclusive
- **WHEN** the matchup is absent, its teams differ, its winner status is unrecognized, or a final omits a required category result
- **THEN** the previously verified grade is retained.

### Requirement: Grade overall forecasts against the official matchup winner
For a complete ESPN final, the collector SHALL score the overall forecast and baseline against the reported home win, away win or tie. It SHALL score each category against its reported category result.

#### Scenario: The category count is tied and ESPN names a winner
- **WHEN** a settled matchup has one win for each team across two forecast categories and ESPN reports a home win
- **THEN** the overall grade is a home win and the two category grades retain their individual results.

#### Scenario: ESPN revises only the overall result
- **WHEN** the collector sees the same category results with a corrected official winner or tie
- **THEN** the backtest and replay use the corrected overall grade once and preserve the original forecast and category grades.
