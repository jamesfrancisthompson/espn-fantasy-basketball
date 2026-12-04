// Frozen, synthetic predictions for testing a run of settled category ties.
export function calibrationHistory() {
  function model(homeWins, awayWins) {
    const counts = { a: homeWins, b: awayWins, tie: 10 - homeWins - awayWins, na: 0 };
    return {
      input: { categories: ["pts"] },
      prediction: { trials: 10, categories: { pts: counts }, outcomes: counts },
      baseline: { categories: { pts: "tie" }, outcome: "tie" },
    };
  }

  const forecasts = Array.from({ length: 20 }, (_, id) => ({
    id, home: 1, away: 2, dates: { end: "2026-11-29" },
    ...model(8, 1), variants: { 7: model(1, 8), 15: model(1, 1) },
  }));
  const finals = forecasts.map(({ id }) => ({
    id, winner: "TIE", away: { teamId: 2 },
    home: { teamId: 1, cumulativeScore: { scoreByStat: { 0: { result: "TIE" } } } },
  }));
  return { forecasts, finals };
}
