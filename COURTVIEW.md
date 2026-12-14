# Courtview

An iPhone and iPad app for trade comparisons, free-agent upgrades, category standings and weekly matchups.

## Prepare app data

With Node.js 24 or newer, generate the two snapshots on first use. Supply the season’s ending year (2027 for 2026–27).

```sh
node scripts/refresh-data.mjs 2027
node scripts/refresh-schedule.mjs 2027
```

**Moves** opens with free-agent replacements. Tap a row in Free Agents or Trades to open **Compare Players**. Compare Players shows your current ESPN matchup win probability before and after the replacement. The forecast keeps earned stats and starts locked before the transaction date. Under **Category improvement across the schedule**, each assigned matchup from the current week onward counts equally. **Win before** and **Win after** show how often you win each league category. **Improve** counts paired trials where a loss becomes a tie or win, or a tie becomes a win. The matchup count shows coverage for each category. The power ranks and level-start comparison against every opponent follow these projections. Trade comparisons also show the partner’s benefit and power rank.

Both modes screen for positive roster fit, giving extra weight to changes in below-average categories. Courtview simulates each qualifying move over the upcoming transaction period. It ranks measured moves by the increase in your average matchup win probability. Roster fit breaks ties and orders moves when odds are unavailable.

Free agents need five season appearances. ESPN transaction eligibility and drop protections apply. Courtview protects the first two rounds by weighted nine-category value and players rostered in at least 95% of ESPN leagues when available. The best five qualifying alternatives per outgoing player appear after simulation. Trades also require similar player value and a fit gain for the partner. [Forecast study and reproduction instructions](FREE-AGENT-RESEARCH.md)

**Half-life** applies across Courtview. Choose 7, 15, 30 (default), 45, 60 or 90 days. Each appearance this season counts. At 30 days, a game played 30 days ago has half the weight of the latest date, and one 60 days ago has a quarter. Missed games add no observations. The game-log date in the footer opens Data Manager.

**Player Rankings**, Free Agents and Trades rate expected production per team game. Courtview weights the share of known team fixtures played with the selected half-life, starting at the first matching appearance on the current club’s schedule. With no matching history it assumes full participation. ESPN players listed as out, on injury reserve or suspended project for zero production. Move simulations use the same availability for scheduled starters. The table shows season games played through the snapshot date. **Compare Players** shows weighted category averages per appearance and highlights the better comparable value. Tap either player name and choose one player from your roster and one from outside it, in either order. The impact pane previews the replacement even when it lowers your projected odds or falls outside the suggestions. For a player on another named team, the preview swaps both rosters. The ESPN eight-category preset selects the categories, and turnovers remain enabled by default.

On a phone, the bottom bar keeps all five tools within reach as you scroll. The page heading identifies the active league and opens **Data Manager**. Open a proposal and use **Back to Free Agents** or **Back to Trades** to return to that pair.

In **Player Rankings**, search by player name or NBA team and use the ownership filter to find your roster, free agents or opponents. Filtered players keep their overall ranks. Tap a name to compare, then use **Back to Player Rankings** to return to that player.

## iOS app

Open `ios/Courtview.xcodeproj` in Xcode 15 or newer. The build uses Node.js 24 or newer to package the app interface, app mark, fonts and the two local snapshots from **Prepare app data**. If Xcode cannot find Node, add a user-defined build setting named `NODE_BINARY` with the absolute path from `command -v node`.

Choose the Courtview target and an iOS 17 or newer simulator, then press Run. To install on your own iPhone or iPad, choose your development team under Signing & Capabilities and select your device. Change the bundle identifier if your team requires a different one.

To enable automatic updates, run the daily collector described below and publish its `season.json` and `schedule.json` in one HTTPS directory. Configure the host to return `Access-Control-Allow-Origin: https://courtview.invalid` (or `*` for public files) on both JSON responses. On the phone, open **Data Manager**, enter the directory URL and tap **Refresh now**. The app remembers it after the first successful check.

The app checks on launch and when it returns to the foreground if the last successful check was at least six hours ago. **Refresh now** checks immediately. It saves both snapshots together and opens offline with the latest usable pair. Data Manager shows the check time and the date covered by the game logs. Imported game logs stay active until you choose **Use synced game logs**.

Each screen labels the active roster. **Example league** uses sample assignments. **Current roster** means the last league sync was less than 24 hours ago. At 24 hours the label changes to **Stale roster**, including offline. The footer shows the team and sync time. A missing, unreadable, future or timezone-free timestamp shows **Roster freshness unknown**. Downloading an old snapshot again preserves its original sync time.

## Team analysis

