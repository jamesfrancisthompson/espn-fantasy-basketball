# Courtview

A head-to-head fantasy basketball dashboard for trade comparisons, free-agent upgrades, category standings and weekly matchups.

## Run locally

With Node.js 24 or newer, run this from the project directory and open the printed local address.

```sh
node scripts/serve.mjs
```

In **League Roster**, assign players to your roster or other teams, or import an ownership list. The starter assignments are examples. Each browser saves its own roster and preferences.

In **Trade Analyzer**, choose two players, toggle scoring categories, and set the lookback and ending date. In **Free Agents**, choose the player you might drop. Rank gain shows how many places the candidate ranks above that player. Value change is the difference in their average category z-scores. Select **Compare** to inspect the individual categories.

## Team analysis

In **League Roster → Manage teams**, name your team and add opponents. Assign players with the ownership selector or import the exported roster format. Legacy players marked as belonging to an unspecified opponent stay unavailable as free agents until assigned to a named team.

**Team Rankings** shows each current roster’s totals and league rank in every selected category over the lookback. Select a category to sort the table. Tied teams share a rank. FG% and FT% use combined makes and attempts.

**Weekly Matchup** compares two teams over a Monday–Sunday week. Through the analysis date it uses recorded games for the current rosters. For later dates it multiplies recent per-game production by the remaining NBA fixtures. Players without recent games are identified and omitted from future totals. Use **Player availability & scheduled games** to sit players for the rest of a week. The default assumes all included players start each game.

## Daily ESPN updates

```sh
node scripts/sync-espn.mjs
```

The collector fills a local SQLite database at `storage/courtview.sqlite` and atomically exports `dist/data/season.json`, then refreshes `dist/data/schedule.json` for the projector. It starts with the included season history, catches up through yesterday in US Eastern time, and rechecks the last two processed days for corrections. On a new season it starts from October 1. The browser follows the latest game date unless you select a historical ending date.

To enable daily collection on a running computer, schedule that command with cron or your host's scheduler. For example, this crontab entry runs at 06:15 in the scheduler's time zone. Substitute the absolute paths for your Node executable and project.

```cron
15 6 * * * "/absolute/path/to/node" "/absolute/path/to/project/scripts/sync-espn.mjs" >> "/absolute/path/to/project/storage/sync.log" 2>&1
```

Run the collector once before enabling cron to create the storage directory. The database includes game-day player stats, ESPN player IDs, and game IDs for directly fetched appearances. Keep this file on persistent storage. Public box scores do not include your fantasy league's ownership. [Data sources and historical imports](DATA.md)

## Publish

Upload the contents of `dist/` to a static web host with `index.html` at the site root. There is no build step. A hosted copy needs the updated `data/season.json` and `data/schedule.json` after each sync. Point the collector's `--output` at that file on a writable host, or include an upload step in your deployment job. Keep SQLite outside the public directory.

The website can also import a snapshot through **Data Manager**. An imported snapshot takes precedence in that browser until you select **Use bundled snapshot**.

## Verify

```sh
node --test
openspec validate --all --strict
```
