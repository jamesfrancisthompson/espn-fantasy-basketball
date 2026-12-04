import { calibrationHistory } from "../test-support/calibration-fixture.mjs";
import { lineupFixture } from "../test-support/lineup-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { analyze } from "../scripts/scheduled-analysis.mjs";
import { assignSlots, statId } from "../scripts/league-forecasts.mjs";
import { backtest, initArchive, recordRun, replay } from "../scripts/league-backtest.mjs";
import { projectorView } from "../dist/team-views.js";
import { scheduledMatchup } from "../dist/scheduled-matchup.js";
import { simulateMatchup } from "../dist/matchup-simulation.js";

function leagueFixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "courtview-job-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { league, match, teams, pool, scores } = lineupFixture(dir);
  const response = {};
  const request = async (url, options) => {
    assert.equal(options.headers.Cookie, "espn_s2=test; SWID=test");
    if (response.denied) return new Response(null, { status: 403 });
    const period = url.searchParams.get("scoringPeriodId");
    if (url.searchParams.get("view") === "kona_player_info") {
      assert.equal(Number(period), league.status.transactionScoringPeriod);
      return Response.json({ scoringPeriodId: Number(period), players: pool });
    }
    const data = structuredClone(league);
    if (period) {
      assert.equal(Number(period), league.status.transactionScoringPeriod);
      data.scoringPeriodId = Number(period);
      delete data.schedule;
      response.alterTransaction?.(data);
    } else {
      for (const team of data.teams)
        for (const entry of team.roster.entries) entry.playerPoolEntry.rosterLocked = true;
    }
    return Response.json(data);
  };
  const run = (day) =>
    analyze({
      env: {
        ESPN_LEAGUE_ID: "10",
        ESPN_TEAM_ID: "1",
        ESPN_SWID: "test",
        ESPN_S2: "test",
      },
      dataDir: dir,
      privateDir: join(dir, "private"),
      now: new Date(day + "T12:00:00Z"),
      request,
    });
  return { run, teams, pool, league, match, scores, response };
}

test("daily league run archives the original forecast, preserves output on failure, then grades the final once", async (t) => {
  const { run, teams, pool, league, match, scores, response } = leagueFixture(t);
  const first = await run("2026-12-02");
  assert.deepEqual(
    first.proposals.freeAgents.map((p) => [p.outgoingId, p.incomingId]),
    [["1", "3"]],
  );
  assert.equal(first.forecasts[0].prediction.trials, 1000);
  assert.equal(first.forecasts[0].input.a.details[0].left, 1);
  assert.equal(first.evaluation.pending, 1);
  assert.deepEqual(Object.keys(first.evaluation.byHalfLife), ["7", "15", "45", "60", "90"]);
  assert.equal(first.evaluation.byHalfLife[7].pending, 1);
  const savedSeason = readFileSync(first.seasonPath, "utf8");
  const appData = JSON.parse(savedSeason);
  assert.deepEqual(readdirSync(dirname(first.seasonPath)).sort(), ["schedule.json", "season.json"]);
  assert.equal(first.proposals.halfLifeDays, 30);
  const forecast = appData.scheduledLeague.report.forecast;
  assert.equal(forecast.halfLifeDays, 30);
  assert.deepEqual(Object.keys(forecast.predictionsByHalfLife), ["7", "15", "45", "60", "90"]);
  for (const prediction of Object.values(forecast.predictionsByHalfLife)) assert.equal(prediction.trials, 1000);
  assert.equal(first.forecasts[0].input.a.details[0].halfLife, 30);
  assert.equal(appData.scheduledLeague.report.team, "Club <1>");
  assert.equal(appData.scheduledLeague.ownership["1"], "mine");
  assert.equal(appData.scheduledLeague.ownership["4"], "other");
  response.denied = true;
  await assert.rejects(() => run("2026-12-03"), /403/);
  assert.equal(readFileSync(first.seasonPath, "utf8"), savedSeason);
  response.denied = false;
  scores[0].score += 200;
  pool[0].player.ownership = { percentOwned: 95 };
  const protectedRun = await run("2026-12-02");
  assert.deepEqual(protectedRun.proposals.marketProtectedIds, ["1"]);
  assert.deepEqual(protectedRun.proposals.freeAgents, []);
  assert.notDeepEqual(protectedRun.forecasts[0].prediction, first.forecasts[0].prediction);
  delete pool[0].player.ownership;
  teams[0].roster.entries[0].playerPoolEntry.player.droppable = false;
  assert.deepEqual((await run("2026-12-02")).proposals.freeAgents, []);
  match.winner = "HOME";
  scores[0].result = "WIN";
  league.status.currentMatchupPeriod = 8;
  league.scoringPeriodId += 7;
  league.status.transactionScoringPeriod += 7;
  const graded = await run("2026-12-09");
  assert.equal(graded.evaluation.metrics.matchup.n, 1);
  assert.equal(graded.evaluation.pending, 0);
  assert.equal(graded.evaluation.metrics.tov.n, 1);
  assert.equal(
    graded.evaluation.bands.reduce((n, b) => n + b.wins, 0),
    1,
  );
  assert.equal((await run("2026-12-09")).evaluation.metrics.matchup.n, 1);
  for (const grade of Object.values(graded.evaluation.byHalfLife)) {
    assert.equal(grade.pending, 0);
    assert.equal(grade.metrics.matchup.n, 1);
    assert.equal(grade.calibration.pts.reduce((n, band) => n + band.wins, 0), 1);
  }
  scores[0].result = "LOSS";
  const corrected = await run("2026-12-09");
  assert.equal(corrected.evaluation.byHalfLife[7].metrics.pts.n, 1);
  assert.equal(corrected.evaluation.byHalfLife[7].calibration.pts.reduce((n, band) => n + band.wins, 0), 0);
  const db = new DatabaseSync(
    join(dirname(dirname(first.seasonPath)), "history.sqlite"),
    { readOnly: true },
  );
  try {
    const result = replay(db, simulateMatchup);
    assert.deepEqual([result.checked, result.changed], [1, 0]);
    for (const [days, prediction] of Object.entries(forecast.predictionsByHalfLife)) {
      const saved = db.prepare("SELECT prediction, inputs FROM forecast_windows WHERE half_life = ?").get(Number(days));
      assert.deepEqual(JSON.parse(saved.prediction), prediction);
      assert.equal(JSON.parse(saved.inputs).a.details[0].halfLife, Number(days));
      const window = result.byHalfLife[days];
      assert.deepEqual([window.checked, window.changed], [1, 0]);
    }
  } finally {
    db.close();
  }
});

