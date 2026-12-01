import { createHash, randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dateShift, validDate } from "../dist/model.js";
import { readCsv } from "./refresh-data.mjs";

const release =
  "https://api.github.com/repos/sportsdataverse/sportsdataverse-data/releases/tags/espn_nba_schedules";
const defaultPath = fileURLToPath(
  new URL("../dist/data/schedule.json", import.meta.url),
);
const nbaTeams = new Set(
  "ATL BKN BOS CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS".split(
    " ",
  ),
);
const teamAliases = {
  GS: "GSW",
  NO: "NOP",
  NY: "NYK",
  SA: "SAS",
  UTAH: "UTA",
  WSH: "WAS",
};
const excludedStatuses = new Set([
  "STATUS_CANCELED",
  "STATUS_CANCELLED",
  "STATUS_POSTPONED",
  "STATUS_SUSPENDED",
]);
const activeStates = new Set(["pre", "in", "post"]);

function monday(date) {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return dateShift(date, -((weekday + 6) % 7));
}

function buildSchedule(csv, year, asOf) {
  const games = [];
  const ids = new Set();
  const teamDates = new Set();
  const counts = new Map();
  const incompleteWeeks = new Set();
  const skippedGames = new Set();
  for (const row of readCsv(csv)) {
    if (
      row.season !== year ||
      !row.season_type ||
      !row.type_abbreviation ||
      !row.status_type_name
    ) {
      throw Error(
        "Missing or invalid season, competition type or fixture status",
      );
    }
    if (
      row.season_type !== "2" ||
      ["CC", "ALLSTAR"].includes(row.type_abbreviation)
    )
      continue;
    const date = row.game_date;
    if (
      !validDate(date) ||
      date < `${Number(year) - 1}-09-01` ||
      date > `${year}-09-30` ||
      !/^\d+$/.test(row.game_id)
    ) {
      throw Error(`Invalid NBA fixture date or ID: ${row.game_id}`);
    }
    if (excludedStatuses.has(row.status_type_name)) {
      skippedGames.add(row.game_id);
      continue;
    }
    if (!activeStates.has(row.status_type_state) || ids.has(row.game_id)) {
      throw Error(`Unexpected status or duplicate NBA fixture: ${row.game_id}`);
    }
    ids.add(row.game_id);
    const teams = [row.away_abbreviation, row.home_abbreviation].map(
      (code) => teamAliases[code] ?? code,
    );
    if (teams.some((team) => !nbaTeams.has(team) && team !== "TBD"))
      throw Error(`Unknown NBA team in ${row.game_id}`);
    if (teams.includes("TBD")) {
      incompleteWeeks.add(monday(date));
      continue;
    }
    for (const team of teams) {
      const teamDate = `${team}/${date}`;
      if (teamDates.has(teamDate))
        throw Error(`Conflicting fixtures for ${teamDate}`);
      teamDates.add(teamDate);
      counts.set(team, (counts.get(team) ?? 0) + 1);
    }
    games.push([date, ...teams]);
  }
  // In modern 82-game seasons, Cup opponents and postponed games can remain unassigned.
  // A partial calendar must never masquerade as a full schedule of off days.
  const scheduledPerTeam = [...counts.values()];
  if (
    counts.size !== nbaTeams.size ||
    scheduledPerTeam.some((n) => n < 78 || n > 82)
  ) {
    throw Error("Incomplete NBA season schedule");
  }
  if (
    scheduledPerTeam.some((n) => n < 82) &&
    !incompleteWeeks.size &&
    !skippedGames.size
  ) {
    throw Error("Season schedule has unaccounted-for missing fixtures");
  }
  games.sort(
    ([dateA, awayA], [dateB, awayB]) =>
      dateA.localeCompare(dateB) || awayA.localeCompare(awayB),
  );
  return {
    season: `${Number(year) - 1}–${year.slice(-2)}`,
    source: "ESPN NBA schedule via SportsDataverse",
    asOf,
    start: monday(games[0][0]),
    end: dateShift(monday(games.at(-1)[0]), 6),
    incompleteWeeks: [...incompleteWeeks].sort(),
    games,
  };
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok)
    throw Error(`Schedule download failed (${response.status}) from ${url}`);
  return response;
}

export async function refreshSchedule(year, outputPath = defaultPath) {
  year = String(year);
  if (!/^20\d{2}$/.test(year))
    throw Error("Provide the season ending year, e.g. 2027");
  const metadata = await (await download(release)).json();
  const asset = metadata.assets.find(
    (item) => item.name === `nba_schedule_${year}.csv`,
  );
  if (
    !asset ||
    !asset.size ||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest) ||
    !validDate(asset.updated_at?.slice(0, 10))
  ) {
    throw Error(
      `Verified release metadata is unavailable for the ${year} NBA schedule`,
    );
  }
  const bytes = Buffer.from(
    await (await download(asset.browser_download_url)).arrayBuffer(),
  );
  const digest = "sha256:" + createHash("sha256").update(bytes).digest("hex");
  if (bytes.length !== asset.size || digest !== asset.digest)
    throw Error("Incomplete or changed schedule download. Retry the refresh.");
  const schedule = buildSchedule(
    bytes.toString("utf8"),
    year,
    asset.updated_at.slice(0, 10),
  );
  await mkdir(dirname(outputPath), { recursive: true });
  const temporary = `${outputPath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(schedule)}\n`, { flag: "wx" });
    await rename(temporary, outputPath);
  } finally {
    await rm(temporary, { force: true });
  }
  return schedule;
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  try {
    const [year, outputPath, ...extra] = process.argv.slice(2);
    if (extra.length)
      throw Error(
        "Usage: node scripts/refresh-schedule.mjs <season-end-year> [output-file]",
      );
    const data = await refreshSchedule(year, outputPath);
    console.log(
      `${data.season}: ${data.games.length} confirmed fixtures, ${data.start} to ${data.end}.`,
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
