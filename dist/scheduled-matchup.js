import { esc, statText } from "./format.js";
import { categories } from "./model.js";
import { halfLifeDays } from "./recency.js";

const percent = (x) => (100 * x).toFixed(1) + "%";
const labels = Object.fromEntries(categories.map(([k, label]) => [k, label]));
const table = (columns, rows) =>
  '<div class="scroll-table"><table class="projection-table"><thead><tr>' +
  columns.map((c) => "<th>" + esc(c) + "</th>").join("") +
  "</tr></thead><tbody>" +
  rows
    .map(
      (row) =>
        "<tr>" + row.map((c) => "<td>" + esc(c) + "</td>").join("") + "</tr>",
    )
    .join("") +
  "</tbody></table></div>";

function forecastTable({ forecast, teamId, names }) {
  if (!forecast) return "<p>No current projection is available.</p>";
  const { prediction: p, input, home, away } = forecast;
  const h = home === teamId ? "a" : "b",
    other = h === "a" ? "b" : "a";
  const rows = [
    ["Overall", p.outcomes],
    ...Object.entries(p.categories).map(([k, v]) => [labels[k], v]),
  ];
  const missing = [...input.a.excluded, ...input.b.excluded];
  return (
    "<h2>" +
    esc(names[teamId]) +
    " vs. " +
    esc(names[h === "a" ? away : home]) +
    "</h2><p>" +
    esc(p.trials) +
    " trials · " +
    esc(forecast.dates.start) +
    " through " +
    esc(forecast.dates.end) +
    "</p>" +
    table(
      ["Result", "Win", "Loss", "Tie", "Unscored"],
      rows.map(([k, v]) => [
        k,
        ...[h, other, "tie", "na"].map((s) => percent(v[s] / p.trials)),
      ]),
    ) +
    "<details><summary>Expected category totals</summary>" +
    table(["Category", names[teamId], names[h === "a" ? away : home]], Object.keys(p.categories).map(k => [
      labels[k], statText(p.expected[h].stats[k], k), statText(p.expected[other].stats[k], k)
    ])) +
    "</details><details><summary>All simulated scores</summary>" +
    table(
      ["Won", "Lost", "Tied", "Unscored", "Trials", "Probability"],
      p.scorelines.map((s) => [
        s[h],
        s[other],
        s.tie,
        s.na,
        s.count,
        percent(s.count / p.trials),
      ]),
    ) +
    "</details>" +
    (missing.length
      ? "<p>No season fit for " + esc(missing.join(", ")) + ".</p>"
      : "")
  );
}

function recordedText(score, key) {
  if (key !== "fg" && key !== "ft") return score.value ?? "Unavailable";
  const fraction = score.made != null && score.attempted != null
    ? score.made + "/" + score.attempted : "Attempts unavailable";
  return statText(score.value, key) + " (" + fraction + ")";
}

export function scoreboardsView({ scoreboards = [], names, team }, expand = false) {
  if (!scoreboards.length) return "";
  const boards = scoreboards.map(board => {
    const heading = (board.final ? "Final" : "Current") + " · " +
      (board.dates ? board.dates.start + " through " + board.dates.end : "Period " + board.period) +
      " · vs. " + names[board.opponent] + (board.final ? " · " + board.outcome : "");
    const columns = ["Category", team, names[board.opponent]];
    if (board.final) columns.push("Result");
    const rows = board.categories.map(({ key, mine, opponent, result }) => {
      const row = [labels[key] ?? ("ESPN stat " + key), recordedText(mine, key), recordedText(opponent, key)];
      if (board.final) row.push(result ?? "Unavailable");
      return row;
    });
    return "<details" + (expand || board.current ? " open" : "") + "><summary>" + esc(heading) +
      "</summary>" + table(columns, rows) + "</details>";
  });
  return '<section class="panel"><h2>ESPN scoreboard</h2>' + boards.join("") + "</section>";
}

function calibrationTable(bands) {
  return table(
    ["Forecast band", "Graded", "Mean forecast", "Observed home wins"],
    bands.map(({ lower, n, expected, wins }) => [
      Math.round(lower * 100) + "–" + Math.round((lower + 0.2) * 100) + "%",
      n,
      n ? percent(expected / n) : "—",
      n ? percent(wins / n) : "—",
    ]),
  );
}

