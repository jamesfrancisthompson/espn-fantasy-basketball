import { periodDates, recordedStat, statId } from "./league-forecasts.mjs";

const categoryKeys = new Map(Object.entries(statId).map(([key, id]) => [id, key]));

function categoryScore(side, id, key) {
  const value = recordedStat(side, id);
  if (key !== "fg" && key !== "ft") return { value };
  return {
    value,
    made: recordedStat(side, statId[key + "m"]),
    attempted: recordedStat(side, statId[key + "a"]),
  };
}

export function teamScoreboards(league, schedule, teamId) {
  const scoring = league.settings.scoringSettings;
  if (!scoring.scoringType?.includes("CATEGOR")) return [];
  const boards = [];
  for (const match of league.schedule) {
    if (!match.home || !match.away) continue;
    const isHome = match.home.teamId === teamId;
    if (!isHome && match.away.teamId !== teamId) continue;
    const current = match.matchupPeriodId === league.status.currentMatchupPeriod;
    const final = ["HOME", "AWAY", "TIE"].includes(match.winner);
    if (!current && !final) continue;
    const [mine, opponent] = isHome ? [match.home, match.away] : [match.away, match.home];
    const winner = isHome ? "HOME" : "AWAY";
    const outcomes = { [winner]: "Win", [isHome ? "AWAY" : "HOME"]: "Loss", TIE: "Tie" };
    boards.push({
      period: match.matchupPeriodId,
      dates: periodDates(league, schedule, match.matchupPeriodId),
      opponent: opponent.teamId,
      current,
      final,
      outcome: outcomes[match.winner] ?? null,
      categories: scoring.scoringItems.map(({ statId: id }) => {
        const key = categoryKeys.get(id);
        const decision = mine.cumulativeScore?.scoreByStat?.[id]?.result;
        return {
          key: key ?? String(id),
          mine: categoryScore(mine, id, key),
          opponent: categoryScore(opponent, id, key),
          result: final ? ({ WIN: "Win", LOSS: "Loss", TIE: "Tie" }[decision] ?? null) : null,
        };
      }),
    });
  }
  return boards.sort((a, b) => b.period - a.period);
}
