import { boxScoreKeys } from "./simulation-samples.js";
export { boxScoreKeys } from "./simulation-samples.js";
export { teamStandings } from "./power-rankings.js";
import { dateShift, validDate } from "./model.js";

const exampleNames = [
  "Fast Break",
  "Glass Cleaners",
  "Sixth Men",
  "Baseline Crew",
  "Corner Threes",
  "High Flyers",
  "Pick & Roll",
  "Paint Patrol",
  "Full Court",
  "Box Outs",
];

export function validateTeams(teams) {
  if (!teams || Array.isArray(teams) || !Object.hasOwn(teams, "mine"))
    throw Error("Include your team using the ID mine.");
  const names = new Set(),
    result = Object.create(null);
  for (const [id, name] of Object.entries(teams)) {
    if (
      (id !== "mine" && !/^team-[a-zA-Z0-9_-]+$/.test(id)) ||
      typeof name !== "string" ||
      !name.trim() ||
      name.trim().length > 50
    )
      throw Error(
        "Use a team ID starting with team- and a name of 1–50 characters.",
      );
    const nameKey = name.trim().toLowerCase();
    if (
      names.has(nameKey) ||
      ["free agent", "other team", "unassigned opponent"].includes(nameKey)
    )
      throw Error("Give each team a distinct name.");
    names.add(nameKey);
    result[id] = name.trim();
  }
  return result;
}

export function leagueState(saved, playerIds, buildExample) {
  let teams = { mine: "My roster" };
  if (saved.teams) teams = validateTeams(saved.teams);
  const owners = Object.create(null);
  const hasSaved = saved.ownership && typeof saved.ownership === "object";
  let sample;
  if (hasSaved) {
    for (const [id, status] of Object.entries(saved.ownership)) {
      if (
        playerIds.has(id) &&
        (Object.hasOwn(teams, status) || status === "other")
      )
        owners[id] = status;
    }
  } else {
    sample = buildExample();
    Object.assign(owners, sample);
  }
  // Upgrade only a pristine example league. Actual legacy assignments have no opponent identity.
  if (!saved.teams && saved.example !== false) {
    sample ??= buildExample();
    const pristine =
      Object.keys(sample).length === Object.keys(owners).length &&
      Object.entries(sample).every(([id, s]) => owners[id] === s);
    if (pristine) {
      const opponents = Object.keys(owners).filter(
        (id) => owners[id] === "other",
      );
      const count = Math.min(opponents.length, exampleNames.length);
      for (let i = 0; i < count; i++)
        teams["team-" + (i + 1)] = exampleNames[i];
      opponents.forEach((id, i) => {
        owners[id] = "team-" + ((i % count) + 1);
      });
    }
  }
  return { teams, ownership: owners };
}

export function readRoster(value, currentTeams, players) {
  const legacy = Array.isArray(value);
  const teams = validateTeams(legacy ? currentTeams : value?.teams);
  const entries = legacy ? value : value.players;
  if (!Array.isArray(entries))
    throw Error("Include a players list with id and status fields.");
  const ownership = Object.create(null),
    seen = new Set();
  for (const entry of entries) {
    if (
      !players.has(entry?.id) ||
      seen.has(entry.id) ||
      !(
        entry.status === "free" ||
        entry.status === "other" ||
        Object.hasOwn(teams, entry.status)
      )
    )
      throw Error("Unknown player or team, or repeated player ID.");
    seen.add(entry.id);
    if (entry.status !== "free") ownership[entry.id] = entry.status;
  }
  return { teams, ownership };
}

function totals() {
  return Object.fromEntries(boxScoreKeys.map((k) => [k, 0]));
}
function stats(t, hasData) {
  return {
    ...Object.fromEntries(boxScoreKeys.map((k) => [k, hasData ? t[k] : null])),
    fg: hasData && t.fga ? t.fgm / t.fga : null,
    ft: hasData && t.fta ? t.ftm / t.fta : null,
  };
}
function addRate(t, row, games) {
  for (const key of boxScoreKeys)
    t[key] +=
      games *
      (Object.hasOwn(row.attempts, key)
        ? row.attempts[key] / (row.halfLife ? 1 : row.gp)
        : row.stats[key]);
}

