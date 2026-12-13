# Player analysis

## Purpose

Help a head-to-head fantasy basketball manager compare trades and identify free-agent upgrades.

## Requirements

### Requirement: Switch between roster move suggestions
The app SHALL open to a Roster moves screen with a Free Agents / Trades selector. Both modes SHALL use the same replacement layout, analysis settings and player comparison action.

#### Scenario: Adjust rankings from the tool ribbon
- WHEN a manager opens the moves screen
- THEN the visible header identifies the tool and league, provides access to Data Manager, and offers independent Half-life and Rank by dropdowns. Half-life and nonempty category selections update the recommendations and persist across modes.

#### Scenario: Choose a half-life on a phone
- WHEN the manager chooses a half-life from the ribbon
- THEN the active analysis and displayed half-life update in place. The picker closes after one selection and opens again only when the manager activates it.

#### Scenario: Switch modes and return from a comparison
- WHEN a manager switches to Trades, inspects a pair, and returns to Moves
- THEN the Trades mode is selected with the same half-life and categories. Returning from a proposal through its back control, Moves or browser Back reveals and focuses that pair if still available, including pairs past the first batch. Existing links to either mode and browser history SHALL select the corresponding mode.

#### Scenario: Navigate directly to an analysis tool
- WHEN a manager uses the main navigation
- THEN the five destinations remain in order, with the current destination marked and its full title shown above the analysis. Phones provide a persistent bottom bar with short text labels. Wider screens use a top navigation bar. Content and keyboard focus remain reachable above the phone bar. The game-log date opens Data Manager.

### Requirement: Rank players with a shared half-life
Every analysis tool SHALL share one persisted Half-life setting, defaulting to 30 calendar days. The choices are 7, 15, 30, 45, 60 and 90 days. Player averages SHALL use every recorded appearance this season, weighted by 2 raised to the negative age in days divided by the half-life. Counting averages divide weighted totals by the sum of game weights. Shooting percentages divide weighted makes by weighted attempts.

#### Scenario: Follow a ranked player
- WHEN a manager changes Half-life and follows a player into Compare Players
- THEN the ranking, proposal and comparison use the same weighted per-game categories and rating. A player with five season appearances stays eligible through an absence.

#### Scenario: Browse rankings on a phone
- WHEN a manager scans Player Rankings at a viewport width of 320 pixels or wider
- THEN rank, player name, NBA team, position, injury designation when applicable, ownership, season games, projected rating and estimated availability are visible without horizontal scrolling. The player name opens Compare Players. Wider layouts align the metrics in columns.

#### Scenario: Narrow and review the ranked list
- WHEN a manager searches by player name or NBA team and selects all players, their roster, free agents or opponents
- THEN the matching players keep their overall ranks. The list shows its result range, starts on the first page after a filter change, and offers a way to clear the list filters from an empty result.
- WHEN a manager opens a player and returns via the comparison’s back control, Player Rankings or browser Back
- THEN the list retains its search, ownership filter and page, and returns focus to the reviewed player when still present. An updated player pool limits the page to the available results.

#### Scenario: A manager punts turnovers
- WHEN the manager deselects TO
- THEN both player ranks and active category comparisons update across all analysis views.

### Requirement: Account for expected playing availability
Player Rankings, roster-fit gains for both sides of a move, nine-category trade values and rank-based drop protection SHALL use expected production per team game. The comparison table SHALL still show production per appearance. The ranker SHALL scale counting contributions and shooting volume by the share of known current-club fixtures played, weighted with the selected half-life through the analysis date.

#### Scenario: Estimate opportunities from fixture history
- WHEN a player has appearances matching the current club calendar
- THEN count fixtures starting with the first matching appearance after any appearance outside that calendar. Without matching history, assume full participation.

