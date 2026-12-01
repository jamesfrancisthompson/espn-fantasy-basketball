# Team analysis

## Purpose
Compare current fantasy rosters by category and project a head-to-head scoring week using NBA fixtures.

## Requirements

### Requirement: Identify fantasy teams
Managers SHALL create and rename fantasy teams and assign players in the roster editor or ownership import. Unspecified legacy "other" ownership SHALL remain rostered elsewhere until assigned to a named team. A fresh example league SHALL include distinct opponent rosters.

#### Scenario: Open a saved league
- WHEN a manager opens a previously saved league
- THEN their ownership is retained and players with unknown teams are excluded from team comparisons and free agents.

### Requirement: Rank team categories
Each selected category SHALL show each named team's total production and its competition rank across the selected window using current roster members' game logs. Shooting percentages SHALL use summed makes and attempts, fewer turnovers SHALL rank higher, and teams without measured production SHALL be unranked.

#### Scenario: Compare category strengths
- WHEN a manager changes the lookback or category selection
- THEN the team standings reflect those filters, including ties and unavailable shooting percentages.

### Requirement: Project a weekly matchup
Managers SHALL select two distinct fantasy teams and a Monday–Sunday week. The projector SHALL add recorded production within the week through the analysis date to remaining scheduled player-games multiplied by each player's recent per-game rates. It SHALL calculate team shooting from combined makes and attempts and show category leaders, ties, missing inputs and the overall score.

#### Scenario: Forecast an in-progress week
- WHEN the analysis date falls inside the chosen week
- THEN completed days contribute actual stats once and later scheduled dates contribute projected stats under the assumption that current roster members play all scheduled games.

#### Scenario: Input data is unavailable
- WHEN schedule coverage, assigned rosters or usable rates are missing
- THEN the interface identifies the limitation and avoids presenting an unsupported matchup result.

### Requirement: Adjust weekly availability
The projector SHALL list players with no recent games and omit their future production. Managers SHALL be able to sit an individual player for the remainder of a scoring week.

#### Scenario: A player is ruled out midweek
- WHEN the manager sits that player
- THEN their recorded stats remain and their remaining games contribute zero to the forecast.
