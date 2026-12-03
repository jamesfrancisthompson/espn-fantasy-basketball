import test from "node:test";
import assert from "node:assert/strict";
import { simulateTrades } from "../dist/trade-simulation.js";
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
    simulateTrades(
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
  const absent = simulateTrades([{ ...trade }], rosters, rows, ["blk"], {
    reason: "No fixtures",
  });
  assert.equal(absent[0].impact.averageGain, null);
  assert.equal(absent[0].impact.matchups[0].before, null);
  const reverse = simulateTrades(
    [{ outgoingId: "get", incomingId: "give", partnerId: "team-b", gain: 1 }],
    rosters.map((team, i) => ({ ...team, players: [players[[1, 0, 2][i]]] })),
    rows,
    ["blk"],
    context,
  );
  assert.deepEqual(reverse, []);
});
