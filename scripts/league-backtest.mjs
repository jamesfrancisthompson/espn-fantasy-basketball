import { majority, statId } from "./league-forecasts.mjs";

export function initArchive(db) {
  db.exec(`PRAGMA busy_timeout=10000;
    CREATE TABLE IF NOT EXISTS observations (at TEXT PRIMARY KEY, snapshot TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS forecasts (id INTEGER PRIMARY KEY, at TEXT NOT NULL, model INTEGER NOT NULL,
      home INTEGER NOT NULL, away INTEGER NOT NULL, inputs TEXT NOT NULL, prediction TEXT NOT NULL, baseline TEXT NOT NULL, result TEXT);
    CREATE TABLE IF NOT EXISTS forecast_windows (half_life INTEGER NOT NULL, matchup_id INTEGER NOT NULL REFERENCES forecasts(id),
      inputs TEXT NOT NULL, prediction TEXT NOT NULL, baseline TEXT NOT NULL, PRIMARY KEY(half_life, matchup_id));`);
}

export function recordRun(db, at, snapshotJson, forecasts, schedule, today) {
  db.prepare(`INSERT INTO observations (at, snapshot) VALUES (?, ?)
    ON CONFLICT(at) DO UPDATE SET snapshot = excluded.snapshot`).run(at, snapshotJson);
  const insert = db.prepare(
    "INSERT OR IGNORE INTO forecasts VALUES (?,?,2,?,?,?,?,?,NULL)",
  );
  const insertWindow = db.prepare(`INSERT INTO forecast_windows
    (half_life, matchup_id, inputs, prediction, baseline) VALUES (?, ?, ?, ?, ?)`);
  for (const f of forecasts) {
    const { changes } = insert.run(
      f.id,
      at,
      f.home,
      f.away,
      JSON.stringify({ ...f.input, dates: f.dates }),
      JSON.stringify(f.prediction),
      JSON.stringify(f.baseline),
    );
    // A later observation cannot supply a missing forecast at the original cutoff.
    if (!changes) continue;
    for (const [days, variant] of Object.entries(f.variants ?? {}))
      insertWindow.run(Number(days), f.id, JSON.stringify(variant.input),
        JSON.stringify(variant.prediction), JSON.stringify(variant.baseline));
  }
  const finished = new Map(
    schedule
      .filter((m) => ["HOME", "AWAY", "TIE"].includes(m.winner))
      .map((m) => [m.id, m]),
  );
  const save = db.prepare("UPDATE forecasts SET result=? WHERE id=?");
  // Grade the probabilities actually issued. Re-reading official finals also picks up stat corrections.
  for (const row of db
    .prepare("SELECT id,home,away,inputs FROM forecasts")
    .iterate()) {
    const match = finished.get(row.id);
    if (
      !match ||
      match.home?.teamId !== row.home ||
      match.away?.teamId !== row.away
    )
      continue;
    const { categories, dates } = JSON.parse(row.inputs);
    if (dates.end >= today) continue;
    const final = finalCategories(match, categories);
    if (final)
      save.run(
        JSON.stringify({
          categories: final,
          outcome: majority(Object.values(final)),
        }),
        row.id,
      );
  }
}

export function finalCategories(match, categories) {
  const final = {};
  for (const key of categories) {
    const stat = match.home.cumulativeScore?.scoreByStat?.[statId[key]];
    final[key] = { WIN: "a", LOSS: "b", TIE: "tie" }[stat?.result];
  }
  return categories.every(k => final[k]) ? final : null;
}

export function brier(counts, n, actual) {
  return ["a", "b", "tie", "na"].reduce(
    (sum, k) => sum + (counts[k] / n - Number(k === actual)) ** 2,
    0,
  );
}
export function backtest(db) {
  const league = grade(db.prepare("SELECT prediction,baseline,result FROM forecasts").iterate());
  const byHalfLife = {};
  // The offline replay opens older archives read-only, without running initArchive.
  if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='forecast_windows'").get()) {
    const samples = db.prepare(`SELECT w.prediction, w.baseline, f.result FROM forecast_windows w
      JOIN forecasts f ON f.id = w.matchup_id WHERE w.half_life = ?`);
    for (const { half_life } of db.prepare("SELECT DISTINCT half_life FROM forecast_windows").all())
      byHalfLife[half_life] = grade(samples.iterate(half_life));
  }
  return { ...league, byHalfLife };
}

const newBands = () =>
  Array.from({ length: 5 }, (_, i) => ({
    lower: i / 5,
    n: 0,
    wins: 0,
    expected: 0,
  }));

function recordWin(bandsByOutcome, key, chance, won) {
  const bands = (bandsByOutcome[key] ??= newBands());
  const band = bands[Math.min(4, Math.floor(chance * 5))];
  band.n++;
  band.wins += Number(won);
  band.expected += chance;
}

function grade(rows) {
  const metrics = {},
    calibration = {},
    awayCalibration = {};
  let pending = 0;
  function score(key, counts, trials, base, result) {
    const m = (metrics[key] ??= { n: 0, model: 0, baseline: 0 });
    recordWin(calibration, key, counts.a / trials, result === "a");
    recordWin(awayCalibration, key, counts.b / trials, result === "b");
    m.n++;
    m.model += brier(counts, trials, result);
    m.baseline += base === result ? 0 : 2;
  }
  for (const row of rows) {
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
  return {
    pending,
    metrics,
    bands: calibration.matchup ?? newBands(),
    calibration,
    flags: overconfidenceFlags(calibration),
    awayFlags: overconfidenceFlags(awayCalibration),
  };
}

// Use the same Wilson 95% upper bound for the observed win rate of either side.
function overconfidenceFlags(calibration) {
  const flags = [];
  for (const [key, bins] of Object.entries(calibration)) {
    for (const { lower, n, wins, expected } of bins) {
      // Compare win totals first. The calculated upper bound can round below 1
      // even when every favorite actually won.
      if (lower < 0.6 || n < 20 || expected <= wins) continue;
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
  return flags;
}

// Replay stored model inputs offline. Grade issued predictions by default so a
// future model change cannot silently rewrite the original performance record.
export function replay(db, simulate) {
  const evaluation = backtest(db);
  const league = checkReplay(db.prepare("SELECT inputs,prediction FROM forecasts").iterate(), simulate);
  for (const [days, window] of Object.entries(evaluation.byHalfLife)) {
    const rows = db.prepare("SELECT inputs,prediction FROM forecast_windows WHERE half_life = ?").iterate(Number(days));
    Object.assign(window, checkReplay(rows, simulate));
  }
  return { ...league, ...evaluation };
}

function checkReplay(rows, simulate) {
  let checked = 0,
    changed = 0;
  for (const row of rows) {
    const { a, b, categories } = JSON.parse(row.inputs);
    const prediction = simulate(a, b, categories);
    checked++;
    if (JSON.stringify(prediction) !== row.prediction) changed++;
  }
  return { checked, changed };
}
