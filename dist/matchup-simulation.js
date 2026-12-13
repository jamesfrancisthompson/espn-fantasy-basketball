import { boxScoreKeys, playerRandom, trials } from "./simulation-samples.js";
export { playerRandom, trials } from "./simulation-samples.js";
import { winner } from "./model.js";
import { fitPlayerBoxScore } from "./player-distributions.js";

const tally = () => ({ a: 0, b: 0, tie: 0, na: 0 });

function teamSampler(team) {
  const recorded = boxScoreKeys.map((key) => team.actual[key]);
  const players = team.details
    .filter((d) => !d.excluded && !d.issue && d.left > 0 && d.games.length)
    .map((d) => ({
      left: d.left,
      draw: fitPlayerBoxScore(d.games, d.halfLife),
      random: playerRandom(d.player.id),
    }));
  const sums = Object.fromEntries(boxScoreKeys.map((key) => [key, 0]));
  function draw() {
    const totals = recorded.slice();
    for (const { left, draw, random } of players) {
      for (let i = 0; i < left; i++) {
        const game = draw(random);
        for (let k = 0; k < totals.length; k++) totals[k] += game[k];
      }
    }
    const stats = Object.fromEntries(
      boxScoreKeys.map((key, i) => [key, totals[i]]),
    );
    for (const key of boxScoreKeys) sums[key] += stats[key];
    stats.fg = stats.fga ? stats.fgm / stats.fga : null;
    stats.ft = stats.fta ? stats.ftm / stats.fta : null;
    return { stats };
  }
  function expected() {
    const stats = Object.fromEntries(
      boxScoreKeys.map((key) => [key, sums[key] / trials]),
    );
    stats.fg = sums.fga ? sums.fgm / sums.fga : null;
    stats.ft = sums.fta ? sums.ftm / sums.fta : null;
    return { stats };
  }
  return { draw, expected };
}

export function simulateMatchup(a, b, selected) {
  if (!selected.length || a.stats.pts == null || b.stats.pts == null)
    return null;
  const samplerA = teamSampler(a);
  const samplerB = teamSampler(b);
  const outcomes = tally();
  const categories = Object.fromEntries(selected.map((key) => [key, tally()]));
  const scorelines = new Map();
  for (let i = 0; i < trials; i++) {
    const home = samplerA.draw();
    const away = samplerB.draw();
    const score = tally();
    for (const key of selected) {
      const side = winner(home, away, key);
      score[side]++;
      categories[key][side]++;
    }
    if (score.na === selected.length) outcomes.na++;
    else if (score.a === score.b) outcomes.tie++;
    else outcomes[score.a > score.b ? "a" : "b"]++;
    const id = [score.a, score.b, score.tie, score.na].join("-");
    if (!scorelines.has(id)) scorelines.set(id, { ...score, count: 0 });
    scorelines.get(id).count++;
  }
  return {
    trials,
    outcomes,
    expected: { a: samplerA.expected(), b: samplerB.expected() },
    categories,
    scorelines: [...scorelines.values()].sort(
      (x, y) => y.count - x.count || y.a - x.a || y.b - x.b || y.tie - x.tie,
    ),
  };
}
