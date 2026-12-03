// Generate a fully synthetic feed for the packaged WebKit test.
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { lineupFixture } from "../../test-support/lineup-fixture.mjs";
import { analyze } from "../../scripts/scheduled-analysis.mjs";

const [dataDir, workDir] = process.argv.slice(2);
const { league, pool } = lineupFixture(dataDir);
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
