import { lineupRanks, modeledStarts, planLineup } from "../dist/lineup-forecast.js";
import {
  dateShift,
  keys,

  winner,
} from "../dist/model.js";
import { ruledOut, weightedPlayerRows, halfLifeDays } from "../dist/free-agent-ratings.js";
export { assignSlots } from "../dist/league.js";
import { assignSlots, boxScoreKeys, monday, nbaClub } from "../dist/league.js";
import { simulateMatchup } from "../dist/matchup-simulation.js";

export const statId = {
  pts: 0,
  blk: 1,
  stl: 2,
  ast: 3,
  reb: 6,
  tov: 11,
  fgm: 13,
  fga: 14,
  ftm: 15,
  fta: 16,
  fg3m: 17,
  fg: 19,
  ft: 20,
};
export function periodDates(
  league,
  schedule,
  period = league.status.currentMatchupPeriod,
) {
  // ESPN's weekly schedule maps matchup IDs to one or more fantasy weeks.
  const weeks = league.settings.scheduleSettings.matchupPeriods?.[period];
  if (league.settings.scheduleSettings.periodTypeId !== 2 || !weeks?.length)
    return null;
  const first = schedule.games.reduce(
    (d, [day]) => (day < d ? day : d),
    schedule.games[0][0],
  );
  const start = monday(first);
  return {
    start: dateShift(start, (weeks[0] - 1) * 7),
    end: dateShift(start, weeks.at(-1) * 7 - 1),
  };
}

function actualScore(side, categories, firstDay) {
  const table = side.cumulativeScore?.scoreByStat ?? {};
  const score = (key) => table[statId[key]]?.score;
  const actual = {};
  for (const key of boxScoreKeys) {
    let value = score(key);
    if (
      key === "reb" &&
      value == null &&
      Number.isFinite(table[4]?.score) &&
      Number.isFinite(table[5]?.score)
    )
      value = table[4].score + table[5].score;
    const category = ["fgm", "fga", "ftm", "fta"].includes(key)
      ? key.slice(0, 2)
      : key;
    if (!Number.isFinite(value) && categories.includes(category) && !firstDay)
      return null;
    actual[key] = value ?? 0;
  }
  return actual;
}

export function transactionDates(league, schedule) {
  const first = schedule.games.reduce(
    (min, [d]) => (d < min ? d : min),
    schedule.games[0][0],
  );
  const offset = league.scoringPeriodId - league.status.firstScoringPeriod;
  if (!Number.isInteger(offset)) return {};
  const start = dateShift(first, offset);
  for (const period of Object.keys(
    league.settings.scheduleSettings.matchupPeriods ?? {},
  )) {
    const dates = periodDates(league, schedule, period);
    if (dates && dates.start <= start && start <= dates.end)
      return { start, dates, period };
  }
  return { start };
}

export function tradeContext(league, schedule, today, pool) {
  const settings = league.settings;
  const scoring = settings.scoringSettings;
  const categories = keys.filter((key) =>
    scoring.scoringItems.some((item) => item.statId === statId[key]),
  );
  const unavailable = (reason) => ({ reason });
  if (
    !scoring.scoringType?.includes("CATEGOR") ||
    categories.length !== scoring.scoringItems.length
  )
    return unavailable("This league uses unsupported scoring categories.");
  const slots = settings.rosterSettings.lineupSlotCounts;
  if (
    !slots ||
    Object.keys(settings.rosterSettings.lineupSlotStatLimits ?? {}).length
  )
    return unavailable("This league’s lineup limits are unsupported.");
  const players = {};
  for (const team of league.teams) {
    for (const entry of team.roster.entries) {
      const info = entry.playerPoolEntry.player;
      if (
        entry.lineupSlotId !== 13 &&
        !ruledOut(info.injuryStatus)
      )
        players[entry.playerId] = info.eligibleSlots ?? [];
    }
  }
  const freeAgentSlots = {};
  for (const [id, entry] of pool) {
    if (entry.status !== "FREEAGENT") continue;
    const info = entry.player;
    if (info?.eligibleSlots?.length) {
      freeAgentSlots[id] = ruledOut(info.injuryStatus)
        ? [] : info.eligibleSlots;
    }
  }
  const lineups = { players, freeAgentSlots, slots, categories };
  const { start, dates } = transactionDates(league, schedule);
  if (!start || start < today)
    return { ...lineups, reason: "ESPN has not advanced to the next transaction date." };
  if (
    !dates ||
    dates.end > schedule.end ||
    schedule.incompleteWeeks?.some(
      (w) => w <= dates.end && dateShift(w, 6) >= start,
    )
  )
    return { ...lineups, reason: "The upcoming matchup schedule is incomplete." };
  const games = schedule.games.filter(([d]) => d >= start && d <= dates.end);
  if (!games.length)
    return { ...lineups, reason: "No scheduled games remain in this period." };
  return { ...lineups, start, end: dates.end, games };
}

