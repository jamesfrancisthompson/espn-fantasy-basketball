import test from "node:test";
import { projectorView } from "../dist/team-views.js";
import assert from "node:assert/strict";
import { simulateMatchup } from "../dist/matchup-simulation.js";
import { rankPlayers, keys, winner } from "../dist/model.js";
import {
  boxScoreKeys,
  teamStandings,
  projectTeam,
  fantasyRosters,
  leagueState,
  readRoster,
  monday,
  defaultMatchWeek,
} from "../dist/league.js";

const day = (d, fgm, fga, tov) => [
  d,
  2 * fgm,
  2,
  1,
  0,
  0,
  0,
  fgm,
  fga,
  0,
  0,
  tov,
];
const p = (id, team, games) => ({ id, name: id, team, games, pos: "G" });
const players = [
  p("guard", "NYK", [
    day("2026-11-28", 1, 2, 1),
    day("2026-11-30", 3, 10, 3),
    day("2026-12-01", 10, 10, 5),
  ]),
  p("wing", "BOS", [day("2026-11-29", 2, 2, 1)]),
  p("center", "CLE", [day("2026-11-30", 6, 10, 5)]),
  p("idle", "BOS", []),
];
const teams = { mine: "Home", "team-a": "Visitors", "team-b": "Empty" };
const cutoff = "2026-11-30";
const rates = new Map(
  rankPlayers(players, cutoff, 7, keys).map((r) => [r.player.id, r]),
);
const rosters = fantasyRosters(
  teams,
  { guard: "mine", wing: "mine", center: "team-a" },
  players,
);
const schedule = {
  games: [
    ["2026-11-30", "NYK", "CLE"],
    ["2026-12-02", "NYK", "BOS"],
    ["2026-12-06", "NYK", "CLE"],
    ["2026-12-07", "BOS", "CLE"],
  ],
};

test("standings score the same weekly draws as the matchup simulator", () => {
  const categories = ["pts", "fg", "tov"];
  const [home, away, empty] = teamStandings(rosters, rates, categories);
  const neutralTeam = team => ({
    actual: Object.fromEntries(boxScoreKeys.map(key => [key, 0])),
    stats: { pts: 0 },
    details: team.players.map(player => ({ ...rates.get(player.id), left: 3 })),
  });
  const prediction = simulateMatchup(neutralTeam(home), neutralTeam(away), categories);
  const share = counts => (counts.a + counts.tie / 2) / (prediction.trials - counts.na);
  assert.equal(home.scores.overall, share(prediction.outcomes));
  for (const key of categories) assert.equal(home.scores[key], share(prediction.categories[key]));
  assert.equal(away.scores.overall, 1 - home.scores.overall);
  assert.deepEqual(empty.scores, {});
  assert.equal(empty.powerRank, undefined);
});
test("equal rebound averages can have different power ranks due to player variance", () => {
  const rebounds = [
    Array(20).fill(8),
    Array.from({ length: 20 }, (_, i) => i % 5 === 0 ? 40 : 0),
    Array(20).fill(7),
  ];
  const players = ["steady", "streaky", "rival"].map((id, i) =>
    p(id, "BOS", rebounds[i].map(value => [cutoff, 0, value, 0, 0, 0, 0, 0, 0, 0, 0, 0])),
  );
  const byId = new Map(rankPlayers(players, cutoff, 30, ["reb"]).map(row => [row.player.id, row]));
  assert.equal(byId.get("steady").stats.reb, byId.get("streaky").stats.reb);
  const rosters = players.map(player => ({ id: player.id, players: [player] }));
  const ranks = teamStandings(rosters, byId, ["reb"]);
  assert.ok(ranks[0].scores.overall > ranks[1].scores.overall);
  assert.ok(ranks[0].powerRank < ranks[1].powerRank);
  assert.deepEqual(teamStandings(rosters, byId, ["reb"]), ranks);
});

