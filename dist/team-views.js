import { upcomingLineup } from "./lineup-forecast.js";
import { lineupForecastView } from "./scheduled-matchup.js";
import { categories, dateShift, winner } from "./model.js";
import {
  monday,
  defaultMatchWeek,
  teamStandings,
  projectTeam,
  usableSchedule,
} from "./league.js";
import { simulateMatchup } from "./matchup-simulation.js";
import { dateText, esc, statText } from "./format.js";

function option(value, label, current) {
  return (
    '<option value="' +
    esc(value) +
    '" ' +
    (value === current ? "selected" : "") +
    ">" +
    esc(label) +
    "</option>"
  );
}
const chooseCategories = (state) =>
  categories.filter(([k]) => state.cats.includes(k));

function leagueNotice(state) {
  const unassigned = Object.values(state.ownership).filter(
    (id) => id === "other",
  ).length;
  const notices = [];
  if (state.example) notices.push("Example league assignments.");
  if (unassigned && state.example)
    notices.push(
      unassigned + " players are rostered by an unspecified opponent.",
    );
  return notices.length
    ? '<div class="league-notice"><span>' +
        notices.join(" ") +
        '</span></div>'
    : "";
}
const standingsPercent = value => value == null ? "—" : (100 * value).toFixed(1) + "%";

export function standingsView(state, rosters, byId) {
  const cats = chooseCategories(state);
  const sort = state.cats.includes(state.teamSort) ? state.teamSort : "overall";
  const sortRank = (team) =>
    (sort === "overall" ? team.powerRank : team.ranks[sort]) ?? Infinity;
  const table = teamStandings(rosters, byId, state.cats).sort(
    (a, b) => sortRank(a) - sortRank(b) || a.name.localeCompare(b.name),
  );
  const head = cats
    .map(
      ([k, abbr, name]) =>
        '<th scope="col" title="' + name + '">' + abbr + "</th>",
    )
    .join("");
  const body = table
    .map(
      (team) =>
        '<tr class="' +
        (team.id === "mine" ? "mine-row" : "") +
        '"><td>' +
        (team.powerRank ? "#" + team.powerRank : "—") +
        '</td><th scope="row">' +
        esc(team.name) +
        "</th><td>" +
        standingsPercent(team.scores.overall) +
        "</td>" +
        cats
          .map(([k]) => {
            const r = team.ranks[k];
            return (
              "<td>" +
              (r
                ? '<b class="rank-number ' +
                  (r === 1 ? "first-rank" : "") +
                  '">#' +
                  r +
                  "</b><small>" +
                  standingsPercent(team.scores[k]) +
                  "</small>"
                : "—") +
              "</td>"
            );
          })
          .join("") +
        "</tr>",
    )
    .join("");
  return (
    leagueNotice(state) +
    '<section class="panel team-panel power-panel"><div class="panel-head"><p>1,000 simulated weeks · 3 starts per player · ties count half</p><label>Sort by <select id="team-sort">' +
    option("overall", "Overall strength", sort) +
    cats.map(([k, l]) => option(k, l, sort)).join("") +
    '</select></label></div><div class="scroll-table"><table class="standings-table" aria-label="Category standings"><thead><tr><th>Overall</th><th>Fantasy team</th><th title="Average matchup result against every eligible opponent">Matchup score</th>' +
    head +
    "</tr></thead><tbody>" +
    body +
    "</tbody></table></div></section>"
  );
}