test("an incomplete transaction roster preserves the published feed and archive", async (t) => {
  const { run, response, teams, pool } = leagueFixture(t);
  // Even an empty team must be present. The availability pool cannot identify it.
  teams[1].roster.entries = [];
  pool[1].onTeamId = 0;
  pool[1].status = "FREEAGENT";
  const first = await run("2026-12-02");
  const savedSeason = readFileSync(first.seasonPath, "utf8");
  const history = new DatabaseSync(join(dirname(dirname(first.seasonPath)), "history.sqlite"), { readOnly: true });
  t.after(() => history.close());
  const observations = () => history.prepare("SELECT at, snapshot FROM observations ORDER BY at").all();
  const original = observations();
  for (const corrupt of [
    data => { data.teams.pop(); data.settings.size = 1; },
    data => { data.teams[1].id = 3; },
    data => { delete data.teams[0].roster.entries[0].playerId; },
    data => { data.teams[0].roster.entries[0].playerPoolEntry.player.id = 99; },
    data => { data.teams[0].roster.entries.push(data.teams[0].roster.entries[0]); },
  ]) {
    response.alterTransaction = corrupt;
    await assert.rejects(() => run("2026-12-03"), /team|roster|ownership/i);
    assert.equal(readFileSync(first.seasonPath, "utf8"), savedSeason);
    assert.deepEqual(observations(), original);
  }
});

