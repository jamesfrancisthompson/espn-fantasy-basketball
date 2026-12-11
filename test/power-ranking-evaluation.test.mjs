import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { weightedPlayerRows } from "../dist/free-agent-ratings.js";
import { powerRankingTestView } from "../dist/scheduled-matchup.js";
import { comparePowerForecasts } from "../scripts/power-ranking-evaluation.mjs";

test("freezes both pre-week models, scores matched results once and applies corrections", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const players = ["1", "2", "3"].map((id, i) => ({
    id, team: "BOS", games: [["2026-12-01", 2, 3, 1, 0, 0, 0, 1, 2, 0, 0, i]],
  }));
  const season = { asOf: "2026-12-01", raterPlayerIds: players.map(p => p.id) };
  const rows = new Map(weightedPlayerRows(players, season.asOf).map(row => [row.player.id, row]));
  const entry = (playerId, lineupSlotId) => ({
    playerId, lineupSlotId, playerPoolEntry: { player: { eligibleSlots: [11] } },
  });
  const match = { id: 43, matchupPeriodId: 8, home: { teamId: 1 }, away: { teamId: 2 }, winner: "UNDECIDED" };
  const league = {
    status: { currentMatchupPeriod: 7 },
    teams: [{ id: 1, roster: { entries: [entry(1, 12), entry(2, 13)] } },
      { id: 2, roster: { entries: [entry(3, 11)] } }],
    schedule: [match],
    settings: { scheduleSettings: { periodTypeId: 2, matchupPeriods: { 8: [8] } },
      scoringSettings: { scoringType: "H2H_CATEGORY", scoringItems: [{ statId: 0 }, { statId: 11 }] },
      rosterSettings: { lineupSlotCounts: { 11: 1 } } },
  };
  const schedule = {
    start: "2026-10-19", end: "2027-04-11", asOf: season.asOf,
    incompleteWeeks: ["2026-12-07"], games: [["2026-10-20","NYK","CLE"], ["2026-12-10","BOS","NYK"]],
  };
  const run = day => comparePowerForecasts(db, league, league, rows, season, schedule, day, day + "T12:00:00Z");
  const read = coverage => db.prepare("SELECT * FROM ranking_trials WHERE coverage=?").get(coverage);
  assert.equal(run("2026-12-03").groups.provisional.pending, 1);
  const issued = read("provisional");
  const inputs = JSON.parse(issued.inputs);
  assert.deepEqual(inputs.a.map(p => [p.neutral, p.lineup]), [[3,1],[3,0]]);
  assert.deepEqual(inputs.b.map(p => [p.neutral, p.lineup]), [[3,1]]);
  assert.notDeepEqual(JSON.parse(issued.forecasts).neutral, JSON.parse(issued.forecasts).lineup);
  league.teams[0].roster.entries[0].playerPoolEntry.player.injuryStatus = "OUT";
  run("2026-12-04");
  assert.deepEqual(read("provisional"), issued);
  schedule.incompleteWeeks = [];
  assert.equal(run("2026-12-06").groups.complete.pending, 1);
  assert.equal(JSON.parse(read("complete").inputs).a[0].lineup, 0);

  match.winner = "HOME";
  const scores = { 0: { result: "WIN" }, 11: { result: "TIE" } };
  match.home.cumulativeScore = { scoreByStat: scores };
  assert.equal(run("2026-12-13").groups.provisional.graded, 0);
  const graded = run("2026-12-14");
  for (const [coverage, group] of Object.entries(graded.groups)) {
    const forecast = JSON.parse(read(coverage).forecasts);
    assert.equal(group.graded, 1);
    assert.equal(group.pending, 0);
    for (const model of ["neutral", "lineup"]) {
      const counts = forecast[model].tov;
      const expected = Object.entries(counts).reduce((sum, [label, n]) =>
        sum + (n / forecast.trials - Number(label === "tie")) ** 2, 0);
      assert.equal(group.metrics.tov[model], expected);
      assert.equal(group.metrics.all[model], (group.metrics.tov[model] + group.metrics.pts[model]) / 2);
    }
    assert.equal(group.metrics.all.n, 2);
  }
  assert.match(powerRankingTestView(graded), /Weekly forecast comparison/);
  assert.deepEqual(run("2026-12-15").groups, graded.groups);
  scores[0].result = "LOSS";
  const corrected = run("2026-12-16");
  assert.equal(corrected.groups.complete.metrics.all.n, 2);
  assert.notEqual(corrected.groups.complete.metrics.pts.lineup, graded.groups.complete.metrics.pts.lineup);
  assert.equal(read("provisional").forecasts, issued.forecasts);
  assert.equal(powerRankingTestView(undefined), "");

  for (const observation of [
    [],
    [{ ...match, winner: "UNDECIDED", away: { teamId: 3 } }],
    [{ ...match, winner: "UNKNOWN" }],
    [{ ...match, home: { teamId: 1 } }],
  ]) {
    league.schedule = observation;
    assert.deepEqual(run("2026-12-17").groups, corrected.groups);
  }
  league.schedule = [match];
  match.winner = "UNDECIDED";
  for (const group of Object.values(run("2026-12-18").groups)) {
    assert.equal(group.pending, 1);
    assert.equal(group.graded, 0);
    assert.deepEqual(group.metrics, {});
  }
  assert.deepEqual(read("provisional"), issued);
  match.winner = "AWAY";
  assert.deepEqual(run("2026-12-19").groups, corrected.groups);

  db.exec("DELETE FROM ranking_trials");
  match.winner = "UNDECIDED";
  assert.deepEqual(run("2026-12-07").groups, {});
  league.teams.push({ id: 3, roster: { entries: [] } });
  assert.deepEqual(run("2026-12-04").groups, {});
});
