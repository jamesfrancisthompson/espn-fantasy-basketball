import assert from "node:assert/strict";
import test from "node:test";
import { rosterFreshness } from "../dist/feed.js";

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
