import { winner } from "./model.js";
import { fitPlayerBoxScore } from "./player-distributions.js";
import { boxScoreKeys, samplePlayerTrials, teamTrialLines, trials } from "./simulation-samples.js";

export const powerRankingModel = "neutral-three-starts-v1";
export const gamesPerPlayer = 3;
const drawsByRow = new WeakMap();

function sampleRoster(team, byId, selected) {
  const rows = team.players.map(p => byId.get(p.id)).filter(row => row?.games.length);
  const totals = new Float64Array(trials * boxScoreKeys.length);
  for (const row of rows) {
    if (!drawsByRow.has(row)) {
      const draw = fitPlayerBoxScore(row.games, row.halfLife);
      drawsByRow.set(row, samplePlayerTrials(draw, row.player.id, gamesPerPlayer));
    }
    const values = drawsByRow.get(row);
    for (let i = 0; i < totals.length; i++) totals[i] += values[i];
  }
  const eligible = rows.length > 0 && selected.every(key =>
    (key !== "fg" && key !== "ft") || rows.some(row => row.attempts[key + "a"] > 0),
  );
  return { lines: rows.length ? teamTrialLines(totals) : [], eligible, pairs: new WeakMap() };
}

// Each entry is the first team's share against one opponent, excluding unscored trials.
function compareRosters(a, b, selected) {
  const points = Array(selected.length + 1).fill(0);
  const counts = Array(selected.length + 1).fill(0);
  const overall = selected.length;
  for (let i = 0; i < trials; i++) {
    let margin = 0, scored = 0;
    for (const [k, key] of selected.entries()) {
      const result = winner(a.lines[i], b.lines[i], key);
      if (result === "na") continue;
      const delta = result === "a" ? 1 : result === "b" ? -1 : 0;
      points[k] += (1 + delta) / 2;
      counts[k]++;
      margin += delta;
      scored++;
    }
    if (scored && a.eligible && b.eligible) {
      points[overall] += (1 + Math.sign(margin)) / 2;
      counts[overall]++;
    }
  }
  return points.map((sum, i) => counts[i] ? sum / counts[i] : null);
}

function rankColumn(table, score, setRank) {
  const measured = table.filter(team => score(team) != null)
    .sort((a, b) => score(b) - score(a));
  let place = 0;
  measured.forEach((team, index) => {
    if (!index || Math.abs(score(team) - score(measured[index - 1])) > 1e-12)
      place = index + 1;
    setRank(team, place);
  });
}

// A trade reuses every unchanged roster and every unchanged pair.
export function createPowerRanker(byId, selected) {
  const samples = new WeakMap();
  return function standings(rosters) {
    const columns = [...selected, "overall"];
    const table = rosters.map(team => ({ ...team, scores: {}, ranks: {} }));
    const opponents = rosters.map(() => ({}));
    const teams = rosters.map(team => {
      if (!samples.has(team)) samples.set(team, sampleRoster(team, byId, selected));
      return samples.get(team);
    });
    function record(index, key, score) {
      const values = table[index].scores;
      values[key] = (values[key] ?? 0) + score;
      opponents[index][key] = (opponents[index][key] ?? 0) + 1;
    }
    for (const [i, a] of teams.entries()) {
      if (!a.lines.length) continue;
      for (let j = i + 1; j < teams.length; j++) {
        const b = teams[j];
        if (!b.lines.length) continue;
        if (!a.pairs.has(b)) a.pairs.set(b, compareRosters(a, b, selected));
        a.pairs.get(b).forEach((score, k) => {
          if (score == null) return;
          record(i, columns[k], score);
          record(j, columns[k], 1 - score);
        });
      }
    }
    for (const [i, team] of table.entries()) {
      for (const key of Object.keys(team.scores))
        team.scores[key] /= opponents[i][key];
    }
    for (const key of selected)
      rankColumn(table, t => t.scores[key], (t, rank) => { t.ranks[key] = rank; });
    rankColumn(table, t => t.scores.overall, (t, rank) => { t.powerRank = rank; });
    return table;
  };
}

export function teamStandings(rosters, byId, selected) {
  return createPowerRanker(byId, selected)(rosters);
}