**Power Rankings** simulates 1,000 weeks against every other eligible roster using the Matchup player model and selected half-life. Each player with game history gets three starts. Your matchup score averages the results against those opponents, with one point for winning more selected categories and half a point for a tie. The highest score ranks first. Select a category to bring its rank and score beside each team. Scroll across the table to compare other categories. A team needs usable data for every selected category and a comparable opponent to receive an overall rank. Trade previews use the same draws before and after the swap.

Open **Rostered players without game logs** below the Power Rankings table to see each affected player and fantasy team. You can also find these players by name in Compare Players. Their statistics become available after their first recorded appearance.

**Weekly forecast comparison** on Power Rankings tests the three-start model against one that projects eligible daily starters using the upcoming NBA schedule and current injury status. Each scheduled league matchup gets 1,000 trials per model at a 30-day half-life. The first pre-week predictions are frozen. After ESPN posts final category results, the daily refresh reports paired Brier scores (lower is better). Weeks forecast with unassigned NBA fixtures are scored separately. If the fixtures become complete before the week starts, both versions remain available in their respective groups.

**Matchup** defaults to the current Eastern-time scoring week. Select your opponent once per week for a personal league. You can also select another scoring week to review previously recorded totals. Through the analysis date it uses recorded games for the current rosters. Each of 1,000 trials generates a new box score per remaining player-game from season game logs weighted by the selected half-life. Points, rebounds, assists, steals, blocks, turnovers and shot attempts use player-specific count distributions. Their mean and variance determine the fit (binomial, Poisson or negative binomial). Small effective samples pull the variance toward the Poisson value. Field-goal accuracy, free-throw accuracy and the three-point share of made shots use fitted binomial or beta-binomial models. After sampling points, the projector draws a compatible mix of makes and attempts from those shooting models. Other categories are sampled independently. A single logged game supplies a rate estimate, and a stat with no observed production stays at zero. Each trial scores the two team totals, pooling shooting makes and attempts. Expand **Scoreline probabilities** to see the frequency of each observed record. The weekly table shows expected totals and simulated category odds. Players without season history are identified and omitted from future totals. Use **Player availability & scheduled games** to sit players for the rest of a week. The default assumes all included players start each game.

## Daily ESPN updates

```sh
node scripts/sync-espn.mjs
```

The collector fills a local SQLite database at `storage/courtview.sqlite` and atomically exports `dist/data/season.json`, then refreshes `dist/data/schedule.json` for the projector. It starts with the locally generated season history when available, catches up through yesterday in US Eastern time, and rechecks the last two processed days for corrections. On a new season it starts from October 1. The app follows the latest game date as each new snapshot arrives.

To enable daily collection on a running computer, schedule that command with cron or your host's scheduler. For example, this crontab entry runs at 06:15 in the scheduler's time zone. Substitute the absolute paths for your Node executable and project.

```cron
15 6 * * * "/absolute/path/to/node" "/absolute/path/to/project/scripts/sync-espn.mjs" >> "/absolute/path/to/project/storage/sync.log" 2>&1
```

Run the collector once before enabling cron to create the storage directory. The database includes game-day player stats, ESPN player IDs, and game IDs for directly fetched appearances. Keep this file on persistent storage. Public box scores do not include your fantasy league's ownership. [Data sources and historical imports](DATA.md)

## Back up and restore

From the project root, use the SQLite command-line tool to create a consistent snapshot of the live database. Each run creates a private directory for one backup. Run it after a successful daily sync if you want daily recovery points.

```sh
(
  set -e
  umask 077
  mkdir -p storage/backups
  backup_dir=$(mktemp -d "storage/backups/$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
  sqlite3 -readonly storage/courtview.sqlite ".timeout 5000" ".backup '$backup_dir/courtview.sqlite'"
  test "$(sqlite3 -readonly "$backup_dir/courtview.sqlite" 'PRAGMA integrity_check;')" = ok
  echo "Verified $backup_dir/courtview.sqlite"
)
```

Keep a second copy of the verified backup on an encrypted external drive or in private, encrypted off-device storage. To test recovery, select a backup and restore into a new directory:

```sh
backup_file="storage/backups/REPLACE-WITH-BACKUP-DIRECTORY/courtview.sqlite"
restore_dir=$(mktemp -d "storage/recovery-XXXXXX")
sqlite3 "$restore_dir/courtview.sqlite" ".restore '$backup_file'"
sqlite3 -readonly "$restore_dir/courtview.sqlite" 'PRAGMA integrity_check; SELECT COUNT(*) FROM appearances;'
```

