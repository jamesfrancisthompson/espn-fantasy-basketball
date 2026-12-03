export const boxScoreKeys = [
  "pts",
  "reb",
  "ast",
  "stl",
  "blk",
  "fg3m",
  "fgm",
  "fga",
  "ftm",
  "fta",
  "tov",
];

export const trials = 1000;

// A reproducible stream per player keeps rerenders, category filters and
// lineup comparisons on the same draws. Player IDs are unique across rosters.
export function playerRandom(id) {
  let seed = 2166136261;
  for (const char of id) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let n = Math.imul(seed ^ (seed >>> 15), seed | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

// Keep each trial's total together so the same draws can follow a traded player.
export function samplePlayerTrials(draw, seed, gamesPerTrial) {
  const random = playerRandom(seed);
  const size = boxScoreKeys.length;
  const values = new Float64Array(trials * size);
  for (let offset = 0; offset < values.length; offset += size) {
    for (let game = 0; game < gamesPerTrial; game++) {
      const line = draw(random);
      for (let k = 0; k < size; k++) values[offset + k] += line[k];
    }
  }
  return values;
}

export function teamTrialLines(totals) {
  return Array.from({ length: trials }, (_, i) => {
    const stats = Object.fromEntries(
      boxScoreKeys.map((key, k) => [key, totals[i * boxScoreKeys.length + k]]),
    );
    stats.fg = stats.fga ? stats.fgm / stats.fga : null;
    stats.ft = stats.fta ? stats.ftm / stats.fta : null;
    return { stats };
  });
}
