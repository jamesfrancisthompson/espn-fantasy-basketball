from typing import Dict, List, Tuple
import numpy as np
from src.features.stats_processing import NINE_CATEGORIES


def simulate_week_for_team(
    per_game_means: Dict[str, float],
    per_game_stds: Dict[str, float],
    games_scheduled: int,
    n_sim: int,
) -> Dict[str, np.ndarray]:
    """
    Summary:
        Simulate weekly totals for a single team across all categories,
        using independent normal distributions per category and game.

    Args:
        per_game_means:
            Dictionary mapping category names to per-game mean values
            for the team as a whole.
        per_game_stds:
            Dictionary mapping category names to per-game standard deviations
            for the team as a whole.
        games_scheduled:
            Integer number of games the team is expected to play during
            the scoring week.
        n_sim:
            Integer number of Monte Carlo simulations to run.

    Result:
        A dictionary mapping category names to a NumPy array of length n_sim,
        where each element is a simulated weekly total for that category.
    """
    results: Dict[str, np.ndarray] = {}

    for cat in NINE_CATEGORIES:
        mean = float(per_game_means.get(cat, 0.0))
        std = float(per_game_stds.get(cat, 0.0))

        if cat in {"FG_PCT", "FT_PCT"}:
            # Simplified approach: treat percentage as stable with small noise.
            pct_samples = np.random.normal(loc=mean, scale=std, size=n_sim)
            results[cat] = pct_samples
        else:
            game_samples = np.random.normal(
                loc=mean, scale=std, size=(n_sim, games_scheduled)
            )
            weekly_totals = game_samples.sum(axis=1)
            results[cat] = weekly_totals

    return results


def compute_head_to_head_win_probabilities(
    team_a_sim: Dict[str, np.ndarray],
    team_b_sim: Dict[str, np.ndarray],
) -> Dict[str, float]:
    """
    Summary:
        Compute win probabilities per category for Team A in a head-to-head
        Monte Carlo simulation.

    Args:
        team_a_sim:
            Dictionary mapping category names to arrays of simulated weekly
            totals for Team A.
        team_b_sim:
            Dictionary mapping category names to arrays of simulated weekly
            totals for Team B.

    Result:
        A dictionary mapping category names to the probability that Team A
        wins the category in a random simulated week. For turnovers (TO),
        lower values are considered better when comparing simulations.
    """
    win_probs: Dict[str, float] = {}
    n_cat = len(NINE_CATEGORIES)

    for cat in NINE_CATEGORIES:
        a_vals = team_a_sim[cat]
        b_vals = team_b_sim[cat]

        if a_vals.shape != b_vals.shape:
            raise ValueError(f"Shape mismatch in simulations for category {cat}.")

        if cat == "TO":
            wins = (a_vals < b_vals).mean()
        else:
            wins = (a_vals > b_vals).mean()

        win_probs[cat] = float(wins)

    return win_probs
