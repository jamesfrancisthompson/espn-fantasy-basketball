import assert from "node:assert/strict";
import test from "node:test";
import { freeAgentRatings, rateInputs } from "../dist/free-agent-ratings.js";
import { freeAgentCandidates, limitFreeAgents } from "../dist/moves.js";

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
