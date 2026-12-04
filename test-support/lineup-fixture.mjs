import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { statId } from "../scripts/league-forecasts.mjs";

export function lineupFixture(dir) {
  mkdirSync(dir, { recursive: true });
  const ids = [1, 2, 3, 4, 5];
  const pool = ids.map((id) => ({
    id,
    onTeamId: id <= 2 ? id : 0,
    status: id < 3 ? "ONTEAM" : id === 4 ? "WAIVERS" : "FREEAGENT",
    rosterLocked: id === 5,
    player: {
      id,
      fullName: "Player " + id,
      eligibleSlots: [11, 12],
      defaultPositionId: 3,
      droppable: true,
    },
  }));
  const teams = pool
    .slice(0, 2)
    .map((p) => ({
      id: p.id,
      name: "Club <" + p.id + ">",
      roster: {
        entries: [{ playerId: p.id, lineupSlotId: 11, playerPoolEntry: p }],
      },
    }));
  const scores = Object.fromEntries(
    Object.values(statId).map((id) => [id, { score: 3, result: "TIE" }]),
  );
  const home = { teamId: 1, cumulativeScore: { scoreByStat: scores } };
  const away = {
    teamId: 2,
    cumulativeScore: { scoreByStat: structuredClone(scores) },
  };
  const match = { id: 90, matchupPeriodId: 7, winner: "UNDECIDED", home, away };
  const league = {
    id: 10,
    seasonId: 2027,
    teams,
    schedule: [match],
    scoringPeriodId: 44,
    status: { currentMatchupPeriod: 7, firstScoringPeriod: 1, transactionScoringPeriod: 45 },
    settings: {
      size: 2,
      rosterSettings: {
        lineupSlotCounts: { 11: 1, 12: 1 },
        isUsingUndroppableList: true,
      },
      tradeSettings: {},
      acquisitionSettings: {},
      scheduleSettings: { periodTypeId: 2, matchupPeriods: { 7: [7], 8: [8] } },
      scoringSettings: {
        scoringType: "H2H_MOST_CATEGORIES",
        scoringItems: [{ statId: 0 }, { statId: 11 }],
      },
    },
  };
  const players = ids.map((id) => ({
    id: String(id),
    pos: "SF",
    team: "NYK",
    name: "Player " + id,
    games: ["2026-11-21", "2026-11-23", "2026-11-25", "2026-11-28", "2026-12-01"].map(day => [day, 4 * id, id, id, id, id, id, id, id, id, id, 0]),
  }));
  writeFileSync(
    join(dir, "season.json"),
    JSON.stringify({
      season: "2026–27",
      source: "test",
      asOf: "2026-12-01",
      players,
      raterPlayerIds: ids.map(String),
    }),
  );
  writeFileSync(
    join(dir, "schedule.json"),
    JSON.stringify({
      season: "2026–27",
      source: "Fixture calendar",
      asOf: "2026-12-01",
      start: "2026-10-19",
      end: "2027-04-11",
      games: [
        ["2026-10-20", "NYK", "BOS"],
        ["2026-12-03", "NYK", "BOS"],
      ],
    }),
  );
  return { league, match, teams, pool, scores, players };
}
