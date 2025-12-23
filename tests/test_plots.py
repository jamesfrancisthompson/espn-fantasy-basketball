from typing import Dict
from matplotlib.figure import Figure
from src.viz import plots


def test_plot_expected_matchup_bar_returns_figure() -> None:
    """
    Summary:
        Validate that plot_expected_matchup_bar returns a matplotlib
        Figure instance and can be called with minimal inputs.

    Args:
        None

    Result:
        A Figure object is created without raising any errors, and the
        object is suitable for rendering in a Streamlit application.
    """
    team_a_expected: Dict[str, float] = {
        "PTS": 400.0,
        "REB": 200.0,
        "AST": 120.0,
        "STL": 30.0,
        "BLK": 20.0,
        "3PM": 60.0,
        "FG_PCT": 0.48,
        "FT_PCT": 0.84,
        "TO": 70.0,
    }

    team_b_expected: Dict[str, float] = {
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

    fig = plots.plot_expected_matchup_bar(
        team_a_expected=team_a_expected,
        team_b_expected=team_b_expected,
        team_a_label="Team A",
        team_b_label="Team B",
    )

    assert isinstance(fig, Figure)
