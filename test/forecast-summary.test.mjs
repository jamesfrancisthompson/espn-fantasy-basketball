import assert from "node:assert/strict";
import test from "node:test";
import { scheduledMatchup } from "../dist/scheduled-matchup.js";

const prediction = {
  trials: 100, outcomes: { a: 52, b: 40, tie: 5, na: 3 }, categories: {},
  expected: { a: { stats: {} }, b: { stats: {} } }, scorelines: [],
};
const report = {
  names: { home: "Home", away: "Away" }, notices: [],
  forecast: {
    home: "home", away: "away", halfLifeDays: 30, prediction,
    dates: { start: "2026-12-07", end: "2026-12-13" },
    input: { a: { excluded: [] }, b: { excluded: [] } },
  },
  evaluation: { pending: 0, metrics: {}, bands: [] },
};

test("the headline uses the manager’s side and keeps ties and unscored outcomes distinct", () => {
  for (const [teamId, win, loss] of [["home", 52, 40], ["away", 40, 52]]) {
    const view = scheduledMatchup({ ...report, teamId }, 30);
    assert.ok(view.includes(`<dt>Your win</dt><dd>${win}.0%</dd>`));
    assert.ok(view.includes(`<dt>Loss</dt><dd>${loss}.0%</dd>`));
    assert.ok(view.includes("<dt>Tie</dt><dd>5.0%</dd>"));
    assert.ok(view.includes("<dt>Unscored</dt><dd>3.0%</dd>"));
  }
});

test("a missing prediction for the selected half-life leaves the summary unavailable", () => {
  const view = scheduledMatchup({ ...report, teamId: "home" }, 7);
  assert.match(view, /No current projection/);
  assert.doesNotMatch(view, /forecast-odds/);
});