test("roster changes and retries agree in the private feed and SQLite", async (t) => {
  const { run, pool, teams } = leagueFixture(t);
  const first = await run("2026-12-02");
  const history = new DatabaseSync(join(dirname(dirname(first.seasonPath)), "history.sqlite"), { readOnly: true });
  t.after(() => history.close());
  const observations = () => history.prepare("SELECT at, snapshot FROM observations ORDER BY at").all();
  // Trade players 1 and 2, then drop 1 and add 3 on the second team.
  const [one, two, three] = pool;
  const [firstRoster, secondRoster] = teams.map(team => team.roster.entries);
  [firstRoster[0], secondRoster[0]] = [secondRoster[0], firstRoster[0]];
  one.onTeamId = 2;
  two.onTeamId = 1;
  await run("2026-12-10");
  assert.deepEqual(JSON.parse(observations().at(-1).snapshot).ownership, { 1: 2, 2: 1 });

  one.onTeamId = 0;
  one.status = "FREEAGENT";
  three.onTeamId = 2;
  three.status = "ONTEAM";
  secondRoster[0] = { playerId: three.id, lineupSlotId: 11, playerPoolEntry: three };
  await run("2026-12-10");
  await run("2026-12-10");
  const latest = observations().at(-1);
  assert.equal(observations().length, 2);
  assert.deepEqual(JSON.parse(latest.snapshot).ownership, { 2: 1, 3: 2 });
  const published = JSON.parse(readFileSync(first.seasonPath)).scheduledLeague;
  assert.equal(published.report.at, latest.at);
  assert.deepEqual(published.ownership, { 1: "free", 2: "mine", 3: "team-2", 4: "other", 5: "free" });
  await assert.rejects(() => run("2026-12-09"), /newer private snapshot/);
  assert.deepEqual(JSON.parse(readFileSync(first.seasonPath)).scheduledLeague, published);
});

test("daily slots accommodate a versatile player without counting an extra bench game", () => {
  const guards = [
    { id: 1, eligible: [0, 1] },
    { id: 2, eligible: [0] },
    { id: 3, eligible: [0] },
  ];
  assert.deepEqual(
    assignSlots(guards, { 0: 1, 1: 1, 12: 2 })
      .map((p) => p.id)
      .sort(),
    [1, 2],
  );
});

test("official scores survive a midweek trade, a benched lineup and a settled away matchup", async t => {
  const { run, league, teams, pool, match } = leagueFixture(t);
  league.settings.scoringSettings.scoringItems.push({ statId: statId.fg });
  // The configured team is away. A new player is on its bench while its former
  // starter's earned scores still belong to it.
  [match.home, match.away] = [match.away, match.home];
  const [departed] = teams[0].roster.entries.splice(0);
  teams[1].roster.entries.push(departed);
  pool[0].onTeamId = 2;
  pool[2].onTeamId = 1;
  pool[2].status = "ONTEAM";
  teams[0].roster.entries.push({ playerId: 3, lineupSlotId: 12, playerPoolEntry: pool[2] });
  const scores = match.away.cumulativeScore.scoreByStat;
  scores[statId.pts] = { score: 57, result: "WIN" };
  scores[statId.fgm].score = 13;
  scores[statId.fga].score = 30;
  scores[statId.fg] = { score: 13 / 30, result: "LOSS" };
  league.scoringPeriodId++;
  league.status.transactionScoringPeriod++;
  const report = r => JSON.parse(readFileSync(r.seasonPath)).scheduledLeague.report;
  const live = await run("2026-12-03");
  const forecast = live.forecasts[0];
  assert.equal(forecast.input.b.details.length, 0);
  assert.deepEqual([forecast.input.b.actual.pts, forecast.input.b.actual.fgm, forecast.input.b.actual.fga], [57, 13, 30]);
  assert.equal(forecast.prediction.trials, 1000);
  assert.equal(forecast.prediction.expected.b.stats.pts, 57);
  assert.equal(forecast.prediction.expected.b.stats.fg, 13 / 30);
  const board = report(live).scoreboards[0];
  assert.equal(board.opponent, 2);
  assert.deepEqual(board.dates, { start: "2026-11-30", end: "2026-12-06" });
  assert.deepEqual(board.categories.find(c => c.key === "fg").mine, { value: 13 / 30, made: 13, attempted: 30 });
  assert.match(scheduledMatchup(report(live), 30), /43.3% \(13\/30\)/);

  match.winner = "TIE";
  league.status.currentMatchupPeriod++;
  const settled = report(await run("2026-12-09"));
  assert.equal(settled.scoreboards[0].outcome, "Tie");
  assert.deepEqual(settled.scoreboards[0].categories.map(c => c.result), ["Win", "Tie", "Loss"]);
  const view = scheduledMatchup(settled, 30);
  assert.match(view, /Final · 2026-11-30 through 2026-12-06 · vs. Club &lt;2&gt; · Tie/);
  assert.match(view, /<td>Win<\/td>/);
  const calendar = JSON.parse(readFileSync(join(dirname(live.seasonPath), "schedule.json")));
  const state = { ownership: {}, cats: ["tov"], end: "2026-12-09", matchWeek: board.dates.start, matchPairs: {} };
  const rosters = [{ id: "mine", name: "Manager", players: [] }, { id: "team-2", name: "Opponent", players: [] }];
  const history = projectorView(state, rosters, new Map(), calendar, calendar.season, settled);
  assert.match(history, /value="team-2" selected/);
  assert.match(history, /<details open><summary>Final/);
  assert.match(history, /43.3% \(13\/30\)/);
  delete scores[statId.fg].result;
  const correction = report(await run("2026-12-09"));
  assert.equal(correction.scoreboards[0].categories.at(-1).result, null);
  assert.match(scheduledMatchup(correction, 30), /Unavailable/);
});

