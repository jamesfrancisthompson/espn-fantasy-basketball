import { assignSlots, boxScoreKeys, nbaClub } from "./league.js";
import { lineupRanks, modeledStarts, planLineup } from "./lineup-forecast.js";
import { createLineupTrials, exchangedRosters } from "./lineup-trials.js";
import { dateShift, winner } from "./model.js";
import { halfLifeDays } from "./recency.js";
import { teamTrialLines, trials } from "./simulation-samples.js";

function fixtureDays(schedule, start, end) {
  const days = new Map(), appearances = new Map();
  for (const [day, away, home] of schedule.games) {
    if (day < start || day > end) continue;
    if (!days.has(day)) days.set(day, new Map());
    for (const club of [away, home]) {
      const game = (appearances.get(club) ?? 0) + 1;
      appearances.set(club, game);
      // Reuse player samples by fixture number within each matchup to bound memory.
      days.get(day).set(club, game);
    }
  }
  return days;
}

function simulateSide(sampler, rows, candidates, side, days, calendar, slots, replacement) {
  const totals = new Float64Array(trials * boxScoreKeys.length);
  if (side) {
    const actual = boxScoreKeys.map(key => side.actual[key]);
    for (let i = 0; i < totals.length; i += actual.length) totals.set(actual, i);
  }
  for (const [date, clubs] of days) {
    if (side && (!replacement || date < calendar.effective || date === calendar.today)) {
      for (const id of side.starts[date] ?? []) {
        let row = rows.get(id);
        if (replacement && date >= calendar.effective && id === replacement.give) {
          const incoming = candidates.find(p => p.row.player.id === replacement.get);
          if (!incoming || !clubs.has(incoming.club) || !incoming.eligible.includes(replacement.slot)) continue;
          row = incoming.row;
        }
        sampler.addGame(totals, row, date, false);
      }
    } else {
      const lineup = assignSlots(candidates.filter(p => clubs.has(p.club)), slots);
      for (const p of lineup) sampler.addGame(totals, p.row, side ? date : clubs.get(p.club), !side);
    }
  }
  return teamTrialLines(totals);
}

const categoryResult = { a: 1, tie: 0, b: -1 };

function scoreFixture(before, after, categories) {
  let beforeWins = 0, afterWins = 0, beforeMeasured = false, afterMeasured = false;
  const counts = Object.fromEntries(categories.map(key => [key, { before: 0, after: 0, better: 0, n: 0 }]));
  for (let i = 0; i < trials; i++) {
    let beforeMargin = 0, afterMargin = 0, beforeScored = 0, afterScored = 0;
    for (const key of categories) {
      const first = categoryResult[winner(before.mine[i], before.opponent[i], key)];
      const second = categoryResult[winner(after.mine[i], after.opponent[i], key)];
      if (first != null) {
        beforeMargin += first;
        beforeScored++;
      }
      if (second != null) {
        afterMargin += second;
        afterScored++;
      }
      if (first == null || second == null) continue;
      const count = counts[key];
      count.n++;
      if (first > 0) count.before++;
      if (second > 0) count.after++;
      if (second > first) count.better++;
    }
    if (beforeScored) beforeMeasured = true;
    if (afterScored) afterMeasured = true;
    if (beforeMargin > 0) beforeWins++;
    if (afterMargin > 0) afterWins++;
  }
  return { before: beforeMeasured ? beforeWins / trials : null, after: afterMeasured ? afterWins / trials : null, counts };
}

