import assert from "node:assert/strict";
import test from "node:test";
import { rosterFreshness, validatePair } from "../dist/feed.js";

const at = "2026-11-01T00:30:00-05:00";
const syncedAt = Date.parse(at);
const expires = Date.parse("2026-11-02T05:30:00Z");

test("a private roster ages exactly 24 hours after sync across a clock change", () => {
  for (const now of [syncedAt, expires - 1]) {
    assert.deepEqual(rosterFreshness({ at }, now), {
      label: "Current roster", syncedAt, nextChange: expires,
    });
  }
  assert.deepEqual(rosterFreshness({ at }, expires), { label: "Stale roster", syncedAt });
});

test("example and uncertain roster timestamps have distinct labels", () => {
  assert.equal(rosterFreshness(undefined, syncedAt).label, "Example league");
  for (const value of [
    undefined, null, "", "unavailable", 10, "2026-11-01", "2026-11-01T00:30:00",
    "2026-02-30T12:00:00Z",
  ]) {
    assert.deepEqual(rosterFreshness({ at: value }, syncedAt), { label: "Roster freshness unknown" });
  }
  assert.deepEqual(rosterFreshness({ at }, syncedAt - 1), {
    label: "Roster freshness unknown", syncedAt, nextChange: syncedAt,
  });
});

test("a delayed roster cannot roll back the same feed and season", () => {
  const date = "2026-11-01";
  const season = {
    season: "2026–27", asOf: date, source: "Fixture",
    players: ["1", "2"].map(id => ({
      id, name: id, team: "NYK", pos: "SF",
      games: [[date, 2, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0]],
    })),
  };
  const schedule = {
    season: season.season, asOf: date, source: "Fixture", start: date, end: date,
    games: [[date, "NYK", "BOS"]],
  };
  const roster = at => ({ ...season, scheduledLeague: { report: { at } } });
  const previous = { season: roster("2026-11-01T01:30:00-06:00"), schedule };
  const check = next => validatePair(roster(next), schedule, previous, { sameFeed: true });
  assert.throws(() => check("2026-11-01T01:45:00-05:00"), /older league roster/);
  check("2026-11-01T07:30:00Z");
  check("2026-11-01T07:31:00Z");
  previous.season = roster("2999-01-01T00:00:00Z");
  check("2026-11-01T07:30:00Z");
  previous.season = season;
  check("2026-11-01T07:30:00Z");
});
