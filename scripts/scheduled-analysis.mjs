import {
  mkdirSync,
  mkdtempSync,
  symlinkSync,
  readlinkSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  keys,

  rankWindowRows,
  validateData,
} from "../dist/model.js";
import {
  fantasyRosters,
  teamStandings,
  usableSchedule,
} from "../dist/league.js";
import {
  fetchLeague,
  indexLeague,
  buildProposals,
  teamName,
} from "./league-sync.mjs";
import { weightedPlayerRows, minimumGames } from "../dist/free-agent-ratings.js";
import { halfLifeOptions, halfLifeDays } from "../dist/recency.js";
import { powerRankingModel } from "../dist/power-rankings.js";
import { evaluateMoves } from "../dist/trade-simulation.js";
import {
  buildForecasts,
  transactionDates,
  tradeContext,
  comparisonSchedule,
} from "./league-forecasts.mjs";
import { comparePowerForecasts } from "./power-ranking-evaluation.mjs";
import { initArchive, recordRun, backtest } from "./league-backtest.mjs";

function numeric(value, name) {
  if (
    !/^\d+$/.test(value) ||
    !Number.isSafeInteger(Number(value)) ||
    Number(value) < 1
  )
    throw Error("Set a positive numeric " + name + ".");
  return Number(value);
}

