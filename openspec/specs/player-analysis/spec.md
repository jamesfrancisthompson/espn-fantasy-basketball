# Player analysis

## Purpose

Help a head-to-head fantasy basketball manager compare trades and identify free-agent upgrades.

## Requirements

### Requirement: Rank players for the selected categories and dates
The app SHALL rank players with games in the inclusive lookback ending on the chosen date. It SHALL support any nonempty subset of FG%, FT%, 3PM, PTS, REB, AST, STL, BLK and TO, preset windows including 7, 14 and 21 days, and a custom number of days. It SHALL calculate ranks from the selected categories.

#### Scenario: A manager punts turnovers
- WHEN the manager deselects TO
- THEN both player ranks and active category comparisons update across all analysis views.

### Requirement: Normalize category contributions
The app SHALL display counting stats per game and shooting percentages from summed makes and attempts. Rankings SHALL average population z-scores across selected categories, reverse turnovers, and weight shooting by attempts. Zero-variance categories contribute zero.

#### Scenario: Shooting volume differs
- WHEN two players shoot equally far above the pool percentage
- THEN the player with more attempts per game earns a higher shooting contribution.

### Requirement: Compare players and evaluate replacements
The app SHALL show two distinct selectable players, each player's rank and games played, and the leader or tie for every selected category. Free-agent analysis SHALL rank available players against a selected roster player, showing the change in value and offering a detailed comparison. Players without games SHALL be excluded from rankings and shown as unavailable in a retained matchup.

#### Scenario: A manager evaluates a replacement
- WHEN a manager opens a candidate from free-agent analysis
- THEN the detailed matchup uses the selected roster player, candidate and existing filters.

### Requirement: Use a personal league
The app SHALL distinguish the manager's roster, other teams' players and free agents. It SHALL label starter assignments as examples and allow local editing or importing ownership for the league. Data views SHALL identify the stats source, season and snapshot date. The manager SHALL be able to replace dated game logs. Valid assignments and preferences persist in the browser.

#### Scenario: Another team claims a player
- WHEN the manager changes the player's status to rostered elsewhere
- THEN the player no longer appears among free-agent candidates.

### Requirement: Support optional static publication
The app SHALL run from a static HTTP host, work on mobile and desktop, and include local launch and publication instructions.

#### Scenario: Publish the static site
- WHEN the dist folder is served on a static host
- THEN the comparison, rankings and roster views run using the bundled snapshot.

### Requirement: Collect daily box scores on demand
An optional Node collector SHALL fetch completed NBA regular-season box scores directly from public ESPN feeds, persist game IDs and player appearances in local SQLite, and export the same snapshot consumed by the static site. Repeated runs SHALL safely refresh existing games, resume across failures and fill missed days. An opt-in daily schedule SHALL be documented without assuming a browser session or private league access.

#### Scenario: A scheduled run was missed
- WHEN the collector next runs with the same database
- THEN it checks the missing dates before advancing its cursor and exports the updated season for the website.

### Requirement: Keep generated data outside version control
The repository SHALL ignore the runtime database, its backup files, and generated dashboard snapshots. Fresh checkouts SHALL document how to generate snapshots locally before serving the site.

#### Scenario: Refresh and back up the database
- WHEN a manager runs a sync and makes a backup under storage
- THEN the generated snapshots and backup remain local and do not appear in ordinary Git staging.
