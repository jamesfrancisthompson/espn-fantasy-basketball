import { lineupRanks, planLineup } from "./lineup-forecast.js";
import { simulateMatchup } from "./matchup-simulation.js";
import { dateText, esc, statText } from "./format.js";
import { categories } from "./model.js";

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

function forecastTable({ forecast, teamId, names }, winLabel = "Your win") {
  if (!forecast) return "<p>No current projection is available.</p>";
  const { prediction: p, input, home, away } = forecast;
  const h = home === teamId ? "a" : "b",
    other = h === "a" ? "b" : "a";
  const outcomes = [["win", winLabel, h], ["loss", "Loss", other], ["tie", "Tie", "tie"]];
  if (p.outcomes.na) outcomes.push(["unscored", "Unscored", "na"]);
  const odds = outcomes.map(([key, label, side]) =>
    `<div class="outcome-${key}"><dt>${label}</dt><dd>${percent(p.outcomes[side] / p.trials)}</dd></div>`).join("");
  const bar = outcomes.map(([key, , side]) =>
    `<span class="outcome-${key}" style="flex-grow:${Number(p.outcomes[side])}"></span>`).join("");
  const missing = [...input.a.excluded, ...input.b.excluded];
  return (
    `<section class="forecast-summary"><p>${dateText(forecast.dates.start)} – ${dateText(forecast.dates.end, true)} · ${esc(p.trials.toLocaleString("en-US"))} trials</p>
      <h2>${esc(names[teamId])} <span>vs.</span> ${esc(names[h === "a" ? away : home])}</h2>
      <dl class="forecast-odds">${odds}</dl><div class="odds-bar" aria-hidden="true">${bar}</div></section>
      <h3>Category probabilities</h3>` +
    table(
      ["Category", "Win", "Loss", "Tie", "Unscored"],
      Object.entries(p.categories).map(([k, v]) => [
        labels[k],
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

function backtestTable({ pending, metrics, bands, flags = [] }) {
  return (
    "<p>" +
    esc(pending) +
    " archived matchups awaiting final results.</p>" +
    flags
      .map(
        (f) =>
          "<p>Overconfidence in " +
          esc(labels[f.key] ?? "matchup") +
          " home wins in the " +
          percent(f.lower) +
          "–" +
          percent(f.lower + 0.2) +
          " band (" +
          esc(f.n) +
          " graded).</p>",
      )
      .join("") +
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
        "<h2>Home win calibration</h2>" +
        table(
          ["Forecast band", "Graded", "Mean forecast", "Observed wins"],
          bands.map((b) => [
            Math.round(b.lower * 100) +
              "–" +
              Math.round((b.lower + 0.2) * 100) +
              "%",
            b.n,
            b.n ? percent(b.expected / b.n) : "—",
            b.n ? percent(b.wins / b.n) : "—",
          ]),
        )
      : "<p>Backtest scores appear after the first archived matchup finishes.</p>")
  );
}

export function lineupForecastView(report, home, away, firstTeam, categories, state, rows, pool) {
  const context = report.lineupContext;
  if (!context.teams[home] || !context.teams[away])
    return "<p>ESPN lineup or scoring data is missing for this pairing.</p>";
  if (!categories.length) return "<p>Select a scoring category used by this league.</p>";
  const ranks = lineupRanks(rows, categories, pool);
  const sits = state.lineups[context.start] ?? [];
  const [a, b] = [home, away].map(id =>
    planLineup(context, context.teams[id], rows, ranks, state.halfLife, sits));
  const prediction = simulateMatchup(a, b, categories);
  const forecast = { home, away, input: { a, b }, dates: context, prediction };
  const teamList = (id, plan) => {
    const used = context.limit == null ? "" :
      `<p>${context.teams[id].used} games used of ${context.limit} before the projection.</p>`;
    const players = plan.details.map(d => {
      const player = d.player;
      const games = d.dates.map(day => dateText(day)).join(", ");
      const reason = player.out ? "Unavailable" : !player.club ? "Unknown NBA team" :
        !d.games.length ? "No season games" : "";
      return `<label><input type="checkbox" data-project-player="${esc(player.id)}" data-week="${esc(context.start)}"
        ${player.out ? "disabled" : d.excluded ? "" : "checked"}><span>${esc(player.name)}
        <small>${esc([reason, games].filter(Boolean).join(" · ") || "No counted games")}</small></span>
        <b>${d.left} left</b></label>`;
    }).join("");
    return `<section><h3>${esc(report.names[id])}</h3>${used}${players}</section>`;
  };
  const teams = firstTeam === home ? teamList(home, a) + teamList(away, b) : teamList(away, b) + teamList(home, a);
  const winLabel = firstTeam === report.teamId ? "Your win" : "First team win";
  return forecastTable({ forecast, teamId: firstTeam, names: report.names }, winLabel) +
    '<details class="panel projection-players"><summary>Player availability &amp; counted games</summary>' +
    '<p>Uncheck a player to project a missed game on each remaining date. Earned stats stay fixed.</p>' +
    '<div class="lineup-grid">' + teams + '</div></details>';
}

export function scheduledMatchup(report, halfLife, state, rows, pool) {
  const current = report.forecast;
  const prediction = current?.halfLifeDays === halfLife
    ? current.prediction : current?.predictionsByHalfLife?.[halfLife];
  const forecast = prediction ? { ...current, prediction } : null;
  const useLineup = report.lineupContext && current && state;
  return (
    '<section class="panel league-forecast">' +
    (useLineup
      ? lineupForecastView(report, current.home, current.away, report.teamId,
          report.lineupContext.categories, state, rows, pool)
      : forecastTable({ ...report, forecast })) +
    (current && !forecast && !useLineup ? "<p>The next league sync will refresh the half-life projections.</p>" : "") +
    report.notices.map((n) => "<p>" + esc(n) + "</p>").join("") +
    '</section><details class="panel scorelines"><summary>Forecast backtesting</summary>' +
    backtestTable(report.evaluation) +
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
