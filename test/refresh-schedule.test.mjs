import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { refreshSchedule } from "../scripts/refresh-schedule.mjs";

test("an incomplete schedule never replaces the last published fixtures", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "courtview-fixtures-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const output = join(directory, "schedule.json");
  const original = JSON.stringify({ season: "2026–27", games: [] });
  await writeFile(output, original);
  const csv =
    "season,season_type,type_abbreviation,status_type_name,status_type_state,game_date,game_id,away_abbreviation,home_abbreviation\n" +
    "2027,2,STD,STATUS_SCHEDULED,pre,2026-12-01,123,NY,CHI\n";
  const url = "https://example.test/schedule.csv";
  const asset = {
    name: "nba_schedule_2027.csv",
    size: Buffer.byteLength(csv),
    digest: "sha256:" + createHash("sha256").update(csv).digest("hex"),
    browser_download_url: url,
    updated_at: "2026-12-01T12:00:00Z",
  };
  let contents = csv.slice(0, -1);
  t.mock.method(globalThis, "fetch", async (path) =>
    path === url ? new Response(contents) : Response.json({ assets: [asset] }),
  );
  await assert.rejects(
    refreshSchedule(2027, output),
    /Incomplete or changed schedule download/,
  );
  contents = csv;
  await assert.rejects(
    refreshSchedule(2027, output),
    /Incomplete NBA season schedule/,
  );
  assert.equal(await readFile(output, "utf8"), original);
});
