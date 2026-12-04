// Generate a league with a legal two-sided trade and an available upgrade.
import assert from "node:assert/strict";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lineupFixture } from "../../test-support/lineup-fixture.mjs";
import { analyze } from "../../scripts/scheduled-analysis.mjs";

const [dataDir, outputDir] = process.argv.slice(2);
const { league, teams, pool } = lineupFixture(dataDir);
const seasonPath = join(dataDir, "season.json");
const season = JSON.parse(readFileSync(seasonPath, "utf8"));
const names = ["Jalen Brunson", "Center", "Free agent", "Guard", "Forward"];
const rebounds = [4, 8, 10, 1, 11];
const assists = [8, 4, 10, 11, 1];
for (const [i, player] of season.players.entries()) {
  player.name = names[i];
  player.games = player.games.map(([day]) => [day, 10, rebounds[i], assists[i], 1, 1, 0, 5, 10, 0, 0, 1]);
}
// Waiver players contribute to the rating pool but cannot be proposed.
for (const id of [6, 7, 8, 9]) {
  const player = structuredClone(season.players[2]);
  Object.assign(player, { id: String(id), name: "Waiver player " + id });
  season.players.push(player);
  season.raterPlayerIds.push(player.id);
  const entry = structuredClone(pool[2]);
  Object.assign(entry, { id, status: "WAIVERS" });
  entry.player.id = id;
  pool.push(entry);
}
writeFileSync(seasonPath, JSON.stringify(season));
for (const [i, team] of teams.entries()) {
  const entry = pool[i + 3];
  Object.assign(entry, { onTeamId: team.id, status: "ONTEAM", rosterLocked: false });
  team.roster.entries.push({ playerId: entry.id, lineupSlotId: 12, playerPoolEntry: entry });
}
league.settings.rosterSettings.lineupSlotCounts[11] = 2;
league.settings.scoringSettings.scoringItems = [{ statId: 6 }, { statId: 3 }];
const run = await analyze({
  dataDir, privateDir: outputDir, now: new Date("2026-12-02T12:00:00Z"),
  env: { ESPN_LEAGUE_ID: "10", ESPN_TEAM_ID: "1" },
  request: async url => {
    const scoringPeriodId = Number(url.searchParams.get("scoringPeriodId")) || league.scoringPeriodId;
    return Response.json(url.searchParams.get("view") === "kona_player_info"
      ? { scoringPeriodId, players: pool } : { ...league, scoringPeriodId });
  },
});
const { freeAgents, trades } = run.proposals;
assert.deepEqual(freeAgents.map(m => [m.outgoingId, m.incomingId]), [["4", "3"], ["1", "3"]]);
assert.ok(freeAgents[0].impact.averageGain > freeAgents[1].impact.averageGain);
assert.ok(trades.length && trades.every(move => move.opponentCategory === "ast"));
copyFileSync(run.seasonPath, join(outputDir, "proposals.json"));
