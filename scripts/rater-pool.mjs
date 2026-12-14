import { dateShift } from "../dist/model.js";

// The league-default player pool is the one used by the public category rater.
export async function fetchRaterPool(year) {
  const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${year}/segments/0/leaguedefaults/1?view=kona_player_info`;
  const pool = new Map();
  const limit = 1000;
  for (let offset = 0; ; offset += limit) {
    const players = {
      limit,
      offset,
      sortPercOwned: { sortPriority: 1, sortAsc: false },
    };
    const response = await fetch(url, {
      headers: { "X-Fantasy-Filter": JSON.stringify({ players }) },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok)
      throw Error("ESPN fantasy player pool returned HTTP " + response.status);
    const page = (await response.json()).players;
    if (!Array.isArray(page) || (!offset && !page.length))
      throw Error("Missing ESPN fantasy player pool.");
    for (const entry of page) {
      if (!Number.isInteger(entry.id) || pool.has(String(entry.id)))
        throw Error("Invalid ESPN fantasy player pool page.");
      const games = (entry.player.stats ?? []).filter(
        (s) =>
          s.statSourceId === 0 &&
          s.statSplitTypeId === 5 &&
          s.seasonId === Number(year) &&
          s.stats?.[42] === 1,
      );
      pool.set(String(entry.id), { games, injuryStatus: entry.player.injuryStatus });
    }
    if (page.length < limit) return pool;
  }
}

// Older SQLite seeds have dated appearances without event IDs. Translate their
// scoring periods only when the known event dates agree on a calendar.
export function applyFantasyStats(players, pool, eventDates) {
  const starts = new Set();
  for (const { games } of pool.values()) {
    for (const game of games) {
      const day = eventDates.get(game.externalId);
      if (day && Number.isInteger(game.scoringPeriodId))
        starts.add(dateShift(day, 1 - game.scoringPeriodId));
    }
  }
  const start = starts.size === 1 ? [...starts][0] : null;
  const statIds = [0, 6, 3, 2, 1, 17, 13, 14, 15, 16, 11];
  for (const player of players) {
    const { games, injuryStatus } = pool.get(player.id) ?? {};
    if (injuryStatus) player.injuryStatus = injuryStatus;
    if (!games?.length) continue;
    const logs = new Map(player.games.map((line) => [line[0], line]));
    for (const game of games) {
      const day =
        eventDates.get(game.externalId) ??
        (start && Number.isInteger(game.scoringPeriodId)
          ? dateShift(start, game.scoringPeriodId - 1)
          : null);
      const line = logs.get(day);
      if (!line) continue;
      const values = statIds.map((id) => game.stats[id] ?? 0);
      const [pts, , , , , threes, fgm, fga, ftm, fta] = values;
      if (
        !values.every((n) => Number.isSafeInteger(n) && n >= 0) ||
        (!Object.hasOwn(game.stats, 0) && (line[1] > 0 || fgm || ftm)) ||
        pts !== 2 * fgm + threes + ftm ||
        threes > fgm ||
        fgm > fga ||
        ftm > fta
      )
        throw Error(
          "Invalid ESPN fantasy box score for " + player.id + " on " + day,
        );
      line.splice(1, values.length, ...values);
    }
  }
}
