import { applyFantasyStats, fetchRaterPool } from "./rater-pool.mjs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fields = [
  "points",
  "rebounds",
  "assists",
  "steals",
  "blocks",
  "three_point_field_goals_made",
  "field_goals_made",
  "field_goals_attempted",
  "free_throws_made",
  "free_throws_attempted",
  "turnovers",
];
const teamNames = {
  GS: "GSW",
  NO: "NOP",
  NY: "NYK",
  SA: "SAS",
  UTAH: "UTA",
  WSH: "WAS",
};
const releases =
  "https://github.com/sportsdataverse/sportsdataverse-data/releases/download";

// ESPN CSVs include quoted text, escaped quotes and embedded line breaks.
export function* readCsv(csv) {
  let headers;
  let row = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i <= csv.length; i++) {
    const char = csv[i];
    if (char === '"') {
      if (quoted && csv[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && char === ",") {
      row.push(value);
      value = "";
    } else if (
      char === undefined ||
      (!quoted && (char === "\n" || char === "\r"))
    ) {
      if (quoted) throw new Error("Unclosed quote in CSV");
      if (char === "\r" && csv[i + 1] === "\n") i++;
      if (row.length || value) {
        row.push(value);
        if (!headers) headers = row;
        else {
          if (headers.length !== row.length)
            throw new Error("Invalid CSV row length");
          yield Object.fromEntries(headers.map((key, j) => [key, row[j]]));
        }
      }
      row = [];
      value = "";
    } else {
      value += char;
    }
  }
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok)
    throw new Error(`Could not download ${url} (HTTP ${response.status})`);
  return response.text();
}

async function refresh() {
  const [year, ...extra] = process.argv.slice(2);
  if (!/^20\d{2}$/.test(year) || extra.length)
    throw new Error("Usage: node scripts/refresh-data.mjs <season-end-year>");
  const sourceUrl = `${releases}/espn_nba_player_boxscores/player_box_${year}.csv`;
  const scheduleUrl = `${releases}/espn_nba_schedules/nba_schedule_${year}.csv`;
  const [scheduleCsv, boxCsv] = await Promise.all([
    download(scheduleUrl),
    download(sourceUrl),
  ]);
  const games = new Map();
  for (const row of readCsv(scheduleCsv)) {
    if (
      row.season === year &&
      row.season_type === "2" &&
      row.status_type_name === "STATUS_FINAL" &&
      row.type_abbreviation !== "CC" &&
      row.type_abbreviation !== "ALLSTAR"
    ) {
      games.set(row.game_id, { date: row.game_date, sides: new Set() });
    }
  }
  if (!games.size)
    throw new Error("No completed regular-season games in schedule");

  const roster = new Map();
  const seen = new Set();
  for (const row of readCsv(boxCsv)) {
    const game = games.get(row.game_id);
    if (!game || !row.athlete_id || row.did_not_play !== "false") continue;
    const line = fields.map((key) =>
      /^\d+$/.test(row[key]) ? Number(row[key]) : NaN,
    );
    if (!row.minutes && line.every((n) => n === 0)) continue;
    const key = `${row.game_id}/${row.athlete_id}`;
    if (
      seen.has(key) ||
      row.season !== year ||
      game.date !== row.game_date ||
      !/^\d{4}-\d{2}-\d{2}$/.test(game.date) ||
      !row.athlete_display_name ||
      !row.team_abbreviation ||
      !line.every(Number.isSafeInteger)
    ) {
      throw new Error(`Invalid player game record ${key}`);
    }
    const [points, , , , , threes, fgm, fga, ftm, fta] = line;
    if (
      threes > fgm ||
      fgm > fga ||
      ftm > fta ||
      points !== 2 * fgm + threes + ftm
    ) {
      throw new Error(`Inconsistent shooting totals for ${key}`);
    }
    seen.add(key);
    game.sides.add(row.team_abbreviation);
    const id = row.athlete_id;
    const player = roster.get(id) ?? { id, games: [] };
    if (!player.latest || row.game_date >= player.latest) {
      player.name = row.athlete_display_name;
      player.team = teamNames[row.team_abbreviation] ?? row.team_abbreviation;
      player.pos = row.athlete_position_abbreviation || "";
      player.latest = row.game_date;
    }
    player.games.push([row.game_date, ...line]);
    roster.set(id, player);
  }
  for (const [id, game] of games) {
    if (game.sides.size !== 2)
      throw new Error(
        `Incomplete box scores for game ${id}. Retry after both releases update.`,
      );
  }
  const players = [...roster.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const player of players) {
    delete player.latest;
    player.games.sort((a, b) => a[0].localeCompare(b[0]));
  }
  const asOf = [...games.values()]
    .map((game) => game.date)
    .sort()
    .at(-1);
  const season = `${Number(year) - 1}–${year.slice(2)}`;
  const raterPool = await fetchRaterPool(year);
  applyFantasyStats(players, raterPool, new Map([...games].map(([id, game]) => [id, game.date])));
  const data = {
    source: "ESPN box scores via sportsdataverse/hoopR",
    sourceUrl,
    raterPlayerIds: [...raterPool.keys()].sort(),
    season,
    asOf,
    players,
  };
  const directory = new URL("../dist/data/", import.meta.url);
  const target = new URL("season.json", directory);
  await mkdir(directory, { recursive: true });
  const previous = await readFile(target, "utf8").catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (previous) {
    const snapshot = JSON.parse(previous);
    if (snapshot.season === season && snapshot.asOf > asOf)
      throw new Error("Fetched snapshot predates the existing data");
  }
  const temporary = new URL(`.season-${randomUUID()}.json`, directory);
  try {
    await writeFile(temporary, `${JSON.stringify(data)}\n`, { flag: "wx" });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log(
    `${season} through ${asOf}: ${games.size} games, ${players.length} players, ${seen.size} appearances.`,
  );
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  refresh().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
