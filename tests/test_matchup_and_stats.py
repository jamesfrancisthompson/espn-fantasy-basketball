from typing import Dict
from src.features import stats_processing, matchup


def test_compute_player_expected_weekly_stats_counts_and_percentages() -> None:
    """
    Summary:
        Validate that compute_player_expected_weekly_stats correctly
        multiplies counting stats by games played while leaving
        percentage stats unchanged.

    Args:
        None

    Result:
        The expected dictionary contains scaled values for counting
        categories and unchanged values for percentage categories.
    """
    window_stats: Dict[str, float] = {
        "PTS": 20.0,
        "REB": 8.0,
        "AST": 5.0,
        "STL": 1.5,
        "BLK": 0.8,
        "3PM": 2.5,
        "FG_PCT": 0.47,
        "FT_PCT": 0.82,
        "TO": 2.0,
    }

    games = 4
    expected = stats_processing.compute_player_expected_weekly_stats(
        player_stats_window=window_stats,
        games_scheduled=games,
    )

    assert expected["PTS"] == 20.0 * 4
    assert expected["REB"] == 8.0 * 4
    assert expected["3PM"] == 2.5 * 4
    assert expected["FG_PCT"] == 0.47
    assert expected["FT_PCT"] == 0.82
    assert expected["TO"] == 2.0 * 4


def test_compare_teams_expected_stats_turnovers_inverted() -> None:
    """
    Summary:
        Ensure that compare_teams_expected_stats treats lower turnovers
        as better while using higher values for all other categories.

    Args:
        None

    Result:
        The function reports Team A as the winner for most categories
        where its expected value is higher, but chooses Team B for the
        turnovers category where a lower value is preferred.
    """
    team_a = {
        "PTS": 400.0,
        "REB": 200.0,
        "AST": 120.0,
        "STL": 30.0,
        "BLK": 20.0,
        "3PM": 60.0,
        "FG_PCT": 0.48,
        "FT_PCT": 0.84,
        "TO": 70.0,  # higher (worse) than Team B
    }

    team_b = {
        "PTS": 380.0,
        "REB": 190.0,
        "AST": 115.0,
        "STL": 28.0,
        "BLK": 18.0,
        "3PM": 55.0,
        "FG_PCT": 0.46,
        "FT_PCT": 0.80,
        "TO": 60.0,
    }

    results = matchup.compare_teams_expected_stats(team_a, team_b)

    for cat, winner in results.items():
        if cat == "TO":
            assert winner == "team_b"
        else:
            assert winner == "team_a"
