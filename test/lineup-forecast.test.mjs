import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lineupFixture } from "../test-support/lineup-fixture.mjs";
import { buildForecasts } from "../scripts/league-forecasts.mjs";
import { lineupForecastView, scheduledMatchup } from "../dist/scheduled-matchup.js";
import { planLineup, upcomingLineup } from "../dist/lineup-forecast.js";
import { weightedPlayerRows } from "../dist/free-agent-ratings.js";
import { simulateMatchup } from "../dist/matchup-simulation.js";

test("crowded and locked lineups, manual sits and the ESPN games cap share the same earned totals", t => {
  const dir = mkdtempSync(join(tmpdir(), "lineup-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { league, match, teams, pool, players } = lineupFixture(dir);
  const season = { players, asOf: "2026-12-01", raterPlayerIds: players.map(p => p.id) };
  const today = "2026-12-02", tomorrow = "2026-12-03", friday = "2026-12-04";
  const schedule = { games: ["2026-10-20", today, tomorrow, friday].map(d => [d, "NYK", "BOS"]), end: "2026-12-06" };
  league.settings.rosterSettings.lineupSlotCounts = { 0: 1, 1: 1, 12: 4 };
  const entry = (id, slot, eligible, locked, injuryStatus) => ({
    playerId: id, lineupSlotId: slot,
    playerPoolEntry: { ...pool[id - 1], lineupLocked: locked,
      player: { ...pool[id - 1].player, eligibleSlots: eligible, injuryStatus } },
  });
  teams[0].roster.entries = [
    entry(1, 0, [0], true), entry(2, 12, [0,1], true), entry(3, 12, [1], false),
    entry(4, 1, [1], false, "OUT"), entry(5, 12, [0], false),
  ];
  teams[1].roster.entries = [{ ...entry(4, 0, [0], true), playerId: 6 }];
  league.settings.rosterSettings.lineupSlotStatLimits = { 15: { statId: 42, limitValue: 1 } };
  match.home.cumulativeScore.statBySlot = { 15: { statId: 42, value: 6 } };
  match.away.cumulativeScore.statBySlot = { 15: { statId: 42, value: 7 } };
  const { forecasts, context } = buildForecasts(league, season, schedule, today);
  const { input, prediction } = forecasts[0];
  assert.equal(context.limit, 7);
  assert.deepEqual(input.a.details.map(d => d.player.id), ["1", "3"]);
  assert.deepEqual(input.b.details, []);
  assert.deepEqual(forecasts[0].starts, { a: { [today]: ["1", "3"] }, b: {} });
  assert.equal(prediction.expected.b.stats.pts, match.away.cumulativeScore.scoreByStat[0].score);
  const rows = new Map(weightedPlayerRows(players, season.asOf).map(r => [r.player.id, r]));
  const ranks = new Map([["5", 1], ["2", 2], ["3", 3], ["1", 4]]);
  const team = context.teams[1];
  team.used = 4;
  const project = (sits = []) => planLineup(context, team, rows, ranks, 30, sits);
  const dates = plan => Object.fromEntries(plan.details.map(d => [d.player.id, d.dates]));
  assert.deepEqual(dates(project()), { 1: [today], 2: [tomorrow], 3: [today], 4: [], 5: [tomorrow] });
  assert.deepEqual(dates(project(["5"])), { 1: [today], 2: [tomorrow], 3: [today, tomorrow], 4: [], 5: [] });
  const sat = project(players.map(p => p.id));
  assert.deepEqual(sat.actual, input.a.actual);
  assert.equal(simulateMatchup(sat, input.b, ["pts"]).expected.a.stats.pts, input.a.actual.pts);
  const report = { lineupContext: context, names: { 1: "A", 2: "B" } };
  const html = lineupForecastView(report, 1, 2, 1, ["pts"], { halfLife: 30, lineups: {} }, rows);
  assert.match(html, /Dec 2/);
  assert.match(html, /4 games used of 7/);
  const future = upcomingLineup(context, [["2026-12-07", "NYK", "BOS"]], "2026-12-07", "2026-12-13");
  const next = planLineup(future, future.teams[1], rows, ranks, 30);
  assert.deepEqual(dates(next), { 1: [], 2: ["2026-12-07"], 3: [], 4: [], 5: ["2026-12-07"] });
  assert.equal(future.teams[1].used, 0);
  assert.equal(future.limit, 7);
  assert.equal(next.actual.pts, 0);
  assert.equal(team.actual.pts, 3);
  delete match.home.cumulativeScore.statBySlot;
  const missing = buildForecasts(league, season, schedule, today);
  assert.equal(missing.forecasts.length, 0);
  assert.match(missing.notices.join(" "), /games-used/);
});

test("the collector and Matchup view rank contested starts using fixture history", t => {
  const dir = mkdtempSync(join(tmpdir(), "lineup-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { league, teams, players, pool } = lineupFixture(dir);
  league.settings.scoringSettings.scoringItems = [{ statId: 0 }];
  const home = teams[0].roster;
  home.entries.push({ playerId: 3, lineupSlotId: 12, playerPoolEntry: pool[2] });
  const dates = ["2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25",
    "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-12-01"];
  const boxScore = (day, points) => [day, points, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  players[0].games = dates.filter((_, i) => i % 2 === 0).map(day => boxScore(day, 12));
  players[2].games = dates.map(day => boxScore(day, 10));
  const season = { players, asOf: dates.at(-1), raterPlayerIds: players.map(p => p.id) };
  const games = ["2026-10-20", ...dates, "2026-12-03"].map(day => [day, "NYK", "BOS"]);
  const schedule = { games, end: "2026-12-06" };

  const { forecasts, context } = buildForecasts(league, season, schedule, "2026-12-02");
  assert.deepEqual(forecasts[0].input.a.details.map(d => d.player.id), ["3"]);
  const rows = new Map(weightedPlayerRows(players, season.asOf, 30, schedule)
    .map(row => [row.player.id, row]));
  const report = { lineupContext: context, names: { 1: "Home", 2: "Away" } };
  const html = lineupForecastView(report, 1, 2, 1, ["pts"], { halfLife: 30, lineups: {} }, rows);
  assert.match(html, /Player 3\s*<small>Dec 3<\/small>/);
  assert.match(html, /Player 1\s*<small>No counted games<\/small>/);
});

test("the headline follows the selected team and recalculates when remaining starts change", t => {
  const dir = mkdtempSync(join(tmpdir(), "lineup-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { league, players } = lineupFixture(dir);
  const season = { players, asOf: "2026-12-01", raterPlayerIds: players.map(p => p.id) };
  const schedule = { games: [["2026-10-20", "NYK", "BOS"], ["2026-12-03", "NYK", "BOS"]], end: "2026-12-06" };
  const { forecasts: [forecast], context } = buildForecasts(league, season, schedule, "2026-12-02");
  const report = {
    names: { 1: "Home", 2: "Away" }, teamId: 2, lineupContext: context,
    forecast, notices: [], evaluation: { pending: 0, metrics: {}, bands: [] },
  };
  const state = { halfLife: 30, lineups: {} };
  const rows = new Map(weightedPlayerRows(players, season.asOf, 30, schedule).map(row => [row.player.id, row]));
  const odds = side => (100 * (forecast.prediction.outcomes[side] / forecast.prediction.trials)).toFixed(1) + "%";
  const view = () => scheduledMatchup(report, 30, state, rows);
  assert.ok(view().includes(`<dt>Your win</dt><dd>${odds("b")}</dd>`));
  const custom = lineupForecastView(report, 1, 2, 1, context.categories, state, rows);
  assert.ok(custom.includes(`<dt>First team win</dt><dd>${odds("a")}</dd>`));

  // Both teams started level. With every remaining start removed, each trial must tie.
  state.lineups[context.start] = ["1", "2"];
  assert.match(view(), /<dt>Tie<\/dt><dd>100\.0%<\/dd>/);
  state.lineups[context.start] = [];
  assert.ok(view().includes(`<dt>Your win</dt><dd>${odds("b")}</dd>`));
});
