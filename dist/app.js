import { freeAgentModel, weightedPlayerRows, playerRatings, ruledOut, minimumGames, protectRosteredPercent } from "./free-agent-ratings.js";
import { powerRankingModel } from "./power-rankings.js";
import { compareScheduledMove } from "./comparison-projections.js";
import { evaluateMoves } from "./trade-simulation.js";
import { halfLifeDays, halfLifeOptions } from "./recency.js";
import { downloadPair, feedDirectory, rosterFreshness, validatePair } from "./feed.js";
import { scheduledMatchup, powerRankingTestView } from "./scheduled-matchup.js";
import { loadBrowserPair, readSnapshot } from "./resources.js";
import {
  categories,
  expectedContribution,
  keys,
  rankPlayers,
  rankWindowRows,
  winner,
  validateData,
  validDate,
} from "./model.js";

import { categoryTotals, swapImpact, freeAgentCandidates, moveEvaluationModel, freeAgentsPerDrop, tradeMoves, maxTradeGap } from "./moves.js";
import { esc, dateText, statText } from "./format.js";
import {
  usableSchedule,
  leagueState,
  fantasyRosters,
  monday,
  defaultMatchWeek,
} from "./league.js";
import { standingsView, projectorView } from "./team-views.js";
const app = document.querySelector("#app"),
  dialog = document.querySelector("#dialog");
const pageNames = {
  trades: "Trades",
  compare: "Compare Players",
  agents: "Free Agents",
  rankings: "Player Rankings",
  teams: "Power Rankings",
  projector: "Matchup Projector",
};
const icons = {
  moves: '<path d="M3 7h16m-5-5 5 5-5 5M21 17H5m5-5-5 5 5 5"/>',
  compare: '<rect x="3" y="4" width="7" height="16" rx="1.5"/><rect x="14" y="4" width="7" height="16" rx="1.5"/>',
  rankings: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.1M4 12h.1M4 18h.1"/>',
  projector: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M12 5v14"/><circle cx="12" cy="12" r="3"/>',
  teams: '<path d="M3 20v-6h5v6m2 0V9h5v11m2 0V4h5v16"/>',
  data: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v13c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
  back: '<path d="m10 5-7 7 7 7M3 12h18"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
};
const icon = (name, size = 18) =>
  '<svg class="icon" aria-hidden="true" width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
  icons[name] +
  "</svg>";
const normalize = (text) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
let titles, schedule, seasonScores, ratedById;
let waiverPlayerIds;
let exploreMatchup = false;
let data,
  players,
  raterPool,
  rows,
  byId,
  page = "agents",
  lastMoveMode = "agents",
  state,
  query = "",
  rosterFilter = "all",
  listPage = 0,
  customData = false;
let storageMessage = "",
  rankingCache = "";
