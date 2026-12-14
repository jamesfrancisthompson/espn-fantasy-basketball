import assert from "node:assert/strict";
import test from "node:test";
import { freeAgentRatings, playerRatings, rateInputs, weightedPlayerRows } from "../dist/free-agent-ratings.js";
import { freeAgentCandidates, limitFreeAgents, tradeMoves } from "../dist/moves.js";

import { dateShift, keys } from "../dist/model.js";

const line = (day, pts, blk = 0) => [
  day,
  pts,
  pts,
  pts,
  pts,
  blk,
  0,
  0,
  0,
  0,
  0,
  0,
];
const dates = [
  "2026-10-01",
  "2026-10-10",
  "2026-10-20",
  "2026-11-10",
  "2026-11-15",
];
const player = (id, pts, blk) => ({
  id,
  name: id,
  games: dates.map((d) => line(d, pts, blk)),
});

test("full-season exponential rates skip absences, pool shots, and ignore future games", () => {
  const p = player("a", 10, 0);
  p.games[0][5] = 6;
  p.games[0][7] = 4;
  p.games[0][8] = 5;
  p.games.at(-1)[5] = 3;
  p.games.at(-1)[7] = 0;
  p.games.at(-1)[8] = 2;
  p.games.push(line("2026-11-16", 100, 100));
  const row = rateInputs([p], "2026-11-15", null).projected[0];
  const denominator = dates.reduce(
    (sum, d) =>
      sum + 2 ** (-(Date.parse("2026-11-15") - Date.parse(d)) / 86400000 / 30),
    0,
  );
  const oldestWeight = 2 ** (-45 / 30);
  assert.ok(Math.abs(row.stats.pts - 10) < 1e-10);
  assert.ok(Math.abs(row.stats.blk - (6 * oldestWeight + 3) / denominator) < 1e-10);
  assert.ok(Math.abs(row.stats.fg - (4 * oldestWeight) / (5 * oldestWeight + 2)) < 1e-10);
  assert.deepEqual(row.gp, 5);
  assert.deepEqual(
    rateInputs([{ ...p, games: p.games.slice(0, 4) }], "2026-11-15", null)
      .projected,
    [],
  );
});

test("Blocks targeting honors both all-category and market protections and recent form", () => {
  const players = [
    player("star", 30, 0),
    player("star2", 28, 0),
    player("market", 2, 0),
    player("drop", 1, 0.1),
    player("add", 1, 1),
    player("faded", 1, 2),
  ];
  players.at(-1).games.at(-1)[5] = 0;
  const rows = freeAgentRatings(players, "2026-11-15", 1, ["blk"], null, 1, [
    "market",
  ]);
  const owner = (id) => (["add", "faded"].includes(id) ? "free" : "mine");
  const proposals = limitFreeAgents(freeAgentCandidates(rows, owner, ["blk"]));
  assert.deepEqual(
    proposals.map((m) => [m.outgoing.player.id, m.incoming.player.id]),
    [["drop", "add"]],
  );
  assert.ok(rows.find((r) => r.player.id === "star").protectedDrop);
  assert.ok(rows.find((r) => r.player.id === "market").protectedDrop);
});

test("half-life changes category averages and rank without an appearance cutoff", () => {
  const rising = player("rising", 10, 0);
  rising.games.at(-1)[5] = 4;
  const steady = player("steady", 10, 1.5);
  const rank = life => freeAgentRatings([rising, steady], "2026-12-31", life, ["blk"], null, 0);
  assert.equal(rank(7)[0].player.id, "rising");
  assert.equal(rank(90)[0].player.id, "steady");
  assert.equal(rank(7).length, 2);
  const gains = freeAgentCandidates(rank(7), id => id === "rising" ? "free" : "mine", ["blk"]);
  assert.equal(gains.length, 1);
});

