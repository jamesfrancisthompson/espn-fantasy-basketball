import { assignSlots, boxScoreKeys, nbaClub } from "./league.js";
import { samplePlayerTrials, teamTrialLines, trials } from "./simulation-samples.js";
import { createPowerRanker } from "./power-rankings.js";
import { fitPlayerBoxScore } from "./player-distributions.js";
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

export function simulateTrades(offers, rosters, rows, selected, context) {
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
      samples.set(key, samplePlayerTrials(fits.get(id), key, 1));
    }
    return samples.get(key);
  }
  function simulate(team) {
    if (!days.size) return null;
    const candidates = team.players
      .flatMap((player) => {
        const row = rows.get(player.id),
          eligible = context.players[player.id];
        if (!row || !eligible?.length) return [];
        return [{ row, club: nbaClub(player.team), eligible }];
      })
      .sort(
        (a, b) =>
          (a.row.rank ?? Infinity) - (b.row.rank ?? Infinity) ||
          a.row.player.id.localeCompare(b.row.player.id),
      );
    if (!candidates.length) return null;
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
  const standings = createPowerRanker(rows, selected);
  const ranks = (teams) =>
    new Map(
      standings(teams).map((t) => [
        t.id,
        t.powerRank ?? null,
      ]),
    );
  const original = ranks(rosters);
  const opponents = rosters.filter((t) => t.id !== "mine");
  const before = new Map(
    opponents.map((t) => [
      t.id,
      winRate(baseline.get("mine"), baseline.get(t.id), context?.categories),
    ]),
  );
  for (const offer of offers) {
    const { outgoingId, incomingId } = offer;
    const exchanged = rosters.map((t) => {
      if (t.id !== "mine" && t.id !== offer.partnerId) return t;
      const mine = t.id === "mine";
      const give = mine ? outgoingId : incomingId,
        get = mine ? incomingId : outgoingId;
      return {
        ...t,
        players: t.players.map((p) =>
          p.id === give ? rows.get(get).player : p,
        ),
      };
    });
    const after = ranks(exchanged);
    const mine = simulate(exchanged.find((t) => t.id === "mine"));
    const partner = simulate(exchanged.find((t) => t.id === offer.partnerId));
    const matchups = opponents.map((t) => ({
      id: t.id,
      before: before.get(t.id),
      after: winRate(
        mine,
        t.id === offer.partnerId ? partner : baseline.get(t.id),
        context?.categories,
      ),
    }));
    const paired = matchups.filter((m) => m.before != null && m.after != null);
    offer.impact = {
      rankBefore: original.get("mine"),
      rankAfter: after.get("mine"),
      partnerBefore: original.get(offer.partnerId),
      partnerAfter: after.get(offer.partnerId),
      averageGain:
        paired.length === opponents.length && paired.length
          ? paired.reduce((sum, m) => sum + m.after - m.before, 0) /
            paired.length
          : null,
      matchups,
    };
  }
  return offers
    .filter(
      (offer) =>
        offer.impact.averageGain == null || offer.impact.averageGain > 1e-10,
    )
    .sort(
      (a, b) =>
        (b.impact.averageGain ?? -Infinity) -
          (a.impact.averageGain ?? -Infinity) || b.gain - a.gain,
    );
}
