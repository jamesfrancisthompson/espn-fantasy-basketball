# NBA box scores

Generate season snapshots locally from ESPN box scores and schedules published by SportsDataverse. The collector writes its database to `storage/` and the iOS snapshots to `dist/data/`. Both directories are ignored by Git. [Box scores](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/espn_nba_player_boxscores) · [Schedules](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/espn_nba_schedules)

## Refresh the snapshot

From the project directory, run the following with Node.js 20 or newer. Use the season’s ending year as the argument.

```sh
node scripts/refresh-data.mjs 2027
```

The command checks dates, duplicate appearances, category values, shooting totals and two-team coverage before replacing `dist/data/season.json`. Refresh the JSON pair for the iOS data feed. If the schedule and box-score releases are temporarily out of sync, retry after the next upstream update.

## Data format

Both collectors fetch the season’s public ESPN Fantasy player pool and apply available fantasy box-score corrections to matching completed appearances before publishing. Projected player ranks require five season appearances through the latest snapshot, using the listed fantasy pool. Imports without fantasy pool metadata use their supplied players.

Players use stable ESPN IDs and the team and position from their most recent appearance. Season totals exclude postseason, All-Star and NBA Cup championship games. Player records omit DNPs and blank-minute entries with no recorded statistics. Each game stores counts in the following order, preserving makes and attempts for calculating percentages from half-life-weighted makes and attempts.

```text
date, points, rebounds, assists, steals, blocks, threes made,
field goals made, field goals attempted, free throws made, free throws attempted, turnovers
```

## Direct daily collection

`scripts/sync-espn.mjs` uses ESPN's public NBA scoreboard for each game day and the game summary for each completed regular-season event. Team scoring totals are checked before committing a date. Postponed games are picked up on their rescheduled day. A failed run exits nonzero and the next run revisits the last committed dates. These public endpoints can change. [Scoreboard](https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261130) · [Game summary](https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=401910061)

The season archive command above supports bulk historical imports. A new SQLite database seeds from a matching app snapshot. An existing database remains authoritative for later daily exports. To reconstruct a season after older corrections, run the bulk import, then point the collector at a new database with `--database`. Daily collection requires Node.js 24 or newer.

## Images

Featured headshots come from NBA's official CDN. The image rights belong to their respective owners. Confirm your intended use is covered before public distribution. [NBA headshot source](https://cdn.nba.com/headshots/nba/latest/1040x760/1628973.png)

## Matchup schedule

The December 1, 2026 release lists 1,226 regular-season fixtures with both opponents assigned, from October 20, 2026 through April 11, 2027. Each fixture uses ESPN’s NBA game date, visiting team and home team. Coverage extends to the Monday and Sunday of the opening and closing weeks. The week beginning December 7 has unresolved NBA Cup opponents. Its start date appears in `incompleteWeeks` until the schedule source assigns the remaining fixtures. [SportsDataverse ESPN NBA schedules](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/espn_nba_schedules)

Run `node scripts/refresh-schedule.mjs 2027` to replace `dist/data/schedule.json`, or supply an output file as the second argument. The refresh verifies the release size and SHA-256 digest, includes played and scheduled regular-season games, and skips cancellations, postponements, exhibition games and the NBA Cup championship. `asOf` records the upstream release date.
