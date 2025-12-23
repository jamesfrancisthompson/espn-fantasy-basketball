from typing import List, Dict, Any
import streamlit as st
from src.api.espn_client import create_league_from_env, get_league_teams_summary
from src.features.stats_processing import aggregate_team_expected_weekly_stats
from src.features.matchup import compare_teams_expected_stats
from src.viz.plots import plot_expected_matchup_bar


def main() -> None:
    """
    Summary:
        Main entry point for the Streamlit app that compares expected weekly
        fantasy basketball matchup outcomes in a head-to-head 9-category league.

    Args:
        None

    Result:
        Renders an interactive web UI in Streamlit that allows the user to:
            - Load ESPN league and team data from environment variables.
            - Select two teams to compare.
            - Display expected weekly category totals and a bar chart.
    """
    st.title("NBA Fantasy Head-to-Head 9-Category Matchup Explorer")

    with st.sidebar:
        st.header("League Settings")
        if st.button("Load League Info"):
            st.session_state["league_loaded"] = True

    if not st.session_state.get("league_loaded"):
        st.info("Use the sidebar to load league info from environment variables.")
        return

    league = create_league_from_env()
    teams_summary = get_league_teams_summary(league)

    team_names = [t["team_name"] for t in teams_summary]
    team_a_name = st.selectbox("Select Team A", team_names, index=0)
    team_b_name = st.selectbox("Select Team B", team_names, index=1)

    # TODO: integrate real schedule + per-player stats; for now this is placeholder.
    st.warning("Expected values are not yet wired to real per-player stats and schedule.")
    st.write("This UI will be fully powered once we connect steps 4 and 6.")

    # You will later:
    # - Build team_a_expected, team_b_expected from schedule + player stats
    # - Plot with seaborn+Streamlit
    # Example placeholder:
    # fig = plot_expected_matchup_bar(team_a_expected, team_b_expected, team_a_name, team_b_name)
    # st.pyplot(fig)


if __name__ == "__main__":
    main()
