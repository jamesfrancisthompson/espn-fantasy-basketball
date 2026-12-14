import { dateShift, keys, rankWindowRows } from "../dist/model.js";
import { minimumGames, halfLifeDays } from "../dist/free-agent-ratings.js";
import { boxScoreKeys } from "../dist/league.js";
import { gamesPerPlayer } from "../dist/power-rankings.js";
import { simulateMatchup, trials } from "../dist/matchup-simulation.js";
import { clubsByDate, periodDates, projectedStarts, statId } from "./league-forecasts.mjs";
import { brier, reportedCategories } from "./league-backtest.mjs";

// Keep pre-week comparisons independent of the in-progress Matchup forecast archive.
function upcomingWeek(league, schedule, today) {
  const period = league.status.currentMatchupPeriod + 1;
  const dates = periodDates(league, schedule, period);
  if (!dates || dates.start <= today || dates.end > schedule.end || dates.start < schedule.start)
    return { notice: "Waiting for the next scoring period and its NBA fixtures." };
  const matches = league.schedule.filter(m => m.matchupPeriodId === period);
  const participants = matches.flatMap(m => [m.home?.teamId, m.away?.teamId]);
  if (!matches.length || matches.some(m => m.winner !== "UNDECIDED") ||
      new Set(participants).size !== participants.length ||
      participants.length !== league.teams.length || !league.teams.every(t => participants.includes(t.id)))
    return { notice: "Waiting for a full set of next-period league matchups." };
  const partial = schedule.incompleteWeeks?.some(day => day <= dates.end && dateShift(day, 6) >= dates.start);
  return { period, dates, matches, coverage: partial ? "provisional" : "complete" };
}

function trialInput(players, starts) {
  return {
    actual: Object.fromEntries(boxScoreKeys.map(k => [k, 0])),
    stats: { pts: 0 },
    details: players.map(p => ({
      player: { id: p.id }, games: p.games, halfLife: p.halfLife, left: p[starts],
    })),
  };
}

