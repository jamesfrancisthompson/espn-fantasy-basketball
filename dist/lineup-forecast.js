import { assignSlots } from "./league.js";
import { minimumGames } from "./free-agent-ratings.js";
import { rankWindowRows } from "./model.js";

export function lineupRanks(rows, categories, pool) {
  const eligible = [...rows.values()].filter(row => row.gp >= minimumGames);
  return new Map(rankWindowRows(eligible, categories, pool).map(row => [row.player.id, row.rank]));
}

// Every side starts with the official score and its own games-used counter.
export function planLineup(context, team, rows, ranks, halfLife, sits = []) {
  const details = team.players.map(player => ({
    player,
    games: rows.get(player.id)?.games ?? [],
    halfLife,
    excluded: sits.includes(player.id),
    dates: [],
    left: 0,
  }));
  const ordered = [...details].sort((a, b) =>
    (ranks.get(a.player.id) ?? Infinity) - (ranks.get(b.player.id) ?? Infinity));
  let used = team.used;
  for (const [day, clubs] of context.days) {
    if (context.limit != null && used >= context.limit) break;
    const slots = { ...context.slots };
    const fixed = [], open = [];
    for (const entry of ordered) {
      const player = entry.player;
      const locked = context.weekly || (day === context.today && player.locked);
      const activeSlot = player.slot >= 0 && player.slot < 12;
      if (locked && activeSlot) slots[player.slot] = Math.max(0, (slots[player.slot] ?? 0) - 1);
      if (entry.excluded || player.out || !clubs.includes(player.club)) continue;
      if (locked) {
        if (activeSlot) fixed.push(entry);
      } else {
        open.push({ eligible: player.eligible, entry });
      }
    }
    const starters = fixed.concat(assignSlots(open, slots).map(candidate => candidate.entry));
    for (const entry of starters) {
      entry.dates.push(day);
      entry.left++;
    }
    used += starters.length;
  }
  return {
    actual: team.actual,
    stats: { pts: team.actual.pts },
    details,
    excluded: details.filter(d => d.left && !d.games.length).map(d => d.player.name),
  };
}