function warnings(flags, side) {
  return flags.map(({ key, lower, n }) =>
    "<p>Overconfidence in " + esc(labels[key] ?? "matchup") + " " + side +
    " wins in the " + percent(lower) + "–" + percent(lower + 0.2) +
    " band (" + esc(n) + " graded).</p>"
  ).join("");
}

function backtestTable({ pending, metrics, bands, calibration = {}, flags = [], awayFlags = [] }) {
  return (
    "<p>" +
    esc(pending) +
    (pending === 1 ? " archived matchup" : " archived matchups") + " awaiting final results.</p>" +
    warnings(flags, "home") +
    warnings(awayFlags, "away") +
    (metrics.matchup
      ? table(
          ["Outcome", "Graded", "Model Brier", "Baseline Brier"],
          Object.entries(metrics).map(([k, m]) => [
            labels[k] ?? "Matchup",
            m.n,
            m.model.toFixed(3),
            m.baseline.toFixed(3),
          ]),
        ) +
        "<h2>Home win calibration</h2><h3>Overall matchup</h3>" +
        calibrationTable(bands) +
        categories.filter(([key]) => calibration[key]?.length)
          .map(([key, , name]) => "<details><summary>" + esc(name) + "</summary>" +
            calibrationTable(calibration[key]) + "</details>")
          .join("")
      : "<p>Backtest scores appear after the first archived matchup finishes.</p>")
  );
}

export function scheduledMatchup(report, halfLife) {
  const current = report.forecast;
  const prediction = current?.halfLifeDays === halfLife
    ? current.prediction : current?.predictionsByHalfLife?.[halfLife];
  const forecast = prediction ? { ...current, prediction } : null;
  const leagueWindow = halfLife === halfLifeDays;
  const evaluation = leagueWindow ? report.evaluation : report.evaluation.byHalfLife?.[halfLife];
  return (
    '<section class="panel">' +
    forecastTable({ ...report, forecast }) +
    (current && !forecast ? "<p>The next league sync will refresh the half-life projections.</p>" : "") +
    report.notices.map((n) => "<p>" + esc(n) + "</p>").join("") +
    '</section>' + scoreboardsView(report) +
    '<details class="panel scorelines"><summary>Forecast backtesting</summary>' +
    "<p>" + esc(halfLife) + "-day half-life · " + (leagueWindow ? "League matchups" : "Your matchups") + "</p>" +
    (evaluation ? backtestTable(evaluation) : "<p>No archived forecasts for this half-life yet.</p>") +
    "</details>"
  );
}

export function powerRankingTestView(test) {
  if (!test) return "";
  const sections = [];
  for (const [type, label] of [["complete", "Complete NBA schedule"], ["provisional", "Confirmed games only · provisional schedule"]]) {
    const group = test.groups[type];
    if (!group) continue;
    const { start, end, issued } = group.latest;
    const rows = Object.entries(group.metrics).map(([key, m]) => [
      key === "all" ? "All categories" : labels[key],
      m.n, m.neutral.toFixed(3), m.lineup.toFixed(3),
    ]);
    sections.push("<h3>" + label + "</h3><p>Latest forecast covers " + esc(start) + " through " +
      esc(end) + " (saved " + esc(issued.slice(0, 10)) + " UTC). " + esc(group.graded) +
      " matchups graded · " + esc(group.pending) + " awaiting final results.</p>" +
      (rows.length ? table(["Category", "Results", "Three starts", "Lineup-aware"], rows) : ""));
  }
  return '<details class="panel scorelines"><summary>Weekly forecast comparison</summary>' +
    "<p>Both models forecast each scheduled opponent before the week starts using the same 30-day half-life. One gives each player three starts. The other uses known NBA fixtures, availability and eligible lineup slots. Lower Brier scores indicate more accurate category probabilities.</p>" +
    sections.join("") + (test.notice ? "<p>" + esc(test.notice) + "</p>" : "") + "</details>";
}
