import test from "node:test";
import assert from "node:assert/strict";
import { rankPlayers, keys, winner } from "../dist/model.js";
import {
  teamStandings,
  projectTeam,
  fantasyRosters,
  leagueState,
  readRoster,
  monday,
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

test("team standings use volume-weighted shooting, competition ties and low turnovers", () => {
  const [a, b, c] = teamStandings(rosters, rates, keys);
  assert.equal(a.stats.pts, 12);
  assert.equal(a.stats.fg, 6 / 14);
  assert.equal(b.ranks.fg, 1);
  assert.equal(a.ranks.pts, 1);
  assert.equal(b.ranks.pts, 1);
  assert.equal(a.ranks.tov, b.ranks.tov);
  assert.equal(a.gp, 3);
  assert.equal(c.ranks.tov, undefined);
  assert.equal(c.stats.fg, null);
  const reduced = teamStandings(
    fantasyRosters(teams, { guard: "mine", center: "team-a" }, players),
    rates,
    ["tov"],
  );
  assert.equal(reduced[0].ranks.tov, 1);
  assert.equal(reduced[1].ranks.tov, 2);
  assert.equal(reduced[0].ranks.pts, undefined);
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
