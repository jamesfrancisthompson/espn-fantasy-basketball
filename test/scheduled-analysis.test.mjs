import { lineupFixture } from "../test-support/lineup-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { analyze } from "../scripts/scheduled-analysis.mjs";
import { assignSlots } from "../scripts/league-forecasts.mjs";
import { replay } from "../scripts/league-backtest.mjs";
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

test("proposal eligibility respects transaction locks from either ESPN view", async t => {
  const { run, pool, response, league } = leagueFixture(t);
  const eligible = async () => (await run("2026-12-02")).proposals.eligiblePairs["1"];
  assert.deepEqual(await eligible(), ["2", "3"]);

  // Only the availability page has received the new restrictions.
  response.alterTransaction = data => {
    const [mine, other] = data.teams.map(team => team.roster.entries[0].playerPoolEntry);
    mine.player.droppable = true;
    mine.rosterLocked = false;
    other.tradeLocked = false;
  };
  pool[0].player.droppable = false;
  pool[1].tradeLocked = true;
  assert.deepEqual(await eligible(), []);
  league.settings.rosterSettings.isUsingUndroppableList = false;
  assert.deepEqual(await eligible(), ["3"]);
  pool[0].rosterLocked = true;
  assert.deepEqual(await eligible(), []);
  pool[0].rosterLocked = false;
  pool[1].tradeLocked = false;
  league.settings.acquisitionSettings.matchupAcquisitionLimit = 1;
  league.teams[0].transactionCounter = { matchupAcquisitionTotals: { 7: 1 } };
  assert.deepEqual(await eligible(), ["2"]);
  league.teams[1].isTransactionLocked = true;
  assert.deepEqual(await eligible(), []);

  // An ownership-only pool entry can still use the player details in the roster.
  league.teams[1].isTransactionLocked = false;
  league.teams[1].roster.entries[0].playerPoolEntry = structuredClone(pool[1]);
  delete pool[1].player;
  assert.deepEqual(await eligible(), ["2"]);
});

test("a replacement cannot displace a lineup-locked incumbent on either team", async t => {
  const { run, pool, teams } = leagueFixture(t);
  const eligible = async () => (await run("2026-12-02")).proposals.eligiblePairs["1"];
  // Team one's outgoing player and the free agent can only occupy the bench.
  pool[0].player.eligibleSlots = [12];
  pool[2].player.eligibleSlots = [12];
  teams[0].roster.entries[0].lineupSlotId = 12;
  // Team two could accept the trade only by moving its incumbent into slot 11.
  const incumbent = pool[4];
  incumbent.tradeLocked = true;
  incumbent.status = "ONTEAM";
  incumbent.onTeamId = 2;
  teams[1].roster.entries.push({ playerId: 5, lineupSlotId: 12, playerPoolEntry: incumbent });
  incumbent.lineupLocked = true;
  assert.deepEqual(await eligible(), ["3"]);
  incumbent.lineupLocked = false;
  assert.ok((await eligible()).includes("2"));

  // On the manager's side, the same locked bench slot blocks the add.
  teams[1].roster.entries.pop();
  pool[0].player.eligibleSlots = [11, 12];
  teams[0].roster.entries[0].lineupSlotId = 11;
  incumbent.onTeamId = 1;
  incumbent.lineupLocked = true;
  teams[0].roster.entries.push({ playerId: 5, lineupSlotId: 12, playerPoolEntry: incumbent });
  assert.deepEqual(await eligible(), ["2"]);
  incumbent.lineupLocked = false;
  assert.deepEqual(await eligible(), ["2", "3"]);
});
