from typing import Dict, Literal
from src.features.stats_processing import NINE_CATEGORIES


MatchupWinner = Literal["team_a", "team_b", "tie"]


def compare_teams_expected_stats(
    team_a_expected: Dict[str, float],
    team_b_expected: Dict[str, float],
) -> Dict[str, MatchupWinner]:
    """
    Summary:
        Compare two teams' expected weekly statistics across all nine
        categories and determine the favored side for each category.

    Args:
        team_a_expected:
            Dictionary mapping category names to expected weekly values
            for Team A.
        team_b_expected:
            Dictionary mapping category names to expected weekly values
            for Team B.

    Result:
        A dictionary mapping category names to the favored team:
            - "team_a" if Team A is expected to win the category.
            - "team_b" if Team B is expected to win the category.
            - "tie" if the expected values are equal within a small tolerance.
    """
    results: Dict[str, MatchupWinner] = {}
    tol = 1e-6

    for cat in NINE_CATEGORIES:
        a_val = float(team_a_expected.get(cat, 0.0))
        b_val = float(team_b_expected.get(cat, 0.0))

        # Note: some leagues treat TO as "lower is better"
        if cat == "TO":
            if abs(a_val - b_val) <= tol:
                results[cat] = "tie"
            elif a_val < b_val:
                results[cat] = "team_a"
            else:
                results[cat] = "team_b"
        else:
            if abs(a_val - b_val) <= tol:
                results[cat] = "tie"
            elif a_val > b_val:
                results[cat] = "team_a"
            else:
                results[cat] = "team_b"

    return results
