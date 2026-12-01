import test from "node:test";
import assert from "node:assert/strict";
import { rankPlayers, winner } from "../dist/model.js";

const g = (day, fgm, fga, to) => [
  day,
  2 * fgm,
  0,
  0,
  0,
  0,
  0,
  fgm,
  fga,
  0,
  0,
  to,
];
const a = {
  id: "a",
  name: "A",
  games: [
    g("2026-11-16", 10, 10, 0),
    g("2026-11-17", 1, 2, 1),
    g("2026-11-30", 2, 8, 1),
  ],
};
const b = { id: "b", name: "B", games: [g("2026-11-30", 2, 4, 4)] };
const absent = { id: "c", name: "C", games: [g("2026-11-01", 1, 1, 1)] };
test("inclusive lookback, weighted rates and reversed turnovers", () => {
  const [first, second] = rankPlayers([a, b, absent], "2026-11-30", 14, [
    "tov",
  ]);
  assert.equal(first.player.id, "a");
  assert.equal(first.gp, 2);
  assert.equal(first.stats.fg, 0.3);
  assert.equal(first.stats.pts, 3);
  assert.equal(second.score, -1);
  assert.equal(winner(first, second, "tov"), "a");
  assert.equal(winner(first, second, "fg"), "b");
  assert.equal(winner(first, second, "ft"), "na");
  assert.equal(rankPlayers([a, b], "2026-11-30", 7, ["fg"])[0].player.id, "b");
});
test("zero variance, tied ranks and an empty window", () => {
  const rows = rankPlayers([a, b], "2026-11-30", 14, ["stl"]);
  assert.deepEqual(
    rows.map((r) => [r.rank, r.score]),
    [
      [1, 0],
      [1, 0],
    ],
  );
  assert.equal(winner(...rows, "stl"), "tie");
  assert.deepEqual(rankPlayers([absent], "2026-11-30", 1, ["pts"]), []);
});
test("high-volume shooting creates a greater impact at the same percentage", () => {
  const players = [
    { name: "high", games: [g("2026-11-30", 8, 10, 0)] },
    { name: "low", games: [g("2026-11-30", 4, 5, 0)] },
    { name: "poor", games: [g("2026-11-30", 0, 9, 0)] },
  ];
  assert.equal(
    rankPlayers(players, "2026-11-30", 1, ["fg"])[0].player.name,
    "high",
  );
});
