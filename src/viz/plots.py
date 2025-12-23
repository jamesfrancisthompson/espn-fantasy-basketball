from typing import Dict
import pandas as pd
import seaborn as sns
import matplotlib.pyplot as plt


def plot_expected_matchup_bar(
    team_a_expected: Dict[str, float],
    team_b_expected: Dict[str, float],
    team_a_label: str,
    team_b_label: str,
) -> plt.Figure:
    """
    Summary:
        Create a bar plot comparing two teams' expected weekly totals
        across all nine categories using seaborn.

    Args:
        team_a_expected:
            Dictionary of expected weekly values for Team A by category.
        team_b_expected:
            Dictionary of expected weekly values for Team B by category.
        team_a_label:
            String label for Team A to display in the plot legend.
        team_b_label:
            String label for Team B to display in the plot legend.

    Result:
        A matplotlib Figure object containing a grouped bar chart that
        shows both teams' expected weekly values for each category.
    """
    data = []
    for cat, a_val in team_a_expected.items():
        b_val = float(team_b_expected.get(cat, 0.0))
        data.append({"category": cat, "team": team_a_label, "value": float(a_val)})
        data.append({"category": cat, "team": team_b_label, "value": b_val})

    df = pd.DataFrame(data)

    fig, ax = plt.subplots(figsize=(10, 5))
    sns.barplot(data=df, x="category", y="value", hue="team", ax=ax)
    ax.set_title("Expected Weekly Matchup: Category Comparison")
    ax.set_ylabel("Expected Value")
    ax.set_xlabel("Category")
    ax.tick_params(axis="x", rotation=45)

    fig.tight_layout()
    return fig