test("weekly projection adds actual games once, uses exact remaining NBA fixtures and combines attempts", () => {
  const a = projectTeam(rosters[0], rates, schedule, cutoff, cutoff);
  assert.equal(a.played, 1);
  assert.equal(a.remaining, 3);
  assert.equal(a.actual.pts, 6);
  assert.equal(a.stats.pts, 18);
  assert.equal(a.stats.fg, 9 / 24);
  const bench = projectTeam(rosters[0], rates, schedule, cutoff, cutoff, [
    "guard",
  ]);
  assert.equal(bench.stats.pts, 10);
  assert.equal(bench.remaining, 1);
  assert.equal(bench.played, 1);
  const past = projectTeam(rosters[0], rates, schedule, "2026-11-23", cutoff);
  assert.equal(past.stats.pts, 6);
  assert.equal(past.remaining, 0);
  assert.equal(monday("2026-12-06"), cutoff);
  assert.equal(
    winner(a, projectTeam(rosters[1], rates, schedule, cutoff, cutoff), "ft"),
    "na",
  );
});
test("players with no rate are identified, unknown schedules suppress forecasts", () => {
  const a = projectTeam(
    { players: [...rosters[0].players, players[3]] },
    rates,
    schedule,
    cutoff,
    cutoff,
  );
  assert.deepEqual(a.unrated, ["idle"]);
  assert.equal(a.stats.pts, 18);
  assert.equal(
    projectTeam({ players: [players[3]] }, rates, schedule, cutoff, cutoff)
      .stats.tov,
    null,
  );
  const unknown = projectTeam(
    { players: [...rosters[0].players, p("new", "UNK", [])] },
    rates,
    schedule,
    cutoff,
    cutoff,
  );
  assert.equal(unknown.stats.pts, null);
  assert.equal(unknown.stats.fg, null);
  assert.equal(unknown.missing.length, 1);
});
test("named roster imports round trip and preserve customized legacy ownership", () => {
  const ids = new Set(players.map((p) => p.id)),
    owners = { guard: "mine", wing: "other" };
  const legacy = leagueState(
    { ownership: owners, example: false },
    ids,
    () => ({}),
  );
  assert.deepEqual({ ...legacy.ownership }, owners);
  assert.deepEqual(Object.keys(legacy.teams), ["mine"]);
  const sample = leagueState(
    { ownership: owners, example: true },
    ids,
    () => owners,
  );
  assert.equal(sample.ownership.wing, "team-1");
  const imports = readRoster(
    {
      teams,
      players: [
        { id: "guard", status: "mine" },
        { id: "wing", status: "team-a" },
      ],
    },
    {},
    ids,
  );
  assert.equal(imports.teams["team-a"], "Visitors");
  assert.equal(imports.ownership.wing, "team-a");
  assert.throws(() =>
    readRoster([{ id: "guard", status: "team-missing" }], teams, ids),
  );
  assert.throws(() =>
    readRoster(
      { teams: { mine: "A", "team-x": "a" }, players: [] },
      teams,
      ids,
    ),
  );
});

test("all-play scores weight opponents equally, share ties and skip unavailable results", () => {
  const three = players.slice(0, 3).map(p => ({ id: p.id, players: [p] }));
  const league = teamStandings(three, rates, ["pts", "tov"]);
  const duels = three.slice(1).map(rival => teamStandings([three[0], rival], rates, ["pts", "tov"]));
  const expected = duels.reduce((sum, pair) => sum + pair[0].scores.overall, 0) / 2;
  assert.equal(league[0].scores.overall, expected);
  const ties = teamStandings(three, rates, ["blk"]);
  assert.deepEqual(ties.map(t => [t.powerRank, t.scores.overall]), [[1, 0.5], [1, 0.5], [1, 0.5]]);
  for (const team of teamStandings(three, rates, ["ft", "pts"])) {
    assert.equal(team.powerRank, undefined);
    assert.equal(team.ranks.ft, undefined);
    assert.ok(team.ranks.pts);
  }
  assert.equal(teamStandings([three[0]], rates, ["pts"])[0].powerRank, undefined);
  assert.deepEqual(teamStandings(three, rates, []).map(t => t.powerRank), [undefined, undefined, undefined]);
});
test("current matchup week follows Eastern time across a Monday rollover and honors historical windows", () => {
  const latest = { latest: true, end: "2026-12-01" };
  assert.equal(
    defaultMatchWeek(latest, new Date("2026-12-07T04:50Z")),
    "2026-11-30",
  );
  assert.equal(
    defaultMatchWeek(latest, new Date("2026-12-07T05:10Z")),
    "2026-12-07",
  );
  assert.equal(
    defaultMatchWeek({ latest: false, end: "2026-12-06" }),
    "2026-11-30",
  );
});

test("a personal matchup requires an opponent for the displayed scoring week", () => {
  const state = {
    latest: false,
    end: cutoff,
    cats: ["pts"],
    days: 7,
    ownership: {},
    matchPairs: { "2026-11-30": { a: "mine", b: "team-a" } },
  };
  const fixtures = {
    ...schedule,
    season: "2026–27",
    start: cutoff,
    end: "2026-12-13",
    asOf: cutoff,
    source: "Fixture",
  };
  const show = () =>
    projectorView(state, rosters, rates, fixtures, fixtures.season);
  assert.match(show(), /Projected result/);
  state.matchWeek = "2026-12-07";
  assert.match(show(), /Choose your fantasy opponent for this week/);
  delete state.matchWeek;
  assert.match(show(), /Projected result/);
  state.end = "2026-12-21";
  assert.match(show(), /schedule does not cover this scoring week/);
});
