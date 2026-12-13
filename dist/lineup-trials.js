import { boxScoreKeys, nbaClub } from "./league.js";
import { playerRandom, samplePlayerTrials, trials } from "./simulation-samples.js";
import { fitPlayerBoxScore } from "./player-distributions.js";

// Use the same box score and availability draw wherever a player-game appears.
export function createLineupTrials(rows, context) {
  const fits = new Map(), samples = new Map();
  function fit(row) {
    const id = row.player.id;
    if (!fits.has(id)) fits.set(id, fitPlayerBoxScore(row.games, row.halfLife));
    return fits.get(id);
  }
  function gameSamples(row, gameId, useAvailability) {
    const id = row.player.id, key = id + ":" + gameId;
    if (!samples.has(key)) {
      const game = samplePlayerTrials(fit(row), key, 1);
      if (useAvailability && row.availability < 1) {
        const plays = playerRandom(key + ":availability");
        const size = boxScoreKeys.length;
        for (let i = 0; i < trials; i++)
          if (plays() >= row.availability) game.fill(0, i * size, (i + 1) * size);
      }
      samples.set(key, game);
    }
    return samples.get(key);
  }
  // Replay the Matchup screen's stream in trial/start order. Key each draw by
  // its date so it follows the player even if the swap changes their team or starts.
  function seedCurrentStarts(sides) {
    const byPlayer = new Map();
    for (const starts of sides) {
      for (const [date, ids] of Object.entries(starts)) {
        for (const id of ids) {
          if (!byPlayer.has(id)) byPlayer.set(id, []);
          byPlayer.get(id).push(date);
        }
      }
    }
    const size = boxScoreKeys.length;
    for (const [id, dates] of byPlayer) {
      const draw = fit(rows.get(id)), random = playerRandom(id);
      const games = dates.sort().map(date => {
        const game = new Float64Array(trials * size);
        samples.set(id + ":" + date, game);
        return game;
      });
      for (let i = 0; i < trials; i++)
        for (const game of games) game.set(draw(random), i * size);
    }
  }
  function candidates(entries, preserveRosterOrder = false) {
    return entries.flatMap(({ id, eligible }) => {
      const row = rows.get(id);
      if (!row || row.availability === 0 || !eligible?.length) return [];
      return [{ row, club: nbaClub(row.player.team), eligible }];
    }).sort((a, b) => (a.row.rank ?? Infinity) - (b.row.rank ?? Infinity) ||
      (preserveRosterOrder ? 0 : a.row.player.id.localeCompare(b.row.player.id)));
  }
  function rosterEntries(team) {
    return team.players.map(({ id }) => ({
      id, eligible: context.players[id] ?? context.freeAgentSlots?.[id],
    }));
  }
  function addGame(totals, row, gameId, useAvailability = true) {
    const game = gameSamples(row, gameId, useAvailability);
    for (let i = 0; i < totals.length; i++) totals[i] += game[i];
  }
  return { candidates, rosterEntries, addGame, seedCurrentStarts };
}

export function exchangedRosters(rosters, rows, offer) {
  return rosters.map(team => {
    if (team.id !== "mine" && team.id !== offer.partnerId) return team;
    const mine = team.id === "mine";
    const give = mine ? offer.outgoingId : offer.incomingId;
    const get = mine ? offer.incomingId : offer.outgoingId;
    return { ...team, players: team.players.map(p => p.id === give ? rows.get(get).player : p) };
  });
}
