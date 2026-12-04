import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { syncSeason } from "../scripts/sync-espn.mjs";

test("daily sync tolerates a rerun and preserves the last export on incomplete data", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "courtview-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const snapshotPath = join(directory, "season.json"),
    databasePath = join(directory, "data.sqlite");
  const games = [["2026-10-20", 2, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0]];
  const players = ["1", "2"].map((id) => ({
    id,
    name: "Player " + id,
    pos: "G",
    team: "T" + id,
    games,
  }));
  await writeFile(
    snapshotPath,
    JSON.stringify({
      asOf: "2026-10-20",
      season: "2026–27",
      source: "Seed",
      players,
    }),
  );
  let broken = false;
  const fetchJson = async (path) => {
    const date = path.match(/dates=(\d+)/)?.[1];
    const eventId = date === "20261020" ? "10" : "11";
    if (date)
      return {
        events:
          date === "20261019"
            ? []
            : [
                {
                  id: eventId,
                  season: { type: 2, year: 2027 },
                  status: { type: { completed: true, name: "STATUS_FINAL" } },
                  competitions: [
                    {
                      type: { abbreviation: "STD" },
                      competitors: players.map((p) => ({
                        team: { id: p.id },
                        score: "2",
                      })),
                    },
                  ],
                },
              ],
      };
    const id = path.split("=")[1];
    const sides = players.map((p) => ({
      team: { id: p.id, abbreviation: p.team },
      statistics: [
        {
          names: [
            "MIN",
            "PTS",
            "FG",
            "3PT",
            "FT",
            "REB",
            "AST",
            "TO",
            "STL",
            "BLK",
          ],
          athletes: [
            {
              athlete: {
                id: p.id,
                displayName: p.name,
                position: { abbreviation: "G" },
              },
              stats: ["2", "2", "1-1", "0-0", "0-0", "0", "0", "0", "0", "0"],
            },
            { didNotPlay: true },
          ],
        },
      ],
    }));
    return {
      header: { id },
      boxscore: { players: broken && id === "11" ? [] : sides },
    };
  };
  const args = {
    year: 2027,
    until: "2026-10-21",
    snapshotPath,
    databasePath,
    fetchJson,
    getRaterPool: async () =>
      new Map([
        ["1", { games: [], injuryStatus: "OUT" }],
        ["2", { games: [] }],
      ]),
  };
  broken = true;
  await assert.rejects(syncSeason(args), /Incomplete box/);
  assert.equal(JSON.parse(await readFile(snapshotPath)).asOf, "2026-10-20");
  broken = false;
  await syncSeason(args);
  const first = await readFile(snapshotPath, "utf8");
  await syncSeason(args);
  assert.equal(await readFile(snapshotPath, "utf8"), first);
  assert.deepEqual(JSON.parse(first).raterPlayerIds, ["1", "2"]);
  assert.equal(JSON.parse(first).players[0].games.length, 2);
  assert.equal(JSON.parse(first).players[0].injuryStatus, "OUT");
  const db = new DatabaseSync(databasePath);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM appearances").get().n, 4);
  db.close();
});

test("fantasy stat corrections match the event date or a verified scoring period in a seeded log", async () => {
  const { applyFantasyStats } = await import("../scripts/rater-pool.mjs");
  const line = (d) => [d, 2, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0];
  const player = { id: "1", games: [line("2026-11-30"), line("2026-12-01")] };
  const stats = { 0: 2, 6: 3, 13: 1, 14: 1 };
  const pool = new Map([
    [
      "1",
      { games: [
        { externalId: "a", scoringPeriodId: 40, stats },
        { externalId: "b", scoringPeriodId: 41, stats },
      ] },
    ],
  ]);
  applyFantasyStats([player], pool, new Map([["b", "2026-12-01"]]));
  assert.deepEqual(
    player.games.map((g) => g[2]),
    [3, 3],
  );
});