const storeKey = "courtview.workspace.v1";
function persist() {
  try {
    const { ownership, teams, example, ...preferences } = state;
    localStorage.setItem(storeKey, JSON.stringify(preferences));
  } catch {
    notify(
      "Browser storage is unavailable. Changes will last for this session.",
    );
  }
}
function notify(message) {
  const area = document.querySelector("#notice");
  area.textContent = message;
  area.classList.add("visible");
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => area.classList.remove("visible"), 5000);
}
function dbRequest(action, value, key = "snapshot") {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("courtview-data", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("data");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction(
          "data",
          action === "get" ? "readonly" : "readwrite",
        );
      const req =
        action === "get"
          ? tx.objectStore("data").get(key)
          : tx.objectStore("data").put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve(req.result);
      };
      tx.onabort = tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
function setup(snapshot, saved = {}) {
  data = validateData(snapshot);
  const league = data.scheduledLeague;
  waiverPlayerIds = Array.isArray(league?.waiverPlayerIds) ? new Set(league.waiverPlayerIds) : null;
  raterPool = data.raterPlayerIds ? new Set(data.raterPlayerIds) : null;
  players = new Map(data.players.map((p) => [p.id, p]));
  const findName = (name) => data.players.find((p) => p.name === name)?.id;
  const first = players.has(saved.a)
    ? saved.a
    : (findName("Jalen Brunson") ?? data.players[0].id);
  const preferred = findName("Donovan Mitchell");
  const second =
    players.has(saved.b) && saved.b !== first
      ? saved.b
      : preferred && preferred !== first
        ? preferred
        : data.players.find((p) => p.id !== first).id;
  const selected = keys.filter((k) => saved.cats?.includes(k));
  state = {
    a: first,
    b: second,
    halfLife: halfLifeOptions.includes(saved.halfLife) ? saved.halfLife : halfLifeDays,
    end: data.asOf,
    latest: true,
    cats: selected.length ? selected : [...keys],
    ownership: Object.create(null),
    example: !league,
    teamSort: saved.teamSort,
    matchPairs: { ...saved.matchPairs },
    matchWeek: validDate(saved.matchWeek) ? monday(saved.matchWeek) : null,
    lineups: Object.fromEntries(
      Object.entries(saved.lineups ?? {})
        .filter(([d, ids]) => validDate(d) && Array.isArray(ids))
        .map(([d, ids]) => [d, ids.filter((id) => players.has(id))]),
    ),
  };
  if (!saved.matchPairs && (saved.matchA || saved.matchB)) {
    state.matchPairs[state.matchWeek ?? defaultMatchWeek(state)] = {
      a: saved.matchA ?? "mine",
      b: saved.matchB,
    };
  }
  Object.assign(
    state,
    leagueState(league ?? {}, players, () => {
      const example = Object.create(null);
      const mine = [
        "Jalen Brunson",
        "Evan Mobley",
        "Desmond Bane",
        "Mikal Bridges",
        "Malik Monk",
        "Bobby Portis",
        "Jaden McDaniels",
        "Jakob Poeltl",
      ];
      const leaders = rankPlayers(data.players, data.asOf, 366, keys, raterPool).slice(
        0,
        115,
      );
      for (const { player } of leaders) example[player.id] = "other";
      for (const name of mine) {
        const id = findName(name);
        if (id) example[id] = "mine";
      }
      return example;
    }),
  );
  updateTitles();
  rankingCache = "";
  moveCache.clear();
}
function updateTitles() {
  titles = { ...state.teams, other: "Unassigned opponent", free: "Free agent" };
}
function rankings() {
  const cache = JSON.stringify([state.halfLife, state.end, state.cats]);
  if (rankingCache === cache) return;
  const fixtures = usableSchedule(schedule, data.season) ? schedule : undefined;
  const projections = weightedPlayerRows(data.players, state.end, state.halfLife, fixtures);
  const { overall, ranked } = playerRatings(projections, state.cats, raterPool,
    Object.keys(state.teams).length, data.scheduledLeague?.report.proposals.marketProtectedIds);
  rows = ranked;
  ratedById = new Map(rows.map(row => [row.player.id, row]));
  byId = new Map(projections.map(row => [row.player.id, ratedById.get(row.player.id) ?? row]));
  seasonScores = new Map(overall.map(row => [row.player.id, row.score / keys.length]));
  rankingCache = cache;
}
function ownership(id) {
  return Object.hasOwn(state.ownership, id) ? state.ownership[id] : "free";
}
function ownershipTitle(id) {
  const owner = ownership(id);
  if (owner === "other" && waiverPlayerIds)
    return waiverPlayerIds.has(id) ? "On waivers" : "Availability unknown";
  return titles[owner];
}
function nav(key, shortLabel, symbol = key) {
  const label = symbol === "moves" ? "Moves" : pageNames[key];
  return `<button data-page="${key}" aria-label="${label}" ${key === page ? 'aria-current="page"' : ""}>${icon(symbol, 19)}
    <span class="nav-full">${label}</span><span class="nav-short">${shortLabel}</span></button>`;
}
const moveModes = ["agents", "trades"];
function rankingFilters() {
  const official = page === "projector" && data.scheduledLeague && !exploreMatchup;
  const active = categories.filter(([key]) => state.cats.includes(key));
  const selection =
    active.length === categories.length
      ? "All categories"
      : active.length <= 2
        ? active.map(([, abbr]) => abbr).join(" + ")
        : active.length + " categories";
  return `<div class="ranking-filters" role="group" aria-label="Ranking filters">
    <div class="time-control"><span class="filter-caption">Half-life</span>
      <span class="filter-value" aria-hidden="true"><span id="half-life-value">${state.halfLife} days</span> ${icon("down", 13)}</span><select id="half-life" aria-label="Half-life">${halfLifeOptions.map(days => `<option value="${days}" ${state.halfLife === days ? "selected" : ""}>${days} days</option>`).join("")}</select></div>
    ${official ? "" : `    <details id="rank-filter"><summary><span class="filter-caption">Rank by</span>
      <span class="filter-value">${selection} ${icon("down", 13)}</span></summary>
      <div class="category-options" role="group" aria-label="Ranking categories">
        ${categories.map(([key, abbr, name]) => `<label><input name="rank-category" type="checkbox" value="${key}" ${state.cats.includes(key) ? "checked" : ""} ${active.length === 1 && active[0][0] === key ? "disabled" : ""}>${name}<small>${abbr}</small></label>`).join("")}
        <button type="button" class="link-button" data-action="espn-categories">ESPN 8 categories</button>
        <button type="button" class="link-button" data-action="method">How rankings work</button>
      </div></details>`}</div>`;
}
function navigation(title) {
  return `<header class="masthead"><nav aria-label="Main navigation">${nav(lastMoveMode, "Moves", "moves")}${nav("compare", "Compare")}${nav("rankings", "Players")}${nav("projector", "Matchup")}${nav("teams", "Teams")}</nav></header>
    <div class="mast-inner"><div class="tool-title"><p>${data.scheduledLeague ? esc(data.scheduledLeague.report.team) + " · " : ""}<span id="roster-status" role="status"></span></p><h1>${title}</h1></div>
    ${rankingFilters()}<button class="data-entry" data-action="data" aria-haspopup="dialog">${icon("data", 16)} Data Manager</button></div>`;
}
function comparisonHeader(side) {
  const player = players.get(state[side]);
  const rating = ratedById.get(player.id);
  const status = data.scheduledLeague ? " · " + esc(ownershipTitle(player.id)) : "";
  return `<th scope="col" class="comparison-player">
    <button data-pick="${side}" aria-label="Change ${esc(player.name)}"><span>${esc(player.name)}</span> ${icon("down", 12)}
    <small>${rating ? `#${rating.rank} · ${rating.score.toFixed(2)} rating` : "Unranked"}${status}</small></button></th>`;
}
function matchup() {
  const a = byId.get(state.a),
    b = byId.get(state.b);
  const stats = categories
    .filter(([key]) => state.cats.includes(key))
    .map(([key, label, name]) => {
      const edge = winner(a, b, key),
        av = a?.stats[key],
        bv = b?.stats[key];
      let digits = 1;
      while (
        (edge === "a" || edge === "b") &&
        digits < 6 &&
        statText(av, key, digits) === statText(bv, key, digits)
      )
        digits++;
      const cell = (value, side) => {
        const text = statText(value, key, digits);
        return edge === side
          ? `<td><strong class="winning-value">${text}<span class="sr-only">, better</span></strong></td>`
          : `<td>${text}</td>`;
      };
      const categoryLabel = key === "fg" || key === "ft" || key === "fg3m" ? label : name;
      return `<tr><th scope="row"><abbr title="${name}">${categoryLabel}</abbr></th>${cell(av, "a")}${cell(bv, "b")}</tr>`;
    })
    .join("");
  return `<table class="comparison-table" aria-label="Weighted per-game averages"><thead><tr>
    <th scope="col">Weighted<br>per game</th>${comparisonHeader("a")}${comparisonHeader("b")}</tr></thead><tbody>${stats}</tbody></table>`;
}
function searchField(placeholder, id = "list-search") {
  return (
    '<label class="search-field">' +
    icon("search", 17) +
    '<input id="' +
    id +
    '" type="search" placeholder="' +
    placeholder +
    '" aria-label="' +
    placeholder +
    '" value="' +
    (id === "list-search" ? esc(query) : "") +
    '"></label>'
  );
}
function playerName(p, ownerLabel) {
  const details = [p.team, p.pos, ownerLabel];
  if (!p.games.length) details.push("No game logs");
  return "<b>" + esc(p.name) + "</b><small>" + details.filter(Boolean).map(esc).join(" · ") + "</small>";
}
function categoryBenefit(key, outgoing, incoming) {
  const [, , name] = categories.find(([k]) => k === key);
  if (key === "fg" || key === "ft") {
    const kind = key === "fg" ? "field-goal" : "free-throw";
    const rate = incoming.stats[key];
    if (rate == null)
      return `less drag on ${kind} percentage (no recorded attempts)`;
    const attempts = expectedContribution(incoming, key + "a");
    return `better projected ${kind} impact (${statText(rate, key, 1)} on ${attempts.toFixed(1)} expected attempts per team game)`;
  }
  const direction = key === "tov" ? "fewer" : "more";
  const amount = Math.abs(expectedContribution(incoming, key) - expectedContribution(outgoing, key));
  const stat = key === "fg3m" ? "three-pointers" : name.toLowerCase();
  const unit = amount === 1 ? stat.replace(/s$/, "") : stat;
  return `${amount.toFixed(2)} ${direction} ${unit} per team game`;
}
const moveBatch = 20;
let displayedMoves = [];
const moveCache = new Map();
const pp = value => value == null ? "—" : `${value < 0 ? "−" : "+"}${Math.abs(value * 100).toFixed(1)} pp`;
const percent = value => value == null ? "—" : (100 * value).toFixed(1) + "%";
const place = rank => rank == null ? "—" : "#" + rank;

function categoryDetail(impact, shifts) {
  const simulated = Object.values(impact.categories).some(c => c.before != null || c.after != null);
  if (!simulated && !shifts) return "<p>Category strength needs ranked players or a comparable opposing roster.</p>";
  const rows = categories.filter(([key]) => key in impact.categories).map(([key, label]) => {
    const c = simulated ? impact.categories[key] : shifts[key];
    const fmt = simulated ? percent : value => value.toFixed(2);
    const change = c.after == null || c.before == null ? null : c.after - c.before;
    const delta = simulated ? pp(change) : (change > 0 ? "+" : "") + change.toFixed(2);
    const rank = simulated ? `<td>${place(c.rankBefore)} → ${place(c.rankAfter)}</td>` : "";
    return `<tr><th scope="row">${esc(label)}</th>${rank}<td>${fmt(c.before)}</td><td>${fmt(c.after)}</td><td>${delta}</td></tr>`;
  }).join("");
  return `<table class="trade-odds category-strength"><caption>${simulated ? "Your category power rankings" : "Your category strength"}</caption><thead><tr><th>Category</th>${simulated ? "<th>Rank</th>" : ""}<th>Before</th><th>After</th><th>Change</th></tr></thead><tbody>${rows}</tbody></table>
    <p>${simulated ? "Scores average your simulated results against the league in a three-start week. A category win counts one and a tie counts half." : "Strength adds your roster’s standardized player ratings. Higher is better in every category."}</p>`;
}
function moveDetail(impact, partner, shifts) {
  const report = data.scheduledLeague?.report;
  const context = report?.tradeContext;
  const partnerRanks = partner ? ` · ${esc(state.teams[partner])} ${place(impact.partnerBefore)} → ${place(impact.partnerAfter)}` : "";
  const ranks = `<p><strong>Your power rank</strong> ${place(impact.rankBefore)} → ${place(impact.rankAfter)}${partnerRanks}</p>` + categoryDetail(impact, shifts);
  if (!context?.games) return ranks + `<p>${esc(context?.reason ?? "Scheduled matchup odds require a refreshed private league snapshot.")}</p>`;
  const current = report.forecast && "team-" + (report.forecast.home === report.teamId ? report.forecast.away : report.forecast.home);
  if (!partner && !context.freeAgentSlots)
    return ranks + "<p>Refresh the private league snapshot to include free-agent lineup eligibility.</p>";
  const table = impact.matchups.map(m => `<tr><th scope="row">${esc(state.teams[m.id])}${m.id === current ? " · Current opponent" : ""}</th><td>${percent(m.before)}</td><td>${percent(m.after)}</td><td>${pp(m.after == null || m.before == null ? null : m.after - m.before)}</td></tr>`).join("");
  const cats = categories.filter(([k]) => context.categories.includes(k)).map(([,name]) => name).join(", ");
  return ranks + `<table class="trade-odds"><caption>All opponents from a level start</caption><thead><tr><th>Opponent</th><th>Before</th><th>After</th><th>Change</th></tr></thead><tbody>${table}</tbody></table>
    <p>${dateText(context.start)}–${dateText(context.end)} · 1,000 trials per opponent, starting level. Each team fields eligible players with season game logs. Lineups prioritize player rank. Each selected starter plays with their estimated availability. League scoring uses ${cats}. Ties count separately from wins.</p>`;
}
function scheduledComparisonView(projection) {
  if (projection.reason) return `<p><strong>Matchup projections</strong> · ${esc(projection.reason)}</p>`;
  const { current, categories: odds, effective, covered, scheduled } = projection;
  const opponent = current && esc(state.teams[current.opponentId]);
  const currentHeading = '<h3>Current matchup win probability</h3>';
  let currentView = `<p>${esc(current?.reason ?? "No current matchup has an assigned opponent.")}</p>`;
  if (current && !current.reason) {
    currentView = `<table class="trade-odds current-projection"><caption>vs. ${opponent} · ${dateText(current.start)}–${dateText(current.end)}</caption>
      <thead><tr><th>Before</th><th>After replacement</th><th>Change</th></tr></thead>
      <tbody><tr><td>${percent(current.before)}</td><td>${percent(current.after)}</td><td>${pp(current.after - current.before)}</td></tr></tbody></table>
      <p>Includes earned stats as of ${dateText(projection.asOf)}. ${effective > current.end ? "The replacement takes effect after this matchup ends." : "The replacement takes effect " + dateText(effective) + "."}</p>`;
  }
  const scheduleHeading = '<h3>Category improvement across the schedule</h3>';
  if (!covered) return currentHeading + currentView + scheduleHeading +
    `<p>${scheduled ? "No scheduled matchups have complete projection inputs." : "No remaining matchups have assigned opponents."}</p>`;
  const rows = categories.filter(([key]) => key in odds).map(([key, label]) => {
    const c = odds[key];
    return `<tr><th scope="row">${esc(label)}</th><td>${percent(c.before)}</td><td>${percent(c.after)}</td><td><strong>${percent(c.better)}</strong></td><td>${c.matches}</td></tr>`;
  }).join("");
  return currentHeading + currentView + scheduleHeading +
    `<div class="scroll-table"><table class="trade-odds schedule-projection"><caption>Category odds over ${covered} of ${scheduled} scheduled matchups</caption>
    <thead><tr><th>Category</th><th>Win before</th><th>Win after</th><th>Improve</th><th>Matchups</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p>Each matchup counts equally, including the current one when available. Improve is the chance a loss becomes a tie or win, or a tie becomes a win, in 1,000 paired trials per matchup. Unscored categories are excluded.</p>`;
}
let lastComparison;
function comparisonImpact() {
  const mineA = ownership(state.a) === "mine", mineB = ownership(state.b) === "mine";
  if (mineA === mineB)
    return "<p>Choose one player from your roster and one from outside it to see the impact on your team.</p>";
  const outgoingId = mineA ? state.a : state.b, incomingId = mineA ? state.b : state.a;
  if (lastComparison?.rows === byId && lastComparison.outgoingId === outgoingId && lastComparison.incomingId === incomingId)
    return lastComparison.html;

  const owner = ownership(incomingId);
  const partnerId = Object.hasOwn(state.teams, owner) ? owner : undefined;
  const heading = partnerId ? "Trade impact" : owner === "free" ? "Add/drop impact" : "Roster impact";
  const outgoing = byId.get(outgoingId), incoming = byId.get(incomingId);
  const from = partnerId ? ` from ${esc(state.teams[partnerId])}` : "";
  const direction = `<p>Replace <strong>${esc(players.get(outgoingId).name)}</strong> with <strong>${esc(players.get(incomingId).name)}</strong>${from}.</p>`;
  const report = data.scheduledLeague?.report;
  const eligibility = report?.proposals?.eligiblePairs;
  let availability = "";
  if (owner === "other") {
    const status = waiverPlayerIds?.has(incomingId) ? "This player is on waivers." : "Availability is unconfirmed.";
    availability = `<p>${status} This preview changes only your roster.</p>`;
  } else if (eligibility && !eligibility[outgoingId]?.includes(incomingId))
    availability = "<p>This pair is outside the eligible moves in the latest league snapshot.</p>";
  let detail;
  if (!outgoing || !incoming) {
    const missing = [outgoingId, incomingId].filter(id => !byId.has(id)).map(id => esc(players.get(id).name));
    detail = `<p>Roster projections need game history for ${missing.join(" and ")}.</p>`;
  } else {
    const rosters = fantasyRosters(state.teams, state.ownership, data.players);
    const offer = { outgoingId, incomingId, partnerId };
    const [move] = evaluateMoves([offer], rosters, byId, state.cats, report?.tradeContext, "preview");
    const home = comparisonFit(rows, "mine", outgoingId, incomingId, state.cats);
    const partnerKeys = report?.proposals?.leagueCategories;
    const useLeague = partnerId && partnerKeys?.length && String(partnerKeys) !== String(state.cats);
    const away = partnerId && comparisonFit(useLeague ? rankWindowRows(rows, partnerKeys) : rows,
      partnerId, incomingId, outgoingId, useLeague ? partnerKeys : state.cats);
    const benefits = [
      home?.category && `<dt>You get</dt><dd>${categoryBenefit(home.category, outgoing, incoming)}.</dd>`,
      away?.category && `<dt>${esc(state.teams[partnerId])} gets</dt><dd>${categoryBenefit(away.category, incoming, outgoing)}.</dd>`,
    ].filter(Boolean).join("");
    const average = move.impact.averageGain;
    const leagueCats = report?.tradeContext?.categories;
    let projectionRows = byId;
    if (leagueCats?.length && String(leagueCats) !== String(state.cats)) {
      const leagueRanks = rankWindowRows(rows, leagueCats);
      projectionRows = new Map([...byId, ...leagueRanks.map(row => [row.player.id, row])]);
    }
    const projection = compareScheduledMove(offer, rosters, projectionRows, report,
      usableSchedule(schedule, data.season) ? schedule : null, state.halfLife);
    detail = scheduledComparisonView(projection) + (average == null ? "" : `<p><strong>${pp(average)}</strong> average win probability change against all opponents from a level start</p>`) +
      (benefits ? `<dl>${benefits}</dl>` : "") + moveDetail(move.impact, partnerId, home?.shifts);
  }
  const html = `<section class="move-detail"><h2>${heading}</h2>${direction}${availability}${detail}</section>`;
  lastComparison = { rows: byId, outgoingId, incomingId, html };
  return html;
}
function comparisonFit(ratings, team, give, get, selected) {
  const outgoing = ratings.find(row => row.player.id === give);
  const incoming = ratings.find(row => row.player.id === get);
  if (!outgoing || !incoming) return null;
  const roster = ratings.filter(row => ownership(row.player.id) === team);
  return swapImpact(categoryTotals(roster, selected), outgoing, incoming, selected);
}
function moveRow({ outgoing, incoming, opponent, home, impact }) {
  const key = home.category;
  const [, label] = categories.find(([id]) => id === key);
  const shooting = key === "fg" || key === "ft";
  const delta = shooting ? 0 : expectedContribution(incoming, key) - expectedContribution(outgoing, key);
  const amount = Math.abs(delta);
  const magnitude = amount < 0.01 ? "<0.01" : amount.toFixed(2);
  const gain = shooting
    ? `↑ ${label} impact`
    : `${delta < 0 ? "−" : "+"}${magnitude} ${label}/team game`;
  const summary = impact?.averageGain != null ? pp(impact.averageGain) + " win odds" : gain;
  const playerMeta = row => {
    const forecast = opponent ? ratedById.get(row.player.id) : row;
    return esc(row.player.pos) + (forecast ? ` · Proj. #${forecast.rank} · ${forecast.gp} season GP` : " · Unranked");
  };
  const team = opponent
    ? esc(state.teams[opponent])
    : esc(incoming.player.team);
  const compare = `data-outgoing="${esc(outgoing.player.id)}" data-compare="${esc(incoming.player.id)}"`;
  const pairing = `Replace ${esc(outgoing.player.name)} with ${esc(incoming.player.name)}. ${esc(summary)}`;
  const cells = `<span class="move-player outgoing"><strong>${esc(outgoing.player.name)}</strong><small>${playerMeta(outgoing)}</small></span>
    <span class="move-player incoming"><strong>${esc(incoming.player.name)}</strong><small>${team}<span class="mobile-gain"> · ${esc(summary)}</span></small></span>
    <span class="move-gain">${esc(summary)}</span><span class="disclosure" aria-hidden="true"></span>`;
  return `<div class="move"><button type="button" class="move-grid" ${compare} aria-label="Compare players. ${pairing}">${cells}</button></div>`;
}
function proposalsFor(mode) {
  const trades = mode === "trades";
  const league = data.scheduledLeague;
  const stored = league?.report.proposals;
  const scheduled = stored && state.end === data.asOf &&
    state.halfLife === stored.halfLifeDays && stored.freeAgentModel === freeAgentModel && state.cats.length === keys.length &&
    stored.powerRankingModel === powerRankingModel && stored.moveEvaluationModel === moveEvaluationModel &&
    (trades || stored.freeAgentsPerDrop === freeAgentsPerDrop);
  const pairs = stored?.[trades ? "trades" : "freeAgents"];
  // Older snapshots contain the verified proposals but no eligibility matrix.
  const canSwap = league && ((out, inc) => {
    if (league.ownership[inc.player.id] !== ownership(inc.player.id)) return false;
    const eligible = league.report.proposals.eligiblePairs;
    return eligible ? eligible[out.player.id]?.includes(inc.player.id)
      : pairs?.some(m => m.outgoingId === out.player.id && m.incomingId === inc.player.id);
  });
  const leagueKeys = stored?.leagueCategories ?? league?.report.tradeContext?.categories;
  let partnerModel;
  if (trades && !scheduled && leagueKeys?.length && String(leagueKeys) !== String(state.cats)) {
    const partnerRows = rankWindowRows(rows, leagueKeys);
    partnerModel = { categories: leagueKeys, rows: new Map(partnerRows.map(r => [r.player.id, r])) };
  }
  const moveRows = ratedById;
  let moves;
  if (scheduled) {
    moves = pairs.flatMap(m => {
      const outgoing = moveRows.get(m.outgoingId), incoming = moveRows.get(m.incomingId);
      if (!outgoing?.z || !incoming?.z || ownership(m.outgoingId) !== "mine" ||
          ownership(m.incomingId) !== league.ownership[m.incomingId]) return [];
      return [{ outgoing, incoming, gain: m.gain, impact: m.impact,
        home: { gain: m.gain, category: m.homeCategory, shifts: m.shifts },
        ...(trades ? { opponent: m.partnerId, away: { gain: m.opponentGain, category: m.opponentCategory } } : {}),
      }];
    });
  } else {
    if (moveCache.get(mode)?.key !== rankingCache) {
      const candidates = trades
        ? tradeMoves(rows, ownership, state.teams, state.cats, seasonScores, canSwap, partnerModel)
        : freeAgentCandidates(rows, ownership, state.cats, canSwap);
      const rosters = fantasyRosters(state.teams, state.ownership, data.players);
      const offers = candidates.map(m => ({ ...m, outgoingId: m.outgoing.player.id,
        incomingId: m.incoming.player.id, partnerId: m.opponent, gain: m.home.gain }));
      moves = evaluateMoves(offers, rosters, byId, state.cats, league?.report.tradeContext, mode);
      moveCache.set(mode, { key: rankingCache, offers: moves });
    } else {
      moves = moveCache.get(mode).offers;
    }
  }
  return moves;
}
function moveView() {
  const trades = page === "trades";
  const moves = proposalsFor(page);
  const review = history.state?.moveList;
  const reviewedIndex = review?.mode === page ? moves.findIndex(m =>
    m.outgoing.player.id === review.outgoing && m.incoming.player.id === review.incoming) : -1;
  const visible = Math.max(1, Math.ceil((reviewedIndex + 1) / moveBatch)) * moveBatch;
  const list = moves.length
    ? `<div class="move-columns move-grid"><span>Replace</span><span>${trades ? "Get in trade" : "Add free agent"}</span><span class="gain-column">Your gain</span></div>
    <div id="move-list">${moves.slice(0, visible).map(moveRow).join("")}</div>
    ${moves.length > visible ? '<button class="outline more-moves" data-action="more-moves">Show more proposals</button>' : ""}`
    : "";
  let empty = "";
  if (!moves.length) {
    if (!Object.values(state.ownership).includes("mine"))
      empty = "No players are assigned to your team in this snapshot.";
    else if (!rows.some((r) => ownership(r.player.id) === "mine"))
      empty =
        "No player on your roster has five rated season appearances.";
    else if (
      trades &&
      !rows.some((r) => ownership(r.player.id).startsWith("team-"))
    )
      empty =
        "No imported opponent has ranked players.";
    else if (!trades && !rows.some((r) => ownership(r.player.id) === "free"))
      empty = "No free agents have enough season appearances to rank.";
    else
      empty = trades
        ? "No qualifying trade improves your selected categories and passes the league comparison."
        : "No eligible free agent with enough game history projects to improve an unprotected roster spot in your selected categories.";
  }
  const selector = `<div class="move-selector" role="group" aria-label="Suggestion type">
    ${moveModes
      .map(
        (
          mode,
        ) => `<label><input type="radio" name="move-mode" value="${mode}" ${page === mode ? "checked" : ""}>
      <span>${pageNames[mode]}${mode === page ? `<small class="mode-count" aria-label="${moves.length} proposals">${moves.length}</small>` : ""}</span></label>`,
      )
      .join("")}</div>`;
  displayedMoves = moves;
  const method = '<button class="league-context" data-action="free-agent-method" aria-haspopup="dialog">How we choose</button>';
  const tradeMethod = trades ? `<details class="explain"><summary>How suggestions are chosen</summary><p>Players must be within ${maxTradeGap} in availability-adjusted average nine-category z-score. Your roster must improve in your selected categories. The partner’s fit uses league scoring categories when available. Gains in below-average categories count double until they reach average. Consider each offer separately. Simulated offers must raise your average win probability against the league. The largest increase comes first. Where probabilities are unavailable, offers are ordered by category fit. Positions are shown for checking lineup fit.</p></details>` : "";
  return `<div class="move-tools">${selector}${trades ? "" : method}</div>${list || `<div class="empty">${empty}</div>`}${tradeMethod}`;
}
const rosterFilters = { all: "All players", mine: "Your roster", free: "Free agents", opponents: "Opponents" };

function rankedPlayerRow(row) {
  const { player, rank, gp, score, availability } = row;
  const ownerLabel = esc(ownershipTitle(player.id));
  const available = Math.round(100 * availability) + "%";
  const injury = ruledOut(player.injuryStatus) ? " · " + esc(player.injuryStatus.replaceAll("_", " ").toLowerCase()) : "";
  return `<tr>
    <td class="rank-number">#${rank}</td>
    <th scope="row" class="rank-player"><button data-compare="${esc(player.id)}">
      <span class="rank-name"><span class="sr-only">Compare </span>${esc(player.name)} <span class="disclosure" aria-hidden="true"></span></span>
      <small>${esc(player.team)} · ${esc(player.pos)}${injury}<span class="compact-stat"> · ${ownerLabel}</span></small>
      <small class="compact-stat">${gp} games · Est. availability ${available}</small></button></th>
    <td class="wide-stat numeric">${gp}</td><td class="rank-rating numeric">${score.toFixed(2)}</td>
    <td class="wide-stat numeric">${available}</td><td class="wide-stat">${ownerLabel}</td></tr>`;
}

function renderRankedList() {
  const needle = normalize(query.trim());
  const list = rows.filter(({ player }) => {
    const owner = ownership(player.id);
    const opponent = owner.startsWith("team-") || (owner === "other" && waiverPlayerIds === null);
    const matchesOwner = rosterFilter === "all" || rosterFilter === owner ||
      (rosterFilter === "opponents" && opponent);
    return matchesOwner && normalize(player.name + " " + player.team).includes(needle);
  });
  const size = 25,
    pages = Math.max(1, Math.ceil(list.length / size));
  listPage = Math.min(listPage, pages - 1);
  const start = listPage * size, end = Math.min(start + size, list.length);
  const count = list.length === 1 ? "1 player" : `${list.length} players`;
  document.getElementById("rank-count").textContent = list.length > 1 ? `${start + 1}–${end} of ${count}` : count;
  const body = document.getElementById("list-body");
  if (!list.length) {
    const filtered = needle || rosterFilter !== "all";
    const reason = filtered ? "No players match these filters." :
      `Players need ${minimumGames} season appearances to receive a projected rank.`;
    body.innerHTML = `<div class="empty"><h2>No ranked players</h2><p>${reason}</p>
      ${filtered ? '<button class="outline" data-action="clear-list">Clear filters</button>' : ""}</div>`;
    return;
  }
  body.innerHTML = `<table class="list-table" aria-label="Player rankings"><thead><tr>
    <th scope="col">Rank</th><th scope="col">Player</th><th scope="col" class="wide-stat numeric">Season GP</th>
    <th scope="col" class="numeric" aria-label="Projected rating"><span class="wide-stat">Projected rating</span><span class="compact-stat">Rating</span></th><th scope="col" class="wide-stat numeric">Est. availability</th>
    <th scope="col" class="wide-stat">Ownership</th></tr></thead>
    <tbody>${list.slice(start, end).map(rankedPlayerRow).join("")}</tbody></table>
    ${pages > 1 ? `<div class="pager"><button data-step="-1" ${listPage ? "" : "disabled"}>Previous</button>
      <span>Page ${listPage + 1} of ${pages}</span><button data-step="1" ${end === list.length ? "disabled" : ""}>Next</button></div>` : ""}`;
}
function listing() {
  return `<section class="list-panel"><div class="list-tools">
    ${searchField("Name or team")}
    <label class="roster-filter"><span class="sr-only">Ownership</span><select id="roster-filter">${Object.entries(rosterFilters).map(([value, label]) =>
      `<option value="${value}" ${value === rosterFilter ? "selected" : ""}>${label}</option>`).join("")}</select>${icon("down", 13)}</label>
    <span id="rank-count" role="status"></span></div><div id="list-body"></div></section>`;
}
function pageContent() {
  if (moveModes.includes(page)) return moveView();
  if (page === "compare") {
    const origin = history.state?.rankedList ? "Player Rankings" : pageNames[history.state?.moveList?.mode];
    const back = origin ? `<button class="return-link" data-action="return-to-list">${icon("back", 15)} Back to ${origin}</button>` : "";
    return back + matchup() + comparisonImpact();
  }
  if (page !== "teams" && page !== "projector") return listing();
  const matchupModes = page === "projector" && data.scheduledLeague
    ? `<div class="matchup-modes" role="group" aria-label="Matchup view">
      <button data-matchup-view="league" aria-pressed="${!exploreMatchup}">League forecast</button>
      <button data-matchup-view="custom" aria-pressed="${exploreMatchup}">Custom matchup</button></div>` : "";
  if (matchupModes && !exploreMatchup) return matchupModes + scheduledMatchup(data.scheduledLeague.report, state.halfLife);
  const rosters = fantasyRosters(state.teams, state.ownership, data.players);
  return page === "teams"
    ? standingsView(state, rosters, byId) + powerRankingTestView(data.scheduledLeague?.report.powerRankingTest)
    : matchupModes + projectorView(state, rosters, byId, schedule, data.season);
}
let rosterTimer;
function updateRosterStatus() {
  clearTimeout(rosterTimer);
  const status = document.getElementById("roster-status");
  if (!status) return;
  const report = data.scheduledLeague?.report;
  const now = Date.now();
  const { label, syncedAt, nextChange } = rosterFreshness(report, now);
  status.textContent = label;
  status.classList.toggle("stale", label === "Stale roster");
  const sync = document.getElementById("roster-sync");
  if (sync) {
    sync.textContent = report.team + " · ";
    if (syncedAt !== undefined) sync.textContent += "Synced " + new Date(syncedAt).toLocaleString() + " · ";
  }
  if (nextChange !== undefined) {
    // A clock far behind the feed can exceed the browser's maximum timer delay.
    rosterTimer = setTimeout(updateRosterStatus, Math.min(nextChange - now, 2_147_483_647));
  }
}
function renderAnalysis() {
  rankings();
  document.getElementById("main").innerHTML = pageContent() +
    `<footer>${data.scheduledLeague ? '<span id="roster-sync"></span>' : ""}${esc(data.season)} · <button data-action="data">Game logs through ${dateText(data.asOf, true)}</button></footer>`;
  updateRosterStatus();
  if (page === "rankings") renderRankedList();
}
function render() {
  if (moveModes.includes(page)) lastMoveMode = page;
  const title = moveModes.includes(page) ? "Moves" : pageNames[page];
  document.title = title + " · Courtview";
  app.innerHTML =
    navigation(title) +
    `<main id="main" aria-label="${title}" class="${moveModes.includes(page) ? "moves-screen" : ""}" tabindex="-1"></main>`;
  renderAnalysis();
}
function goPage(next, pair) {
  const switchingModes = next !== page && moveModes.includes(page) && moveModes.includes(next);
  let destination = null;
  if (page === "rankings") {
    const current = { rankedList: { query, rosterFilter, listPage, player: pair?.compare } };
    history.replaceState(current, "");
    if (pair) destination = current;
  } else if (moveModes.includes(page) && pair) {
    destination = { moveList: { mode: page, outgoing: pair.outgoing, incoming: pair.compare } };
    history.replaceState(destination, "");
  } else if (page === "compare" && (next === "rankings" || next === history.state?.moveList?.mode)) {
    destination = history.state;
  }
  page = Object.hasOwn(pageNames, next) ? next : "agents";
  if (location.hash !== "#" + page) history.pushState(destination, "", "#" + page);
  if (renderDestination()) return;
  if (switchingModes) {
    app
      .querySelector('input[name="move-mode"]:checked')
      .focus({ preventScroll: true });
    return;
  }
  window.scrollTo(0, 0);
  document.querySelector("#main").focus({ preventScroll: true });
}
function renderDestination() {
  const list = page === "rankings" ? history.state?.rankedList : null;
  if (list) ({ query, rosterFilter, listPage } = list);
  render();
  const move = history.state?.moveList;
  let button;
  if (list?.player) button = app.querySelector(`.list-table [data-compare="${CSS.escape(list.player)}"]`);
  if (move?.mode === page) button = app.querySelector(`.move [data-outgoing="${CSS.escape(move.outgoing)}"][data-compare="${CSS.escape(move.incoming)}"]`);
  button?.focus();
  return Boolean(button);
}
function showDialog(title, body) {
  dialog.innerHTML =
    '<div class="dialog-head"><h2 id="dialog-title">' +
    title +
    '</h2><button data-action="close" aria-label="Close dialog">' +
    icon("close", 20) +
    '</button></div><div class="dialog-content">' +
    body +
    "</div>";
  dialog.setAttribute("aria-labelledby", "dialog-title");
  if (!dialog.open) dialog.showModal();
}
function openPick(side) {
  showDialog(
    "Choose player " + side.toUpperCase(),
    searchField("Search by name or team…", "pick-search") +
      '<div class="pick-list" id="pick-list"></div>',
  );
  dialog.dataset.side = side;
  pickResults("");
  dialog.querySelector("input").focus();
}
function pickResults(q) {
  const side = dialog.dataset.side,
    excluded = state[side === "a" ? "b" : "a"],
    needle = normalize(q.trim());
  const ratings = ratedById;
  const sorted = [...data.players].sort(
    (a, b) =>
      (ratings.get(a.id)?.rank ?? Infinity) - (ratings.get(b.id)?.rank ?? Infinity) ||
      a.name.localeCompare(b.name),
  );
  const results = sorted.filter(
    (p) =>
      p.id !== excluded && normalize(p.name + " " + p.team).includes(needle),
  );
  dialog.querySelector("#pick-list").innerHTML =
    results
      .map(
        (p) =>
          '<button data-choice="' +
          esc(p.id) +
          '"><span>' +
          playerName(p, ownership(p.id) === "mine" ? "Your roster" : ownershipTitle(p.id)) +
          "</span><span>" +
          (p.id === state[side]
            ? icon("check")
            : ratings.has(p.id) ? "#" + ratings.get(p.id).rank : "Unranked") +
          "</span></button>",
      )
      .join("") || '<p class="empty">No matching players.</p>';
}
const offlineBundle = globalThis.courtviewResources;
let feed = null;
let feedURL = "";
let checking = false;
let checkError = "";
let lastAttempt = 0;

function feedStatus() {
  if (checking) return "Checking game logs and fixtures…";
  if (checkError) return checkError;
  if (!feed)
    return "Connect a published data directory to enable automatic updates.";
  return "Last checked " + new Date(feed.checked).toLocaleString() + ".";
}
function feedControls() {
  if (!offlineBundle) return "";
  return (
    '<h3>Automatic updates</h3><label class="field">HTTPS data directory<input id="feed-url" type="url" placeholder="https://your-host/data/" value="' +
    esc(feedURL) +
    '"></label><button class="outline" data-action="refresh-feed">Refresh now</button><p id="feed-status" role="status">' +
    esc(feedStatus()) +
    "</p>"
  );
}
async function refreshFeed(value, manual = false) {
  if (
    !offlineBundle ||
    checking ||
    (!manual &&
      (!value ||
        Date.now() - (feed?.checked ?? 0) < 6 * 3600000 ||
        Date.now() - lastAttempt < 60000))
  )
    return;
  checking = true;
  lastAttempt = Date.now();
  const status = document.querySelector("#feed-status");
  if (status) status.textContent = feedStatus();
  try {
    const next = await downloadPair(
      feedDirectory(value),
      feed ?? offlineBundle,
    );
    await dbRequest("put", next, "hosted-pair");
    feed = next;
    feedURL = next.url;
    checkError = "";
    schedule = next.schedule;
    rankingCache = "";
    moveCache.clear();
    if (!customData) {
      const firstLeague = !data.scheduledLeague && next.season.scheduledLeague;
      setup(next.season, state);
      if (firstLeague) page = "agents";
    }
    render();
    if (
      dialog.open &&
      document.querySelector("#feed-url")?.value.trim() === value
    )
      openData();
  } catch (error) {
    checkError =
      "Update failed. " + error.message + " Using the existing data.";
  } finally {
    checking = false;
    const currentStatus = document.querySelector("#feed-status");
    if (currentStatus) currentStatus.textContent = feedStatus();
  }
}
function openData() {
  showDialog(
    "Data Manager",
    '<div class="detail-pair"><span>Season</span><b>' +
      esc(data.season) +
      '</b></div><div class="detail-pair"><span>Through</span><b>' +
      dateText(data.asOf, true) +
      '</b></div><div class="detail-pair"><span>Player pool</span><b>' +
      data.players.length +
      ' players</b></div><p class="muted">Source · ' +
      esc(data.source) +
      "</p>" +
      feedControls() +
      '<h3>Game logs</h3><p>Download the snapshot to see the JSON format, or replace it with a file of dated player box scores. Imports stay on this device.</p><div class="button-line"><button class="outline" data-action="export-data">Download snapshot</button><label class="primary file-label">Import snapshot<input type="file" id="data-file" accept=".json,application/json"></label></div>' +
      (customData
        ? '<button class="link-button restore" data-action="restore-data">' +
          (feed ? "Use synced game logs" : "Use bundled snapshot") +
          "</button>"
        : "") +
      '<p role="alert" class="error" id="file-error"></p>',
  );
}
function openMethod() {
  if (page === "teams" || page === "projector") {
    showDialog(
      "How team analysis works",
      "<p>Power Rankings simulates 1,000 weeks against each other eligible roster. Every player with game history gets three starts, using the same half-life-weighted box-score model as Matchup. Winning more selected categories wins the matchup. The matchup score averages your results across opponents, counting ties as half a win. Each category shows its own rank and score.</p><p>The matchup projector keeps recorded totals and simulates each remaining game using half-life-weighted player distributions. Use player availability to sit a player for the remainder of a week.</p>",
    );
    return;
  }
  showDialog(
    "How rankings work",
    `<p>Player Rankings, Free Agents and Trades rate expected production per team game. Every season appearance through the latest game logs contributes. A game ${state.halfLife} days earlier carries half the weight. Availability is the share of known team games played since the first matching appearance on the current club’s schedule, weighted by the same half-life. Without matching fixtures, Courtview assumes full participation. Players listed as out, on injury reserve or suspended project for zero games and rank last.</p>
     <p>Players need ${minimumGames} season appearances. ${raterPool ? "Ranks are relative to eligible players in the ESPN fantasy pool." : "Ranks are relative to eligible players in this snapshot."}</p>
     <h3>Category weights</h3><p>Each selected category carries equal weight after standardization. Shooting impact uses weighted makes and attempts. Fewer turnovers score higher. The ESPN eight-category preset changes the categories used.</p>
     <h3>Player comparison</h3><p>Compare Players shows weighted averages per appearance. FG% and FT% divide weighted makes by weighted attempts.</p>`,
  );
}
function download(name, obj) {
  const exporter = window.webkit?.messageHandlers?.exportJSON;
  if (exporter) {
    exporter.postMessage({ name, json: JSON.stringify(obj) });
    return;
  }
  const url = URL.createObjectURL(
      new Blob([JSON.stringify(obj)], { type: "application/json" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
async function replaceData(value) {
  const next = validateData(
    value ?? feed?.season ?? (await readSnapshot("season")),
  );
  await dbRequest("put", value);
  setup(next, state);
  if (value?.scheduledLeague) page = "agents";
  customData = !!value;
  persist();
  render();
  dialog.close();
  notify("Game logs updated.");
}
async function importFile(input) {
  const file = input.files[0];
  if (!file) return;
  try {
    if (file.size > 32 * 1024 * 1024)
      throw Error("Choose a JSON file smaller than 32 MB.");
    const value = JSON.parse(await file.text());
    await replaceData(value);
  } catch (err) {
    document.querySelector("#file-error").textContent =
      "Import failed. " + err.message;
    input.value = "";
  }
}
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const menu = app.querySelector("#rank-filter[open]");
  if (menu) {
    menu.open = false;
    menu.querySelector("summary").focus();
  }
});
document.addEventListener("click", async (e) => {
  for (const menu of app.querySelectorAll("#rank-filter[open]")) {
    if (!menu.contains(e.target)) menu.open = false;
  }
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      dialog.close();
    return;
  }
  const el = e.target.closest("button");
  if (!el) return;
  const d = el.dataset;
  if (d.page) return goPage(d.page);
  if (d.matchupView) {
    exploreMatchup = d.matchupView === "custom";
    render();
    app.querySelector('.matchup-modes [aria-pressed="true"]').focus({ preventScroll: true });
    return;
  }
  if (d.pick) return openPick(d.pick);
  if (d.choice) {
    state[dialog.dataset.side] = d.choice;
    persist();
    render();
    dialog.close();
    return;
  }
  if (d.step) {
    listPage += Number(d.step);
    renderRankedList();
    app.querySelector(".list-table [data-compare]")?.focus();
    return;
  }
  if (d.compare) {
    const comparisonA = d.outgoing ?? state.a;
    state.a = comparisonA === d.compare ? state.b : comparisonA;
    state.b = d.compare;
    persist();
    goPage("compare", d);
    return;
  }
  switch (d.action) {
    case "return-to-list":
      history.back();
      break;
    case "clear-list":
      query = "";
      rosterFilter = "all";
      listPage = 0;
      app.querySelector("#list-search").value = "";
      app.querySelector("#roster-filter").value = rosterFilter;
      renderRankedList();
      app.querySelector("#list-search").focus();
      break;
    case "free-agent-method": {
      const eligibility = data.scheduledLeague
        ? " The latest ESPN sync checks the transaction period, waiver status, drop restrictions, acquisition limits and roster fit."
        : "";
      showDialog("How free agents are chosen", `<h3>Estimate production per game</h3>
        <p>Courtview uses every appearance this season through the latest game logs. A game ${state.halfLife} days back has half the weight of the latest date, and a game ${state.halfLife*2} days back has one-quarter. Expected production scales those averages by the weighted share of team games played. A ruled-out player projects for zero production. Players need ${minimumGames} season appearances.</p>
        <h3>Protect established players</h3><p>Courtview keeps the top ${2 * Object.keys(state.teams).length} players by availability-adjusted nine-category value off the drop list. The latest private sync also protects players rostered in at least ${protectRosteredPercent}% of ESPN leagues. Both rules apply with a single category selected.</p>
        <h3>Rank the upgrades</h3><p>Each replacement must improve your roster’s fit in the selected categories. Gains and losses below average count double. Courtview then simulates the same scheduled matchups as Trades. A measured move must raise your average win probability against the league. The largest increase comes first, with roster fit breaking ties and ranking moves when odds are unavailable. Each drop shows up to ${freeAgentsPerDrop} alternatives.${eligibility}</p>`);
      break;
    }
    case "more-moves": {
      const list = document.querySelector("#move-list");
      const start = list.children.length;
      const next = displayedMoves.slice(start, start + moveBatch);
      list.insertAdjacentHTML("beforeend", next.map(moveRow).join(""));
      list.children[start]?.querySelector(".move-grid")?.focus();
      if (list.children.length >= displayedMoves.length) el.remove();
      break;
    }
    case "espn-categories":
      state.cats = keys.filter(key => key !== "tov");
      listPage = 0;
      persist();
      render();
      document.querySelector("#rank-filter summary").focus({ preventScroll: true });
      break;
    case "method":
      document.getElementById("rank-filter").open = false;
      document.querySelector("#rank-filter summary").focus();
      openMethod();
      break;
    case "close":
      dialog.close();
      break;
    case "data":
      openData();
      break;
    case "export-data":
      download("courtview-game-logs.json", data);
      break;
    case "refresh-feed":
      await refreshFeed(document.querySelector("#feed-url").value.trim(), true);
      break;
    case "restore-data":
      try {
        await replaceData(null);
      } catch (err) {
        document.querySelector("#file-error").textContent = err.message;
      }
      break;
  }
});
document.addEventListener("change", (e) => {
  const el = e.target;
  if (el.id === "roster-filter") {
    rosterFilter = el.value;
    listPage = 0;
    renderRankedList();
    return;
  }
  if (el.id === "half-life") {
    const days = Number(el.value);
    if (!halfLifeOptions.includes(days)) return;
    state.halfLife = days;
    listPage = 0;
    persist();
    document.getElementById("half-life-value").textContent = el.selectedOptions[0].textContent;
    renderAnalysis();
    return;
  }
  if (el.name === "rank-category") {
    const selected = [
      ...app.querySelectorAll('[name="rank-category"]:checked'),
    ].map((input) => input.value);
    if (!selected.length) return;
    state.cats = selected;
    listPage = 0;
    persist();
    render();
    const menu = document.getElementById("rank-filter");
    menu.open = true;
    menu.querySelector(`[value="${el.value}"]`).focus({ preventScroll: true });
    return;
  }
  if (el.name === "move-mode") return goPage(el.value);
  if (el.matches("#data-file")) return importFile(el);
  if (el.id === "team-sort") {
    state.teamSort = el.value;
    persist();
    render();
    app.querySelector("#team-sort").focus({ preventScroll: true });
    return;
  }
  if (el.id === "match-a" || el.id === "match-b") {
    const selectA = app.querySelector("#match-a"),
      selectB = app.querySelector("#match-b");
    const pair = { a: selectA.value, b: selectB.value };
    if (pair.a === pair.b) {
      if (el === selectA) pair.b = selectA.dataset.previous;
      else
        pair.a =
          selectB.dataset.previous ||
          Object.keys(state.teams).find((id) => id !== pair.b);
    }
    state.matchPairs[app.querySelector("#match-week").value] = pair;
    persist();
    render();
    return;
  }
  if (el.id === "match-week") {
    state.matchWeek = el.value === defaultMatchWeek(state) ? null : el.value;
    persist();
    render();
    return;
  }
  if (el.dataset.projectPlayer) {
    const week = app.querySelector("#match-week").value;
    const ids = new Set(state.lineups[week] ?? []);
    if (el.checked) ids.delete(el.dataset.projectPlayer);
    else ids.add(el.dataset.projectPlayer);
    state.lineups[week] = [...ids];
    persist();
    render();
    const section = app.querySelector(".projection-players");
    section.open = true;
    [...section.querySelectorAll("input")]
      .find((i) => i.dataset.projectPlayer === el.dataset.projectPlayer)
      ?.focus({ preventScroll: true });
    return;
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "list-search") {
    query = e.target.value;
    listPage = 0;
    renderRankedList();
  }
  if (e.target.id === "pick-search") pickResults(e.target.value);
});
window.addEventListener("popstate", () => {
  page = Object.hasOwn(pageNames, location.hash.slice(1))
    ? location.hash.slice(1)
    : "agents";
  renderDestination();
});
async function init() {
  let saved = {},
    imported;
  try {
    saved = JSON.parse(localStorage.getItem(storeKey) || "{}") ?? {};
  } catch {
    storageMessage = "Saved preferences could not be read.";
  }
  try {
    imported = await dbRequest("get");
  } catch {
    storageMessage = "Snapshot storage is unavailable in this browser.";
  }
  if (offlineBundle) {
    try {
      const cached = await dbRequest("get", null, "hosted-pair");
      if (cached) {
        feedURL = feedDirectory(cached.url);
        validatePair(cached.season, cached.schedule, offlineBundle);
        feed = cached;
      }
    } catch {
      checkError = "Using packaged data while waiting for a valid update.";
    }
  }
  try {
    setup(imported || feed?.season || (await readSnapshot("season")), saved);
    customData = !!imported;
  } catch (err) {
    if (!imported) throw err;
    setup(feed?.season ?? (await readSnapshot("season")), saved);
    storageMessage =
      "Loaded the bundled snapshot because the imported file could not be read.";
  }
  page = Object.hasOwn(pageNames, location.hash.slice(1))
    ? location.hash.slice(1)
    : "agents";
  try {
    schedule = feed?.schedule ?? (await readSnapshot("schedule"));
  } catch {
    /* Other views work independently of the fixture snapshot. */
  }
  render();
  if (storageMessage) notify(storageMessage);
  window.addEventListener("courtview-active", updateRosterStatus);
  window.addEventListener("pageshow", updateRosterStatus);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) updateRosterStatus();
  });
  if (offlineBundle) {
    const check = () => refreshFeed(feedURL);
    window.addEventListener("courtview-active", check);
    check();
  } else {
    let checkingPrivate = false;
    const refreshPrivate = async () => {
      if (document.hidden || customData || checkingPrivate) return;
      checkingPrivate = true;
      try {
        const next = await loadBrowserPair();
        if (!customData && next.season.scheduledLeague?.report.at !== data.scheduledLeague?.report.at) {
          validatePair(next.season, next.schedule, { season: data, schedule });
          setup(next.season, state);
          schedule = next.schedule;
          render();
        }
      } catch {
        notify("Refresh unavailable. Showing the last loaded league update.");
      } finally {
        checkingPrivate = false;
      }
    };
    document.addEventListener("visibilitychange", refreshPrivate);
    window.addEventListener("pageshow", event => { if (event.persisted) refreshPrivate(); });
  }
}
init().catch((err) => {
  app.innerHTML =
    "<main><h1>Unable to load game logs</h1><p>" +
    esc(err.message) +
    "</p><p>Rebuild Courtview with a valid pair of app snapshots.</p></main>";
});