#### Scenario: Equally productive players miss different numbers of games
- WHEN two players post the same points per appearance and one misses more recent club fixtures
- THEN the more available player earns a higher points rating and roster-fit value. The rankings show the estimated availability, and move simulations sample whether each scheduled starter plays using that estimate.

#### Scenario: A player is ruled out or returns
- WHEN a refresh reports OUT, INJURY_RESERVE or SUSPENSION
- THEN the player keeps their game history and contributes no expected production. The app lists them after players who can play, displays their status and excludes them from incoming suggestions. This also applies when turnovers are the only selected category. A later healthy report restores their history-based estimate.

### Requirement: Normalize category contributions
The app SHALL display counting stats per appearance and shooting percentages from summed makes and attempts. Player Rankings SHALL sum standardized category contributions from availability-adjusted production through the end date, using the selected half-life. Use sample standard deviations, reverse turnovers, and measure shooting impact against an eight-average-player baseline. Categories with no dispersion contribute zero.

#### Scenario: Shooting volume differs
- WHEN two players shoot equally far above the pool percentage
- THEN the player with more weighted attempts per game earns a higher shooting contribution.

#### Scenario: Use the fantasy player pool
- WHEN a season snapshot includes ESPN fantasy player IDs
- THEN the ranker uses only listed players with qualifying season history. Other NBA logs remain available to team analysis. Older imports use their recorded players as the comparison pool.

#### Scenario: Compare with ESPN
- WHEN the manager selects the ESPN eight-category preset and a half-life
- THEN the ranker uses PTS, REB, AST, STL, BLK, 3PM, FG% and FT% with equal weight. Existing saved custom categories remain available.

### Requirement: Compare players and evaluate replacements
The app SHALL evaluate each eligible add/drop with the same selected-category roster-fit calculation as a trade, counting gains below league average double. Only the manager’s roster changes. Positive-fit candidates SHALL be ranked by positive average simulated matchup win-probability gain when available, then by fit gain. After ranking, retain up to five per outgoing player. A free agent can qualify for multiple outgoing players. Each proposal is an independent alternative.

#### Scenario: A brief absence or a category specialist
- WHEN recent games are sparse or a manager targets a single category
- THEN free-agent forecasts use every season appearance through the end date, with the selected half-life. A positive roster-fit gain qualifies for simulation. Missed games contribute no zeroes. Each player needs five season appearances. Players ranked in the first two rounds by half-life-weighted nine-category value or rostered in at least 95% of ESPN leagues when available are protected from drops.

#### Scenario: Choose the forecast model
- WHEN comparing free-agent forecast methods
- THEN evaluate forward one-week per-appearance production using weekly historical cutoffs, tune on earlier seasons, and report the later holdout separately. Player Rankings and Free Agents use the resulting per-appearance forecast as the input to the availability-adjusted rating.

#### Scenario: Multiple roster players have upgrades
- WHEN the same free agent can improve two eligible roster spots
- THEN both independent swaps can appear. An ineligible or tied free agent consumes none of a player’s five places. The cap applies across the entire list, including subsequent batches.

#### Scenario: Scan a long list
- WHEN many upgrades or balanced trades qualify
- THEN the manager sees compact rows with both player names, an initial batch of 20, and can reveal further matches. Activating a row in either mode opens Compare Players for that proposal. The existing weighted per-game table appears first, followed by roster impact and selected-category changes. The same trade fairness rules apply to every batch.

#### Scenario: Insufficient data or no upgrade
- WHEN a player has fewer than five season appearances
- THEN the player is excluded, and if no move qualifies the app explains why.

#### Scenario: A manager evaluates a replacement
- WHEN a manager activates a proposal row by touch or keyboard
- THEN the detailed matchup uses the named roster player, free agent and existing filters, showing two values per category. The better comparable value SHALL have a subtle highlight, with lower values favored for turnovers. Ties and unavailable comparisons SHALL have no highlight. The table’s column headers SHALL contain the tappable player names with rank and rating on a single short line underneath. All nine categories and both player selectors SHALL fit in a standard portrait iPhone viewport without scrolling at default text size.