export function compareScheduledMove(offer, rosters, rows, report, schedule, halfLife = halfLifeDays, playerPool) {
  const calendar = report?.comparisonSchedule, context = report?.tradeContext;
  if (!calendar || !schedule?.games?.length)
    return { reason: "Refresh the private league snapshot and NBA schedule to see matchup projections." };
  if (!context?.slots || !context.categories?.length || !calendar.effective || calendar.effective < calendar.today)
    return { reason: context?.reason ?? "League scoring, lineup settings or the next transaction date are unavailable." };

  const sampler = createLineupTrials(rows, context);
  const lineup = report.lineupContext;
  const ranks = lineup && lineupRanks(rows, context.categories, playerPool);
  const changed = exchangedRosters(rosters, rows, offer);
  const teams = new Map(rosters.map((team, i) => [team.id, { before: team, after: changed[i] }]));
  const categories = Object.fromEntries(context.categories.map(key =>
    [key, { before: 0, after: 0, better: 0, matches: 0 }]));
  let current, covered = 0;
  function project(id, side, days, canChange) {
    const pair = teams.get(id);
    if (!pair?.before.players.length) return null;
    const candidates = sampler.candidates(side?.lineup ?? sampler.rosterEntries(pair.before), !!side);
    if (!side && !candidates.length && !pair.before.players.every(p => rows.get(p.id)?.availability === 0)) return null;
    const before = simulateSide(sampler, rows, candidates, side, days, calendar, context.slots);
    if (pair.before === pair.after || !canChange) return { before, after: before };
    const mine = id === "mine";
    const replacement = { give: mine ? offer.outgoingId : offer.incomingId, get: mine ? offer.incomingId : offer.outgoingId };
    let next = sampler.rosterEntries(pair.after);
    const incoming = next.find(p => p.id === replacement.get);
    if (!incoming || (!incoming.eligible?.length && rows.get(replacement.get)?.availability !== 0)) return null;
    if (side) {
      const outgoing = side.lineup.find(p => p.id === replacement.give);
      if (!outgoing || side.lineup.some(p => p.id === replacement.get)) return null;
      if (lineup) {
        const teamId = mine ? report.teamId : id.slice("team-".length);
        const team = lineup.teams[teamId];
        const current = team?.players.find(player => player.id === outgoing.id);
        if (!current) return null;
        const otherTeam = mine ? offer.partnerId?.slice("team-".length) : report.teamId;
        const traded = lineup.teams[otherTeam]?.players.find(player => player.id === incoming.id);
        const player = { ...incoming, club: traded?.club ?? nbaClub(rows.get(incoming.id).player.team),
          slot: 12, locked: false, out: !incoming.eligible?.length };
        const move = { incoming: player, outgoingId: outgoing.id, effective: calendar.effective,
          lockedToday: current.locked || traded?.locked };
        const starts = modeledStarts(planLineup(lineup, team, rows, ranks, halfLife, [], move));
        const after = simulateSide(sampler, rows, candidates, { ...side, starts }, days, calendar, context.slots);
        return { before, after };
      }
      replacement.slot = outgoing.slot;
      next = side.lineup.map(entry => entry === outgoing ? incoming : entry);
    }
    const after = simulateSide(sampler, rows, sampler.candidates(next, !!side), side, days, calendar, context.slots, replacement);
    return { before, after };
  }
  for (const match of calendar.matchups) {
    const start = match.current ? calendar.today : match.start;
    if (match.current) current = { opponentId: match.opponentId, reason: "Official current scores, lineups or remaining fixtures are unavailable." };
    if (!start || !match.start || !match.end || start < schedule.start || match.end > schedule.end ||
        start > match.end || (match.current && (!match.mine || !match.opponent)) ||
        schedule.incompleteWeeks?.some(week => week <= match.end && dateShift(week, 6) >= start)) continue;
    const days = fixtureDays(schedule, start, match.end);
    if (!days.size && !match.current) continue;
    let mineSide, opponentSide;
    if (match.current) {
      mineSide = { ...match.mine, starts: match.mine.startsByHalfLife?.[halfLife] };
      opponentSide = { ...match.opponent, starts: match.opponent.startsByHalfLife?.[halfLife] };
      const starts = [mineSide.starts, opponentSide.starts];
      if (starts.some(side => !side || Object.entries(side).some(([date, ids]) =>
        ids.length && (!days.has(date) || ids.some(id => !rows.has(id)))))) continue;
      sampler.seedCurrentStarts(starts);
    }
    const canChange = [...days.keys()].some(day => day >= calendar.effective);
    const mine = project("mine", mineSide, days, canChange);
    const opponent = project(match.opponentId, opponentSide, days, canChange);
    if (!mine || !opponent) {
      if (match.current) current.reason = "Roster or player lineup eligibility is unavailable.";
      continue;
    }
    const result = scoreFixture({ mine: mine.before, opponent: opponent.before },
      { mine: mine.after, opponent: opponent.after }, context.categories);
    if (match.current) current = { opponentId: match.opponentId, start: match.start, end: match.end,
      before: result.before, after: result.after, reason: result.before == null || result.after == null ? "No scoring categories could be compared." : null };
    covered++;
    for (const [key, count] of Object.entries(result.counts)) {
      if (!count.n) continue;
      const sum = categories[key];
      sum.matches++;
      sum.before += count.before / count.n;
      sum.after += count.after / count.n;
      sum.better += count.better / count.n;
    }
  }
  for (const sum of Object.values(categories)) {
    for (const metric of ["before", "after", "better"]) sum[metric] = sum.matches ? sum[metric] / sum.matches : null;
  }
  return { current, asOf: calendar.today, effective: calendar.effective, categories, covered, scheduled: calendar.matchups.length };
}
