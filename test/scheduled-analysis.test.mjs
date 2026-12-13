import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { analyze } from "../scripts/scheduled-analysis.mjs";
import { assignSlots, comparisonSchedule, statId } from "../scripts/league-forecasts.mjs";
import { replay } from "../scripts/league-backtest.mjs";
import { compareScheduledMove } from "../dist/comparison-projections.js";
import { fantasyRosters } from "../dist/league.js";
import { weightedPlayerRows } from "../dist/free-agent-ratings.js";
import { simulateMatchup } from "../dist/matchup-simulation.js";

function leagueFixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "courtview-job-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const ids = [1, 2, 3, 4, 5];
  const pool = ids.map((id) => ({
    id,
    onTeamId: id <= 2 ? id : 0,
    status: id < 3 ? "ONTEAM" : id === 4 ? "WAIVERS" : "FREEAGENT",
    rosterLocked: id === 5,
    player: {
      id,
      fullName: "Player " + id,
      eligibleSlots: [11, 12],
      defaultPositionId: 3,
      droppable: true,
    },
  }));
  const teams = pool
    .slice(0, 2)
    .map((p) => ({
      id: p.id,
      name: "Club <" + p.id + ">",
      roster: {
        entries: [{ playerId: p.id, lineupSlotId: 11, playerPoolEntry: p }],
      },
    }));
  const scores = Object.fromEntries(
    Object.values(statId).map((id) => [id, { score: 3, result: "TIE" }]),
  );
  const home = { teamId: 1, cumulativeScore: { scoreByStat: scores } };
  const away = {
    teamId: 2,
    cumulativeScore: { scoreByStat: structuredClone(scores) },
  };
  const match = { id: 90, matchupPeriodId: 7, winner: "UNDECIDED", home, away };
  const league = {
    id: 10,
    seasonId: 2027,
    teams,
    schedule: [match],
    scoringPeriodId: 44,
    status: { currentMatchupPeriod: 7, firstScoringPeriod: 1, transactionScoringPeriod: 45 },
    settings: {
      size: 2,
      rosterSettings: {
        lineupSlotCounts: { 11: 1, 12: 1 },
        isUsingUndroppableList: true,
      },
      tradeSettings: {},
      acquisitionSettings: {},
      scheduleSettings: { periodTypeId: 2, matchupPeriods: { 7: [7], 8: [8] } },
      scoringSettings: {
        scoringType: "H2H_MOST_CATEGORIES",
        scoringItems: [{ statId: 0 }, { statId: 11 }],
      },
    },
  };
  const players = ids.map((id) => ({
    id: String(id),
    pos: "SF",
    team: "NYK",
    name: "Player " + id,
    games: ["2026-11-21", "2026-11-23", "2026-11-25", "2026-11-28", "2026-12-01"].map(day => [day, 4 * id, id, id, id, id, id, id, id, id, id, 0]),
  }));
  writeFileSync(
    join(dir, "season.json"),
    JSON.stringify({
      season: "2026–27",
      source: "test",
      asOf: "2026-12-01",
      players,
      raterPlayerIds: ids.map(String),
    }),
  );
  writeFileSync(
    join(dir, "schedule.json"),
    JSON.stringify({
      season: "2026–27",
      start: "2026-10-19",
      end: "2027-04-11",
      games: [
        ["2026-10-20", "NYK", "BOS"],
        ["2026-12-03", "NYK", "BOS"],
      ],
    }),
  );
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
  const savedSeason = readFileSync(first.seasonPath, "utf8");
  const appData = JSON.parse(savedSeason);
  assert.deepEqual(readdirSync(dirname(first.seasonPath)).sort(), ["schedule.json", "season.json"]);
  assert.equal(first.proposals.halfLifeDays, 30);
  const forecast = appData.scheduledLeague.report.forecast;
  assert.equal(forecast.halfLifeDays, 30);
  assert.deepEqual(Object.keys(forecast.predictionsByHalfLife), ["7", "15", "45", "60", "90"]);
  for (const prediction of Object.values(forecast.predictionsByHalfLife)) assert.equal(prediction.trials, 1000);
  assert.equal(first.forecasts[0].input.a.details[0].halfLife, 30);
  const appLeague = appData.scheduledLeague;
  const schedule = JSON.parse(readFileSync(join(dir, "schedule.json")));
  const rosters = fantasyRosters(appLeague.teams, appLeague.ownership, players);
  for (const [life, prediction] of Object.entries({ ...forecast.predictionsByHalfLife, 30: forecast.prediction })) {
    const rows = new Map(weightedPlayerRows(players, appData.asOf, Number(life), schedule).map(row => [row.player.id, row]));
    const preview = compareScheduledMove(first.proposals.freeAgents[0], rosters, rows, appLeague.report, schedule, Number(life));
    assert.equal(preview.current.before, prediction.outcomes.a / prediction.trials);
    assert.ok(preview.current.after > preview.current.before);
  }
  assert.equal(appData.scheduledLeague.report.team, "Club <1>");
  assert.equal(appData.scheduledLeague.ownership["1"], "mine");
  assert.equal(appData.scheduledLeague.ownership["4"], "other");
  response.denied = true;
  await assert.rejects(() => run("2026-12-03"), /403/);
  assert.equal(readFileSync(first.seasonPath, "utf8"), savedSeason);
  response.denied = false;
  pool[2].player.injuryStatus = "OUT";
  const injuredRun = await run("2026-12-02");
  assert.deepEqual(injuredRun.proposals.freeAgents, []);
  const injuredSeason = JSON.parse(readFileSync(injuredRun.seasonPath));
  assert.equal(injuredSeason.players.find(p => p.id === "3").injuryStatus, "OUT");
  pool[2].player.injuryStatus = "ACTIVE";
  assert.equal((await run("2026-12-02")).proposals.freeAgents.length, 1);
  pool[0].player.ownership = { percentOwned: 95 };
  const protectedRun = await run("2026-12-02");
  assert.deepEqual(protectedRun.proposals.marketProtectedIds, ["1"]);
  assert.deepEqual(protectedRun.proposals.freeAgents, []);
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
  const db = new DatabaseSync(
    join(dirname(dirname(first.seasonPath)), "history.sqlite"),
    { readOnly: true },
  );
  try {
    const result = replay(db, simulateMatchup);
    assert.deepEqual([result.checked, result.changed], [1, 0]);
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

test("comparison schedule keeps assigned opponents on each date in home or away order", () => {
  const match = (period, home, away, winner = "UNDECIDED") =>
    ({ id: period, matchupPeriodId: period, home: { teamId: home }, away: { teamId: away }, winner });
  const league = { status: { currentMatchupPeriod: 3 }, teams: [], schedule: [
    match(2, 1, 2), match(3, 2, 1), match(4, 1, 2), match(5, 2, 1),
    match(6, 1, -1), match(7, 3, 2), match(8, 1, 5, "HOME"),
  ], settings: { scheduleSettings: { periodTypeId: 2, matchupPeriods: { 3: [3], 4: [4], 5: [5, 6] } } } };
  const schedule = { games: [["2026-10-20", "BOS", "NYK"]] };
  const list = comparisonSchedule(league, schedule, "2026-11-02", 1, "2026-11-03").matchups;
  assert.deepEqual(list.map(m => [m.current, m.opponentId, m.start, m.end]), [
    [true, "team-2", "2026-11-02", "2026-11-08"], [false, "team-2", "2026-11-09", "2026-11-15"],
    [false, "team-2", "2026-11-16", "2026-11-29"],
  ]);
});
