import test from "node:test";
import assert from "node:assert/strict";
import { compareScheduledMove } from "../dist/comparison-projections.js";
import { boxScoreKeys } from "../dist/league.js";
import { playerWindowRows } from "../dist/model.js";

const today = "2026-12-06", nextWeek = "2026-12-07", lastWeek = "2026-12-14";
const totals = values => Object.fromEntries(boxScoreKeys.map(key => [key, values[key] ?? 0]));
const player = (id, team, values) => ({
  id, name: id, team, games: [["2026-12-01", ...Object.values(totals(values))]],
});
function setup() {
  const drop = player("drop", "BOS", { tov: 50 });
  const add = player("add", "NYK", { reb: 50 });
  const rival = player("rival", "CHI", {});
  const rosters = [{ id: "mine", players: [drop] }, { id: "team-b", players: [rival] }];
  const rows = new Map(playerWindowRows([drop, add, rival], today, 30).map(r => [r.player.id, r]));
  const active = (id, earned) => ({ actual: totals(earned), lineup: [{ id, slot: 11, eligible: [11] }],
    startsByHalfLife: { 30: { [today]: [id] } } });
  const current = { current: true, opponentId: "team-b", start: "2026-11-30", end: today,
    mine: active("drop", { reb: 500, tov: 500 }), opponent: active("rival", {}) };
  const future = day => ({ current: false, opponentId: "team-b", start: day, end: day });
  const calendar = { today, effective: nextWeek, matchups: [current, future(nextWeek), future(lastWeek)] };
  const context = { slots: { 11: 1 }, players: { drop: [11], rival: [11] }, freeAgentSlots: { add: [11] },
    categories: ["reb", "tov", "fg"] };
  const schedule = { start: "2026-11-30", end: lastWeek, games: [
    [today, "BOS", "CHI"], [nextWeek, "BOS", "NYK"], [lastWeek, "BOS", "MIA"],
  ] };
  const report = { comparisonSchedule: calendar, tradeContext: context };
  const offer = { outgoingId: "drop", incomingId: "add" };
  return { run: () => compareScheduledMove(offer, rosters, rows, report, schedule), calendar,
    context, schedule, report, rosters, offer, rows, current, add };
}

test("a locked current matchup keeps earned totals and each remaining fixture counts once", () => {
  const { run, context } = setup();
  const result = run();
  assert.deepEqual(result, run());
  assert.equal(result.covered, 3);
  // Current: win rebounds and lose turnovers, an overall tie. Next week the
  // incoming player wins rebounds, but has no game in the final fixture.
  assert.deepEqual([result.current.before, result.current.after], [0, 0]);
  assert.deepEqual(result.categories.reb, { before: 1 / 3, after: 2 / 3, better: 1 / 3, matches: 3 });
  // Dropping the turnover-heavy player turns two losses into ties, never wins.
  assert.deepEqual(result.categories.tov, { before: 0, after: 0, better: 2 / 3, matches: 3 });
  assert.deepEqual(result.categories.fg, { before: null, after: null, better: null, matches: 0 });
  context.categories = ["reb"];
  assert.deepEqual([run().current.before, run().current.after], [1, 1]);
});

test("changes only actionable starts, exchanges the opponent roster in a trade and allows declines", () => {
  const { run, context, rosters, offer, calendar, current, add, schedule, rows } = setup();
  calendar.matchups = [current];
  current.end = nextWeek;
  context.categories = ["reb"];
  current.mine.actual = totals({});
  current.opponent.actual = totals({});
  current.opponent.lineup[0].id = "add";
  current.opponent.startsByHalfLife[30] = { [today]: [], [nextWeek]: ["add"] };
  current.mine.startsByHalfLife[30][nextWeek] = ["drop"];
  context.players.add = [11];
  rosters[1].players = [add];
  offer.partnerId = "team-b";
  assert.deepEqual([run().current.before, run().current.after, run().categories.reb.better], [0, 1, 1]);
  current.end = today;
  delete current.mine.startsByHalfLife[30][nextWeek];
  calendar.effective = today;
  current.opponent.startsByHalfLife[30] = { [today]: ["add"] };
  schedule.games[0] = [today, "BOS", "NYK"];
  assert.equal(run().current.after, 1);
  rosters.find(t => t.id === "mine").players = [add];
  rosters.find(t => t.id === "team-b").players = [rows.get("drop").player];
  Object.assign(offer, { outgoingId: "add", incomingId: "drop" });
  [current.opponent, current.mine] = [current.mine, current.opponent];
  assert.deepEqual([run().current.before, run().current.after, run().categories.reb.better], [1, 0, 0]);
});

test("discloses missing schedule inputs and excludes uncovered fixtures from category odds", () => {
  const { run, schedule, context, report, current, calendar } = setup();
  schedule.incompleteWeeks = [lastWeek];
  delete current.mine;
  let result = run();
  assert.match(result.current.reason, /scores/);
  assert.deepEqual([result.covered, result.scheduled, result.categories.reb.better], [1, 3, 1]);
  delete context.freeAgentSlots;
  result = run();
  assert.equal(result.covered, 0);
  assert.equal(result.categories.reb.better, null);
  calendar.matchups = [];
  assert.equal(run().scheduled, 0);
  delete report.comparisonSchedule;
  assert.match(run().reason, /Refresh/);
});

test("a same-day add/drop respects the synced player's lock and replans an open slot", () => {
  const { run, calendar, context, current, report, schedule } = setup();
  calendar.effective = today;
  calendar.matchups = [current];
  context.categories = ["reb"];
  schedule.games[0] = [today, "BOS", "NYK"];
  current.mine.actual = totals({});
  const starter = { ...current.mine.lineup[0], club: "BOS", locked: true };
  const team = { actual: current.mine.actual, players: [starter], used: 0 };
  report.teamId = 1;
  report.lineupContext = { today, days: [[today, ["BOS", "NYK"]]], slots: context.slots, teams: { 1: team } };

  // The free agent contributes rebounds, but cannot take a start that already locked.
  const odds = () => {
    const projection = run().current;
    return [projection.before, projection.after];
  };
  assert.deepEqual(odds(), [0, 0]);
  starter.locked = false;
  assert.deepEqual(odds(), [0, 1]);
  report.lineupContext.weekly = true;
  assert.deepEqual(odds(), [0, 0]);
});
