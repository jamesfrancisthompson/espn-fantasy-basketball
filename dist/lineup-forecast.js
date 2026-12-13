import { assignSlots, boxScoreKeys } from "./league.js";
import { minimumGames } from "./free-agent-ratings.js";
import { rankWindowRows } from "./model.js";

export function lineupRanks(rows, categories, pool) {
  const eligible = [...rows.values()].filter(row => row.gp >= minimumGames);
  return new Map(rankWindowRows(eligible, categories, pool).map(row => [row.player.id, row.rank]));
}

// The explorer offers a hypothetical seven-day period using the last synced rosters.
export function upcomingLineup(context, games, start, end) {
  const clubs = new Map();
  for (const [day, away, home] of games) {
    if (day < start || day > end) continue;
    if (!clubs.has(day)) clubs.set(day, []);
    clubs.get(day).push(away, home);
  }
  const actual = Object.fromEntries(boxScoreKeys.map(key => [key, 0]));
  const teams = Object.fromEntries(Object.entries(context.teams)
    .map(([id, team]) => [id, { ...team, actual, used: 0 }]));
  return {
    ...context, start, end, today: null, teams,
    days: [...clubs].sort(([a], [b]) => a.localeCompare(b)),
    limit: context.limitPerDay == null ? null : Math.round(context.limitPerDay * 7),
  };
}

// Every side starts with the official score and its own games-used counter.
export function planLineup(context, team, rows, ranks, halfLife, sits = [], move) {
  const detail = player => ({
    player,
    games: rows.get(player.id)?.games ?? [],
    halfLife,
    excluded: sits.includes(player.id),
    dates: [],
    left: 0,
  });
  const details = team.players.map(detail);
  const order = entries => [...entries].sort((a, b) =>
    (ranks.get(a.player.id) ?? Infinity) - (ranks.get(b.player.id) ?? Infinity));
  const original = order(details);
  let changed;
  if (move && !context.weekly) {
    const incoming = detail(move.incoming);
    changed = order(details.map(entry => entry.player.id === move.outgoingId ? incoming : entry));
    details.push(incoming);
  }
  let used = team.used;
  for (const [day, clubs] of context.days) {
    if (context.limit != null && used >= context.limit) break;
    const slots = { ...context.slots };
    const fixed = [], open = [];
    const applyMove = changed && day >= move.effective && !(day === context.today && move.lockedToday);
    for (const entry of applyMove ? changed : original) {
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

// Only starts with a fitted player distribution contribute to the published odds.
export function modeledStarts(plan) {
  const starts = {};
  for (const entry of plan.details) {
    if (!entry.games.length) continue;
    for (const day of entry.dates) (starts[day] ??= []).push(entry.player.id);
  }
  return starts;
}