export function fantasyRosters(teams, owners, players) {
  const rosters = Object.fromEntries(
    Object.entries(teams).map(([id, name]) => [id, { id, name, players: [] }]),
  );
  for (const p of players)
    if (Object.hasOwn(rosters, owners[p.id]))
      rosters[owners[p.id]].players.push(p);
  return Object.values(rosters);
}

export function monday(day) {
  return dateShift(day, -((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7));
}

export function defaultMatchWeek(state, now = new Date()) {
  const day = state.latest
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(now)
    : state.end;
  return monday(day);
}

export function usableSchedule(schedule, season) {
  return (
    schedule?.season === season &&
    validDate(schedule.start) &&
    validDate(schedule.end) &&
    Array.isArray(schedule.games) &&
    schedule.games.length > 0
  );
}

export function projectTeam(
  team,
  byId,
  schedule,
  start,
  cutoff,
  excluded = [],
) {
  const finish = dateShift(start, 6),
    gamesLeft = new Map(),
    known = new Set();
  for (const [day, away, home] of schedule.games) {
    for (const club of [away, home]) {
      known.add(club);
      if (day >= start && day <= finish && day > cutoff)
        gamesLeft.set(club, (gamesLeft.get(club) ?? 0) + 1);
    }
  }
  const actual = totals(),
    forecast = totals(),
    details = [];
  let played = 0,
    remaining = 0;
  const missing = [],
    unrated = [];
  for (const p of team.players) {
    let gp = 0;
    for (const g of p.games) {
      if (g[0] < start || g[0] > finish || g[0] > cutoff) continue;
      gp++;
      boxScoreKeys.forEach((k, i) => {
        actual[k] += g[i + 1];
      });
    }
    played += gp;
    const teamCode =
      nbaClub(p.team);
    const unknownTeam = finish > cutoff && !known.has(teamCode);
    const left = gamesLeft.get(teamCode) ?? 0,
      rate = byId.get(p.id);
    const excludedPlayer = excluded.includes(p.id);
    let issue = "";
    if (!excludedPlayer) {
      if (unknownTeam) issue = "Unknown NBA team";
      else if (left && !rate) issue = "No season games";
      if (issue === "No season games") unrated.push(p.name);
      else if (issue) missing.push(p.name + " (" + issue.toLowerCase() + ")");
      else if (left) {
        addRate(forecast, rate, left);
        remaining += left;
      }
    }
    details.push({
      player: p,
      games: rate?.games ?? [],
      halfLife: rate?.halfLife,
      played: gp,
      left: unknownTeam ? null : left,
      excluded: excludedPlayer,
      issue,
    });
  }
  const combined = Object.fromEntries(
    boxScoreKeys.map((k) => [k, actual[k] + forecast[k]]),
  );
  return {
    ...team,
    played,
    remaining,
    missing,
    unrated,
    details,
    actual: stats(actual, team.players.length > 0),
    stats: stats(
      combined,
      team.players.length > 0 &&
        !missing.length &&
        (played > 0 || remaining > 0 || unrated.length === 0),
    ),
  };
}

// Assign higher-ranked players first, moving an incumbent to another eligible
// slot when that also allows the next player to start.
export function assignSlots(candidates, counts, includeBench = false) {
  const slots = Object.entries(counts)
    .filter(([s]) => Number(s) < (includeBench ? 13 : 12))
    .flatMap(([slot, count]) => Array(count).fill(Number(slot)));
  const used = new Map();
  function seat(player, seen) {
    for (const [i, slot] of slots.entries()) {
      if (seen.has(i) || !player.eligible.includes(slot)) continue;
      seen.add(i);
      if (!used.has(i) || seat(used.get(i), seen)) {
        used.set(i, player);
        return true;
      }
    }
    return false;
  }
  for (const player of candidates) seat(player, new Set());
  return [...used.values()];
}


const clubs = {
        GS: "GSW",
        NO: "NOP",
        NY: "NYK",
        SA: "SAS",
        UTAH: "UTA",
        WSH: "WAS",
        BRK: "BKN",
        PHO: "PHX",
      };
export const nbaClub = code => clubs[code] ?? code;
