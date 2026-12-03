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
  assert.ok(Math.abs(second.score + Math.SQRT1_2) < 1e-12);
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

test("the rater standardizes period totals and sums the selected categories", () => {
  const regular = {
    id: "r",
    name: "Regular",
    games: [g("2026-11-29", 4, 8, 2), g("2026-11-30", 4, 8, 2)],
  };
  const spot = {
    id: "s",
    name: "Spot start",
    games: [g("2026-11-30", 6, 12, 5)],
  };
  const extra = {
    id: "x",
    name: "Outside fantasy pool",
    games: [g("2026-11-30", 30, 30, 0)],
  };
  const rows = rankPlayers(
    [regular, spot, extra],
    "2026-11-30",
    15,
    ["pts", "tov"],
    new Set(["r", "s"]),
  );
  assert.deepEqual(
    rows.map((row) => row.player.id),
    ["r", "s"],
  );
  assert.ok(rows[0].stats.pts < rows[1].stats.pts);
  assert.ok(Math.abs(rows[0].score - Math.SQRT2) < 1e-12);
  assert.equal(rows[0].score, rows[0].z.pts + rows[0].z.tov);
});

test("shooting measures the change to an eight-player baseline and leaves zero attempts neutral", () => {
  const players = [
    [8, 10],
    [3, 10],
    [1, 4],
    [0, 0],
  ].map(([m, a], i) => ({
    name: String(i),
    games: [g("2026-11-30", m, a, 0)],
  }));
  // The pool shot 12/24, so the eight-player reference team shot 24/48.
  const impact = [32 / 58 - 0.5, 27 / 58 - 0.5, 25 / 52 - 0.5, 0];
  const scale = Math.sqrt(impact.reduce((s, x) => s + x * x, 0) / 3);
  for (const r of rankPlayers(players, "2026-11-30", 7, ["fg"])) {
    assert.ok(
      Math.abs(r.score - impact[Number(r.player.name)] / scale) < 1e-12,
    );
  }
});