function lineups(a, b) {
  return (
    '<details class="panel projection-players"><summary>Player availability &amp; scheduled games</summary><p>Uncheck a player to sit them for the rest of this week. Recorded games still count.</p><div class="lineup-grid">' +
    [a, b]
      .map(
        (t) =>
          "<section><h3>" +
          esc(t.name) +
          "</h3>" +
          t.details
            .map(
              (d) =>
                '<label><input type="checkbox" data-project-player="' +
                esc(d.player.id) +
                '" ' +
                (d.issue === "No season games"
                  ? "disabled"
                  : d.excluded
                    ? ""
                    : "checked") +
                "><span>" +
                esc(d.player.name) +
                "<small>" +
                esc(d.player.team) +
                " · " +
                (d.issue ? esc(d.issue) : d.played + " played") +
                "</small></span><b>" +
                (d.left ?? "—") +
                " left</b></label>",
            )
            .join("") +
          "</section>",
      )
      .join("") +
    "</div></details>"
  );
}
export function projectionWeeks(schedule) {
  const weeks = [];
  for (
    let week = monday(schedule.start);
    week <= schedule.end;
    week = dateShift(week, 7)
  ) {
    if (week >= schedule.start && dateShift(week, 6) <= schedule.end)
      weeks.push(week);
  }
  return weeks;
}
function probability(count, trials) {
  return Number(((100 * count) / trials).toFixed(1)) + "%";
}

function simulationSummary(a, b, simulation, halfLife) {
  const { outcomes, trials, scorelines } = simulation;
  const pct = (count) => probability(count, trials);
  const teamChance = (
    team,
    side,
  ) => `<div class="team-score"><small>${esc(team.name)}</small>
    <strong>${pct(outcomes[side])}</strong><span>win chance</span>
    <small>${team.played} played · ${team.remaining} left</small></div>`;
  const modal = scorelines[0];
  const modeText =
    modal.na && !modal.a && !modal.b && !modal.tie
      ? "No comparable categories"
      : `${modal.a}–${modal.b}–${modal.tie}${modal.na ? " · " + modal.na + " unavailable" : ""}`;
  const outcomesWithMissing = scorelines.some((score) => score.na > 0);
  const rows = scorelines
    .map(
      (score) => `<tr><th scope="row">${score.a}–${score.b}–${score.tie}</th>
    ${outcomesWithMissing ? "<td>" + score.na + "</td>" : ""}<td>${score.count}</td><td>${pct(score.count)}</td></tr>`,
    )
    .join("");
  return `<section class="match-odds" aria-label="Projected result">
    <div class="projection-score">${teamChance(a, "a")}<div class="team-score"><small>Matchup tie</small>
    <strong>${pct(outcomes.tie)}</strong>${outcomes.na ? "<small>" + pct(outcomes.na) + " no result</small>" : ""}</div>
    ${teamChance(b, "b")}</div>
    <p><b>Most frequent score</b> ${modeText} · ${pct(modal.count)}<small>Category wins–losses–ties for ${esc(a.name)}</small></p>
    <details class="scorelines"><summary>Scoreline probabilities · ${trials.toLocaleString("en-US")} simulations</summary>
    <p class="model-note">Each remaining game gets a new stat line from distributions fitted to season games with a ${halfLife}-day half-life. Points, makes and attempts are modeled together.</p>
    <div class="scroll-table"><table><thead><tr><th>Score</th>${outcomesWithMissing ? "<th>Unavailable</th>" : ""}<th>Trials</th><th>Chance</th></tr></thead><tbody>${rows}</tbody></table></div>
    </details></section>`;
}

