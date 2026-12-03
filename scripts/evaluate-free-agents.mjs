// Run on one season at a time. Input is a Courtview snapshot or hoopR player-box CSV.
import { readFileSync } from "node:fs";
import { readCsv } from "./refresh-data.mjs";
import {
  dateShift,
  keys,
  playerWindowRows,
  rankWindowRows,
} from "../dist/model.js";
import { freeAgentCandidates, limitFreeAgents } from "../dist/moves.js";
import { rateInputs, halfLifeDays } from "../dist/free-agent-ratings.js";

function load(path) {
  const raw = readFileSync(path, "utf8");
  if (!path.endsWith(".csv")) return JSON.parse(raw).players;
  const fields =
    "points rebounds assists steals blocks three_point_field_goals_made field_goals_made field_goals_attempted free_throws_made free_throws_attempted turnovers".split(
      " ",
    );
  const players = new Map(),
    seen = new Set();
  for (const r of readCsv(raw)) {
    const id = r.athlete_id,
      game = id + "/" + r.game_id;
    if (
      r.season_type !== "2" ||
      r.did_not_play.toLowerCase() === "true" ||
      seen.has(game)
    )
      continue;
    if (!fields.every((k) => r[k] !== "" && Number.isFinite(Number(r[k]))))
      continue;
    seen.add(game);
    if (!players.has(id))
      players.set(id, { id, name: r.athlete_display_name, games: [] });
    players
      .get(id)
      .games.push([r.game_date, ...fields.map((k) => Number(r[k]))]);
  }
  return [...players.values()];
}

function perGame(row) {
  const rates = (values) =>
    Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v / row.gp]));
  return { ...row, totals: rates(row.totals), attempts: rates(row.attempts) };
}

// Spearman ranks within the common scored cohort, with midranks for ties.
function midranks(rows) {
  const ranks = new Map();
  for (let i = 0; i < rows.length;) {
    let j = i + 1;
    while (j < rows.length && Math.abs(rows[j].score - rows[i].score) < 1e-10)
      j++;
    for (let k = i; k < j; k++) ranks.set(rows[k].player.id, (i + j - 1) / 2);
    i = j;
  }
  return ranks;
}
function correlation(predictions, results) {
  const truth = midranks(results);
  const forecast = midranks(
    predictions.filter((row) => truth.has(row.player.id)),
  );
  const center = (truth.size - 1) / 2;
  let cross = 0,
    x2 = 0,
    y2 = 0;
  for (const [id, rank] of truth) {
    const x = forecast.get(id) - center,
      y = rank - center;
    cross += x * y;
    x2 += x * x;
    y2 += y * y;
  }
  return x2 && y2 ? cross / Math.sqrt(x2 * y2) : null;
}

// Historical fantasy rosters are unavailable. Use season per-game ranks to define
// a 12-team proxy pool, then score the old Blocks-only offers over the next month.
function checkStarDrops(players, first, last) {
  let evaluated = 0,
    lostOverall = 0,
    missing = 0,
    cutoffs = 0;
  for (
    let end = dateShift(first, 27);
    dateShift(end, 28) <= last;
    end = dateShift(end, 28)
  ) {
    cutoffs++;
    const season = playerWindowRows(players, end, 366)
      .filter((r) => r.gp >= 5)
      .map(perGame);
    const owners = new Map(
      rankWindowRows(season, keys).map((r) => [
        r.player.id,
        r.rank <= 24
          ? "mine"
          : r.rank > 144 && r.rank <= 250
            ? "free"
            : "other",
      ]),
    );
    const offers = limitFreeAgents(freeAgentCandidates(
      rankWindowRows(playerWindowRows(players, end, 15), ["blk"]),
      (id) => owners.get(id), ["blk"],
    ));
    const outcomes = rankWindowRows(
      playerWindowRows(players, dateShift(end, 28), 28)
        .filter((r) => r.gp >= 3)
        .map(perGame),
      keys,
    );
    const future = new Map(outcomes.map((r) => [r.player.id, r.score]));
    for (const { outgoing, incoming } of offers) {
      const give = future.get(outgoing.player.id),
        add = future.get(incoming.player.id);
      if (give == null || add == null) {
        missing++;
        continue;
      }
      evaluated++;
      if (add < give) lostOverall++;
    }
  }
  return { cutoffs, evaluated, lostOverall, missing };
}

const [path, mode = "test", window = "15"] = process.argv.slice(2);
if (!path)
  throw Error(
    "Pass a season CSV or JSON, tune or test, and optional window days.",
  );
const days = Number(window),
  players = load(path);
const dates = players.flatMap((p) => p.games.map((g) => g[0])).sort();
const grid =
  mode === "tune"
    ? [3, 7, 14, 30].flatMap((h) => [0, 2, 4, 8, 16].map((a) => [h, a]))
    : [[14, 16]];
const metrics = new Map();
let weeks = 0,
  observations = 0;
for (
  let end = dateShift(dates[0], 20);
  dateShift(end, 7) <= dates.at(-1);
  end = dateShift(end, 7)
) {
  const season = playerWindowRows(players, end, 366).filter((r) => r.gp >= 5);
  const recent = playerWindowRows(players, end, days);
  const available = new Set(season.map((r) => r.player.id));
  const cohort = new Set(
    recent.filter((r) => available.has(r.player.id)).map((r) => r.player.id),
  );
  const actual = playerWindowRows(players, dateShift(end, 7), 7)
    .filter((r) => cohort.has(r.player.id))
    .map(perGame);
  if (actual.length < 2) continue;
  weeks++;
  observations += actual.length;
  const outcomes = [keys, ["blk"]].map((selected) =>
    rankWindowRows(actual, selected),
  );
  function record(label, estimates) {
    const totals = metrics.get(label) ?? [0, 0, 0, 0];
    for (const [i, selected] of [keys, ["blk"]].entries()) {
      const pred = rankWindowRows(estimates, selected, cohort);
      const corr = correlation(pred, outcomes[i]);
      if (corr != null) {
        totals[i] += corr;
        totals[i + 2]++;
      }
    }
    metrics.set(label, totals);
  }
  record("Window totals", recent);
  record("Window per game", recent.map(perGame));
  record("Season per game", season.map(perGame));
  for (const halfLife of mode === "tune"
    ? [7, 14, 21, 30, 45, 60, 90]
    : [...new Set([halfLifeDays, 45])])
    record(
      "Full decay " + halfLife,
      rateInputs(players, end, 366, cohort, halfLife, 0).projected,
    );
  for (const [halfLife, anchor] of grid)
    record(
      halfLife + "d + " + anchor,
      rateInputs(players, end, days, cohort, halfLife, anchor).projected,
    );
}
console.log(
  JSON.stringify(
    {
      weeks,
      observations,
      starDropCheck:
        mode === "test"
          ? checkStarDrops(players, dates[0], dates.at(-1))
          : undefined,
      results: [...metrics].map(([model, [a, b, n, m]]) => ({
        model,
        overall: a / n,
        blocks: b / m,
      })),
    },
    null,
    2,
  ),
);
