// Generate a fully synthetic feed for the packaged WebKit test.
import assert from "node:assert/strict";
import { copyFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { validatePair } from "../../dist/feed.js";
import { recordRun } from "../../scripts/league-backtest.mjs";
import { calibrationHistory } from "../../test-support/calibration-fixture.mjs";
import { lineupFixture } from "../../test-support/lineup-fixture.mjs";
import { analyze } from "../../scripts/scheduled-analysis.mjs";

const [dataDir, workDir] = process.argv.slice(2);
const { league, pool, match, scores } = lineupFixture(dataDir);
const read = name => JSON.parse(readFileSync(join(dataDir, name + ".json"), "utf8"));
const season = read("season"), schedule = read("schedule");
validatePair(season, schedule, { season, schedule });
const collect = day => analyze({
  env: { ESPN_LEAGUE_ID: "10", ESPN_TEAM_ID: "1" },
  dataDir, privateDir: workDir, now: new Date(day + "T12:00:00Z"),
  request: async url => {
    const period = Number(url.searchParams.get("scoringPeriodId")) || league.scoringPeriodId;
    return Response.json(url.searchParams.get("view") === "kona_player_info"
      ? { scoringPeriodId: period, players: pool } : { ...league, scoringPeriodId: period });
  },
});
const first = await collect("2026-12-02");
const next = structuredClone(match);
next.id++;
next.matchupPeriodId++;
league.schedule.push(next);
league.status.currentMatchupPeriod = next.matchupPeriodId;
league.scoringPeriodId += 7;
league.status.transactionScoringPeriod += 7;
match.winner = "HOME";
scores[0].score++;
scores[0].result = "WIN";
match.away.cumulativeScore.scoreByStat[0].result = "LOSS";
const { forecasts, finals } = calibrationHistory();
const history = new DatabaseSync(join(dirname(dirname(first.seasonPath)), "history.sqlite"));
try {
  recordRun(history, "2026-11-25", "{}", forecasts, [], "2026-11-25");
  recordRun(history, "2026-12-01", "{}", [], finals, "2026-12-01");
} finally {
  history.close();
}
const run = await collect("2026-12-09");
assert.equal(run.evaluation.metrics.pts.n, 21);
assert.equal(run.evaluation.metrics.tov.n, 1);
assert.ok(run.evaluation.byHalfLife[7].awayFlags.some(flag => flag.key === "pts"));
assert.deepEqual(run.evaluation.byHalfLife[15].awayFlags, []);
copyFileSync(run.seasonPath, join(workDir, "lineup-feed.json"));