export function projectorView(state, rosters, byId, schedule, season, report, pool) {
  let header = leagueNotice(state);
  const unavailable = (msg) =>
    header + '<section class="panel empty">' + msg + "</section>";
  if (!usableSchedule(schedule, season))
    return unavailable(
      "No NBA schedule is available for this season. Refresh the matching schedule to project a week.",
    );
  const weeks = projectionWeeks(schedule),
    preferred = defaultMatchWeek(state);
  if (!weeks.length)
    return unavailable("No complete scoring week is covered by this schedule.");
  const week = weeks.includes(state.matchWeek) ? state.matchWeek : preferred;
  const finish = dateShift(week, 6);
  const pair = state.matchPairs[week];
  const left = rosters.find((t) => t.id === (pair?.a ?? "mine")) ?? rosters[0];
  const right =
    rosters.find((t) => t.id === pair?.b && t !== left) ??
    (state.example ? rosters.find((t) => t !== left) : null);
  const teamSelect = (id, selected) =>
    `<select id="${id}" data-previous="${esc(selected)}">${id === "match-b" ? option("", "Choose opponent", selected) : ""}
    ${rosters.map((t) => option(t.id, t.name, selected)).join("")}</select>`;
  if (rosters.length < 2)
    return unavailable(
      'Add an opponent under <button class="link-button" data-action="teams">Manage teams</button>, then assign players in League Roster.',
    );
  header +=
    '<section class="panel projection-controls"><label>First team' +
    teamSelect("match-a", left.id) +
    "</label><label>Opponent" +
    teamSelect("match-b", right?.id ?? "") +
    '</label><label>Scoring week<select id="match-week">' +
    option(
      preferred,
      (state.latest ? "Current week · " : "Analysis week · ") +
        dateText(preferred) +
        " – " +
        dateText(dateShift(preferred, 6), true),
      week,
    ) +
    weeks
      .filter((w) => w !== preferred)
      .map((w) =>
        option(w, dateText(w) + " – " + dateText(dateShift(w, 6), true), week),
      )
      .join("") +
    "</select></label></section>";
  if (!weeks.includes(week))
    return unavailable(
      "The NBA schedule does not cover this scoring week. Choose a covered week or refresh the schedule.",
    );
  if (!right)
    return unavailable(
      "Choose your fantasy opponent for this week to see the projected score.",
    );
  const period = report?.lineupPeriod;
  const live = period && period.start <= week && week <= period.end;
  if (!live && schedule.incompleteWeeks?.includes(week) && finish > state.end)
    return unavailable(
      "NBA matchups are still to be determined for this week. Choose another week or refresh the schedule after fixtures are confirmed.",
    );
  if (period && week >= period.start) {
    if (!report.lineupContext)
      return unavailable(esc(report.notices.join(" ") || "Current ESPN lineup data is unavailable."));
    const context = live ? report.lineupContext : upcomingLineup(report.lineupContext, schedule.games, week, finish);
    const leagueId = team => team.id === "mine" ? report.teamId : Number(team.id.slice(5));
    const home = leagueId(left), away = leagueId(right);
    return header + '<section class="panel">' +
      (live ? "" : "<p>Seven-day projection from the synced rosters and injury report.</p>") +
      lineupForecastView({ ...report, lineupContext: context }, home, away, home,
        context.categories.filter(k => state.cats.includes(k)), state, byId, pool) + '</section>';
  }
  if (!left.players.length || !right.players.length)
    return unavailable(
      'Both teams need imported players to project their matchup.',
    );
  const excluded = state.lineups?.[week] ?? [];
  const [a, b] = [left, right].map((t) =>
    projectTeam(t, byId, schedule, week, state.end, excluded),
  );
  const cats = chooseCategories(state),
    wins = { a: 0, b: 0, tie: 0, na: 0 };
  for (const [k] of cats) wins[winner(a, b, k)]++;
  const past = finish <= state.end,
    stage = past ? "Recorded result" : "Projected result";
  const missing = [...a.missing, ...b.missing];
  const caption = missing.length
    ? "Projection incomplete"
    : wins.na === cats.length
      ? "No comparable categories"
      : wins.a === wins.b
        ? "Even matchup"
        : esc((wins.a > wins.b ? a : b).name) + " leads";
  const simulation = past ? null : simulateMatchup(a, b, state.cats);
  const summary = simulation
    ? simulationSummary(a, b, simulation, state.halfLife)
    : '<section class="projection-score"><div class="team-score side-a"><small>First team</small><h2>' +
      esc(a.name) +
      "</h2><p>" +
      a.played +
      " played · " +
      a.remaining +
      ' projected games</p></div><div class="score-center"><small>' +
      stage +
      "</small><strong>" +
      (missing.length || wins.na === cats.length
        ? "—"
        : wins.a + " – " + wins.b) +
      "</strong><span>" +
      caption +
      '</span></div><div class="team-score side-b"><small>Opponent</small><h2>' +
      esc(b.name) +
      "</h2><p>" +
      b.played +
      " played · " +
      b.remaining +
      " projected games</p></div></section>";
  const issues = missing.length
    ? '<p class="sample-note">Missing projection inputs for ' +
      esc(missing.join(", ")) +
      ". Review player availability below.</p>"
    : "";
  const unrated = [...a.unrated, ...b.unrated];
  const coverage = unrated.length
    ? '<p class="model-note coverage-note">No season games for ' +
      esc(unrated.join(", ")) +
      ". Their remaining games are excluded.</p>"
    : "";
  const projectedA = simulation?.expected.a ?? a;
  const projectedB = simulation?.expected.b ?? b;
  const tr = cats
    .map(([k, label, name]) => {
      const w = winner(projectedA, projectedB, k);
      const categoryOdds = simulation?.categories[k];
      let digits = past && !["fg", "ft"].includes(k) ? 0 : 1;
      while (
        (w === "a" || w === "b") &&
        digits < 6 &&
        statText(projectedA.stats[k], k, digits) ===
          statText(projectedB.stats[k], k, digits)
      )
        digits++;
      const stat = (t, side) =>
        '<td><b class="' +
        (w === side ? "winner-" + side : "") +
        '">' +
        statText((simulation?.expected[side] ?? t).stats[k], k, digits) +
        "</b>" +
        (categoryOdds
          ? "<small>" +
            probability(categoryOdds[side], simulation.trials) +
            " win</small>"
          : "") +
        (!past && week <= state.end
          ? "<small>" +
            statText(t.actual[k], k, ["fg", "ft"].includes(k) ? 1 : 0) +
            " recorded</small>"
          : "") +
        "</td>";
      return (
        '<tr><th scope="row">' +
        label +
        "<small>" +
        name +
        "</small></th>" +
        stat(a, "a") +
        stat(b, "b") +
        (categoryOdds
          ? "<td>" +
            probability(categoryOdds.tie, simulation.trials) +
            (categoryOdds.na
              ? "<small>" +
                probability(categoryOdds.na, simulation.trials) +
                " unavailable</small>"
              : "") +
            "</td>"
          : '<td><span class="edge-pill ' +
            w +
            '">' +
            (w === "tie"
              ? "Tie"
              : w === "na"
                ? "—"
                : esc((w === "a" ? a : b).name)) +
            "</span></td>") +
        "</tr>"
      );
    })
    .join("");
  return (
    header +
    summary +
    issues +
    coverage +
    '<section class="panel team-panel"><div class="panel-head"><div><h2>Weekly category totals</h2><p>' +
    (simulation
      ? "Expected totals and simulated chances for each category. Stats through " +
        dateText(state.end)
      : past
        ? "Recorded games for current rosters"
        : week > state.end
          ? "Projected from scheduled games and the selected " +
            state.halfLife +
            "-day half-life"
          : "Recorded through " +
            dateText(state.end) +
            " plus remaining scheduled games") +
    '</p></div></div><div class="scroll-table"><table class="projection-table"><thead><tr><th>Category</th><th>' +
    esc(a.name) +
    "</th><th>" +
    esc(b.name) +
    "</th><th>" +
    (simulation ? "Tie chance" : "Edge") +
    "</th></tr></thead><tbody>" +
    tr +
    '</tbody></table></div><p class="model-note">' +
    (past ? wins.tie + " tied · " + wins.na + " unavailable. " : "") +
    (past
      ? "Uses today’s roster assignments."
      : "No synced lineup rules for this week. This schedule-only estimate includes every available player’s games.") +
    "</p></section>" +
    (!past ? lineups(a, b) : "") +
    '<p class="fixture-source">NBA schedule · ' +
    esc(schedule.source) +
    " · Updated " +
    dateText(schedule.asOf, true) +
    "</p>"
  );
}