function scoringLineup(side, roster, rows) {
  const entries = side.rosterForCurrentScoringPeriod?.entries ?? roster;
  if (!entries) return null;
  const current = new Map(roster?.map(r => [r.playerId, r.playerPoolEntry]));
  return entries.map(entry => {
    const id = String(entry.playerId);
    const pool = entry.playerPoolEntry;
    const currentPool = current.get(entry.playerId);
    const info = { ...currentPool?.player, ...pool?.player };
    return {
      id, name: info.fullName ?? rows?.get(id)?.player.name ?? id,
      club: proClubs[info.proTeamId] ?? nbaClub(rows?.get(id)?.player.team),
      slot: entry.lineupSlotId, eligible: info.eligibleSlots ?? [],
      locked: pool?.lineupLocked ?? currentPool?.lineupLocked ?? true,
      out: entry.lineupSlotId === 13 || ruledOut(info.injuryStatus),
    };
  });
}

// Keep only the manager’s assigned fixtures and the scoring-day inputs needed for a preview.
export function comparisonSchedule(league, schedule, today, teamId, effective, forecast, startsByHalfLife) {
  const currentPeriod = league.status.currentMatchupPeriod;
  const matchups = [];
  function currentSide(side, key) {
    const roster = league.teams.find(team => team.id === side.teamId)?.roster?.entries;
    const players = scoringLineup(side, roster);
    if (!players) return null;
    return {
      actual: forecast.input[key].actual,
      lineup: players.map(({ id, slot, eligible, out }) => ({ id, slot, eligible: out ? [] : eligible })),
      startsByHalfLife: Object.fromEntries(Object.entries(startsByHalfLife).map(([life, starts]) => [life, starts[key]])),
    };
  }
  for (const match of league.schedule) {
    if (match.matchupPeriodId < currentPeriod || match.winner !== "UNDECIDED") continue;
    const home = match.home?.teamId === teamId;
    const mine = home ? match.home : match.away;
    const other = home ? match.away : match.home;
    if (mine?.teamId !== teamId || !(other?.teamId > 0)) continue;
    const current = match.matchupPeriodId === currentPeriod;
    const fixture = { ...periodDates(league, schedule, match.matchupPeriodId),
      current, opponentId: "team-" + other.teamId };
    if (current && forecast?.id === match.id) {
      fixture.mine = currentSide(mine, home ? "a" : "b");
      fixture.opponent = currentSide(other, home ? "b" : "a");
    }
    matchups.push(fixture);
  }
  return { today, effective, matchups };
}

export function clubsByDate(schedule, start, end) {
  const clubs = new Map();
  for (const [day, a, b] of schedule.games) {
    if (day < start || day > end) continue;
    if (!clubs.has(day)) clubs.set(day, new Set());
    clubs.get(day).add(a).add(b);
  }
  return clubs;
}

