from typing import Dict, Any, List, Optional
from espn_api.basketball import League
from src.config import get_espn_credentials


def create_league_from_env(year_override: Optional[int] = None) -> League:
    """
    Summary:
        Create an authenticated ESPN League instance using environment variables.

    Args:
        None

    Result:
        An espn_api.basketball.League object authenticated using the
        ESPN_LEAGUE_ID, ESPN_YEAR, ESPN_S2, and ESPN_SWID environment variables.

    Raises:
        ValueError: If any required environment variables are missing or invalid.
    """
    creds = get_espn_credentials()
    league_id = creds["league_id"]
    year = year_override if year_override is not None else creds["year"]
    espn_s2 = creds["espn_s2"]
    swid = creds["swid"]

    effective = {
        "league_id": league_id,
        "year": year,
        "espn_s2": espn_s2,
        "swid": swid,
    }
    missing = [k for k, v in effective.items() if v is None]
    if missing:
        raise ValueError(
            f"Missing or invalid environment variables for ESPN credentials: {missing}"
        )

    return League(
        league_id=int(league_id),  # type: ignore[arg-type]
        year=year,                 # type: ignore[arg-type]
        espn_s2=espn_s2,
        swid=swid,
    )


def get_league_teams_summary(league: League) -> List[Dict[str, Any]]:
    """
    Summary:
        Build a simple summary of teams and their rosters from a League object.

    Args:
        league:
            An espn_api.basketball.League instance representing the fantasy league.

    Result:
        A list of dictionaries, one per team, where each dictionary includes:
            - "team_id": Integer ESPN team identifier.
            - "team_name": String team name.
            - "owner": String owner name if available, else None.
            - "roster": List of player dictionaries with keys:
                - "player_id": Integer player identifier.
                - "full_name": Player name string.
                - "pro_team": Real NBA team string code.
                - "position": Primary fantasy position string if available.
    """
    team_summaries: List[Dict[str, Any]] = []

    for team in league.teams:
        roster_info = []
        for player in team.roster:
            roster_info.append(
                {
                    "player_id": getattr(player, "player_id", None),
                    "full_name": getattr(player, "name", None),
                    "pro_team": getattr(player, "proTeam", None),
                    "position": getattr(player, "position", None),
                }
            )

        team_summaries.append(
            {
                "team_id": team.team_id,
                "team_name": team.team_name,
                "owner": getattr(team, "owner", None),
                "roster": roster_info,
            }
        )

    return team_summaries
