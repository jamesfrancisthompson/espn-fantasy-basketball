import { categories, dateShift, winner } from "./model.js";
import {
  monday,
  teamStandings,
  projectTeam,
  usableSchedule,
} from "./league.js";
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
  if (unassigned)
    notices.push(
      unassigned + " players are rostered by an unspecified opponent.",
    );
  return notices.length
    ? '<div class="league-notice"><span>' +
        notices.join(" ") +
        '</span><button data-page="roster">Edit league roster</button></div>'
    : "";
}
export function standingsView(state, rosters, byId) {
  const cats = chooseCategories(state);
  const sort = state.cats.includes(state.teamSort)
    ? state.teamSort
    : state.cats[0];
  const table = teamStandings(rosters, byId, state.cats).sort(
    (a, b) =>
      (a.ranks[sort] ?? Infinity) - (b.ranks[sort] ?? Infinity) ||
      a.name.localeCompare(b.name),
  );
  const mine = table.find((t) => t.id === "mine");
  const ranked = cats
    .filter(([key]) => mine.ranks[key])
    .sort(([a], [b]) => mine.ranks[a] - mine.ranks[b]);
  const best = ranked[0],
    lowest = ranked.at(-1);
  function insight(label, entry) {
    const tied = ranked.filter(([k]) => mine.ranks[k] === mine.ranks[entry[0]]);
    return (
      "<div><small>" +
      label +
      "</small><strong>" +
      tied.map((c) => c[1]).join(" · ") +
      "</strong><span>Rank #" +
      mine.ranks[entry[0]] +
      "</span></div>"
    );
  }
  const summary = best
    ? '<section class="rank-summary"><div><small>Your team</small><h2>' +
      esc(mine.name) +
      "</h2><span>" +
      mine.players.length +
      " rostered · " +
      mine.gp +
      " player-games</span></div>" +
      insight("Highest ranked", best) +
      (mine.ranks[lowest[0]] !== mine.ranks[best[0]]
        ? insight("Lowest ranked", lowest)
        : "") +
      "</section>"
    : "";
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
        '"><th scope="row">' +
        esc(team.name) +
        "<small>" +
        team.gp +
        " player-games</small></th>" +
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
                  statText(team.stats[k], k, ["fg", "ft"].includes(k) ? 1 : 0) +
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
    summary +
    '<section class="panel team-panel"><div class="panel-head"><div><h2>Category standings</h2><p>' +
    dateText(dateShift(state.end, 1 - state.days)) +
    " – " +
    dateText(state.end, true) +
    ' · Current roster totals</p></div><label>Sort by <select id="team-sort">' +
    cats.map(([k, l]) => option(k, l, sort)).join("") +
    '</select></label></div><div class="scroll-table"><table class="standings-table"><thead><tr><th>Fantasy team</th>' +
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
                (d.issue === "No recent games"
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
export function projectorView(state, rosters, byId, schedule, season) {
  let header = leagueNotice(state);
  const unavailable = (msg) =>
    header + '<section class="panel empty">' + msg + "</section>";
  if (!usableSchedule(schedule, season))
    return unavailable(
      "No NBA schedule is available for this season. Refresh the matching schedule to project a week.",
    );
  const weeks = projectionWeeks(schedule),
    preferred = monday(dateShift(state.end, 1));
  const week = weeks.includes(state.matchWeek)
    ? state.matchWeek
    : (weeks.find((w) => w >= preferred) ?? weeks.at(-1));
  if (!week)
    return unavailable("No complete scoring week is covered by this schedule.");
  const finish = dateShift(week, 6);
  const left = rosters.find((t) => t.id === state.matchA) ?? rosters[0];
  const right =
    rosters.find((t) => t.id === state.matchB && t !== left) ??
    rosters.find((t) => t !== left);
  const teamSelect = (id, selected) =>
    '<select id="' +
    id +
    '">' +
    rosters.map((t) => option(t.id, t.name, selected)).join("") +
    "</select>";
  if (!right)
    return unavailable(
      'Add an opponent under <button class="link-button" data-action="teams">Manage teams</button>, then assign players in League Roster.',
    );
  header +=
    '<section class="panel projection-controls"><label>First team' +
    teamSelect("match-a", left.id) +
    "</label><label>Opponent" +
    teamSelect("match-b", right.id) +
    '</label><label>Scoring week<select id="match-week">' +
    weeks
      .map((w) =>
        option(w, dateText(w) + " – " + dateText(dateShift(w, 6), true), week),
      )
      .join("") +
    "</select></label></section>";
  if (schedule.incompleteWeeks?.includes(week) && finish > state.end)
    return unavailable(
      "NBA matchups are still to be determined for this week. Choose another week or refresh the schedule after fixtures are confirmed.",
    );
  if (!left.players.length || !right.players.length)
    return unavailable(
      'Both teams need a roster. <button class="link-button" data-page="roster">Assign players</button> to see their projection.',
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
  const summary =
    '<section class="projection-score"><div class="team-score side-a"><small>First team</small><h2>' +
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
      ". Adjust availability below or choose a longer lookback.</p>"
    : "";
  const unrated = [...a.unrated, ...b.unrated];
  const coverage = unrated.length
    ? '<p class="model-note coverage-note">No games in the selected lookback for ' +
      esc(unrated.join(", ")) +
      ". Their remaining games are excluded. Choose a longer lookback to include them.</p>"
    : "";
  const tr = cats
    .map(([k, label, name]) => {
      const w = winner(a, b, k);
      let digits = past && !["fg", "ft"].includes(k) ? 0 : 1;
      while (
        (w === "a" || w === "b") &&
        digits < 6 &&
        statText(a.stats[k], k, digits) === statText(b.stats[k], k, digits)
      )
        digits++;
      const stat = (t, side) =>
        '<td><b class="' +
        (w === side ? "winner-" + side : "") +
        '">' +
        statText(t.stats[k], k, digits) +
        "</b>" +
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
        '<td><span class="edge-pill ' +
        w +
        '">' +
        (w === "tie"
          ? "Tie"
          : w === "na"
            ? "—"
            : esc((w === "a" ? a : b).name)) +
        "</span></td></tr>"
      );
    })
    .join("");
  return (
    header +
    summary +
    issues +
    coverage +
    '<section class="panel team-panel"><div class="panel-head"><div><h2>Weekly category totals</h2><p>' +
    (past
      ? "Recorded games for current rosters"
      : week > state.end
        ? "Projected from scheduled games and the selected " +
          state.days +
          "-day averages"
        : "Recorded through " +
          dateText(state.end) +
          " plus remaining scheduled games") +
    '</p></div></div><div class="scroll-table"><table class="projection-table"><thead><tr><th>Category</th><th>' +
    esc(a.name) +
    "</th><th>" +
    esc(b.name) +
    "</th><th>Edge</th></tr></thead><tbody>" +
    tr +
    '</tbody></table></div><p class="model-note">' +
    wins.tie +
    " tied · " +
    wins.na +
    " unavailable. " +
    (past
      ? "Uses today’s roster assignments."
      : "Assumes every included player starts every remaining NBA game. Injuries and lineup limits require manual adjustments.") +
    "</p></section>" +
    (!past ? lineups(a, b) : "") +
    '<p class="fixture-source">NBA schedule · ' +
    esc(schedule.source) +
    " · Updated " +
    dateText(schedule.asOf, true) +
    "</p>"
  );
}