test("missed team fixtures reduce rank and add/drop value while per-appearance stats stay intact", () => {
  const end = "2026-11-18";
  const steady = { ...player("steady", 10, 1), team: "NY" };
  const irregular = { ...player("irregular", 10, 1), team: "NYK" };
  steady.games.push(line(end, 10, 1));
  const schedule = { games: [...dates, end, "2026-11-19"].map(d => [d, "NYK", "BOS"]) };
  const rate = days => freeAgentRatings([irregular, steady], end, days, ["pts"], null, 0, [], schedule);
  const [first, second] = rate(30);
  assert.equal(first.player.id, "steady");
  assert.equal(first.availability, 1);
  const weights = dates.map(d => 2 ** (-(Date.parse(end) - Date.parse(d)) / 86400000 / 30));
  const played = weights.reduce((a, b) => a + b);
  assert.ok(Math.abs(second.availability - played / (played + 1)) < 1e-10);
  assert.ok(rate(7)[1].availability < second.availability);
  assert.ok(Math.abs(second.stats.pts - first.stats.pts) < 1e-10);
  assert.equal(second.gp, 5);
  const owner = id => id === "irregular" ? "mine" : "free";
  assert.equal(freeAgentCandidates([first, second], owner, ["pts"]).length, 1);
  for (const status of ["OUT", "SUSPENSION", "INJURY_RESERVE"]) {
    steady.injuryStatus = status;
    const rows = rate(30);
    assert.equal(rows[1].player.id, "steady");
    assert.equal(rows[1].availability, 0);
    assert.deepEqual(freeAgentCandidates(rows, owner, ["pts"]), []);
  }
  steady.injuryStatus = "ACTIVE";
  assert.equal(rate(30)[0].availability, 1);
});

test("a change of club uses only the identifiable current stint and missing fixtures default to full availability", () => {
  const p = { ...player("traded", 10, 1), team: "BOS" };
  const rank = schedule => freeAgentRatings([p], dates.at(-1), 30, ["pts"], null, 0, [], schedule)[0];
  const schedule = { games: [dates[0], dates[1], "2026-11-01", dates[3], dates[4]].map(d => [d, "BOS", "NYK"]) };
  assert.equal(rank(schedule).availability, 1);
  assert.equal(rank().availability, 1);
  p.injuryStatus = "OUT";
  assert.equal(rank().availability, 0);
});

test("shooting impact reflects expected attempts and ruled-out players cannot lead a turnovers-only list", () => {
  const players = ["regular", "intermittent", "poor"].map(id => ({ ...player(id, 10, 1), team: "BOS" }));
  const end = "2026-11-18";
  players[0].games.push(line(end, 10, 1));
  for (const p of players) {
    for (const game of p.games) {
      game[7] = p.id === "poor" ? 1 : 6;
      game[8] = 10;
      game[11] = 2;
    }
  }
  const schedule = { games: [...dates, end].map(day => [day, "BOS", "NYK"]) };
  const rate = key => freeAgentRatings(players, end, 30, [key], null, 0, [], schedule);
  const shooting = rate("fg");
  assert.deepEqual(shooting.map(r => r.player.id), ["regular", "intermittent", "poor"]);
  assert.ok(Math.abs(shooting[0].stats.fg - shooting[1].stats.fg) < 1e-10);
  players[0].injuryStatus = "OUT";
  const turnovers = rate("tov");
  assert.equal(turnovers.at(-1).player.id, "regular");
  assert.equal(turnovers.at(-1).rank, 3);
  assert.deepEqual(freeAgentCandidates(turnovers, id => id === "regular" ? "free" : "mine", ["tov"]), []);
});

test("missed games can turn a mutually beneficial trade into a losing swap", () => {
  const days = Array.from({ length: 18 }, (_, i) => dateShift("2026-10-01", i));
  const players = [["give", 14, 10], ["get", 10, 14], ["home", 25, 0], ["away", 0, 25]]
    .map(([id, pts, reb]) => ({
      id, name: id, team: "NYK",
      games: (id === "get" ? days.slice(0, 5) : days)
        .map(day => [day, pts, reb, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    }));
  const selected = ["pts", "reb"];
  const owner = id => ["give", "home"].includes(id) ? "mine" : "team-a";
  function suggestsTrade(schedule) {
    const rows = weightedPlayerRows(players, days.at(-1), 7, schedule);
    const { ranked, overall } = playerRatings(rows, selected, null, 2);
    const market = new Map(overall.map(r => [r.player.id, r.score / keys.length]));
    const offers = tradeMoves(ranked, owner, { mine: "Home", "team-a": "Away" }, selected, market);
    return offers.some(m => m.outgoing.player.id === "give" && m.incoming.player.id === "get");
  }
  assert.equal(suggestsTrade(), true);
  assert.equal(suggestsTrade({ games: days.map(day => [day, "BOS", "NYK"]) }), false);
});
