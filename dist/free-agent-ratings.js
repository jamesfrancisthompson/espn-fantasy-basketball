import { boxScoreRow, dateShift, keys, rankWindowRows } from "./model.js";

import { gameWeight, halfLifeDays } from "./recency.js";
export { halfLifeDays } from "./recency.js";

export const freeAgentModel = "shared-half-life-v2";

export const minimumGames = 5;
export const protectRosteredPercent = 95;

// All inputs belong to one season. Only appearances through end can contribute.
export function rateInputs(
  players,
  end,
  days,
  pool,
  halfLife = halfLifeDays,
  anchor = 0,
  requiredGames = minimumGames,
) {
  const start = days == null ? "" : dateShift(end, 1 - days);
  const weights = new Map();
  const projected = [],
    season = [];
  for (const player of players) {
    if (pool && !pool.has(player.id)) continue;
    const played = [],
      recent = [];
    const all = Array(11).fill(0),
      weighted = Array(11).fill(0);
    let weightSum = 0;
    for (const game of player.games) {
      const day = game[0];
      if (day > end) continue;
      played.push(game);
      for (let k = 0; k < all.length; k++) all[k] += game[k + 1];
      if (day < start) continue;
      recent.push(game);
      if (!weights.has(day))
        weights.set(
          day,
          gameWeight(day, end, halfLife),
        );
      const w = weights.get(day);
      weightSum += w;
      for (let k = 0; k < weighted.length; k++) weighted[k] += w * game[k + 1];
    }
    if (played.length < requiredGames) continue;
    const mean = all.map((total) => total / played.length);
    season.push(boxScoreRow(player, played, mean, 1));
    if (!recent.length) continue;
    const prior = Math.min(anchor, played.length);
    const estimate = weighted.map(
      (sum, i) => (sum + prior * mean[i]) / (weightSum + prior),
    );
    projected.push({ ...boxScoreRow(player, recent, estimate, 1), halfLife });
  }
  return { projected, season };
}

// Team projections can use a single appearance. Player ratings require five.
export function weightedPlayerRows(players, end, halfLife = halfLifeDays) {
  return rateInputs(players, end, null, null, halfLife, 0, 1).projected;
}

export function playerRatings(rows, selected, pool, teamCount, marketProtectedIds = []) {
  const eligible = rows.filter(row => row.gp >= minimumGames && (!pool || pool.has(row.player.id)));
  const overall = rankWindowRows(eligible, keys);
  const keep = new Set(marketProtectedIds);
  for (const row of overall) {
    if (row.rank <= 2 * teamCount) keep.add(row.player.id);
  }
  const ranked = selected.length === keys.length ? overall : rankWindowRows(eligible, selected);
  return {
    overall,
    ranked: ranked.map(row => ({ ...row, protectedDrop: keep.has(row.player.id) })),
  };
}

export function freeAgentRatings(players, end, halfLife, selected, pool, teamCount, marketProtectedIds) {
  const rows = weightedPlayerRows(players, end, halfLife);
  return playerRatings(rows, selected, pool, teamCount, marketProtectedIds).ranked;
}
