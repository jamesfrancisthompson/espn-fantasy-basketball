import { boxScoreRow, dateShift, keys, rankWindowRows } from "./model.js";
import { nbaClub } from "./league.js";

import { gameWeight, halfLifeDays } from "./recency.js";
export { halfLifeDays } from "./recency.js";

export const freeAgentModel = "availability-weighted-v1";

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

export function ruledOut(status) {
  return ["OUT", "INJURY_RESERVE", "SUSPENSION"].includes(status);
}

function participation(row, fixtures) {
  if (ruledOut(row.player.injuryStatus)) return 0;
  if (!fixtures) return 1;
  const played = new Set(row.games.map(game => game[0]));
  // A game outside the current club's calendar can belong to a prior team.
  let lastMismatch = "";
  for (const day of played)
    if (!fixtures.has(day) && day > lastMismatch) lastMismatch = day;
  let first;
  for (const day of played)
    if (day > lastMismatch && (!first || day < first)) first = day;
  if (!first) return 1;
  let appearances = 0, opportunities = 0;
  for (const [day, weight] of fixtures) {
    if (day < first) continue;
    opportunities += weight;
    if (played.has(day)) appearances += weight;
  }
  return opportunities ? appearances / opportunities : 1;
}

// Team projections can use a single appearance. Player ratings require five.
export function weightedPlayerRows(players, end, halfLife = halfLifeDays, schedule) {
  const fixtures = new Map();
  for (const [day, away, home] of schedule?.games ?? []) {
    if (day > end) continue;
    const weight = gameWeight(day, end, halfLife);
    for (const team of [nbaClub(away), nbaClub(home)]) {
      if (!fixtures.has(team)) fixtures.set(team, new Map());
      fixtures.get(team).set(day, weight);
    }
  }
  const rows = rateInputs(players, end, null, null, halfLife, 0, 1).projected;
  for (const row of rows)
    row.availability = participation(row, fixtures.get(nbaClub(row.player.team)));
  return rows;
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

export function freeAgentRatings(players, end, halfLife, selected, pool, teamCount, marketProtectedIds, schedule) {
  const rows = weightedPlayerRows(players, end, halfLife, schedule);
  return playerRatings(rows, selected, pool, teamCount, marketProtectedIds).ranked;
}