export async function analyze({
  env = process.env,
  dataDir = "published",
  privateDir = "private",
  now = new Date(),
  request = fetch,
} = {}) {
  if (!env.ESPN_LEAGUE_ID && !env.ESPN_TEAM_ID) {
    console.log(
      "League analysis is waiting for ESPN_LEAGUE_ID and ESPN_TEAM_ID in league.env.",
    );
    return;
  }
  const leagueId = numeric(env.ESPN_LEAGUE_ID, "ESPN_LEAGUE_ID"),
    teamId = numeric(env.ESPN_TEAM_ID, "ESPN_TEAM_ID");
  const read = (name) =>
    JSON.parse(readFileSync(join(dataDir, name + ".json"), "utf8"));
  const season = validateData(read("season")),
    schedule = read("schedule");
  const year = Number(season.season.slice(0, 4)) + 1;
  if (
    !usableSchedule(schedule, season.season) ||
    !season.raterPlayerIds?.length ||
    (env.ESPN_YEAR && Number(env.ESPN_YEAR) !== year)
  )
    throw Error(
      "League analysis needs matching season, schedule and ESPN player pool.",
    );
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  if (season.asOf >= today)
    throw Error("Forecasts require game logs through a completed day.");
  const { league, transactionLeague, pool } = await fetchLeague(
    year,
    leagueId,
    env,
    request,
  );
  const index = indexLeague(transactionLeague, teamId, pool);
  for (const player of season.players) {
    const status = pool.get(player.id)?.player?.injuryStatus ??
      index.entries.get(player.id)?.playerPoolEntry.player.injuryStatus;
    if (status) player.injuryStatus = status;
  }
  const names = Object.fromEntries(
    [...index.teams].map(([id, t]) => [id, teamName(t)]),
  );
  const { start, dates, period } = transactionDates(transactionLeague, schedule);
  const periodDays = dates
    ? Math.round((Date.parse(dates.end) - Date.parse(dates.start)) / 86400000) +
      1
    : 0;
  const projections = weightedPlayerRows(season.players, season.asOf, halfLifeDays, schedule);
  const proposals = buildProposals(
    transactionLeague,
    pool,
    index,
    season,
    teamId,
    now.getTime(),
    periodDays,
    period,
    projections,
  );
  const { forecasts, notices } = buildForecasts(
    league,
    season,
    schedule,
    today,
  );
  const forecast = forecasts.find(f => f.home === teamId || f.away === teamId);
  const predictionsByHalfLife = {};
  const startsByHalfLife = {};
  if (forecast) {
    startsByHalfLife[halfLifeDays] = forecast.starts;
    for (const life of halfLifeOptions) {
      if (life === halfLifeDays) continue;
      const variant = buildForecasts(league, season, schedule, today, life, teamId)
        .forecasts.find(f => f.id === forecast.id);
      if (variant) {
        predictionsByHalfLife[life] = variant.prediction;
        startsByHalfLife[life] = variant.starts;
      }
    }
  }
  const ownership = Object.fromEntries(index.owners);
  const rosters = fantasyRosters(names, ownership, season.players);
  const rows = new Map(
    projections.map((r) => [
      r.player.id,
      r,
    ]),
  );
  const teamKey = (id) => (id === teamId ? "mine" : "team-" + id);
  const assigned = Object.fromEntries(
    season.players.map((p) => [
      p.id,
      index.owners.has(p.id)
        ? teamKey(index.owners.get(p.id))
        : pool.get(p.id)?.status === "FREEAGENT"
          ? "free"
          : "other",
    ]),
  );
  const privatePlayers = [...season.players];
  for (const [id, entry] of index.entries) {
    if (Object.hasOwn(assigned, id)) continue;
    const name = entry.playerPoolEntry.player.fullName?.trim() || "ESPN player " + id;
    privatePlayers.push({ id, name, team: "", pos: "", games: [] });
    assigned[id] = teamKey(index.owners.get(id));
  }
  const appTeams = Object.fromEntries(
    [...index.teams.keys()].map((id) => [
      teamKey(id),
      names[id].slice(0, 40) + " (" + id + ")",
    ]),
  );
  const context = tradeContext(transactionLeague, schedule, today, pool);
  for (const r of rankWindowRows(
    [...rows.values()].filter(row => row.gp >= minimumGames),
    keys,
    new Set(season.raterPlayerIds),
  ))
    rows.set(r.player.id, r);
  proposals.powerRankingModel = powerRankingModel;
  const moveRosters = fantasyRosters(appTeams, assigned, season.players);
  proposals.freeAgents = evaluateMoves(proposals.freeAgents, moveRosters, rows, keys, context, "agents");
  proposals.trades = evaluateMoves(proposals.trades, moveRosters, rows, keys, context, "trades");
  const standings = teamStandings(rosters, rows, keys).sort(
    (a, b) => (a.powerRank ?? Infinity) - (b.powerRank ?? Infinity),
  );
  mkdirSync(privateDir, { recursive: true, mode: 0o700 });
  const directory = join(privateDir, year + "-" + leagueId + "-" + teamId);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(directory, "history.sqlite"));
  const seasonPath = join(directory, "current", "season.json");
  const publish = join(directory, "current"),
    temporaryLink = publish + "." + randomUUID();
  try {
    initArchive(db);
    db.exec("BEGIN IMMEDIATE");
    const at = now.toISOString();
    const latest = db
      .prepare("SELECT max(at) AS at FROM observations")
      .get().at;
    if (latest && latest > at)
      throw Error("A newer private snapshot was already saved.");
    const snapshot = {
      asOf: season.asOf,
      names,
      ownership,
      availability: Object.fromEntries(
        [...pool].map(([id, e]) => [id, e.status]),
      ),
      proposals,
    };
    const waiverPlayerIds = Object.keys(assigned).filter(
      id => assigned[id] === "other" && snapshot.availability[id] === "WAIVERS",
    );
    recordRun(db, at, snapshot, forecasts, league.schedule, today);
    const evaluation = backtest(db);
    const powerRankingTest = comparePowerForecasts(
      db, league, transactionLeague, rows, season, schedule, today, at,
    );
    const report = {
      powerRankingTest,
      at,
      team: names[teamId],
      teamId,
      names,
      asOf: season.asOf,
      proposals,
      tradeContext: context,
      comparisonSchedule: comparisonSchedule(league, schedule, today, teamId, start, forecast, startsByHalfLife),
      notices,
      evaluation,
      standings: standings.map(({ powerRank, name, ranks, scores }) => ({
        powerRank,
        scores,
        name,
        ranks,
      })),
      forecast: forecast && {
        halfLifeDays,
        predictionsByHalfLife,
        home: forecast.home,
        away: forecast.away,
        dates: forecast.dates,
        prediction: forecast.prediction,
        input: {
          a: { excluded: forecast.input.a.excluded },
          b: { excluded: forecast.input.b.excluded },
        },
      },
    };
    const generation = mkdtempSync(join(directory, "run-"));
    const write = (file, body) =>
      writeFileSync(join(generation, file), body, { mode: 0o600, flag: "wx" });
    let previous;
    try {
      previous = readlinkSync(publish);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    write(
      "season.json",
      JSON.stringify({
        ...season,
        players: privatePlayers,
        scheduledLeague: { teams: appTeams, ownership: assigned, waiverPlayerIds, report },
      }),
    );
    write("schedule.json", JSON.stringify(schedule));
    symlinkSync(generation.slice(directory.length + 1), temporaryLink);
    db.exec("COMMIT");
    // Retake the writer lock before swapping so a newer committed run always wins.
    db.exec("BEGIN IMMEDIATE");
    if (db.prepare("SELECT max(at) AS at FROM observations").get().at === at) {
      renameSync(temporaryLink, publish);
      if (previous && /^run-[a-zA-Z0-9]+$/.test(previous))
        rmSync(join(directory, previous), { recursive: true, force: true });
    }
    db.exec("COMMIT");
    console.log(
      `League synced. ${proposals.freeAgents.length} add/drops, ${proposals.trades.length} trades, ${forecasts.length} forecasts; ${evaluation.metrics.matchup?.n ?? 0} graded. ${seasonPath}`,
    );
    return { seasonPath, proposals, evaluation, forecasts };
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
    db.close();
    rmSync(temporaryLink, { force: true });
  }
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  analyze().catch((error) => {
    console.error("Private analysis failed:", error.message);
    process.exitCode = 1;
  });
}