After verifying the restored database, you can resume collection with `node scripts/sync-espn.mjs --database "$restore_dir/courtview.sqlite"` and use that same path in your sync job. The database holds game logs and the sync cursor. The scheduled private snapshot contains ESPN team names and ownership. [SQLite backup documentation](https://www.sqlite.org/backup.html)

## Publishing to the public repository

Configure Git with the no-reply address shown in your GitHub email settings. Turn on **Keep my email addresses private** for commits created on GitHub and **Block command line pushes that expose my email** as an additional account safeguard. [GitHub email settings](https://github.com/settings/emails)

Install Node.js 24 or newer and Gitleaks v8, then run the following from a checkout. Reinstall after updating the hook or its rules.

```sh
sh scripts/install-public-push-check.sh
.githooks/pre-push --check HEAD
```

The hook checks outgoing author, committer and annotated-tag emails, private file paths, and credentials across the commits being pushed. If it blocks a push, correct the unpublished commits and retry. An actual exposed credential also needs rotation. The GitHub Actions check scans published branches, tags and pull requests that run the workflow. GitHub secret push protection covers supported token types.

## Verify

```sh
node --test
openspec validate --all --strict
```

To exercise the iOS interface in macOS WebKit, run these commands from the project root after generating both snapshots.

```sh
node scripts/package-ios.mjs /tmp/courtview-interface.html
swiftc -parse-as-library ios/Tests/OfflineApp.swift -o /tmp/courtview-interface-test
/tmp/courtview-interface-test /tmp/courtview-interface.html
```

## Scheduled league analysis

Install or update the Mac job from the repository root with `sh scripts/install-daily.sh` using Node 24 or newer. The installer preserves existing settings and stores a standalone Node executable on the host. The Mac LaunchAgent `com.courtview.daily` runs `scripts/daily.sh` at 6:15 a.m. local time while the user is logged in. The shell script runs Node 24, updates NBA game logs, ESPN’s ranker pool and the fixture schedule, verifies a SQLite backup, then publishes the public feed. It reads league settings from `~/Library/Application Support/Courtview/league.env`. Set `ESPN_LEAGUE_ID` and `ESPN_TEAM_ID`. For a private league, also set `ESPN_S2` and `ESPN_SWID`. Keep the file readable only by your account.

After a configured run, the two app feed files are in `~/Library/Application Support/Courtview/private/<season>-<league>-<team>/current/`. Load the private season snapshot to see the scheduled free-agent and trade proposals directly in **Moves**. The scheduled job uses a 30-day half-life with all nine categories including turnovers. **Matchup** shows the current ESPN forecast at the selected half-life. Backtests grade forecasts as originally issued. Use **League forecast** for your win, loss and tie chances, or **Custom matchup** to choose teams and a scoring week. Trade offers must improve both rosters and meet the season-value gap. Waivers and injured-reserve replacements are excluded. ESPN remains the authority on whether a transaction can be submitted.

Forecasts use the current ESPN matchup, recorded category totals and today’s starters. Future days fill eligible active slots in player-rank order using the published NBA schedule. Players currently ruled out stay out for the forecast window. Leagues with unsupported categories show the modeled subset. Incomplete fixture weeks and unsupported lineup caps have an explicit unavailable state.

In Player Rankings and Compare Players, **On waivers** means ESPN listed the player on waivers at the last roster sync. **Availability unknown** means the sync could confirm neither a team nor free-agent or waiver status. In Player Rankings, choose **All players** to see both groups. **Free agents** shows confirmed free agents, and **Opponents** shows players on other teams.

The first eligible forecast per matchup is frozen with its inputs in `history.sqlite`. Each run grades archived forecasts against settled ESPN category results. The backtest shows sample counts, multiclass Brier scores (lower is better), a recent-average baseline and home-win calibration. Historical accuracy accumulates as archived matchups finish. To replay the saved inputs offline, run `node scripts/replay-forecasts.mjs /path/to/history.sqlite`.

Run the installed job on demand with `launchctl kickstart gui/$(id -u)/com.courtview.daily`. Check `~/Library/Application Support/Courtview/daily.log` for errors. The private analysis and archive stay outside the public feed. In the iOS app, import the private `current/season.json` in Data Manager. For automatic iPhone refreshes, point its HTTPS data directory to a private-network host serving the two JSON files in `current/`. Restrict hosting to trusted devices. The Mac job itself needs no hosting setup.

## Open on iPhone with Tailscale

After the first configured league sync, run `sh scripts/install-tailnet.sh` on the Mac. Open the private HTTP address printed by Tailscale Serve in Safari while signed into Tailscale as the same user. The connection travels inside the encrypted tailnet. The Mac listens on loopback and requires the owner identity supplied by Serve. No ESPN credentials are used by the website. Use Safari’s **Share → Add to Home Screen** for quick access.

The site uses the same Moves, Matchup and Power Rankings screens as the iOS app. Reloading or returning to Safari refreshes the private league data from the last completed sync. Keep the Mac online and its user logged in for remote access. Re-run the installer after interface updates.
