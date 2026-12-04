// Ranking rows are already ordered by the active categories and half-life.
const epsilon = 1e-10;
export const freeAgentsPerDrop = 5;
export const maxTradeGap = 0.25;

export const moveEvaluationModel = "roster-fit-and-matchups-v1";

export function categoryTotals(roster, selected) {
  return Object.fromEntries(selected.map(key => [
    key, roster.reduce((sum, row) => sum + row.z[key], 0),
  ]));
}

export function freeAgentCandidates(rows, owner, selected, canSwap) {
  const mine = rows.filter(row => owner(row.player.id) === "mine");
  const free = rows.filter(row => owner(row.player.id) === "free" && row.availability !== 0);
  const totals = categoryTotals(mine, selected);
  const moves = [];
  for (const outgoing of mine) {
    if (outgoing.protectedDrop) continue;
    for (const incoming of free) {
      if (canSwap && !canSwap(outgoing, incoming)) continue;
      const home = swapImpact(totals, outgoing, incoming, selected);
      if (home.gain > epsilon) moves.push({ outgoing, incoming, home, gain: home.gain });
    }
  }
  return moves.sort((a, b) => b.gain - a.gain);
}

export function limitFreeAgents(moves) {
  const counts = new Map();
  return moves.filter(move => {
    const id = move.outgoingId ?? move.outgoing.player.id;
    const count = counts.get(id) ?? 0;
    if (count >= freeAgentsPerDrop) return false;
    counts.set(id, count + 1);
    return true;
  });
}

// A below-average category earns double credit until it reaches pool average.
function fit(value) {
  return value + Math.min(value, 0);
}

export function swapImpact(teamTotals, outgoing, incoming, selected) {
  let gain = 0,
    bestGain = 0,
    category;
  const shifts = {};
  for (const key of selected) {
    const before = teamTotals[key];
    const after = before - outgoing.z[key] + incoming.z[key];
    shifts[key] = { before, after };
    const change = fit(after) - fit(before);
    gain += change;
    if (change > bestGain) {
      bestGain = change;
      category = key;
    }
  }
  return { gain, category, shifts };
}

export function tradeMoves(
  rows,
  owner,
  teams,
  selected,
  seasonScores,
  canSwap,
  partnerModel,
) {
  const partnerKeys = partnerModel?.categories ?? selected;
  const rosters = new Map(
    Object.keys(teams).map((id) => [
      id,
      {
        players: [],
        totals: Object.fromEntries(
          (id === "mine" ? selected : partnerKeys).map((key) => [key, 0]),
        ),
      },
    ]),
  );
  for (const row of rows) {
    const team = owner(row.player.id);
    const roster = rosters.get(team);
    if (!roster) continue;
    roster.players.push(row);
    const ratings =
      team === "mine" ? row : (partnerModel?.rows.get(row.player.id) ?? row);
    for (const key of Object.keys(roster.totals))
      roster.totals[key] += ratings.z[key];
  }
  const mine = rosters.get("mine");
  const offers = [];
  for (const [opponent, other] of rosters) {
    if (opponent === "mine") continue;
    for (const outgoing of mine.players) {
      for (const incoming of other.players) {
        if (incoming.availability === 0) continue;
        const gap = Math.abs(
          seasonScores.get(outgoing.player.id) -
            seasonScores.get(incoming.player.id),
        );
        if (!Number.isFinite(gap) || gap > maxTradeGap + epsilon) continue;
        if (canSwap && !canSwap(outgoing, incoming, opponent)) continue;
        const home = swapImpact(mine.totals, outgoing, incoming, selected);
        const away = swapImpact(
          other.totals,
          partnerModel?.rows.get(incoming.player.id) ?? incoming,
          partnerModel?.rows.get(outgoing.player.id) ?? outgoing,
          partnerKeys,
        );
        if (home.gain > epsilon && away.gain > epsilon) {
          offers.push({ outgoing, incoming, opponent, home, away, gap });
        }
      }
    }
  }
  offers.sort(
    (a, b) =>
      b.home.gain - a.home.gain ||
      b.away.gain - a.away.gain ||
      a.gap - b.gap ||
      a.incoming.player.name.localeCompare(b.incoming.player.name) ||
      a.outgoing.player.name.localeCompare(b.outgoing.player.name),
  );
  return offers;
}
