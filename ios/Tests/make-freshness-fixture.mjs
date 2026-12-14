// Generate a sample bundle and a web feed in an empty test directory.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const directory = process.argv[2];
if (!directory) throw Error("Pass a temporary fixture directory.");
await mkdir(join(directory, "data"), { recursive: true });
const season = "2026–27";
const asOf = "2026-12-01";
const source = "Roster status test";
const days = ["2026-11-21", "2026-11-23", "2026-11-25", "2026-11-28", asOf];
const players = [1, 2, 3, 4, 5].map(id => ({
  id: String(id), name: "Player " + id, team: "NYK", pos: "SF",
  games: days.map(day => [day, 4 * id, id, id, id, id, id, id, id, id, id, 0]),
}));
const sample = { season, asOf, source, players, raterPlayerIds: players.map(player => player.id) };
const schedule = { season, asOf, source, start: asOf, end: "2026-12-07", games: [["2026-12-03", "NYK", "BOS"]] };
const scheduledLeague = {
  teams: { mine: "Web test team", "team-2": "Visiting team" },
  ownership: { "1": "other", "2": "other", "4": "team-2", "6": "mine" },
  waiverPlayerIds: ["1"],
  report: {
    team: "Web test team", at: new Date(Date.now() - 2 * 86400000).toISOString(),
    proposals: {}, notices: [], evaluation: { pending: 0, metrics: {}, bands: [] },
  },
};
const rookie = { id: "6", name: "Rookie <Six>", team: "", pos: "", games: [] };
const privateSeason = { ...sample, players: [...players, rookie], scheduledLeague };
for (const [file, data] of [
  ["data/season.json", sample],
  ["data/schedule.json", schedule],
  ["snapshot.json", { season: privateSeason, schedule }],
]) {
  await writeFile(join(directory, file), JSON.stringify(data), { flag: "wx" });
}
