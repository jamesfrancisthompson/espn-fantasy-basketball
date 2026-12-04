// Generate a fully synthetic feed for the packaged WebKit test.
import { copyFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validatePair } from "../../dist/feed.js";
import { lineupFixture } from "../../test-support/lineup-fixture.mjs";
import { analyze } from "../../scripts/scheduled-analysis.mjs";

const [dataDir, workDir] = process.argv.slice(2);
const { league, pool } = lineupFixture(dataDir);
const previous = structuredClone(league.schedule[0]);
previous.id--;
previous.matchupPeriodId--;
previous.winner = "TIE";
league.settings.scheduleSettings.matchupPeriods[previous.matchupPeriodId] = [6];
league.schedule.push(previous);
const read = name => JSON.parse(readFileSync(join(dataDir, name + ".json"), "utf8"));
const season = read("season"), schedule = read("schedule");
validatePair(season, schedule, { season, schedule });
const run = await analyze({
  env: { ESPN_LEAGUE_ID: "10", ESPN_TEAM_ID: "1" },
  dataDir, privateDir: workDir, now: new Date("2026-12-02T12:00:00Z"),
  request: async url => {
    const period = Number(url.searchParams.get("scoringPeriodId")) || league.scoringPeriodId;
    return Response.json(url.searchParams.get("view") === "kona_player_info"
      ? { scoringPeriodId: period, players: pool } : { ...league, scoringPeriodId: period });
  },
});
copyFileSync(run.seasonPath, join(workDir, "lineup-feed.json"));
