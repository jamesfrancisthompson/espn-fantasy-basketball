from typing import Dict, Any, List
import math


NINE_CATEGORIES = [
    "PTS",
    "REB",
    "AST",
    "STL",
    "BLK",
    "3PM",
    "FG_PCT",
    "FT_PCT",
    "TO",
]


def compute_player_expected_weekly_stats(
    player_stats_window: Dict[str, Any],
    games_scheduled: int,
) -> Dict[str, float]:
    """
    Summary:
        Compute expected weekly category totals for a single player
        from per-game averages and the number of scheduled games.

    Args:
        player_stats_window:
            A dictionary containing per-game statistics for the player
            over a recent window (e.g., last 15 days). Expected to include
            at least the keys in NINE_CATEGORIES.
        games_scheduled:
            Integer number of NBA games that the player is expected to play
            in the scoring week.

    Result:
        A dictionary mapping category names to expected weekly totals.
        For counting stats (PTS, REB, etc.), this is per-game average
        multiplied by games_scheduled.
        For percentage categories (FG_PCT, FT_PCT), the value is copied
        directly from player_stats_window under the assumption that
        percentages remain stable across games.
    """
    expected: Dict[str, float] = {}
    for cat in NINE_CATEGORIES:
        value_raw = player_stats_window.get(cat, 0.0)
        try:
            value = float(value_raw)
        except (TypeError, ValueError):
            value = 0.0

        if cat in {"FG_PCT", "FT_PCT"}:
            expected[cat] = value
        else:
            expected[cat] = value * float(games_scheduled)

    return expected


def aggregate_team_expected_weekly_stats(
    roster_expected_stats: List[Dict[str, float]],
) -> Dict[str, float]:
    """
    Summary:
        Aggregate expected weekly category totals for an entire team.

    Args:
        roster_expected_stats:
            A list of dictionaries, one per player on the roster, where
            each dictionary maps category names (as in NINE_CATEGORIES)
            to expected weekly values for that player.

    Result:
        A single dictionary mapping each category name to the team's
        total expected weekly value, computed as the sum across all
        players in roster_expected_stats.
    """
    team_totals: Dict[str, float] = {cat: 0.0 for cat in NINE_CATEGORIES}

    for player_expected in roster_expected_stats:
        for cat in NINE_CATEGORIES:
            value = float(player_expected.get(cat, 0.0))
            team_totals[cat] += value

    return team_totals
