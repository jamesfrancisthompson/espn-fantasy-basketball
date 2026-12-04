import test from "node:test";
import assert from "node:assert/strict";
import { tradeMoves, freeAgentCandidates, limitFreeAgents, maxTradeGap } from "../dist/moves.js";

const row = (id, pts, reb) => ({
  player: { id, name: id },
  z: { pts, reb },
  score: (pts + reb) / 2,
});
const selected = ["pts", "reb"];
const freeAgentMoves = (rows, owner, canSwap) => limitFreeAgents(freeAgentCandidates(rows, owner, selected, canSwap));
const teams = { mine: "Home", "team-a": "Opponent" };

test("each roster player gets their five strongest eligible upgrades, including shared targets", () => {
  const ratings = { claimed: 20, a: 10, b: 9, c: 8, mid: 7, d: 7, e: 6, f: 5, g: 4, low: 3 };
  const rows = Object.entries(ratings).map(([id, score]) => row(id, score, score));
  const owner = id => ({ mid: "mine", low: "mine", claimed: "team-a" })[id] ?? "free";
  const moves = freeAgentMoves(rows, owner,
    (out, inc) => !(out.player.id === "low" && inc.player.id === "a"));
  const targets = drop => moves.filter(m => m.outgoing.player.id === drop).map(m => m.incoming.player.id);
  assert.deepEqual(targets("low"), ["b", "c", "d", "e", "f"]);
  assert.deepEqual(targets("mid"), ["a", "b", "c"]);
  assert.deepEqual(freeAgentMoves(rows, () => "free"), []);
});

test("a fair trade improves each team's weak category and excludes unnamed or free players", () => {
  const rows = [
    row("give", 1, -1),
    row("homeScorer", 4, -4),
    row("get", -1, 1),
    row("awayCenter", -4, 4),
    row("unassigned", -1, 1),
    row("available", -1, 1),
  ];
  const owners = {
    give: "mine",
    homeScorer: "mine",
    get: "team-a",
    awayCenter: "team-a",
    unassigned: "other",
  };
  const owner = (id) => owners[id] ?? "free";
  const market = new Map([
    ["give", 0],
    ["get", maxTradeGap],
    ["homeScorer", 2],
    ["awayCenter", -2],
    ["unassigned", 0],
    ["available", 0],
  ]);
  const suggest = () => tradeMoves(rows, owner, teams, selected, market);
  const [offer] = suggest();
  assert.equal(suggest().length, 1);
  assert.equal(offer.outgoing.player.id, "give");
  assert.equal(offer.incoming.player.id, "get");
  assert.equal(offer.opponent, "team-a");
  assert.equal(offer.home.category, "reb");
  assert.equal(offer.away.category, "pts");
  assert.ok(offer.home.gain > 0 && offer.away.gain > 0);
  assert.deepEqual(tradeMoves(rows, owner, teams, ["pts"], market), []);
  rows.find(r => r.player.id === "get").availability = 0;
  assert.deepEqual(suggest(), []);
  rows.find(r => r.player.id === "get").availability = 1;
  market.set("get", maxTradeGap + 0.001);
  assert.deepEqual(suggest(), []);
  market.delete("get");
  assert.deepEqual(suggest(), []);
});

test("one-sided and neutral trades are never recommended even at identical season value", () => {
  const a = row("mine", 0, 0),
    b = row("other", 1, 1);
  const owner = (id) => (id === "mine" ? "mine" : "team-a");
  const market = new Map([
    ["mine", 0],
    ["other", 0],
  ]);
  assert.deepEqual(tradeMoves([a, b], owner, teams, selected, market), []);
  assert.deepEqual(
    tradeMoves([a, row("other", 0, 0)], owner, teams, selected, market),
    [],
  );
});

test("swap strength orders the entire free-agent list before batching", () => {
  const free = Array.from({ length: 26 }, (_, i) =>
    row("free-" + i, 40 - i, 40 - i),
  );
  const mine = Array.from({ length: 6 }, (_, i) => row("drop-" + i, 6 - i, 6 - i));
  const moves = freeAgentMoves([...free, ...mine], id => id.startsWith("free-") ? "free" : "mine");
  assert.equal(moves.length, 30);
  for (const outgoing of mine) {
    assert.deepEqual(
      moves.filter(m => m.outgoing === outgoing).map(m => m.incoming),
      free.slice(0, 5),
    );
  }
  const gains = moves.map(m => m.gain);
  assert.deepEqual(gains, [...gains].sort((a, b) => b - a));
});

test("a larger home improvement ranks above a more evenly divided trade gain", () => {
  const rows = [
    row("give", 2, -2),
    row("homeScorer", 12, -12),
    row("bigUpgrade", -1, 3),
    row("evenUpgrade", -2, 2),
    row("awayCenter", -12, 12),
  ];
  const owner = (id) =>
    ["give", "homeScorer"].includes(id) ? "mine" : "team-a";
  const market = new Map([
    ["give", 0],
    ["bigUpgrade", 0],
    ["evenUpgrade", 0],
  ]);
  const offers = tradeMoves(rows, owner, teams, selected, market);
  assert.deepEqual(
    offers.map((m) => [m.incoming.player.id, m.home.gain, m.away.gain]),
    [
      ["bigUpgrade", 7, 1],
      ["evenUpgrade", 4, 4],
    ],
  );
});

test("an add/drop can trade some overall rating for a larger gain in a weak category", () => {
  const give = row("give", 0, 0);
  const anchor = { ...row("anchor", 8, -8), protectedDrop: true };
  const add = row("add", -3, 2);
  assert.ok(add.score < give.score);
  const [move] = freeAgentCandidates([anchor, give, add], id => id === "add" ? "free" : "mine", selected);
  assert.equal(move.gain, 1);
  assert.equal(move.home.category, "reb");
  assert.deepEqual(move.home.shifts, { pts: { before: 8, after: 5 }, reb: { before: -8, after: -6 } });
});
