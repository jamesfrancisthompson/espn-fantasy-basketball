import { gameWeight } from "./recency.js";

// Each array below is a discrete probability mass function indexed by count.
function normalized(weights) {
  const sum = weights.reduce((total, value) => total + value, 0);
  return weights.map((value) => value / sum);
}

function sampler(weights) {
  let total = 0;
  const cumulative = weights.map((weight) => (total += weight));
  return (random) => {
    const target = random() * total;
    let low = 0,
      high = cumulative.length - 1;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (target < cumulative[mid]) high = mid;
      else low = mid + 1;
    }
    return low;
  };
}

// Build relative masses from the mode to avoid underflow at zero.
function countMass(values, weights) {
  const n = weights.reduce((sum, w) => sum + w, 0);
  const mean = values.reduce((sum, x, i) => sum + weights[i] * x, 0) / n;
  if (mean === 0) return [1];
  // Two Poisson degrees of freedom stabilize variance in short windows.
  const variance =
    (values.reduce((sum, x, i) => sum + weights[i] * (x - mean) ** 2, 0) + 2 * mean) / (n + 1);
  let ratio = (k) => mean / (k + 1); // P(k + 1) / P(k) for a Poisson.
  let mode = Math.floor(mean),
    limit = Infinity;
  if (variance > mean + 1e-6) {
    const shape = (mean * mean) / (variance - mean);
    const q = mean / (shape + mean);
    ratio = (k) => ((k + shape) * q) / (k + 1);
    mode = Math.max(0, Math.floor(mean - mean / shape));
  } else if (variance < mean - 1e-6) {
    limit = Math.max(
      Math.max(...values),
      Math.ceil((mean * mean) / (mean - variance)),
    );
    const p = mean / limit;
    ratio = (k) => ((limit - k) * p) / ((k + 1) * (1 - p));
    mode = Math.floor((limit + 1) * p);
  }
  const mass = [];
  mass[mode] = 1;
  for (let k = mode; k > 0; k--) mass[k - 1] = mass[k] / ratio(k - 1);
  for (let k = mode; k < limit; k++) {
    const next = mass[k] * ratio(k);
    if (next < 1e-10 && k >= mean) break;
    mass.push(next);
  }
  return normalized(mass);
}

// Fit an attempt-weighted success rate and excess within-game correlation.
// The beta-binomial adds game-to-game variability when the logs support it.
function fitSuccesses(games, made, attempted, weights) {
  let makes = 0,
    attempts = 0,
    pairs = 0,
    madePairs = 0;
  let informativeWeight = 0, informativeSquared = 0;
  for (const [i, g] of games.entries()) {
    const w = weights[i];
    if (g[attempted] > 0) {
      informativeWeight += w;
      informativeSquared += w * w;
    }
    makes += w * g[made];
    attempts += w * g[attempted];
    pairs += w * g[attempted] * (g[attempted] - 1);
    madePairs += w * g[made] * (g[made] - 1);
  }
  const p = attempts ? makes / attempts : 0;
  const informative = informativeSquared ? informativeWeight ** 2 / informativeSquared : 0;
  const rho =
    pairs && informative > 1 && p > 0 && p < 1
      ? (Math.min(1, Math.max(0, (madePairs / pairs - p * p) / (p * (1 - p)))) *
          (informative - 1)) /
        (informative + 1)
      : 0;
  const concentration = rho ? 1 / rho - 1 : 0;
  return (n) => {
    const mass = Array(n + 1).fill(0);
    if (p === 0 || p === 1 || n === 0) {
      mass[p === 1 ? n : 0] = 1;
      return mass;
    }
    // Adjacent log masses are stable even when a fitted rate is near 0 or 1.
    for (let k = 0; k < n; k++) {
      const odds = rho
        ? (k + p * concentration) / (n - k - 1 + (1 - p) * concentration)
        : p / (1 - p);
      mass[k + 1] = mass[k] + Math.log(((n - k) * odds) / (k + 1));
    }
    const peak = Math.max(...mass);
    return normalized(mass.map((log) => Math.exp(log - peak)));
  };
}

