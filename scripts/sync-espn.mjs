import { applyFantasyStats, fetchRaterPool } from "./rater-pool.mjs";
import { refreshSchedule } from "./refresh-schedule.mjs";
import { DatabaseSync } from "node:sqlite";
import { mkdir, readFile, rename, writeFile, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { dateShift, validDate, validateData } from "../dist/model.js";

const api = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const project = fileURLToPath(new URL("../", import.meta.url));
const columns = [
  "pts",
  "reb",
  "ast",
  "stl",
  "blk",
  "fg3m",
  "fgm",
  "fga",
  "ftm",
  "fta",
  "tov",
];
const teams = {
  GS: "GSW",
  NO: "NOP",
  NY: "NYK",
  SA: "SAS",
  UTAH: "UTA",
  WSH: "WAS",
};

async function getJson(path) {
  const response = await fetch(api + "/" + path, {
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok)
    throw Error("ESPN returned HTTP " + response.status + " for " + path);
  return response.json();
}

function count(text) {
  if (typeof text !== "string" || !/^\d+$/.test(text))
    throw Error("Missing or invalid box-score count");
  return Number(text);
}

export function parseBox(summary, event) {
  const competition = event.competitions[0];
  if (
    summary.header?.id !== event.id ||
    summary.boxscore?.players?.length !== 2
  ) {
    throw Error("Incomplete box score for " + event.id);
  }
  const expected = new Map(
    competition.competitors.map((c) => [c.team.id, count(c.score)]),
  );
  const output = [];
  for (const side of summary.boxscore.players) {
    const stats = side.statistics?.find((s) => s.names?.includes("PTS"));
    if (!stats || !side.team?.abbreviation || !expected.has(side.team.id))
      throw Error("Missing team in " + event.id);
    let teamPoints = 0,
      played = 0;
    for (const line of stats.athletes) {
      if (line.didNotPlay) continue;
      const fields = Object.fromEntries(
        stats.names.map((key, i) => [key, line.stats[i]]),
      );
      const shot = (key) => {
        const parts = (fields[key] || "").split("-").map(count);
        if (parts.length !== 2 || parts[0] > parts[1])
          throw Error("Invalid shooting line");
        return parts;
      };
      const [fgm, fga] = shot("FG"),
        [ftm, fta] = shot("FT"),
        [threes] = shot("3PT");
      const points = count(fields.PTS);
      if (threes > fgm || points !== 2 * fgm + threes + ftm)
        throw Error("Inconsistent shooting totals");
      const values = [
        points,
        ...["REB", "AST", "STL", "BLK"].map((k) => count(fields[k])),
        threes,
        fgm,
        fga,
        ftm,
        fta,
        count(fields.TO),
      ];
      if (!fields.MIN && values.every((n) => n === 0)) continue;
      const p = line.athlete;
      if (!p?.id || !p.displayName)
        throw Error("Missing player in " + event.id);
      output.push({
        id: p.id,
        name: p.displayName,
        team: teams[side.team.abbreviation] ?? side.team.abbreviation,
        pos: p.position?.abbreviation ?? "",
        gameId: event.id,
        values,
      });
      teamPoints += points;
      played++;
    }
    if (!played || teamPoints !== expected.get(side.team.id))
      throw Error("Incomplete scoring for " + event.id);
    expected.delete(side.team.id);
  }
  return output;
}

function transaction(db, work) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = work();
    db.exec("COMMIT");
    return value;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export async function syncSeason({
  year,
  until,
  snapshotPath,
  databasePath,
  fetchJson = getJson,
  getRaterPool = fetchRaterPool,
}) {
  const season = year - 1 + "–" + String(year).slice(-2);
  const firstDay = year - 1 + "-10-01";
  await mkdir(dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  try {
    db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS sync_cursor(season TEXT PRIMARY KEY, day TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS appearances(season TEXT NOT NULL, day TEXT NOT NULL,
        game_id TEXT, player_id TEXT NOT NULL, name TEXT NOT NULL, team TEXT NOT NULL, pos TEXT NOT NULL,
        ${columns.map((c) => c + " INTEGER NOT NULL").join(", ")}, PRIMARY KEY(season, day, player_id));`);
    const cursor = () =>
      db.prepare("SELECT day FROM sync_cursor WHERE season=?").get(season)?.day;
    const advance = db.prepare(
      "INSERT INTO sync_cursor VALUES (?,?) ON CONFLICT(season) DO UPDATE SET day=max(day,excluded.day)",
    );
    const insert = db.prepare(
      "INSERT INTO appearances VALUES (" +
        Array(7 + columns.length)
          .fill("?")
          .join(",") +
        ")",
    );
    const seedText = await readFile(snapshotPath, "utf8").catch((err) => {
      if (err.code !== "ENOENT") throw err;
      return null;
    });
    const seed = seedText ? validateData(JSON.parse(seedText)) : null;
    if (
      seed &&
      (seed.season > season || (seed.season === season && seed.asOf > until))
    ) {
      throw Error(
        "Selected period predates the website snapshot. Use a separate output file for a historical run.",
      );
    }
    if (!cursor() && seed?.season === season) {
      transaction(db, () => {
        if (cursor()) return;
        for (const player of seed.players)
          for (const [day, ...values] of player.games) {
            insert.run(
              season,
              day,
              null,
              player.id,
              player.name,
              player.team,
              player.pos,
              ...values,
            );
          }
        advance.run(season, seed.asOf);
      });
    }
    if (cursor() > until)
      throw Error("Requested end date predates the database cursor.");
    // Replay recent dates for stat corrections and catch up from the last committed day.
    const overlap = cursor() ? dateShift(cursor(), -1) : firstDay;
    const start = overlap < firstDay ? firstDay : overlap;
    for (let day = start; day <= until; day = dateShift(day, 1)) {
      const board = await fetchJson(
        "scoreboard?dates=" + day.replaceAll("-", "") + "&limit=100",
      );
      if (!Array.isArray(board.events))
        throw Error("Missing scoreboard for " + day);
      const appearances = [];
      for (const event of board.events) {
        if (event.season?.year !== year || event.season.type !== 2) continue;
        const type = event.competitions[0].type?.abbreviation;
        if (["CC", "ALLSTAR"].includes(type)) continue;
        if (
          ["STATUS_POSTPONED", "STATUS_CANCELED", "STATUS_CANCELLED"].includes(
            event.status?.type?.name,
          )
        )
          continue;
        if (
          !event.status?.type?.completed ||
          event.status.type.name !== "STATUS_FINAL"
        )
          throw Error("Awaiting final score for " + event.id + " on " + day);
        const box = await fetchJson(
          "summary?event=" + encodeURIComponent(event.id),
        );
        appearances.push(...parseBox(box, event));
      }
      transaction(db, () => {
        if (
          !appearances.length &&
          db
            .prepare(
              "SELECT 1 FROM appearances WHERE season=? AND day=? LIMIT 1",
            )
            .get(season, day)
        ) {
          throw Error("Empty feed conflicts with stored games on " + day);
        }
        db.prepare("DELETE FROM appearances WHERE season=? AND day=?").run(
          season,
          day,
        );
        for (const p of appearances)
          insert.run(
            season,
            day,
            p.gameId,
            p.id,
            p.name,
            p.team,
            p.pos,
            ...p.values,
          );
        advance.run(season, day);
      });
    }
    const raterPool = await getRaterPool(year);
    // Serialize exports with updates so overlapping runs cannot publish a stale view.
    db.exec("BEGIN IMMEDIATE");
    const temporary = snapshotPath + "." + randomUUID() + ".tmp";
    try {
      const players = new Map();
      const eventDates = new Map();
      let asOf;
      for (const row of db
        .prepare(
          "SELECT * FROM appearances WHERE season=? ORDER BY day, player_id",
        )
        .iterate(season)) {
        asOf = row.day;
        if (row.game_id) eventDates.set(row.game_id, row.day);
        const player = players.get(row.player_id) ?? {
          id: row.player_id,
          games: [],
        };
        Object.assign(player, { name: row.name, team: row.team, pos: row.pos });
        player.games.push([row.day, ...columns.map((k) => row[k])]);
        players.set(player.id, player);
      }
      if (!asOf) return { season, players: 0 };
      applyFantasyStats(players.values(), raterPool, eventDates);
      const snapshot = validateData({
        source:
          "ESPN box scores (season history may include SportsDataverse imports)",
        sourceUrl: api + "/scoreboard",
        raterPlayerIds: [...raterPool.keys()].sort(),
        season,
        asOf,
        players: [...players.values()].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
      });
      await mkdir(dirname(snapshotPath), { recursive: true });
      await writeFile(temporary, JSON.stringify(snapshot) + "\n", {
        flag: "wx",
      });
      await rename(temporary, snapshotPath);
      return { season, asOf, players: players.size };
    } finally {
      db.exec("COMMIT");
      await rm(temporary, { force: true });
    }
  } finally {
    db.close();
  }
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({
      options: {
        season: { type: "string" },
        through: { type: "string" },
        database: { type: "string" },
        output: { type: "string" },
      },
    });
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const yesterday = dateShift(today, -1);
    const until = values.through ?? yesterday;
    const year = Number(
      values.season ??
        Number(until.slice(0, 4)) + (Number(until.slice(5, 7)) >= 10 ? 1 : 0),
    );
    if (
      !validDate(until) ||
      until > yesterday ||
      !Number.isInteger(year) ||
      year < 2002 ||
      until < year - 1 + "-10-01" ||
      until > year + "-09-30"
    )
      throw Error(
        "Use a completed game date within the selected season (October–September).",
      );
    const result = await syncSeason({
      year,
      until,
      databasePath: resolve(
        values.database ?? resolve(project, "storage/courtview.sqlite"),
      ),
      snapshotPath: resolve(
        values.output ?? resolve(project, "dist/data/season.json"),
      ),
    });
    console.log("Box scores synced.", result);
    const schedulePath = resolve(
      dirname(values.output ?? resolve(project, "dist/data/season.json")),
      "schedule.json",
    );
    const fixtures = await refreshSchedule(year, schedulePath);
    console.log(
      "Schedule synced.",
      fixtures.games.length,
      "confirmed fixtures.",
    );
  } catch (error) {
    console.error("Sync failed:", error.message);
    process.exitCode = 1;
  }
}