#### Scenario: Preview a personally selected replacement
- WHEN exactly one selected player belongs to the manager, in either column
- THEN Compare Players SHALL preview replacing that player with the other, including neutral or harmful moves, protected players and pairs outside the suggested list. A known opponent exchanges players in the simulation. A free-agent or unassigned-player preview changes only the manager’s roster. The pane identifies the players, ownership and any known transaction restriction.
- WHEN either selection, the league snapshot or an analysis filter changes
- THEN the pane SHALL reflect the current pair and settings, keep the original rosters intact, identify missing game history, and offer selection guidance when both or neither player belongs to the manager.

#### Scenario: Understand a free-agent suggestion
- WHEN the manager opens the free-agent methodology
- THEN it explains the selected half-life, equal weighting of selected category ratings, transaction eligibility, choice of outgoing player and ordering by matchup win-probability gain with roster fit as fallback. Compare Players displays the weighted category averages behind that rating.

#### Scenario: Read the app on a phone
- WHEN a manager opens the app
- THEN player identities are presented as text without portraits, the proposed moves are visible without choosing a drop, and half-life and category settings are available on demand.

#### Scenario: Scan and inspect a proposal
- WHEN a manager scans the list
- THEN column labels and type emphasis distinguish the incoming player from the outgoing player. Compare Players includes a concise benefit for each affected team. Changing the pair clears the previous proposal’s impact, and changing analysis settings refreshes the proposal details.

### Requirement: Suggest mutually beneficial trades
The app SHALL suggest one-for-one trades with a named opponent only when the manager gains selected-category fit and the partner gains fit in its league scoring categories and the players differ by at most 0.25 in half-life-weighted average nine-category z-score. When league simulations are available, offers SHALL improve the manager’s average win probability and be sorted by the manager’s average matchup win probability gain before batching. 

#### Scenario: Prioritize a team weakness
- WHEN evaluating either roster’s category fit
- THEN below-average production receives double weight. Fit gain breaks simulated ties and orders offers without comparable projections.

#### Scenario: Review a trade
- WHEN a manager opens Trades
- THEN each proposal names the outgoing and incoming players and explains how each team benefits, with access to the full player comparison.

#### Scenario: No balanced offer
- WHEN no named opponent offers a close-value pair that helps both teams
- THEN the app explains the absence of a qualifying trade.

### Requirement: Use a personal league
The app SHALL distinguish the manager's roster, other teams' players and free agents. It SHALL label starter assignments as examples and automatically import read-only ownership from the scheduled ESPN snapshot. Data views SHALL identify the stats source, season and snapshot date. The manager SHALL be able to replace dated game logs. Valid assignments and preferences persist in the browser.

#### Scenario: Another team claims a player
- WHEN the next ESPN sync reports the player as rostered elsewhere
- THEN the player no longer appears among free-agent candidates.

### Requirement: Collect daily box scores on demand
An optional Node collector SHALL fetch completed NBA regular-season box scores directly from public ESPN feeds, persist game IDs and player appearances in local SQLite, and export the same snapshot consumed by the iOS app. Repeated runs SHALL safely refresh existing games, resume across failures and fill missed days. An opt-in daily schedule SHALL be documented without assuming a browser session or private league access.

#### Scenario: A scheduled run was missed
- WHEN the collector next runs with the same database
- THEN it checks the missing dates before advancing its cursor and exports the updated season for the iOS app.

### Requirement: Keep generated data outside version control
The repository SHALL ignore the runtime database, its backup files, and generated app snapshots. Fresh checkouts SHALL document how to generate snapshots locally before building the app.

#### Scenario: Refresh and back up the database
- WHEN a manager runs a sync and makes a backup under storage
- THEN the generated snapshots and backup remain local and do not appear in ordinary Git staging.
