import test from "node:test";
import assert from "node:assert/strict";
import { rankPlayers } from "../dist/model.js";
import { weightedPlayerRows } from "../dist/free-agent-ratings.js";
import { projectTeam, teamStandings } from "../dist/league.js";
import { fitPlayerBoxScore } from "../dist/player-distributions.js";
import { simulateMatchup } from "../dist/matchup-simulation.js";
import { projectorView } from "../dist/team-views.js";

const week = "2026-11-30";
const cutoff = "2026-12-01";
const keys = ["pts", "fg", "ft", "tov"];
const log = (day, makes, attempts, turnovers) => [
  day,
  makes * 2,
  0,
  0,
  0,
  0,
  0,
  makes,
  attempts,
  0,
  0,
  turnovers,
];
const schedule = {
  season: "2026–27",
  start: week,
  end: "2026-12-13",
  asOf: cutoff,
  games: [["2026-12-03", "BOS", "NYK"]],
};
const guard = {
  id: "1",
  name: "Guard",
  team: "BOS",
  games: [
    log("2026-10-01", 90, 90, 0),
    log("2026-11-27", 1, 6, 7),
    log("2026-11-28", 6, 6, 0),
    log("2026-12-02", 90, 90, 0),
  ],
};
const wing = {
  id: "2",
  name: "Wing",
  team: "NYK",
  games: [log("2026-11-27", 3, 6, 3)],
};
function setup(home, away, excluded = []) {
  const rosters = [
    { id: "mine", name: "Home", players: home },
    { id: "team-v", name: "Visitors", players: away },
  ];
  const rates = new Map(
    rankPlayers([...home, ...away], cutoff, 7, keys).map((r) => [
      r.player.id,
      r,
    ]),
  );
  const teams = rosters.map((t) =>
    projectTeam(t, rates, schedule, week, cutoff, excluded),
  );
  return { rosters, rates, teams };
}
const sum = (counts) => Object.values(counts).reduce((a, b) => a + b, 0);

test("fitted draws produce mixed scorelines and account for exactly 1,000 head-to-head results", () => {
  const {
    teams: [a, b],
  } = setup([guard], [wing]);
  const result = simulateMatchup(a, b, keys);
  assert.equal(result.trials, 1000);
  assert.deepEqual(simulateMatchup(a, b, keys), result);
  assert.equal(result.categories.ft.na, 1000);
  assert.equal(sum(result.outcomes), 1000);
  assert.ok(result.scorelines.some((s) => s.a > 0 && s.b > 0));
  assert.ok(result.outcomes.a > 0 && result.outcomes.b > 0);
  // Logs outside the selected window each contain 180 points.
  assert.ok(Math.abs(result.expected.a.stats.pts - 7) < 0.5);
  assert.equal(
    result.scorelines.reduce((total, s) => total + s.count, 0),
    1000,
  );
  assert.ok(result.scorelines[0].count >= result.scorelines[1].count);
  for (const counts of Object.values(result.categories))
    assert.equal(sum(counts), 1000);
  const onlyPoints = simulateMatchup(b, a, ["pts"]);
  assert.equal(onlyPoints.outcomes.a, result.categories.pts.b);
  assert.equal(simulateMatchup(a, b, ["ft"]).outcomes.na, 1000);
});

test("opponents and separate remaining games draw independently", () => {
  const {
    teams: [a, b],
  } = setup([guard], [{ ...guard, id: "other", team: "NYK" }]);
  const result = simulateMatchup(a, b, ["pts"]);
  assert.ok(result.outcomes.a > 350 && result.outcomes.b > 350);
  assert.ok(result.outcomes.tie < 250);
  const { rosters, rates } = setup([guard], [wing]);
  const twice = { games: [...schedule.games, ["2026-12-04", "BOS", "NYK"]] };
  const [x, y] = rosters.map((t) => projectTeam(t, rates, twice, week, cutoff));
  const twoGames = simulateMatchup(x, y, ["pts"]);
  assert.ok(Math.abs(twoGames.expected.a.stats.pts - 14) < 0.7);
  assert.ok(Math.abs(twoGames.expected.b.stats.pts - 12) < 0.7);
});