test("partial opening-day scores cannot seed a forecast with invented zeroes", async t => {
  const { run, league, scores } = leagueFixture(t);
  league.settings.scheduleSettings.matchupPeriods[7] = [8];
  league.scoringPeriodId += 5;
  league.status.transactionScoringPeriod += 5;
  delete scores[statId.tov];
  const result = await run("2026-12-07");
  assert.deepEqual(result.forecasts, []);
  const report = JSON.parse(readFileSync(result.seasonPath)).scheduledLeague.report;
  assert.match(report.notices.join(" "), /Missing official category totals/);
  assert.equal(report.scoreboards[0].categories.find(c => c.key === "tov").mine.value, null);
});

test("Matchup never presents the league default as the selected manager window", () => {
  const evaluation = { pending: 6, metrics: {}, bands: [] };
  const report = { notices: [], evaluation };
  assert.match(scheduledMatchup(report, 30), /6 archived matchups/);
  assert.match(scheduledMatchup(report, 7), /No archived forecasts/);
  evaluation.byHalfLife = { 7: { pending: 1, metrics: {}, bands: [] } };
  assert.match(scheduledMatchup(report, 7), /1 archived matchup/);
  assert.doesNotMatch(scheduledMatchup(report, 7), /6 archived matchups/);
});

test("a legacy forecast stays replayable and a later sync cannot backfill its windows", async t => {
  const { run, scores } = leagueFixture(t);
  const first = await run("2026-12-02");
  const path = join(dirname(dirname(first.seasonPath)), "history.sqlite");
  const legacy = new DatabaseSync(path);
  legacy.exec("DROP TABLE forecast_windows");
  legacy.close();

  const archive = new DatabaseSync(path, { readOnly: true });
  try {
    const result = replay(archive, simulateMatchup);
    assert.deepEqual([result.checked, result.changed, result.byHalfLife], [1, 0, {}]);
  } finally {
    archive.close();
  }
  scores[0].score += 50;
  const retry = await run("2026-12-02");
  assert.deepEqual(retry.evaluation.byHalfLife, {});
  assert.equal(retry.evaluation.pending, 1);
});

test("half-lives grade their own baseline and flag only sufficiently sampled overconfidence", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  initArchive(db);
  const input = { categories: ["pts"] };
  function model(homeWins, baselineWinner) {
    const counts = { a: homeWins, b: 10 - homeWins, tie: 0, na: 0 };
    return {
      input,
      prediction: { trials: 10, outcomes: counts, categories: { pts: counts } },
      baseline: { outcome: baselineWinner, categories: { pts: baselineWinner } },
    };
  }
  const forecasts = Array.from({ length: 20 }, (_, id) => ({
    id, home: 1, away: 2, dates: { end: "2026-12-06" }, ...model(1, "b"),
    variants: { 7: model(9, "a"), 15: model(2, "b") },
  }));
  const finals = forecasts.map(({ id }) => ({
    id, winner: "AWAY", home: { teamId: 1, cumulativeScore: { scoreByStat: { 0: { result: "LOSS" } } } },
    away: { teamId: 2 },
  }));
  recordRun(db, "2026-12-02", "{}", forecasts, [], "2026-12-02");
  recordRun(db, "2026-12-07", "{}", [], finals.slice(0, 19), "2026-12-07");
  assert.deepEqual(backtest(db).byHalfLife[7].flags, []);
  recordRun(db, "2026-12-08", "{}", [], finals, "2026-12-08");
  const grade = backtest(db);
  const short = grade.byHalfLife[7], medium = grade.byHalfLife[15];
  assert.equal(short.metrics.pts.n, 20);
  assert.ok(Math.abs(short.metrics.pts.model - 1.62) < 1e-12);
  assert.ok(Math.abs(medium.metrics.pts.model - 0.08) < 1e-12);
  assert.deepEqual([short.metrics.pts.baseline, medium.metrics.pts.baseline], [2, 0]);
  assert.deepEqual(short.flags, ["matchup", "pts"].map(key => ({ key, lower: 0.8, n: 20 })));
  assert.equal(short.calibration.pts[4].wins, 0);
  assert.deepEqual([grade.flags, medium.flags], [[], []]);
  assert.match(scheduledMatchup({ notices: [], evaluation: grade }, 7), /Overconfidence/);
  assert.doesNotMatch(scheduledMatchup({ notices: [], evaluation: grade }, 15), /Overconfidence/);
});

