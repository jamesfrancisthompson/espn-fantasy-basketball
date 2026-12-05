import { validDate, validateData } from "./model.js";
import { usableSchedule } from "./league.js";

function rosterSyncTime(report) {
  const at = report?.at;
  const hasTimeZone = typeof at === "string" && /T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(at);
  return hasTimeZone && validDate(at.slice(0, 10)) ? Date.parse(at) : NaN;
}

export function rosterFreshness(report, now = Date.now()) {
  if (!report) return { label: "Example league" };
  const syncedAt = rosterSyncTime(report);
  if (!Number.isFinite(syncedAt)) return { label: "Roster freshness unknown" };
  if (syncedAt > now) return { label: "Roster freshness unknown", syncedAt, nextChange: syncedAt };
  const expires = syncedAt + 24 * 60 * 60 * 1000;
  return now < expires
    ? { label: "Current roster", syncedAt, nextChange: expires }
    : { label: "Stale roster", syncedAt };
}

export function feedDirectory(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    throw Error("Enter an HTTPS directory URL without credentials, a query, or a fragment.");
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  return url.href;
}

export function validatePair(season, schedule, previous, { sameFeed = false } = {}) {
  validateData(season);
  if (!usableSchedule(schedule, season.season) || !validDate(schedule.asOf) ||
      schedule.start > schedule.end || typeof schedule.source !== "string" ||
      !schedule.games.every(game => Array.isArray(game) && game.length === 3 &&
        validDate(game[0]) && game[0] >= schedule.start && game[0] <= schedule.end &&
        typeof game[1] === "string" && typeof game[2] === "string" &&
        game[1].trim() && game[2].trim() && game[1] !== game[2]) ||
      (schedule.incompleteWeeks != null && !(Array.isArray(schedule.incompleteWeeks) &&
        schedule.incompleteWeeks.every(validDate))))
    throw Error("The fixture data is invalid or belongs to a different season.");
  if (season.asOf < previous.season.asOf ||
      (season.season === previous.season.season && schedule.asOf < previous.schedule.asOf))
    throw Error("The host has older data than this device.");
  if (sameFeed && season.season === previous.season.season) {
    const previousSync = rosterSyncTime(previous.season.scheduledLeague?.report);
    const nextSync = rosterSyncTime(season.scheduledLeague?.report);
    if (previousSync <= Date.now() && nextSync < previousSync)
      throw Error("The host returned an older league roster.");
  }
}
export async function downloadPair(url, previous) {
  const signal = AbortSignal.timeout(30000);
  const [season, schedule] = await Promise.all(["season", "schedule"].map(async name => {
    const response = await fetch(new URL(name + ".json", url), {
      cache: "no-cache", credentials: "omit", referrerPolicy: "no-referrer", signal,
    });
    if (!response.ok) throw Error(name + ".json returned HTTP " + response.status + ".");
    return response.json();
  }));
  validatePair(season, schedule, previous, { sameFeed: previous.url === url });
  return { url, checked: Date.now(), season, schedule };
}