// Reorder P(attempts) P(makes | attempts) so a sampled make count can
// always be paired with a compatible attempt count.
function fitShooting(games, made, attempted, weights) {
  const volume = countMass(games.map((g) => g[attempted]), weights);
  const successes = fitSuccesses(games, made, attempted, weights);
  const makes = Array(volume.length).fill(0);
  const attemptsByMakes = makes.map(() => []);
  volume.forEach((probability, attempts) => {
    successes(attempts).forEach((conditional, count) => {
      const weight = probability * conditional;
      makes[count] += weight;
      attemptsByMakes[count].push(weight);
    });
  });
  return { makes, attempts: attemptsByMakes.map(sampler) };
}

export function fitPlayerBoxScore(games, halfLife) {
  // Scaling all weights equally leaves rates unchanged. Scaling their sum to the
  // effective sample size gives variance shrinkage the same units as game count.
  let weights = games.map(() => 1);
  if (halfLife) {
    const latest = games.reduce((date, [day]) => day > date ? day : date, games[0][0]);
    const relative = games.map(([day]) => gameWeight(day, latest, halfLife));
    const scale = relative.reduce((n, w) => n + w, 0) / relative.reduce((n, w) => n + w*w, 0);
    weights = relative.map(w => w * scale);
  }
  const independent = [2, 3, 4, 5, 11].map((index) =>
    sampler(countMass(games.map((g) => g[index]), weights)),
  );
  const field = fitShooting(games, 7, 8, weights);
  const foul = fitShooting(games, 9, 10, weights);
  const threesGivenMakes = fitSuccesses(games, 6, 7, weights);
  const maxFieldPoints = 3 * (field.makes.length - 1);
  const fieldPoints = Array(maxFieldPoints + 1).fill(0);
  const splits = fieldPoints.map(() => []);
  field.makes.forEach((probability, fgm) => {
    if (!probability) return;
    threesGivenMakes(fgm).forEach((conditional, threes) => {
      const weight = probability * conditional;
      if (!weight) return;
      const points = 2 * fgm + threes;
      fieldPoints[points] += weight;
      splits[points].push({ fgm, threes, weight });
    });
  });
  const drawSplit = splits.map((options) =>
    sampler(options.map((o) => o.weight)),
  );

  // Fit points directly, then condition the shot mix on that total.
  // Only scores reachable with this player's fitted shooting models qualify.
  const onlyTwos = games.every((g) => g[6] === 0 && g[9] === 0);
  const onlyThrees = games.every((g) => g[6] === g[7] && g[9] === 0);
  const unit = onlyTwos ? 2 : onlyThrees ? 3 : 1;
  const points = countMass(games.map((g) => g[1] / unit), weights);
  const drawFreeThrows = points.map((_, units) => {
    const pts = units * unit;
    const weights = foul.makes
      .slice(0, pts + 1)
      .map((prob, ftm) => prob * (fieldPoints[pts - ftm] ?? 0));
    if (!weights.some((weight) => weight > 0)) {
      points[units] = 0;
      return null;
    }
    return sampler(weights);
  });
  const drawPoints = sampler(points);
  return (random) => {
    const units = drawPoints(random);
    const pts = units * unit;
    const ftm = drawFreeThrows[units](random);
    const fieldScore = pts - ftm;
    const { fgm, threes } = splits[fieldScore][drawSplit[fieldScore](random)];
    // Each conditional attempts array starts at attempts == makes.
    const fga = fgm + field.attempts[fgm](random);
    const fta = ftm + foul.attempts[ftm](random);
    const [reb, ast, stl, blk, tov] = independent.map((draw) => draw(random));
    return [pts, reb, ast, stl, blk, threes, fgm, fga, ftm, fta, tov];
  };
}