test("away-win warnings use issued away odds and settled away wins in each half-life", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  initArchive(db);
  const { forecasts, finals } = calibrationHistory();
  recordRun(db, "2026-11-25", "{}", forecasts, [], "2026-11-25");
  recordRun(db, "2026-12-01", "{}", [], finals.slice(0, 19), "2026-12-01");
  const render = (evaluation, days) => scheduledMatchup({ notices: [], evaluation }, days);
  assert.doesNotMatch(render(backtest(db), 7), /Overconfidence/);

  recordRun(db, "2026-12-02", "{}", [], finals, "2026-12-02");
  const report = backtest(db);
  const seven = render(report, 7);
  for (const key of ["matchup", "PTS"])
    assert.ok(seven.includes("Overconfidence in " + key + " away wins in the 80.0%–100.0% band (20 graded)."), key);
  assert.doesNotMatch(seven, /home wins in the/);
  assert.doesNotMatch(render(report, 15), /Overconfidence/);
  assert.doesNotMatch(render(report, 30), /away wins in the/);
  const older = { ...report };
  delete older.awayFlags;
  assert.match(render(older, 30), /Overconfidence in PTS home wins/);

  for (const match of finals.slice(0, 16)) {
    match.winner = "AWAY";
    match.home.cumulativeScore.scoreByStat[0].result = "LOSS";
  }
  recordRun(db, "2026-12-03", "{}", [], finals, "2026-12-03");
  const corrected = backtest(db);
  assert.equal(corrected.byHalfLife[7].metrics.pts.n, 20);
  assert.doesNotMatch(render(corrected, 7), /Overconfidence/);
});

test("twenty correct 100% predictions produce no overconfidence warning for either side", t => {
  for (const winner of ["HOME", "AWAY"]) {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    initArchive(db);
    const { forecasts, finals } = calibrationHistory();
    const homeWon = winner === "HOME";
    const counts = { a: homeWon ? 10 : 0, b: homeWon ? 0 : 10, tie: 0, na: 0 };
    for (const forecast of forecasts)
      forecast.prediction = { trials: 10, outcomes: counts, categories: { pts: counts } };
    for (const match of finals) {
      match.winner = winner;
      match.home.cumulativeScore.scoreByStat[0].result = homeWon ? "WIN" : "LOSS";
    }
    recordRun(db, "2026-12-01", "{}", forecasts, finals, "2026-12-01");
    const report = backtest(db);
    assert.deepEqual([report.flags, report.awayFlags], [[], []], winner);
  }
});

test("Matchup shows home-win bands for each graded category and handles older feeds", async t => {
  const { run, match, scores, league } = leagueFixture(t);
  const render = evaluation => scheduledMatchup({ evaluation, notices: [] }, 30);
  const pending = await run("2026-12-02");
  assert.doesNotMatch(render(pending.evaluation), /Home win calibration/);

  match.winner = "HOME";
  scores[statId.pts].result = "WIN";
  league.status.currentMatchupPeriod++;
  league.scoringPeriodId += 7;
  league.status.transactionScoringPeriod += 7;
  const { evaluation } = await run("2026-12-09");
  const view = render(evaluation);
  for (const [category, rate] of [["Points", "100.0%"], ["Turnovers", "0.0%"]]) {
    const section = view.split("<summary>" + category + "</summary>")[1]?.split("</details>")[0];
    assert.ok(section, "Missing calibration for " + category);
    assert.ok(section.includes("<td>1</td>") && section.includes("<td>" + rate + "</td></tr>"));
    assert.ok(section.includes("<td>0</td><td>—</td><td>—</td>"));
  }
  const legacy = render({ ...evaluation, calibration: undefined });
  assert.match(legacy, /Home win calibration/);
  assert.doesNotMatch(legacy, /<summary>(Points|Turnovers)<\/summary>/);
});