function issue(db, league, rosterLeague, rows, season, schedule, today, at) {
  const week = upcomingWeek(league, schedule, today);
  if (week.notice) return week.notice;
  const { dates, period, matches, coverage } = week;
  if (season.asOf >= dates.start || schedule.asOf > today) return "Waiting for dated pre-week inputs.";
  if (db.prepare("SELECT 1 FROM ranking_trials WHERE period=? AND coverage=?").get(period, coverage))
    return null;

  const settings = league.settings.scoringSettings;
  const categories = keys.filter(k => settings.scoringItems.some(item => item.statId === statId[k]));
  const roster = league.settings.rosterSettings;
  if (!settings.scoringType?.includes("CATEGOR") || !categories.length ||
      categories.length !== settings.scoringItems.length || !roster.lineupSlotCounts ||
      Object.keys(roster.lineupSlotStatLimits ?? {}).length)
    return "The league scoring or lineup settings are unsupported for this comparison.";
  const clubs = clubsByDate(schedule, dates.start, dates.end);
  if (!clubs.size) return "Waiting for confirmed NBA games for the next scoring period.";
  const pool = new Set(season.raterPlayerIds);
  const ranked = rankWindowRows([...rows.values()].filter(r => r.gp >= minimumGames), categories, pool);
  const ranks = new Map(ranked.map(r => [r.player.id, r.rank]));
  const teams = new Map();
  for (const team of rosterLeague.teams) {
    const entries = team.roster?.entries;
    if (!entries) return "Waiting for complete league rosters.";
    const { candidates } = projectedStarts(entries, rows, ranks, clubs, roster.lineupSlotCounts);
    const starts = new Map(candidates.map(p => [p.player.id, p.left]));
    const players = [];
    for (const entry of entries) {
      const id = String(entry.playerId), row = rows.get(id);
      if (row?.games.length) players.push({
        id, games: row.games, halfLife: row.halfLife ?? halfLifeDays,
        neutral: gamesPerPlayer, lineup: starts.get(id) ?? 0,
      });
    }
    if (!players.length) return "Waiting for player history for every roster.";
    teams.set(team.id, players);
  }
  if (matches.some(m => !teams.has(m.home.teamId) || !teams.has(m.away.teamId)))
    return "Waiting for matching roster and schedule team IDs.";
  const insert = db.prepare(`INSERT INTO ranking_trials
    (match_id,coverage,period,start,end,issued,home,away,inputs,forecasts)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  for (const match of matches) {
    const home = match.home.teamId, away = match.away.teamId;
    const a = teams.get(home), b = teams.get(away);
    const forecasts = { trials };
    for (const model of ["neutral", "lineup"])
      forecasts[model] = simulateMatchup(trialInput(a, model), trialInput(b, model), categories).categories;
    insert.run(match.id, coverage, period, dates.start, dates.end, at, home, away,
      JSON.stringify({ version: 1, asOf: season.asOf, scheduleAsOf: schedule.asOf,
        categories, halfLifeDays, a, b }), JSON.stringify(forecasts));
  }
  return null;
}

function grade(db, schedule, today) {
  const matches = new Map(schedule.map(match => [match.id, match]));
  const update = db.prepare("UPDATE ranking_trials SET result=? WHERE match_id=? AND coverage=?");
  for (const row of db.prepare("SELECT match_id,coverage,home,away,forecasts FROM ranking_trials WHERE end < ?").iterate(today)) {
    const match = matches.get(row.match_id);
    if (match?.home?.teamId !== row.home || match.away?.teamId !== row.away) continue;
    const keys = Object.keys(JSON.parse(row.forecasts).neutral);
    const actual = reportedCategories(match, keys);
    if (actual === undefined) continue;
    update.run(actual === null ? null : JSON.stringify(actual), row.match_id, row.coverage);
  }
}

function report(db) {
  const groups = {};
  for (const row of db.prepare("SELECT coverage,start,end,issued,forecasts,result FROM ranking_trials ORDER BY start,issued").iterate()) {
    const group = groups[row.coverage] ??= { pending: 0, graded: 0, metrics: {} };
    group.latest = { start: row.start, end: row.end, issued: row.issued };
    if (!row.result) { group.pending++; continue; }
    group.graded++;
    const forecast = JSON.parse(row.forecasts);
    for (const [category, actual] of Object.entries(JSON.parse(row.result))) {
      const neutral = brier(forecast.neutral[category], forecast.trials, actual);
      const lineup = brier(forecast.lineup[category], forecast.trials, actual);
      for (const key of ["all", category]) {
        const m = group.metrics[key] ??= { n: 0, neutral: 0, lineup: 0 };
        m.n++;
        m.neutral += neutral;
        m.lineup += lineup;
      }
    }
  }
  for (const group of Object.values(groups))
    for (const m of Object.values(group.metrics)) {
      m.neutral /= m.n;
      m.lineup /= m.n;
    }
  return groups;
}

// Called within the daily snapshot's transaction so the league cohort is atomic.
export function comparePowerForecasts(db, league, rosterLeague, rows, season, schedule, today, at) {
  db.exec(`CREATE TABLE IF NOT EXISTS ranking_trials (
    match_id INTEGER NOT NULL, coverage TEXT NOT NULL, period INTEGER NOT NULL,
    start TEXT NOT NULL, end TEXT NOT NULL, issued TEXT NOT NULL,
    home INTEGER NOT NULL, away INTEGER NOT NULL, inputs TEXT NOT NULL,
    forecasts TEXT NOT NULL, result TEXT, PRIMARY KEY(match_id,coverage))`);
  const notice = issue(db, league, rosterLeague, rows, season, schedule, today, at);
  grade(db, league.schedule, today);
  return { groups: report(db), notice };
}