test("midweek benching keeps actuals and shooting uses pooled attempts", () => {
  const benched = {
    id: "bench",
    name: "Bench",
    team: "BOS",
    games: [log(week, 1, 1, 0)],
  };
  const {
    teams: [a, b],
  } = setup([benched, guard], [wing], ["bench"]);
  const {
    teams: [active],
  } = setup([guard], [wing]);
  const withActual = simulateMatchup(a, b, keys).expected.a.stats;
  const withoutActual = simulateMatchup(active, b, keys).expected.a.stats;
  assert.equal(withActual.pts, withoutActual.pts + 2);
  assert.ok(
    Math.abs(
      withActual.fg - (withoutActual.fgm + 1) / (withoutActual.fga + 1),
    ) < 1e-12,
  );
});

function draws(games, count = 4000) {
  let seed = 12345;
  const random = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const draw = fitPlayerBoxScore(games);
  return Array.from({ length: count }, () => draw(random));
}

test("single-game fits can generate unseen counts and keep shooting and points consistent", () => {
  const game = [cutoff, 17, 6, 4, 2, 1, 3, 6, 14, 2, 3, 2];
  const lines = draws([game]);
  for (const line of lines) {
    assert.ok(line.every((n) => Number.isInteger(n) && n >= 0));
    const [pts, , , , , threes, fgm, fga, ftm, fta] = line;
    assert.ok(threes <= fgm && fgm <= fga && ftm <= fta);
    assert.equal(pts, 2 * fgm + threes + ftm);
  }
  for (let k = 0; k < 11; k++) {
    assert.ok(new Set(lines.map((line) => line[k])).size > 1);
  }
  // A model fitted to positive counts keeps a single game from becoming certain.
  assert.ok(
    Math.abs(
      lines.reduce((sum, line) => sum + line[0], 0) / lines.length - 17,
    ) < 0.3,
  );
  assert.deepEqual(draws([log(cutoff, 0, 0, 0)], 1)[0], Array(11).fill(0));
});

test("count fits distinguish categories with equal means and different game-to-game variance", () => {
  const games = Array.from({ length: 12 }, (_, i) => [
    cutoff,
    0,
    5,
    i % 2 ? 10 : 0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
  ]);
  const lines = draws(games);
  const varianceAboutFive = (k) =>
    lines.reduce((v, l) => v + (l[k] - 5) ** 2, 0) / lines.length;
  assert.ok(varianceAboutFive(1) < 2);
  assert.ok(varianceAboutFive(2) > 18);
  assert.ok(lines.some((l) => l[2] > 0 && l[2] < 10));
});

test("the projector exposes scoreline odds for active weeks, actual results for completed weeks and gaps for missing teams", () => {
  const { rosters, rates } = setup([guard], [wing]);
  const state = {
    latest: false,
    end: cutoff,
    days: 7,
    cats: keys,
    ownership: {},
    matchWeek: week,
    matchPairs: { [week]: { a: "mine", b: "team-v" } },
  };
  const show = () =>
    projectorView(state, rosters, rates, schedule, schedule.season);
  assert.match(show(), /Scoreline probabilities · 1,000 simulations/);
  assert.match(show(), /Tie chance/);
  state.end = "2026-12-06";
  assert.match(show(), /Recorded result/);
  assert.doesNotMatch(show(), /Scoreline probabilities/);
  state.end = cutoff;
  rosters[0].players = [{ ...guard, team: "UNK" }];
  assert.match(show(), /Projection incomplete/);
  assert.doesNotMatch(show(), /Scoreline probabilities/);
});

test("half-life changes projected games and power ranks while completed scores stay fixed", () => {
  const rising = { ...guard, games: [log("2026-10-01", 0, 10, 2), log(week, 10, 10, 2)] };
  const steady = { ...wing, games: [log(week, 7, 10, 3)] };
  const { rosters } = setup([rising], [steady]);
  function forecast(life) {
    const rows = weightedPlayerRows([rising, steady], cutoff, life);
    const byId = new Map(rows.map(row => [row.player.id, row]));
    const [a, b] = rosters.map(t => projectTeam(t, byId, schedule, week, cutoff));
    const standings = teamStandings(rosters, byId, ["pts", "fg"]);
    return { actual: a.actual, result: simulateMatchup(a, b, ["pts"]), rank: standings[0].powerRank };
  }
  const short = forecast(7), long = forecast(90);
  assert.deepEqual(short.actual, long.actual);
  assert.equal(short.actual.pts, 20);
  assert.equal(short.rank, 1);
  assert.equal(long.rank, 2);
  assert.ok(short.result.expected.a.stats.pts > long.result.expected.a.stats.pts + 4);
  assert.ok(short.result.outcomes.a > long.result.outcomes.a);
});
