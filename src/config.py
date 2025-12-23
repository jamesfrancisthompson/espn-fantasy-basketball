import os
from typing import Optional, Dict


def get_espn_credentials() -> Dict[str, Optional[str]]:
    """
    Summary:
        Retrieve ESPN fantasy credentials from environment variables.

    Args:
        None

    Result:
        A dictionary containing the following keys:
            - "league_id": The ESPN league identifier as a string or None.
            - "year": The scoring season year as an integer or None if not set/invalid.
            - "espn_s2": The espn_s2 cookie value used for authentication, or None.
            - "swid": The swid cookie value used for authentication, or None.
    """
    league_id = os.environ.get("ESPN_LEAGUE_ID")
    year_raw = os.environ.get("ESPN_YEAR")
    espn_s2 = os.environ.get("ESPN_S2")
    swid = os.environ.get("ESPN_SWID")

    year: Optional[int]
    try:
        year = int(year_raw) if year_raw is not None else None
    except ValueError:
        year = None

    return {
        "league_id": league_id,
        "year": year,
        "espn_s2": espn_s2,
        "swid": swid,
    }
