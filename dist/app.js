import {
  categories,
  keys,
  rankPlayers,
  winner,
  dateShift,
  validateData,
  validDate,
} from "./model.js";

import { esc, dateText, statText } from "./format.js";
import {
  leagueState,
  validateTeams,
  readRoster,
  fantasyRosters,
  monday,
} from "./league.js";
import { standingsView, projectorView } from "./team-views.js";
const app = document.querySelector("#app"),
  dialog = document.querySelector("#dialog");
const pageNames = {
  trades: "Trade Analyzer",
  agents: "Free Agents",
  rankings: "Player Rankings",
  roster: "League Roster",
  teams: "Team Rankings",
  projector: "Weekly Matchup",
};
const icons = {
  teams:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18m-12 0v10m6-10v10"/>',
  projector:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6m10-6v6M3 11h18m-14 6 3-3 3 2 3-3"/>',
  trades: '<path d="M4 7h15m-4-4 4 4-4 4M20 17H5m4 4-4-4 4-4"/>',
  agents:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-2a7 7 0 0 1 14 0v2m3-13v7m-3.5-3.5h7"/>',
  rankings: '<path d="M4 20V12h4v8zm6 0V4h4v16zm6 0V8h4v12z"/>',
  roster:
    '<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="2" width="6" height="5" rx="1"/><path d="M9 12h6m-6 4h6"/>',
  db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v13c0 4 16 4 16 0V5M4 11c0 4 16 4 16 0"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  sliders:
    '<path d="M3 6h5m4 0h9M3 17h10m4 0h4"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="17" r="2"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
  change: '<path d="M4 7h14l-3-3m5 13H6l3 3"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6m10-6v6M3 11h18"/>',
  court:
    '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M12 5v14M2 9a3 3 0 0 1 0 6m20-6a3 3 0 0 0 0 6"/><circle cx="12" cy="12" r="3"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  bars: '<path d="M3 19h18M6 16v-5m6 5V5m6 11V9"/>',
  trophy:
    '<path d="M7 3h10v6a5 5 0 0 1-10 0zm0 2H3v3a4 4 0 0 0 5 4m9-7h4v3a4 4 0 0 1-5 4m-4 2v5m-4 2h8"/>',
  file: '<path d="M5 3h10l4 4v14H5zm9 0v5h5m-11 4h8m-8 4h8"/>',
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
const portraits = new Set([
  "jalen-brunson",
  "donovan-mitchell",
  "nikola-jokic",
  "luka-doncic",
  "shai-gilgeous-alexander",
  "tyrese-maxey",
  "anthony-edwards",
  "jayson-tatum",
  "tyrese-haliburton",
]);
let titles, schedule;
let data,
  players,
  rows,
  byId,
  startDate,
  page = "trades",
  state,
  query = "",
  listPage = 0,
  rosterFilter = "mine",
  onlyUpgrades = true,
  customData = false;
let storageMessage = "",
  mobileNav = false,
  rankingCache = "";
const storeKey = "courtview.workspace.v1";
function persist() {
  try {
    localStorage.setItem(storeKey, JSON.stringify(state));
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
function dbRequest(action, value) {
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
          ? tx.objectStore("data").get("snapshot")
          : tx.objectStore("data").put(value, "snapshot");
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
  players = new Map(data.players.map((p) => [p.id, p]));
  startDate = data.players.reduce(
    (first, p) => p.games.reduce((d, g) => (g[0] < d ? g[0] : d), first),
    data.asOf,
  );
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
    days:
      Number.isInteger(saved.days) && saved.days > 0 && saved.days <= 366
        ? saved.days
        : 14,
    latest: saved.latest !== false,
    end:
      saved.latest === false &&
      validDate(saved.end) &&
      saved.end >= startDate &&
      saved.end <= data.asOf
        ? saved.end
        : data.asOf,
    cats: selected.length ? selected : [...keys],
    ownership: Object.create(null),
    example: saved.example !== false,
    baseline: saved.baseline ?? first,
    teamSort: saved.teamSort,
    matchA: saved.matchA ?? "mine",
    matchB: saved.matchB,
    matchWeek: validDate(saved.matchWeek) ? monday(saved.matchWeek) : null,
    lineups: Object.fromEntries(
      Object.entries(saved.lineups ?? {})
        .filter(([d, ids]) => validDate(d) && Array.isArray(ids))
        .map(([d, ids]) => [d, ids.filter((id) => players.has(id))]),
    ),
  };
  Object.assign(
    state,
    leagueState(saved, players, () => {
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
      const leaders = rankPlayers(data.players, data.asOf, 366, keys).slice(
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
}
function updateTitles() {
  titles = { ...state.teams, other: "Unassigned opponent", free: "Free agent" };
}
function rankings() {
  const cache = JSON.stringify([state.days, state.end, state.cats]);
  if (rankingCache !== cache) {
    rows = rankPlayers(data.players, state.end, state.days, state.cats);
    byId = new Map(rows.map((r) => [r.player.id, r]));
    rankingCache = cache;
  }
}
function ownership(id) {
  return Object.hasOwn(state.ownership, id) ? state.ownership[id] : "free";
}
function nav(key) {
  return (
    '<button class="nav-item ' +
    (key === page ? "active" : "") +
    '" ' +
    (key === page ? 'aria-current="page"' : "") +
    ' data-page="' +
    key +
    '">' +
    icon(key) +
    "<span>" +
    pageNames[key] +
    "</span></button>"
  );
}
function sidebar() {
  return (
    '<aside class="sidebar ' +
    (mobileNav ? "open" : "") +
    '"><div class="brand"><img src="courtview.svg" alt=""><strong>COURTVIEW</strong></div><div class="brand-sub">FANTASY BASKETBALL</div><div class="nav-label">ANALYSIS</div><nav aria-label="Analysis">' +
    ["trades", "agents", "rankings"].map(nav).join("") +
    '</nav><div class="nav-label second">LEAGUE</div><nav aria-label="League">' +
    ["teams", "projector", "roster"].map(nav).join("") +
    '<button class="nav-item" data-action="data">' +
    icon("db") +
    'Data Manager</button></nav><div class="sidebar-foot"><span class="league-icon">' +
    icon("court", 24) +
    "</span><div><b>My League</b><small>Head-to-head · 9 CAT</small></div></div></aside>"
  );
}
function heading() {
  const desc = {
    trades: "Compare two players head-to-head across your selected categories.",
    agents: "Find available players who improve on a player from your roster.",
    rankings: "Rank the player pool using your categories and analysis window.",
    roster: "Assign each player to a fantasy team or the free-agent pool.",
    teams:
      "See where each fantasy team ranks in the categories that matter to you.",
    projector: "Compare two fantasy rosters over a Monday–Sunday scoring week.",
  };
  return (
    '<div class="heading"><div><h1>' +
    pageNames[page] +
    "</h1><p>" +
    desc[page] +
    "</p></div>" +
    (page === "roster"
      ? '<div class="button-line"><button class="outline" data-action="ownership-import">' +
        icon("file") +
        'Import roster</button><button class="outline" data-action="teams">Manage teams</button></div>'
      : '<button class="window-button" data-action="window">' +
        icon("calendar") +
        "Last " +
        state.days +
        " days" +
        icon("down", 15) +
        "</button>") +
    "</div>"
  );
}
function filters() {
  return (
    '<section class="filter-panel" aria-label="Ranking categories"><div class="filter-intro">' +
    icon("sliders") +
    '<b>Categories</b></div><div class="chips">' +
    categories
      .map(
        ([key, label, name]) =>
          '<button class="chip ' +
          (state.cats.includes(key) ? "on" : "") +
          '" data-cat="' +
          key +
          '" aria-label="' +
          name +
          '" aria-pressed="' +
          state.cats.includes(key) +
          '">' +
          label +
          "</button>",
      )
      .join("") +
    '</div><button class="help" data-action="method" title="How rankings work" aria-label="How rankings work">' +
    icon("info", 17) +
    "</button></section>"
  );
}
const teamNames = {
  ATL: "Atlanta Hawks",
  BOS: "Boston Celtics",
  BKN: "Brooklyn Nets",
  BRK: "Brooklyn Nets",
  CHA: "Charlotte Hornets",
  CHI: "Chicago Bulls",
  CLE: "Cleveland Cavaliers",
  DAL: "Dallas Mavericks",
  DEN: "Denver Nuggets",
  DET: "Detroit Pistons",
  GS: "Golden State Warriors",
  GSW: "Golden State Warriors",
  HOU: "Houston Rockets",
  IND: "Indiana Pacers",
  LAC: "LA Clippers",
  LAL: "Los Angeles Lakers",
  MEM: "Memphis Grizzlies",
  MIA: "Miami Heat",
  MIL: "Milwaukee Bucks",
  MIN: "Minnesota Timberwolves",
  NO: "New Orleans Pelicans",
  NOP: "New Orleans Pelicans",
  NY: "New York Knicks",
  NYK: "New York Knicks",
  OKC: "Oklahoma City Thunder",
  ORL: "Orlando Magic",
  PHI: "Philadelphia 76ers",
  PHX: "Phoenix Suns",
  POR: "Portland Trail Blazers",
  SA: "San Antonio Spurs",
  SAS: "San Antonio Spurs",
  SAC: "Sacramento Kings",
  TOR: "Toronto Raptors",
  UTAH: "Utah Jazz",
  UTA: "Utah Jazz",
  WSH: "Washington Wizards",
  WAS: "Washington Wizards",
};
function playerCard(side) {
  const p = players.get(state[side]),
    row = byId.get(p.id),
    slug = normalize(p.name).replace(/[^a-z0-9]+/g, "-");
  const parts = p.name.split(" "),
    first = parts.shift(),
    last = parts.join(" ");
  const initials = (first[0] || "") + (last[0] || "");
  return (
    '<article class="player-card side-' +
    side +
    '"><div class="card-court"><i></i></div>' +
    (portraits.has(slug)
      ? '<img class="portrait" src="portraits/' + slug + '.png" alt="">'
      : '<div class="initial-portrait">' + esc(initials) + "</div>") +
    '<div class="card-content"><span class="player-label"><i></i>PLAYER ' +
    side.toUpperCase() +
    "</span><h2>" +
    esc(first) +
    "<br>" +
    esc(last) +
    '</h2><div class="team">' +
    esc(teamNames[p.team] ?? p.team) +
    " <span>·</span> " +
    esc(p.pos) +
    "</div></div>" +
    '<div class="card-bottom"><span class="rank-badge">' +
    icon("bars", 14) +
    "Rank " +
    (row ? "#" + row.rank : "—") +
    '</span><span class="games">' +
    (row?.gp ?? 0) +
    ' GP</span><button data-pick="' +
    side +
    '" aria-label="Change player ' +
    side.toUpperCase() +
    '">' +
    icon("change", 14) +
    "Change</button></div></article>"
  );
}
function summary() {
  const a = byId.get(state.a),
    b = byId.get(state.b),
    wins = { a: 0, b: 0, tie: 0, na: 0 };
  const outcomes = state.cats.map((k) => {
    const w = winner(a, b, k);
    wins[w]++;
    return w;
  });
  const pa = players.get(state.a),
    pb = players.get(state.b);
  return (
    '<section class="summary"><div class="summary-copy"><div class="summary-icon">' +
    icon("trophy", 22) +
    "</div><div><h3>Matchup edge</h3><p>" +
    (wins.a === wins.b
      ? wins.na === state.cats.length
        ? "No comparable categories"
        : "Even in category wins"
      : esc((wins.a > wins.b ? pa : pb).name) +
        " leads in " +
        Math.max(wins.a, wins.b) +
        " of " +
        state.cats.length +
        " categories") +
    '</p></div></div><div class="score">' +
    wins.a +
    " <span>–</span> " +
    wins.b +
    '</div><div class="score-viz" aria-hidden="true">' +
    outcomes
      .slice()
      .sort()
      .map((w) => '<i class="result-' + w + '"></i>')
      .join("") +
    "</div></section>"
  );
}
function breakdown() {
  const a = byId.get(state.a),
    b = byId.get(state.b),
    pa = players.get(state.a),
    pb = players.get(state.b);
  const tr = categories
    .filter(([k]) => state.cats.includes(k))
    .map(([k, label, name]) => {
      const av = a?.stats[k],
        bv = b?.stats[k],
        w = winner(a, b, k);
      const max = Math.max(av ?? 0, bv ?? 0, 0.001);
      let precision = 1;
      while (
        (w === "a" || w === "b") &&
        precision < 6 &&
        statText(av, k, precision) === statText(bv, k, precision)
      )
        precision++;
      return (
        '<tr><th scope="row"><b>' +
        label +
        "</b><small>" +
        name +
        '</small></th><td class="value ' +
        (w === "a" ? "winner-a" : "") +
        '">' +
        statText(av, k, precision) +
        '</td><td class="bar-cell"><div class="bar-pair"><span><i style="width:' +
        ((av ?? 0) / max) * 100 +
        '%"></i></span><span><i style="width:' +
        ((bv ?? 0) / max) * 100 +
        '%"></i></span></div></td><td class="value ' +
        (w === "b" ? "winner-b" : "") +
        '">' +
        statText(bv, k, precision) +
        '</td><td class="edge"><span class="edge-pill ' +
        w +
        '">' +
        (w === "na"
          ? "No data"
          : w === "tie"
            ? "Tie"
            : esc((w === "a" ? pa : pb).name.split(" ").slice(-1)[0])) +
        "</span></td></tr>"
      );
    })
    .join("");
  return (
    '<section class="panel breakdown"><div class="panel-head"><h2>Category breakdown</h2><span class="metric-type">Per-game averages</span></div><div class="scroll-table"><table><thead><tr><th>Category</th><th><span class="dot a"></span>' +
    esc(pa.name) +
    '</th><th aria-label="Relative values"></th><th><span class="dot b"></span>' +
    esc(pb.name) +
    "</th><th>Edge</th></tr></thead><tbody>" +
    tr +
    "</tbody></table></div></section>"
  );
}
function matchup() {
  return (
    '<div class="versus">' +
    playerCard("a") +
    '<span class="vs">VS</span>' +
    playerCard("b") +
    "</div>" +
    summary() +
    breakdown()
  );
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
function playerName(p) {
  return (
    "<b>" +
    esc(p.name) +
    "</b><small>" +
    esc(p.team) +
    " · " +
    esc(p.pos) +
    "</small>"
  );
}
function getBaseline() {
  const mine = data.players
    .filter((p) => ownership(p.id) === "mine")
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!mine.some((p) => p.id === state.baseline))
    state.baseline = mine[0]?.id ?? "";
  return mine;
}
function agentControls() {
  const mine = getBaseline();
  return (
    '<section class="baseline panel"><label for="baseline">Compare free agents against</label><select id="baseline">' +
    (mine.length
      ? mine
          .map(
            (p) =>
              '<option value="' +
              esc(p.id) +
              '" ' +
              (p.id === state.baseline ? "selected" : "") +
              ">" +
              esc(p.name) +
              " · " +
              esc(p.team) +
              "</option>",
          )
          .join("")
      : "<option>No roster players</option>") +
    '</select><button class="link-button" data-page="roster">Edit league roster</button></section>'
  );
}
function listTools() {
  let extra = "";
  if (page === "agents")
    extra =
      '<label class="check-label"><input id="only-upgrades" type="checkbox" ' +
      (onlyUpgrades ? "checked" : "") +
      ">Upgrades only</label>";
  if (page === "roster")
    extra =
      '<select aria-label="Filter ownership" id="roster-filter">' +
      [["all", "All players"], ...Object.entries(titles)]
        .map(
          ([v, n]) =>
            '<option value="' +
            v +
            '" ' +
            (rosterFilter === v ? "selected" : "") +
            ">" +
            esc(n) +
            "</option>",
        )
        .join("") +
      "</select>";
  return (
    '<div class="list-tools">' +
    searchField("Search players…") +
    extra +
    "</div>"
  );
}
function listBody() {
  const base = byId.get(state.baseline),
    isRoster = page === "roster",
    isAgent = page === "agents";
  let list = isRoster
    ? data.players
        .map((p) => ({ player: p, ...byId.get(p.id) }))
        .sort((a, b) => a.player.name.localeCompare(b.player.name))
    : rows;
  if (isRoster && rosterFilter !== "all")
    list = list.filter((r) => ownership(r.player.id) === rosterFilter);
  if (isAgent)
    list = list.filter(
      (r) =>
        ownership(r.player.id) === "free" &&
        base &&
        (!onlyUpgrades || r.score > base.score + 1e-10),
    );
  const needle = normalize(query.trim());
  if (needle)
    list = list.filter((r) =>
      normalize(r.player.name + " " + r.player.team).includes(needle),
    );
  const size = 25,
    pages = Math.max(1, Math.ceil(list.length / size));
  listPage = Math.min(listPage, pages - 1);
  const allHeaders = isRoster
    ? ["Player", "Rank", "Ownership"]
    : isAgent
      ? ["Rank", "Free agent", "GP", "Rank gain", "Value change", ""]
      : ["Rank", "Player", "GP", "Value", "Ownership", ""];
  const body = list
    .slice(listPage * size, (listPage + 1) * size)
    .map((r) => {
      const p = r.player,
        id = esc(p.id),
        status = ownership(p.id);
      if (isRoster)
        return (
          "<tr><td>" +
          playerName(p) +
          "</td><td>" +
          (r.rank ? "#" + r.rank : "—") +
          '</td><td><select data-owner="' +
          id +
          '" aria-label="Ownership of ' +
          esc(p.name) +
          '">' +
          Object.entries(titles)
            .map(
              ([v, n]) =>
                '<option value="' +
                v +
                '" ' +
                (v === status ? "selected" : "") +
                ">" +
                esc(n) +
                "</option>",
            )
            .join("") +
          "</select></td></tr>"
        );
      const gain = base ? base.rank - r.rank : 0,
        diff = base ? r.score - base.score : 0;
      return (
        "<tr><td>#" +
        r.rank +
        "</td><td>" +
        playerName(p) +
        "</td><td>" +
        r.gp +
        "</td>" +
        (isAgent
          ? '<td class="' +
            (gain > 0 ? "gain" : "") +
            '">' +
            (gain > 0 ? "+" : "") +
            gain +
            "</td><td>" +
            (diff > 0 ? "+" : "") +
            diff.toFixed(2) +
            "</td>"
          : "<td>" +
            r.score.toFixed(2) +
            "</td><td>" +
            esc(titles[status]) +
            "</td>") +
        '<td><button class="row-action" data-compare="' +
        id +
        '">Compare</button></td></tr>'
      );
    })
    .join("");
  const empty =
    isAgent && !base
      ? state.baseline
        ? "The roster player has no games in this window. Choose another player or a longer window."
        : "Add a player to My roster in League Roster to compare free agents."
      : "No players match these filters.";
  return (
    '<div class="scroll-table"><table class="list-table"><thead><tr>' +
    allHeaders.map((s) => "<th>" + s + "</th>").join("") +
    "</tr></thead><tbody>" +
    body +
    "</tbody></table></div>" +
    (!body ? '<p class="empty">' + empty + "</p>" : "") +
    '<div class="pager"><span>' +
    list.length +
    (list.length === 1 ? " player" : " players") +
    '</span><div><button data-step="-1" ' +
    (!listPage ? "disabled" : "") +
    ">Previous</button><span>" +
    (listPage + 1) +
    " / " +
    pages +
    '</span><button data-step="1" ' +
    (listPage === pages - 1 ? "disabled" : "") +
    ">Next</button></div></div>"
  );
}
function listing() {
  const note =
    (page === "roster" || page === "agents") && state.example
      ? '<p class="sample-note">' +
        icon("info") +
        (page === "roster"
          ? "Example league assignments. Edit ownership below or import your roster.</p>"
          : "Example league assignments. Customize them in League Roster.</p>")
      : "";
  return (
    note +
    (page === "agents" ? agentControls() : "") +
    '<section class="panel list-panel"><div class="panel-head"><h2>' +
    {
      agents: "Available players",
      rankings: "Player leaderboard",
      roster: "Player ownership",
    }[page] +
    "</h2></div>" +
    listTools() +
    '<div id="list-body">' +
    listBody() +
    "</div></section>"
  );
}
function pageContent() {
  if (page === "trades") return matchup();
  if (page !== "teams" && page !== "projector") return listing();
  const rosters = fantasyRosters(state.teams, state.ownership, data.players);
  return page === "teams"
    ? standingsView(state, rosters, byId)
    : projectorView(state, rosters, byId, schedule, data.season);
}
function render() {
  rankings();
  document.title = pageNames[page] + " · Courtview";
  app.innerHTML =
    sidebar() +
    (mobileNav
      ? '<button class="scrim" data-action="menu" aria-label="Close navigation"></button>'
      : "") +
    '<div class="shell"><header class="topbar"><div class="crumb"><button class="mobile-menu" data-action="menu" aria-label="Open navigation">' +
    icon("menu") +
    "</button>" +
    icon("court", 19) +
    "<span>Workspace</span>" +
    icon("chev", 12) +
    "<strong>" +
    pageNames[page] +
    '</strong></div><button class="season" data-action="data"><i></i>' +
    esc(data.season) +
    ' Season</button></header><main id="main" tabindex="-1">' +
    heading() +
    (page === "roster" ? "" : filters()) +
    pageContent() +
    "<footer>" +
    icon("clock", 14) +
    "Window ends " +
    dateText(state.end, true) +
    '<span>·</span><button data-action="data">Data through ' +
    dateText(data.asOf, true) +
    "</button></footer></main></div>";
}
function goPage(next) {
  page = Object.hasOwn(pageNames, next) ? next : "trades";
  mobileNav = false;
  query = "";
  listPage = 0;
  if (location.hash !== "#" + page) history.pushState(null, "", "#" + page);
  render();
  window.scrollTo(0, 0);
  document.querySelector("#main").focus({ preventScroll: true });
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
function openWindow() {
  showDialog(
    "Analysis window",
    '<form id="window-form"><label class="field-label">Lookback</label><div class="presets">' +
      [7, 14, 21, 30]
        .map(
          (n) =>
            '<button type="button" data-days="' +
            esc(n) +
            '" class="' +
            (state.days === n ? "chosen" : "") +
            '">' +
            esc(n) +
            " days</button>",
        )
        .join("") +
      '</div><label class="field">Number of days<input name="days" type="number" min="1" max="366" value="' +
      state.days +
      '" required></label><label class="field">Window ending<input name="end" type="date" required min="' +
      startDate +
      '" max="' +
      data.asOf +
      '" value="' +
      state.end +
      '"></label><p class="muted">Available games span ' +
      dateText(startDate, true) +
      " through " +
      dateText(data.asOf, true) +
      '.</p><button class="primary" type="submit">Apply window</button></form>',
  );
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
  const sorted = [...data.players].sort(
    (a, b) =>
      (byId.get(a.id)?.rank ?? 1e5) - (byId.get(b.id)?.rank ?? 1e5) ||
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
          playerName(p) +
          "</span><span>" +
          (p.id === state[side]
            ? icon("check")
            : byId.get(p.id)
              ? "#" + byId.get(p.id).rank
              : "No games") +
          "</span></button>",
      )
      .join("") || '<p class="empty">No matching players.</p>';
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
      '</p><h3>Game logs</h3><p>Download the snapshot to see the JSON format, or replace it with a file of dated player box scores. Imports stay in this browser.</p><div class="button-line"><button class="outline" data-action="export-data">Download snapshot</button><label class="primary file-label">Import snapshot<input type="file" id="data-file" accept=".json,application/json"></label></div>' +
      (customData
        ? '<button class="link-button restore" data-action="restore-data">Use bundled snapshot</button>'
        : "") +
      '<p role="alert" class="error" id="file-error"></p>',
  );
}
function openOwnership() {
  showDialog(
    "Import league roster",
    '<p>Download the roster file to edit team names and assignments. Use <b>mine</b> for your team, a listed team ID for an opponent, <b>other</b> for unspecified ownership or <b>free</b>. Importing replaces the league assignments. Omitted players become free agents. Older player lists are also supported.</p><div class="button-line"><button class="outline" data-action="export-ownership">Download list</button><label class="primary file-label">Import list<input type="file" id="owner-file" accept=".json,application/json"></label></div><p id="file-error" role="alert" class="error"></p>',
  );
}
function openTeams() {
  const fields = Object.entries(state.teams)
    .map(([id, name]) => {
      const count = Object.values(state.ownership).filter(
        (owner) => owner === id,
      ).length;
      return (
        '<div class="team-edit"><label class="field">' +
        (id === "mine" ? "Your team" : "Opponent") +
        " · " +
        count +
        ' players<input type="text" name="' +
        id +
        '" value="' +
        esc(name) +
        '" maxlength="50" required></label>' +
        (id !== "mine" && !count
          ? '<button type="button" data-remove-team="' +
            id +
            '" aria-label="Remove ' +
            esc(name) +
            '">' +
            icon("close") +
            "</button>"
          : "") +
        "</div>"
      );
    })
    .join("");
  showDialog(
    "Manage fantasy teams",
    '<form id="teams-form">' +
      fields +
      '<label class="field">Add an opponent<input type="text" name="newTeam" placeholder="Team name" maxlength="50"></label><p class="error" role="alert" id="team-error"></p><button class="primary">Save teams</button></form>',
  );
}
function openMethod() {
  if (page === "teams" || page === "projector") {
    showDialog(
      "How team analysis works",
      "<p>Team Rankings adds the selected window’s box scores for each current roster. Each category is ranked separately. Fewer turnovers rank higher, tied values share a rank, and shooting uses combined makes and attempts.</p><p>Weekly Matchup adds the week’s recorded totals through the analysis date to each player’s recent per-game rates multiplied by remaining scheduled games. Use player availability to sit a player for the remainder of a week.</p>",
    );
    return;
  }
  showDialog(
    "How rankings work",
    "<p>Each player is compared with everyone who played in the selected window. Rank is based on the average standardized score across your selected categories. Higher scores rank first.</p><h3>Shooting and turnovers</h3><p>FG% and FT% use total makes divided by attempts. For ranking, makes above or below the pool’s shooting rate are weighted by attempts per game. Fewer turnovers earn a better score.</p><h3>Matchup edge</h3><p>Each selected category earns one win for the better per-game average or shooting percentage. Ties and missing percentages earn neither player a win. This compares individual production without projecting a weekly team result.</p>",
  );
}
function download(name, obj) {
  const url = URL.createObjectURL(
      new Blob([JSON.stringify(obj)], { type: "application/json" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
async function bundled() {
  const res = await fetch("data/season.json");
  if (!res.ok) throw Error("Cannot load data/season.json. On a fresh checkout, generate the season and schedule snapshots using the setup steps in COURTVIEW.md.");
  return res.json();
}
async function replaceData(value) {
  const next = validateData(value ?? (await bundled()));
  await dbRequest("put", value);
  setup(next, { ...state, end: next.asOf });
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
    if (input.id === "data-file") {
      await replaceData(value);
      return;
    }
    Object.assign(state, readRoster(value, state.teams, players));
    updateTitles();
    rosterFilter = "mine";
    listPage = 0;
    state.example = false;
    persist();
    render();
    dialog.close();
    notify("League ownership updated.");
  } catch (err) {
    document.querySelector("#file-error").textContent =
      "Import failed. " + err.message;
    input.value = "";
  }
}
document.addEventListener("click", async (e) => {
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
  if (d.removeTeam) {
    el.closest(".team-edit").remove();
    return;
  }
  if (d.page) return goPage(d.page);
  if (d.cat) {
    if (state.cats.includes(d.cat) && state.cats.length === 1) {
      notify("Keep at least one category selected.");
      return;
    }
    state.cats = keys.filter((k) =>
      k === d.cat ? !state.cats.includes(k) : state.cats.includes(k),
    );
    persist();
    render();
    app.querySelector('[data-cat="' + d.cat + '"]').focus();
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
  if (d.days) {
    dialog.querySelector('[name="days"]').value = d.days;
    dialog
      .querySelectorAll("[data-days]")
      .forEach((b) => b.classList.toggle("chosen", b === el));
    return;
  }
  if (d.step) {
    listPage += Number(d.step);
    document.querySelector("#list-body").innerHTML = listBody();
    return;
  }
  if (d.compare) {
    const comparisonA = page === "agents" ? state.baseline : state.a;
    state.a = comparisonA === d.compare ? state.b : comparisonA;
    state.b = d.compare;
    persist();
    goPage("trades");
    return;
  }
  switch (d.action) {
    case "menu":
      mobileNav = !mobileNav;
      render();
      break;
    case "window":
      openWindow();
      break;
    case "method":
      openMethod();
      break;
    case "close":
      dialog.close();
      break;
    case "data":
      mobileNav = false;
      render();
      openData();
      break;
    case "teams":
      openTeams();
      break;
    case "ownership-import":
      openOwnership();
      break;
    case "export-data":
      download("courtview-game-logs.json", data);
      break;
    case "export-ownership":
      download("courtview-roster.json", {
        teams: state.teams,
        players: data.players.map((p) => ({
          id: p.id,
          name: p.name,
          status: ownership(p.id),
        })),
      });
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
  if (el.matches("#owner-file,#data-file")) return importFile(el);
  if (el.id === "team-sort") {
    state.teamSort = el.value;
    persist();
    render();
    return;
  }
  if (el.id === "match-a" || el.id === "match-b") {
    const selectA = app.querySelector("#match-a"),
      selectB = app.querySelector("#match-b");
    const fallback = Object.keys(state.teams).find((id) => id !== el.value);
    const previousA = state.teams[state.matchA] ? state.matchA : "mine";
    const previousB =
      state.teams[state.matchB] && state.matchB !== previousA
        ? state.matchB
        : Object.keys(state.teams).find((id) => id !== previousA);
    state.matchA = selectA.value;
    state.matchB = selectB.value;
    if (state.matchA === state.matchB) {
      if (el.id === "match-a")
        state.matchB = previousA !== el.value ? previousA : fallback;
      else state.matchA = previousB !== el.value ? previousB : fallback;
    }
    persist();
    render();
    return;
  }
  if (el.id === "match-week") {
    state.matchWeek = el.value;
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
  if (el.id === "baseline") {
    state.baseline = el.value;
    persist();
    listPage = 0;
    render();
  }
  if (el.id === "only-upgrades") {
    onlyUpgrades = el.checked;
    listPage = 0;
    render();
  }
  if (el.id === "roster-filter") {
    rosterFilter = el.value;
    listPage = 0;
    render();
  }
  if (el.dataset.owner) {
    if (el.value === "free") delete state.ownership[el.dataset.owner];
    else state.ownership[el.dataset.owner] = el.value;
    persist();
    render();
    notify("Player ownership saved.");
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "list-search") {
    query = e.target.value;
    listPage = 0;
    document.querySelector("#list-body").innerHTML = listBody();
  }
  if (e.target.id === "pick-search") pickResults(e.target.value);
  if (e.target.name === "days")
    dialog
      .querySelectorAll("[data-days]")
      .forEach((b) =>
        b.classList.toggle("chosen", b.dataset.days === e.target.value),
      );
});
document.addEventListener("submit", (e) => {
  if (e.target.id === "teams-form") {
    e.preventDefault();
    const fields = new FormData(e.target),
      teams = Object.create(null);
    for (const id of Object.keys(state.teams))
      if (fields.has(id)) teams[id] = fields.get(id);
    const newName = fields.get("newTeam").trim();
    if (newName) teams["team-" + crypto.randomUUID()] = newName;
    try {
      state.teams = validateTeams(teams);
    } catch (error) {
      document.querySelector("#team-error").textContent = error.message;
      return;
    }
    updateTitles();
    if (!Object.hasOwn(titles, rosterFilter) && rosterFilter !== "all")
      rosterFilter = "all";
    persist();
    render();
    dialog.close();
    notify("Fantasy teams saved.");
    return;
  }
  if (e.target.id !== "window-form") return;
  e.preventDefault();
  const form = new FormData(e.target);
  state.days = Number(form.get("days"));
  state.end = form.get("end");
  state.latest = state.end === data.asOf;
  listPage = 0;
  persist();
  render();
  dialog.close();
});
window.addEventListener("popstate", () => {
  page = Object.hasOwn(pageNames, location.hash.slice(1))
    ? location.hash.slice(1)
    : "trades";
  query = "";
  listPage = 0;
  mobileNav = false;
  render();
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
  try {
    setup(imported || (await bundled()), saved);
    customData = !!imported;
  } catch (err) {
    if (!imported) throw err;
    setup(await bundled(), saved);
    storageMessage =
      "Loaded the bundled snapshot because the imported file could not be read.";
  }
  page = Object.hasOwn(pageNames, location.hash.slice(1))
    ? location.hash.slice(1)
    : "trades";
  render();
  try {
    const response = await fetch("data/schedule.json");
    if (response.ok) schedule = await response.json();
  } catch {
    /* Other views work independently of the fixture snapshot. */
  }
  if (page === "projector") render();
  if (storageMessage) notify(storageMessage);
}
init().catch((err) => {
  app.innerHTML =
    "<main><h1>Unable to load game logs</h1><p>" +
    esc(err.message) +
    "</p><p>Serve the dist folder over HTTP, then reload.</p></main>";
});
