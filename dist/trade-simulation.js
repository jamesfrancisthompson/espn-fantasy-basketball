import { assignSlots, boxScoreKeys, nbaClub } from "./league.js";
import { playerRandom, samplePlayerTrials, teamTrialLines, trials } from "./simulation-samples.js";
import { createPowerRanker } from "./power-rankings.js";
import { fitPlayerBoxScore } from "./player-distributions.js";
import { limitFreeAgents } from "./moves.js";
import { winner } from "./model.js";

function winRate(home, away, categories) {
  if (!home || !away) return null;
  let wins = 0;
  for (let i = 0; i < trials; i++) {
    let margin = 0;
    for (const key of categories) {
      const result = winner(home[i], away[i], key);
      if (result === "a") margin++;
      if (result === "b") margin--;
    }
    if (margin > 0) wins++;
  }
  return wins / trials;
}

export function evaluateMoves(offers, rosters, rows, selected, context, mode) {
  if (!offers.length) return offers;
  const days = new Map();
  for (const [day, a, b] of context?.games ?? []) {
    if (!days.has(day)) days.set(day, new Set());
    days.get(day).add(a).add(b);
  }
  const samples = new Map();
  const fits = new Map();
  // Reuse the identical player-game draws across every lineup and swap.
  function gameSamples(row, date) {
    const id = row.player.id;
    const key = id + ":" + date;
    if (!samples.has(key)) {
      if (!fits.has(id)) fits.set(id, fitPlayerBoxScore(row.games, row.halfLife));
      const game = samplePlayerTrials(fits.get(id), key, 1);
      if (row.availability < 1) {
        const plays = playerRandom(key + ":availability");
        const size = boxScoreKeys.length;
        for (let i = 0; i < trials; i++)
          if (plays() >= row.availability) game.fill(0, i * size, (i + 1) * size);
      }
      samples.set(key, game);
    }
    return samples.get(key);
  }
  function simulate(team) {
    if (!days.size) return null;
    const candidates = team.players
      .flatMap((player) => {
        const row = rows.get(player.id),
          eligible = context.players[player.id] ?? context.freeAgentSlots?.[player.id];
        if (!row || row.availability === 0 || !eligible?.length) return [];
        return [{ row, club: nbaClub(player.team), eligible }];
      })
      .sort(
        (a, b) =>
          (a.row.rank ?? Infinity) - (b.row.rank ?? Infinity) ||
          a.row.player.id.localeCompare(b.row.player.id),
      );
    if (!candidates.length) {
      const allRuledOut = team.players.length && team.players.every(p => rows.get(p.id)?.availability === 0);
      if (!allRuledOut) return null;
    }
    const size = boxScoreKeys.length;
    const totals = new Float64Array(trials * size);
    for (const [date, clubs] of days) {
      for (const player of assignSlots(
        candidates.filter((c) => clubs.has(c.club)),
        context.slots,
      )) {
        const game = gameSamples(player.row, date);
        for (let i = 0; i < totals.length; i++) totals[i] += game[i];
      }
    }
    return teamTrialLines(totals);
  }
  const baseline = new Map(rosters.map((t) => [t.id, simulate(t)]));
  const opponents = rosters.filter((t) => t.id !== "mine");
  const before = new Map(
    opponents.map((t) => [
      t.id,
      winRate(baseline.get("mine"), baseline.get(t.id), context?.categories),
    ]),
  );
  function exchangedRosters(offer) {
    return rosters.map(team => {
      if (team.id !== "mine" && team.id !== offer.partnerId) return team;
      const mine = team.id === "mine";
      const give = mine ? offer.outgoingId : offer.incomingId;
      const get = mine ? offer.incomingId : offer.outgoingId;
      return { ...team, players: team.players.map(p => p.id === give ? rows.get(get).player : p) };
    });
  }
  for (const offer of offers) {
    const exchanged = exchangedRosters(offer);
    // Older snapshots only carry lineup eligibility for rostered players.
    const hasSlots = offer.partnerId || context?.freeAgentSlots?.[offer.incomingId] != null;
    const mine = hasSlots ? simulate(exchanged.find(t => t.id === "mine")) : null;
    const partner = offer.partnerId && simulate(exchanged.find(t => t.id === offer.partnerId));
    const matchups = opponents.map(t => ({
      id: t.id,
      before: before.get(t.id),
      after: winRate(mine, t.id === offer.partnerId ? partner : baseline.get(t.id), context?.categories),
    }));
    const comparable = matchups.length && matchups.every(m => m.before != null && m.after != null);
    offer.impact = {
      averageGain: comparable
        ? matchups.reduce((sum, m) => sum + m.after - m.before, 0) / matchups.length
        : null,
      matchups,
    };
  }
  // The comparison pane evaluates the chosen pair even when it hurts or has no effect.
  const ranked = mode === "preview" ? offers : offers.filter(offer => offer.impact.averageGain == null || offer.impact.averageGain > 1e-10)
    .sort((a, b) => (b.impact.averageGain ?? -Infinity) - (a.impact.averageGain ?? -Infinity) || b.gain - a.gain);
  const retained = mode === "agents" ? limitFreeAgents(ranked) : ranked;
  if (!retained.length) return retained;
  const standings = createPowerRanker(rows, selected);
  const original = standings(rosters);
  const homeBefore = original.find(team => team.id === "mine");
  for (const offer of retained) {
    const after = standings(exchangedRosters(offer));
    const homeAfter = after.find(team => team.id === "mine");
    Object.assign(offer.impact, {
      rankBefore: homeBefore.powerRank ?? null,
      rankAfter: homeAfter.powerRank ?? null,
      categories: Object.fromEntries(selected.map(key => [key, {
        rankBefore: homeBefore.ranks[key] ?? null, rankAfter: homeAfter.ranks[key] ?? null,
        before: homeBefore.scores[key] ?? null, after: homeAfter.scores[key] ?? null,
      }])),
    });
    if (offer.partnerId) {
      offer.impact.partnerBefore = original.find(team => team.id === offer.partnerId).powerRank ?? null;
      offer.impact.partnerAfter = after.find(team => team.id === offer.partnerId).powerRank ?? null;
    }
  }
  return retained;
}
