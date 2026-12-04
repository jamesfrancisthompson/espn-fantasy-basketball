import {
  freeAgentModel,
  weightedPlayerRows,
  playerRatings,
  halfLifeDays,
  protectRosteredPercent,
} from "../dist/free-agent-ratings.js";
import { assignSlots, statId } from "./league-forecasts.mjs";
import { keys, rankWindowRows } from "../dist/model.js";
import {
  freeAgentCandidates,
  moveEvaluationModel,
  freeAgentsPerDrop,
  tradeMoves,
} from "../dist/moves.js";

export async function fetchLeague(year, id, env, request = fetch) {
  const url = new URL(
    `https://lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/${year}/segments/0/leagues/${id}`,
  );
  const headers = {};
  if (env.ESPN_S2 || env.ESPN_SWID) {
    if (!env.ESPN_S2 || !env.ESPN_SWID)
      throw Error("Configure both ESPN cookies for a private league.");
    headers.Cookie = `espn_s2=${env.ESPN_S2}; SWID=${env.ESPN_SWID}`;
  }
  async function get(views, filter, period) {
    const target = new URL(url);
    if (period != null) target.searchParams.set("scoringPeriodId", period);
    for (const view of views) target.searchParams.append("view", view);
    const response = await request(target, {
      headers: filter
        ? {
            ...headers,
            "x-fantasy-filter": JSON.stringify({ players: filter }),
          }
        : headers,
      redirect: "error",
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok)
      throw Error(
        `ESPN league request failed (HTTP ${response.status}). Check access and league settings.`,
      );
    return response.json();
  }
  const league = await get([
    "mSettings",
    "mTeam",
    "mRoster",
    "mMatchupScore",
    "mBoxscore",
  ]);
  if (
    league.id !== id ||
    league.seasonId !== year ||
    !league.teams?.length ||
    !Array.isArray(league.schedule)
  )
    throw Error("ESPN returned an incomplete or different league.");
  const period =
    league.status.transactionScoringPeriod ?? league.scoringPeriodId;
  const transactionLeague =
    period === league.scoringPeriodId
      ? league
      : await get(["mRoster", "mSettings", "mTeam"], null, period);
  if (
    transactionLeague.scoringPeriodId !== period ||
    transactionLeague.id !== id ||
    transactionLeague.seasonId !== year ||
    !transactionLeague.teams?.length ||
    !transactionLeague.settings
  )
    throw Error(
      "ESPN transaction roster is incomplete or from another period.",
    );
  const teamIds = new Set(league.teams.map(team => team.id));
  const expectedTeams = league.settings?.size ?? transactionLeague.settings.size;
  if (
    !Number.isSafeInteger(expectedTeams) ||
    league.teams.length !== expectedTeams ||
    teamIds.size !== expectedTeams ||
    transactionLeague.teams.length !== expectedTeams ||
    transactionLeague.teams.some(team => !teamIds.has(team.id))
  )
    throw Error("ESPN returned a partial or inconsistent team list.");
  const pool = new Map();
  const limit = 500;
  for (let offset = 0; ; offset += limit) {
    const page = await get(
      ["kona_player_info"],
      {
        limit,
        offset,
        sortPercOwned: { sortPriority: 1, sortAsc: false },
      },
      period,
    );
    if (
      (page.scoringPeriodId != null && page.scoringPeriodId !== period) ||
      !Array.isArray(page.players) ||
      (!offset && !page.players.length)
    )
      throw Error("ESPN availability is missing.");
    for (const entry of page.players) {
      const key = String(entry.id);
      if (!entry.id || pool.has(key))
        throw Error("ESPN player pages overlap. Retry the sync.");
      pool.set(key, entry);
    }
    if (page.players.length < limit) break;
  }
  return { league, transactionLeague, pool };
}

export function indexLeague(league, teamId, pool) {
  if (league.settings.size && league.settings.size !== league.teams.length)
    throw Error("ESPN returned a partial team list.");
  const teams = new Map(),
    owners = new Map(),
    entries = new Map();
  for (const team of league.teams) {
    if (
      !Number.isSafeInteger(team.id) || team.id < 1 ||
      teams.has(team.id) || !Array.isArray(team.roster?.entries)
    )
      throw Error("Incomplete ESPN roster.");
    teams.set(team.id, team);
    for (const row of team.roster.entries) {
      const poolEntry = row.playerPoolEntry;
      if (
        !Number.isSafeInteger(row.playerId) || row.playerId < 1 ||
        !poolEntry?.player ||
        (poolEntry.id != null && poolEntry.id !== row.playerId) ||
        (poolEntry.player.id != null && poolEntry.player.id !== row.playerId)
      )
        throw Error("Missing or conflicting ESPN roster player ID.");
      const id = String(row.playerId);
      if (
        owners.has(id) ||
        (pool.has(id) && pool.get(id).onTeamId !== team.id)
      )
        throw Error("Roster and availability disagree. Retry the sync.");
      owners.set(id, team.id);
      entries.set(id, row);
    }
  }
  if (!teams.has(teamId))
    throw Error("ESPN_TEAM_ID was not found in the configured league.");
  for (const [id, entry] of pool)
    if (entry.onTeamId > 0 && owners.get(id) !== entry.onTeamId)
      throw Error("Incomplete ownership snapshot.");
  return { teams, owners, entries };
}

function belowLimit(used, limit) {
  return limit == null || limit < 0 || used < limit;
}

export function buildProposals(
  league,
  pool,
  index,
  season,
  teamId,
  at,
  periodDays,
  period = league.status.currentMatchupPeriod,
  projections = weightedPlayerRows(season.players, season.asOf),
) {
  const { teams, owners, entries } = index;
  const mine = teams.get(teamId),
    settings = league.settings;
  const eligibility = new Set(season.raterPlayerIds);
  const teamKey = (id) => (id === teamId ? "mine" : "team-" + id);
  const names = Object.fromEntries(
    [...teams].map(([id, t]) => [teamKey(id), teamName(t)]),
  );
  const owner = (id) =>
    owners.has(id)
      ? teamKey(owners.get(id))
      : pool.get(id)?.status === "FREEAGENT"
        ? "free"
        : "unavailable";
  const acquisitions = settings.acquisitionSettings,
    trades = settings.tradeSettings,
    roster = settings.rosterSettings;
  const count = mine.transactionCounter ?? {};
  const limit = acquisitions.matchupAcquisitionLimit;
  const periodCap =
    limit > 0 && acquisitions.matchupLimitPerScoringPeriod
      ? Math.round(limit * periodDays)
      : limit;
  function locked(id, field) {
    return entries.get(id)?.playerPoolEntry[field] || pool.get(id)?.[field];
  }
  function eligibleSlots(id) {
    const rosterSlots = entries.get(id)?.playerPoolEntry.player.eligibleSlots;
    const poolSlots = pool.get(id)?.player?.eligibleSlots;
    if (rosterSlots && poolSlots) return rosterSlots.filter(slot => poolSlots.includes(slot));
    return rosterSlots ?? poolSlots ?? [];
  }
  function fits(team, outgoing, incoming) {
    const inPlayer =
      pool.get(incoming)?.player ??
      entries.get(incoming)?.playerPoolEntry.player;
    const row = entries.get(outgoing);
    if (
      !inPlayer ||
      !row ||
      row.lineupSlotId === 13 ||
      row.pendingTransactionIds?.length
    )
      return false;
    const cap = roster.positionLimits?.[inPlayer.defaultPositionId];
    const remaining = team.roster.entries.filter(
      (r) => r.lineupSlotId !== 13 && String(r.playerId) !== outgoing,
    );
    if (
      cap >= 0 &&
      cap != null &&
      remaining.filter(
        (r) =>
          r.playerPoolEntry.player.defaultPositionId ===
          inPlayer.defaultPositionId,
      ).length >= cap
    )
      return false;
    const slots = eligibleSlots(incoming);
    if (!slots.length) return false;
    if (slots.includes(row.lineupSlotId)) return true;
    const candidates = [
      ...remaining.map(r => {
        const id = String(r.playerId);
        return { eligible: locked(id, "lineupLocked") ? [r.lineupSlotId] : eligibleSlots(id) };
      }),
      { eligible: slots },
    ];
    return (
      assignSlots(candidates, roster.lineupSlotCounts, true).length ===
      candidates.length
    );
  }
  const canAdd =
    !mine.isTransactionLocked &&
    acquisitions.acquisitionType !== "WAIVERS_CONTINUOUS" &&
    belowLimit(count.acquisitions ?? 0, acquisitions.acquisitionLimit) &&
    belowLimit(count.matchupAcquisitionTotals?.[period] ?? 0, periodCap);
  const canTrade = (team) =>
    !team.isTransactionLocked &&
    belowLimit(team.transactionCounter?.trades ?? 0, trades.max);
  const tradingOpen =
    canTrade(mine) && (!trades.deadlineDate || at < trades.deadlineDate);
  const eligiblePairs = {};
  for (const entry of mine.roster.entries) {
    const outgoing = String(entry.playerId),
      player = entry.playerPoolEntry;
    const droppable =
      !locked(outgoing, "rosterLocked") &&
      (!roster.isUsingUndroppableList ||
        (player.player.droppable !== false && pool.get(outgoing)?.player?.droppable !== false));
    const eligible = [];
    for (const incoming of eligibility) {
      const status = owner(incoming);
      if (status === "free") {
        if (
          canAdd &&
          droppable &&
          !pool.get(incoming).rosterLocked &&
          fits(mine, outgoing, incoming)
        )
          eligible.push(incoming);
      } else if (tradingOpen && status.startsWith("team-")) {
        const other = teams.get(owners.get(incoming));
        if (
          canTrade(other) &&
          !locked(outgoing, "tradeLocked") &&
          !locked(incoming, "tradeLocked") &&
          fits(mine, outgoing, incoming) &&
          fits(other, incoming, outgoing)
        )
          eligible.push(incoming);
      }
    }
    eligiblePairs[outgoing] = eligible;
  }
  const canSwap = (out, inc) =>
    eligiblePairs[out.player.id]?.includes(inc.player.id);
  const marketProtectedIds = mine.roster.entries
    .filter((entry) => {
      const info = pool.get(String(entry.playerId))?.player;
      const owned =
        info?.ownership?.percentOwned ??
        entry.playerPoolEntry.player.ownership?.percentOwned;
      return Number.isFinite(owned) && owned >= protectRosteredPercent;
    })
    .map((entry) => String(entry.playerId));
  const { ranked: ratings } = playerRatings(
    projections,
    keys,
    eligibility,
    teams.size,
    marketProtectedIds,
  );
  const adds = freeAgentCandidates(ratings, owner, keys, canSwap);
  const values = new Map(ratings.map(row => [row.player.id, row.score / keys.length]));
  const scoringItems = settings.scoringSettings.scoringItems;
  const leagueKeys = keys.filter(key => scoringItems.some(item => item.statId === statId[key]));
  const partnerModel = leagueKeys.length && leagueKeys.length < keys.length ? {
    categories: leagueKeys,
    rows: new Map(rankWindowRows(ratings, leagueKeys).map(row => [row.player.id, row])),
  } : undefined;
  const offers = tradeMoves(ratings, owner, names, keys, values, canSwap, partnerModel);
  const pair = (m) => ({
    outgoing: m.outgoing.player.name,
    outgoingId: m.outgoing.player.id,
    incoming: m.incoming.player.name,
    incomingId: m.incoming.player.id,
    gain: m.home.gain,
    homeCategory: m.home.category,
    shifts: m.home.shifts,
  });
  return {
    halfLifeDays,
    moveEvaluationModel,
    leagueCategories: leagueKeys,
    freeAgentModel,
    marketProtectedIds,
    freeAgentsPerDrop,
    eligiblePairs,
    freeAgents: adds.map(pair),
    trades: offers.map((m) => ({
      ...pair(m),
      partnerId: m.opponent,
      opponent: names[m.opponent],
      opponentGain: m.away.gain,
      opponentCategory: m.away.category,
      gap: m.gap,
    })),
  };
}

export const teamName = (t) =>
  t.name ||
  [t.location, t.nickname].filter(Boolean).join(" ") ||
  "Team " + t.id;