export function projectedStarts(entries, rows, ranks, clubs, slots, lockedDay) {
  const candidates = [],
    excluded = [];
  for (const entry of entries) {
    const info = entry.playerPoolEntry.player,
      id = String(entry.playerId);
    if (
      entry.lineupSlotId === 13 ||
      ruledOut(info.injuryStatus)
    )
      continue;
    const row = rows.get(id);
    if (!row || !info.eligibleSlots) {
      excluded.push(info.fullName ?? id);
      continue;
    }
    candidates.push({
      player: { id },
      games: row.games,
      eligible: info.eligibleSlots,
      slot: entry.lineupSlotId,
      club: nbaClub(row.player.team),
      rank: ranks.get(id) ?? Infinity,
      left: 0,
    });
  }
  candidates.sort((a, b) => a.rank - b.rank);
  const starts = {};
  for (const [day, scheduled] of clubs) {
    const playing = candidates.filter((c) => scheduled.has(c.club));
    const lineup =
      day === lockedDay
        ? playing.filter((c) => c.slot < 12)
        : assignSlots(playing, slots);
    starts[day] = lineup.map(p => p.player.id);
    for (const player of lineup) player.left++;
  }
  return { candidates, excluded, starts };
}

const proClubs = [
  "FA", "ATL", "BOS", "NOP", "CHI", "CLE", "DAL", "DEN", "DET", "GSW", "HOU",
  "IND", "LAC", "LAL", "MIA", "MIL", "MIN", "BKN", "NYK", "ORL", "PHI",
  "PHX", "POR", "SAC", "SAS", "OKC", "UTA", "WAS", "TOR", "MEM", "CHA",
];

