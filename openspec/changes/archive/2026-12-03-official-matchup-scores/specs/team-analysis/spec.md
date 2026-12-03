## ADDED Requirements

### Requirement: Show the official ESPN matchup scoreboard
A synced league SHALL show the configured team’s opponent, scoring period, league categories and official recorded totals for the current matchup. A forecast SHALL start each trial from those recorded totals. Completed matchups SHALL retain ESPN’s category decisions, including ties, through later roster changes.

#### Scenario: A roster changes during the scoring period
- WHEN a manager replaces or benches a player after scoring has begun
- THEN recorded production including shooting makes and attempts stays with the team that earned it, and the remaining projection uses the eligible lineup.

#### Scenario: Review a final score
- WHEN ESPN settles a matchup for the configured team
- THEN Matchup shows its dates, opponents, recorded category totals and ESPN’s decisions, including tied categories, from the selected team’s perspective.

#### Scenario: Official data is incomplete
- WHEN a required current total or settled category decision is missing
- THEN identify unavailable data without substituting current-roster box scores or inferring a final category winner.

#### Scenario: Select the official pairing in the week picker
- WHEN the manager explores a synced scoring week and selects their ESPN matchup
- THEN default the opponent to the scheduled team and display the official scoreboard for that period. An alternative pairing remains available for a hypothetical projection.
