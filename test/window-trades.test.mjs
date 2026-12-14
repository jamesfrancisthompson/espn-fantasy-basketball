import test from "node:test";
import assert from "node:assert/strict";
import { evaluateMoves } from "../dist/trade-simulation.js";
import { playerWindowRows } from "../dist/model.js";

test("trade simulations exchange both rosters and reuse draws for every opponent", () => {
  const player = (id, blocks) => ({
    id,
    name: id,
    team: "BOS",
    games: [["2026-12-01", 0, 0, 0, 0, blocks, 0, 0, 0, 0, 0, 0]],
  });
  const players = [player("give", 0), player("get", 18), player("rival", 7)];
  const rosters = ["mine", "team-b", "team-c"].map((id, i) => ({
    id,
    name: id,
    players: [players[i]],
  }));
  const rows = new Map(
    playerWindowRows(players, "2026-12-01", 15).map((row) => [
      row.player.id,
      row,
    ]),
  );
  const context = {
    games: [["2026-12-03", "BOS", "NYK"]],
    players: { give: [11], get: [11], rival: [11] },
    slots: { 11: 1 },
    categories: ["blk"],
  };
  const run = () =>
    evaluateMoves(
      [{ outgoingId: "give", incomingId: "get", partnerId: "team-b", gain: 1 }],
      rosters,
      rows,
      ["blk"],
      context,
    );
  const [trade] = run();
  assert.deepEqual(trade, run()[0]);
  assert.deepEqual(
    [
      trade.impact.rankBefore,
      trade.impact.rankAfter,
      trade.impact.partnerBefore,
      trade.impact.partnerAfter,
    ],
    [3, 1, 1, 3],
  );
  assert.deepEqual(
    trade.impact.matchups.map((m) => m.id),
    ["team-b", "team-c"],
  );
  assert.ok(
    trade.impact.matchups[0].after > 0.99 &&
      trade.impact.matchups[1].after > 0.85,
  );
  assert.ok(trade.impact.averageGain > 0.9);
  assert.equal(rosters[0].players[0].id, "give");
  // An unavailable schedule preserves the rank comparison and supplies no probabilities.
  const absent = evaluateMoves([{ ...trade }], rosters, rows, ["blk"], {
    reason: "No fixtures",
  });
  assert.equal(absent[0].impact.averageGain, null);
  assert.equal(absent[0].impact.matchups[0].before, null);
  rows.get("get").availability = 0.4;
  const [intermittent] = run();
  assert.ok(intermittent.impact.averageGain > 0.3 && intermittent.impact.averageGain < 0.5);
  assert.deepEqual(intermittent, run()[0]);
  delete rows.get("get").availability;
  const reverse = evaluateMoves(
    [{ outgoingId: "get", incomingId: "give", partnerId: "team-b", gain: 1 }],
    rosters.map((team, i) => ({ ...team, players: [players[[1, 0, 2][i]]] })),
    rows,
    ["blk"],
    context,
  );
  assert.deepEqual(reverse, []);
  const [preview] = evaluateMoves(
    [{ outgoingId: "get", incomingId: "give", partnerId: "team-b" }],
    rosters.map((team, i) => ({ ...team, players: [players[[1, 0, 2][i]]] })),
    rows, ["blk"], context, "preview",
  );
  assert.equal(preview.impact.averageGain, -trade.impact.averageGain);
  assert.equal(preview.impact.categories.blk.after, trade.impact.categories.blk.before);
});

test("a free agent faces unchanged opponents and earns a place by simulated gain before the per-drop cap", () => {
  const player = (id, blocks, team) => ({
    id, name: id, team,
    games: [["2026-12-01", 0, 0, 0, 0, blocks, 0, 0, 0, 0, 0, 0]],
  });
  const give = player("give", 0, "BOS"), rival = player("rival", 5, "BOS");
  const free = Array.from({ length: 6 }, (_, i) => player("free" + i, 30, i === 5 ? "BOS" : "MIA"));
  const all = [give, rival, ...free];
  const rows = new Map(playerWindowRows(all, "2026-12-01", 30).map(row => [row.player.id, row]));
  const rosters = [{ id: "mine", players: [give] }, { id: "team-b", players: [rival] }];
  const offers = free.map(({ id }, i) => ({ outgoingId: give.id, incomingId: id, gain: 6 - i }));
  const context = {
    games: [["2026-12-03", "BOS", "NYK"]],
    players: { give: [11], rival: [11] },
    freeAgentSlots: Object.fromEntries(free.map(p => [p.id, [11]])),
    slots: { 11: 1 }, categories: ["blk"],
  };
  const result = evaluateMoves(offers, rosters, rows, ["blk"], context, "agents");
  assert.deepEqual(result.map(m => m.incomingId), ["free5"]);
  const [neutral] = evaluateMoves([offers[0]], rosters, rows, ["blk"], context, "preview");
  assert.equal(neutral.impact.averageGain, 0);
  const { impact } = result[0];
  assert.ok(impact.averageGain > 0.9);
  assert.ok(impact.categories.blk.after > impact.categories.blk.before);
  assert.deepEqual([impact.categories.blk.rankBefore, impact.categories.blk.rankAfter], [2, 1]);
  assert.equal(impact.partnerAfter, undefined);
  assert.equal(rosters[1].players[0], rival);
  const fallback = evaluateMoves(offers, rosters, rows, ["blk"], { ...context, freeAgentSlots: undefined }, "agents");
  assert.deepEqual(fallback.map(m => m.incomingId), free.slice(0, 5).map(p => p.id));
  assert.ok(fallback.every(m => m.impact.averageGain === null));
});