export function buildForecasts(league, season, schedule, today, halfLife = halfLifeDays, onlyTeam) {
  const items = league.settings.scoringSettings.scoringItems;
  const cats = keys.filter((k) =>
    items.some((item) => item.statId === statId[k]),
  );
  const dates = periodDates(league, schedule);
  const forecasts = [],
    notices = [];
  const issue = (message) => ({
    forecasts,
    notices: [...notices, message],
    categories: cats,
  });
  if (
    !league.settings.scoringSettings.scoringType?.includes("CATEGOR") ||
    !cats.length
  )
    return issue("Matchup projection requires head-to-head categories.");
  if (cats.length < items.length)
    notices.push(
      "Probabilities and backtests cover only the listed categories.",
    );
  if (
    !dates ||
    today < dates.start ||
    today > dates.end ||
    dates.end > schedule.end ||
    schedule.incompleteWeeks?.some(
      (w) => w <= dates.end && dateShift(w, 6) >= today,
    )
  )
    return issue("The matchup dates or remaining NBA fixtures are incomplete.");
  const firstGameDay = schedule.games.reduce(
    (first, [d]) => (d < first ? d : first),
    schedule.games[0][0],
  );
  if (
    dateShift(
      firstGameDay,
      league.scoringPeriodId - league.status.firstScoringPeriod,
    ) !== today
  )
    return issue(
      "ESPN scoring day and the game calendar have not aligned yet.",
    );
  const roster = league.settings.rosterSettings;
  const limits = Object.entries(roster.lineupSlotStatLimits ?? {});
  // ESPN basketball uses slot 15 (all players), stat 42 (games played),
  // and stores the H2H limit per scoring day.
  if (!roster.lineupSlotCounts || limits.some(([slot, limit]) =>
    slot !== "15" || limit?.statId !== 42 || !Number.isFinite(limit.limitValue) || limit.limitValue < 0))
    return issue("Projection unavailable for this league’s lineup limits.");
  const start = dates.start < firstGameDay ? firstGameDay : dates.start;
  const daysInPeriod = (Date.parse(dates.end) - Date.parse(start)) / 86400000 + 1;
  const limitPerDay = limits[0]?.[1].limitValue ?? null;
  const context = {
    ...dates, today, categories: cats, slots: roster.lineupSlotCounts,
    weekly: roster.lineupLocktimeType === "FIRSTGAME_WEEKLY",
    limitPerDay,
    limit: limitPerDay == null ? null : Math.round(limitPerDay * daysInPeriod),
    days: [...clubsByDate(schedule, today, dates.end)]
      .sort(([a], [b]) => a.localeCompare(b)).map(([day, clubs]) => [day, [...clubs]]),
    teams: {},
  };
  const projections = weightedPlayerRows(season.players, season.asOf, halfLife, schedule);
  const rows = new Map(projections.map(row => [row.player.id, row]));
  const ranks = lineupRanks(rows, cats, new Set(season.raterPlayerIds));
  const teams = new Map(league.teams.map(t => [t.id, t]));
  function project(side) {
    const firstDay = today === start;
    const actual = actualScore(side, cats, firstDay);
    const roster = teams.get(side.teamId)?.roster?.entries;
    const players = scoringLineup(side, roster, rows);
    if (!actual || !players) return null;
    const counter = side.cumulativeScore?.statBySlot?.[15];
    const used = counter?.statId === 42 ? counter.value : firstDay && !counter ? 0 : null;
    if (context.limit != null && (!Number.isSafeInteger(used) || used < 0)) return null;
    const team = { players, actual, used: used ?? 0 };
    context.teams[side.teamId] = team;
    const plan = planLineup(context, team, rows, ranks, halfLife);
    const starts = modeledStarts(plan);
    // Keep archived replay inputs compact and compatible with earlier runs.
    plan.details = plan.details.filter(d => d.left && d.games.length)
      .map(({ player, left, games }) => ({ player: { id: player.id }, left, games, halfLife }));
    return { ...plan, starts };
  }
  for (const match of league.schedule) {
    if (
      match.matchupPeriodId !== league.status.currentMatchupPeriod ||
      !match.home ||
      !match.away ||
      (onlyTeam != null && match.home.teamId !== onlyTeam && match.away.teamId !== onlyTeam) ||
      match.winner !== "UNDECIDED"
    )
      continue;
    const home = project(match.home), away = project(match.away);
    if (!home || !away) {
      notices.push(
        "Missing official category totals, games-used counter or lineup for matchup " +
          match.id +
          ".",
      );
      continue;
    }
    const { starts: homeStarts, ...a } = home;
    const { starts: awayStarts, ...b } = away;
    const input = { a, b, categories: cats };
    forecasts.push({
      id: match.id,
      home: match.home.teamId,
      away: match.away.teamId,
      dates,
      input,
      starts: { a: homeStarts, b: awayStarts },
      prediction: simulateMatchup(a, b, cats),
      baseline: baseline(input, dateShift(season.asOf, -14)),
    });
  }
  return { forecasts, notices, categories: cats, context };
}

export function majority(results) {
  const a = results.filter((r) => r === "a").length,
    b = results.filter((r) => r === "b").length;
  return results.every((r) => r === "na")
    ? "na"
    : a === b
      ? "tie"
      : a > b
        ? "a"
        : "b";
}

function baseline({ a, b, categories }, start) {
  function expected(team) {
    const stats = { ...team.actual };
    for (const detail of team.details) {
      const games = detail.games.filter(([day]) => day >= start);
      if (!games.length) continue;
      boxScoreKeys.forEach((key, i) => {
        stats[key] +=
          (detail.left * games.reduce((n, g) => n + g[i + 1], 0)) / games.length;
      });
    }
    for (const k of ["fg", "ft"])
      stats[k] = stats[k + "a"] ? stats[k + "m"] / stats[k + "a"] : null;
    return { stats };
  }
  const home = expected(a),
    away = expected(b);
  const results = Object.fromEntries(
    categories.map((k) => [k, winner(home, away, k)]),
  );
  return { categories: results, outcome: majority(Object.values(results)) };
}
