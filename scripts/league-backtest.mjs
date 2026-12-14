import { statId } from "./league-forecasts.mjs";

const matchupOutcomes = new Map([["HOME", "a"], ["AWAY", "b"], ["TIE", "tie"]]);

export function initArchive(db) {
  db.exec(`PRAGMA busy_timeout=10000;
    CREATE TABLE IF NOT EXISTS observations (at TEXT PRIMARY KEY, snapshot TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS forecasts (id INTEGER PRIMARY KEY, at TEXT NOT NULL, model INTEGER NOT NULL,
      home INTEGER NOT NULL, away INTEGER NOT NULL, inputs TEXT NOT NULL, prediction TEXT NOT NULL, baseline TEXT NOT NULL, result TEXT);`);
}

export function recordRun(db, at, snapshot, forecasts, schedule, today) {
  db.prepare("INSERT OR IGNORE INTO observations VALUES (?,?)").run(
    at,
    JSON.stringify(snapshot),
  );
  const insert = db.prepare(
    "INSERT OR IGNORE INTO forecasts VALUES (?,?,2,?,?,?,?,?,NULL)",
  );
  for (const f of forecasts)
    insert.run(
      f.id,
      at,
      f.home,
      f.away,
      JSON.stringify({ ...f.input, dates: f.dates }),
      JSON.stringify(f.prediction),
      JSON.stringify(f.baseline),
    );
  const matches = new Map(schedule.map(match => [match.id, match]));
  const save = db.prepare("UPDATE forecasts SET result=? WHERE id=?");
  // Grade the probabilities actually issued. Re-reading official finals also picks up stat corrections.
  for (const row of db
    .prepare("SELECT id,home,away,inputs FROM forecasts")
    .iterate()) {
    const match = matches.get(row.id);
    if (
      !match ||
      match.home?.teamId !== row.home ||
      match.away?.teamId !== row.away
    )
      continue;
    const { categories, dates } = JSON.parse(row.inputs);
    if (dates.end >= today) continue;
    const final = reportedCategories(match, categories);
    if (final === undefined) continue;
    const result = final === null ? null : JSON.stringify({
      categories: final,
      outcome: matchupOutcomes.get(match.winner),
    });
    save.run(result, row.id);
  }
}

// null withdraws a grade. Missing or incomplete evidence leaves it as recorded.
export function reportedCategories(match, categories) {
  if (match.winner === "UNDECIDED") return null;
  if (!matchupOutcomes.has(match.winner)) return undefined;
  const final = {};
  for (const key of categories) {
    const stat = match.home.cumulativeScore?.scoreByStat?.[statId[key]];
    final[key] = { WIN: "a", LOSS: "b", TIE: "tie" }[stat?.result];
  }
  return categories.every(k => final[k]) ? final : undefined;
}

export function brier(counts, n, actual) {
  return ["a", "b", "tie", "na"].reduce(
    (sum, k) => sum + (counts[k] / n - Number(k === actual)) ** 2,
    0,
  );
}
export function backtest(db) {
  const newBands = () =>
    Array.from({ length: 5 }, (_, i) => ({
      lower: i / 5,
      n: 0,
      wins: 0,
      expected: 0,
    }));
  const metrics = {},
    calibration = {};
  let pending = 0;
  function score(key, counts, trials, base, result) {
    const m = (metrics[key] ??= { n: 0, model: 0, baseline: 0 });
    const bands = (calibration[key] ??= newBands());
    const chance = counts.a / trials;
    const band = bands[Math.min(4, Math.floor(chance * 5))];
    band.n++;
    band.wins += Number(result === "a");
    band.expected += chance;
    m.n++;
    m.model += brier(counts, trials, result);
    m.baseline += base === result ? 0 : 2;
  }
  for (const row of db
    .prepare("SELECT prediction,baseline,result FROM forecasts")
    .iterate()) {
    if (!row.result) {
      pending++;
      continue;
    }
    const p = JSON.parse(row.prediction),
      base = JSON.parse(row.baseline),
      result = JSON.parse(row.result);
    score("matchup", p.outcomes, p.trials, base.outcome, result.outcome);
    for (const [k, r] of Object.entries(result.categories))
      score(k, p.categories[k], p.trials, base.categories[k], r);
  }
  for (const m of Object.values(metrics)) {
    m.model /= m.n;
    m.baseline /= m.n;
  }
  // Flag populated high-probability bands whose mean prediction is above the
  // Wilson 95% upper bound on the observed home-win rate.
  const flags = [];
  for (const [key, bins] of Object.entries(calibration)) {
    for (const { lower, n, wins, expected } of bins) {
      if (lower < 0.6 || n < 20) continue;
      const z = 1.96,
        rate = wins / n;
      const upper =
        (rate +
          (z * z) / (2 * n) +
          z * Math.sqrt((rate * (1 - rate)) / n + (z * z) / (4 * n * n))) /
        (1 + (z * z) / n);
      if (expected / n > upper) flags.push({ key, lower, n });
    }
  }
  return {
    pending,
    metrics,
    bands: calibration.matchup ?? newBands(),
    calibration,
    flags,
  };
}

// Replay stored model inputs offline. Grade issued predictions by default so a
// future model change cannot silently rewrite the original performance record.
export function replay(db, simulate) {
  let checked = 0,
    changed = 0;
  for (const row of db
    .prepare("SELECT inputs,prediction FROM forecasts")
    .iterate()) {
    const { a, b, categories } = JSON.parse(row.inputs);
    const prediction = simulate(a, b, categories);
    checked++;
    if (JSON.stringify(prediction) !== row.prediction) changed++;
  }
  return { checked, changed, ...backtest(db) };
}
