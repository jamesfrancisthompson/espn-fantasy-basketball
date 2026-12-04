export const categories = [
  ["pts", "PTS", "Points"],
  ["reb", "REB", "Rebounds"],
  ["ast", "AST", "Assists"],
  ["stl", "STL", "Steals"],
  ["blk", "BLK", "Blocks"],
  ["fg3m", "3PM", "Three-pointers made"],
  ["fg", "FG%", "Field goal percentage"],
  ["ft", "FT%", "Free throw percentage"],
  ["tov", "TO", "Turnovers"],
];
export const keys = categories.map(([key]) => key);
const dayMs = 86400000;

export function dateShift(date, days) {
  return new Date(Date.parse(date + "T00:00:00Z") + days * dayMs)
    .toISOString()
    .slice(0, 10);
}
export function boxScoreRow(player, games, sums, gp = games.length) {
  const [pts, reb, ast, stl, blk, fg3m, fgm, fga, ftm, fta, tov] = sums;
  const stats = {
    pts: pts / gp,
    reb: reb / gp,
    ast: ast / gp,
    stl: stl / gp,
    blk: blk / gp,
    fg3m: fg3m / gp,
    tov: tov / gp,
    fg: fga ? fgm / fga : null,
    ft: fta ? ftm / fta : null,
  };
  return {
    player,
    games,
    gp: games.length,
    stats,
    totals: { pts, reb, ast, stl, blk, fg3m, tov },
    attempts: { fgm, fga, ftm, fta },
  };
}

export function playerWindowRows(players, end, days) {
  const start = dateShift(end, 1 - days);
  const rows = [];
  for (const player of players) {
    const sums = Array(11).fill(0);
    const games = [];
    for (const game of player.games) {
      if (game[0] < start || game[0] > end) continue;
      games.push(game);
      for (let i = 0; i < sums.length; i++) sums[i] += game[i + 1];
    }
    const gp = games.length;
    if (!gp) continue;
    rows.push(boxScoreRow(player, games, sums));
  }
  return rows;
}

export function expectedContribution(row, key) {
  return (row.totals[key] ?? row.attempts[key]) * (row.availability ?? 1);
}

export function rankWindowRows(windowRows, selected, playerPool) {
  const rows = windowRows
    .filter((row) => !playerPool || playerPool.has(row.player.id))
    .map((row) => ({ ...row, z: {}, score: 0 }));
  const shooting = { fgm: 0, fga: 0, ftm: 0, fta: 0 };
  for (const row of rows) {
    for (const key of Object.keys(shooting)) shooting[key] += expectedContribution(row, key);
  }
  if (rows.length < 2) {
    for (const row of rows) {
      row.z = Object.fromEntries(selected.map((key) => [key, 0]));
      row.rank = 1;
    }
    return rows;
  }
  for (const key of selected) {
    let differences;
    if (key === "fg" || key === "ft") {
      const made = key + "m",
        attempted = key + "a";
      const poolRate = shooting[attempted]
        ? shooting[made] / shooting[attempted]
        : 0;
      // ESPN measures the percentage shift after adding a player to eight
      // average players. A player with no attempts has zero impact.
      const referenceAttempts = (8 * shooting[attempted]) / rows.length;
      differences = rows.map((row) => {
        const attempts = expectedContribution(row, attempted);
        return attempts
          ? (expectedContribution(row, made) - attempts * poolRate) /
              (referenceAttempts + attempts)
          : 0;
      });
    } else {
      const mean =
        rows.reduce((sum, row) => sum + expectedContribution(row, key), 0) / rows.length;
      differences = rows.map(
        (row) => (expectedContribution(row, key) - mean) * (key === "tov" ? -1 : 1),
      );
    }
    const scale = Math.sqrt(
      differences.reduce((sum, d) => sum + d * d, 0) / (rows.length - 1),
    );
    rows.forEach((row, i) => {
      row.z[key] = scale > 1e-12 ? differences[i] / scale : 0;
      row.score += row.z[key];
    });
  }
  rows.sort(
    (a, b) =>
      Number(a.availability === 0) - Number(b.availability === 0) ||
      b.score - a.score || a.player.name.localeCompare(b.player.name),
  );
  rows.forEach((row, i) => {
    row.rank =
      i && (row.availability === 0) === (rows[i - 1].availability === 0) &&
        Math.abs(row.score - rows[i - 1].score) < 1e-10
        ? rows[i - 1].rank
        : i + 1;
  });
  return rows;
}

export function rankPlayers(players, end, days, selected, playerPool) {
  return rankWindowRows(
    playerWindowRows(players, end, days),
    selected,
    playerPool,
  );
}

export function winner(a, b, key) {
  const left = a?.stats[key],
    right = b?.stats[key];
  if (left == null || right == null) return "na";
  if (Math.abs(left - right) < 1e-9) return "tie";
  return (key === "tov" ? left < right : left > right) ? "a" : "b";
}

export function validDate(date) {
  return (
    typeof date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  );
}
export function validateData(data) {
  if (
    !validDate(data?.asOf) ||
    typeof data.season !== "string" ||
    typeof data.source !== "string" ||
    !Array.isArray(data.players) ||
    data.players.length < 2
  )
    throw Error("Include season, source, asOf and at least two players.");
  if (
    data.raterPlayerIds != null &&
    (!Array.isArray(data.raterPlayerIds) ||
      !data.raterPlayerIds.length ||
      !data.raterPlayerIds.every((id) => typeof id === "string" && id.trim()) ||
      new Set(data.raterPlayerIds).size !== data.raterPlayerIds.length)
  )
    throw Error("Invalid fantasy player pool.");
  const ids = new Set();
  for (const p of data.players) {
    if (
      !p ||
      typeof p.id !== "string" ||
      !p.id.trim() ||
      ids.has(p.id) ||
      typeof p.name !== "string" ||
      !p.name.trim() ||
      typeof p.team !== "string" ||
      typeof p.pos !== "string" ||
      !Array.isArray(p.games)
    )
      throw Error(
        "Each player needs a unique string ID, name, team, position and game log.",
      );
    ids.add(p.id);
    const dates = new Set();
    for (const g of p.games) {
      if (
        !Array.isArray(g) ||
        g.length !== 12 ||
        !validDate(g[0]) ||
        g[0] > data.asOf ||
        dates.has(g[0]) ||
        !g.slice(1).every((n) => Number.isInteger(n) && n >= 0) ||
        g[7] > g[8] ||
        g[9] > g[10] ||
        g[6] > g[7]
      )
        throw Error(
          "Invalid or duplicate game for " +
            p.name +
            ". Check dates, counts and shooting attempts.",
        );
      dates.add(g[0]);
    }
  }
  if (!data.players.some((p) => p.games.length))
    throw Error("The file has no games.");
  return data;
}
