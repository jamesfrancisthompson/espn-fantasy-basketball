from typing import Dict, Any
import pytest
from src.api import espn_client


class DummyLeague:
    """
    Summary:
        Simple stand-in for the espn_api.basketball.League class used
        to validate that create_league_from_env passes the expected
        parameters without performing any network calls.

    Args:
        league_id:
            Integer identifier for the fantasy league.
        year:
            Integer scoring season year.
        espn_s2:
            ESPN authentication cookie string.
        swid:
            ESPN SWID identifier string.

    Result:
        An instance storing the input arguments for later inspection.
    """

    def __init__(
        self,
        league_id: int,
        year: int,
        espn_s2: str,
        swid: str,
    ) -> None:
        self.league_id = league_id
        self.year = year
        self.espn_s2 = espn_s2
        self.swid = swid


def test_create_league_from_env_raises_on_missing_credentials(monkeypatch) -> None:
    """
    Summary:
        Ensure that create_league_from_env raises a ValueError when one
        or more required environment variables are missing.

    Args:
        monkeypatch:
            Pytest fixture used to override get_espn_credentials for
            this test.

    Result:
        A ValueError is raised containing the name of the missing
        environment variable.
    """
    def fake_get_creds() -> Dict[str, Any]:
        return {
            "league_id": None,
            "year": 2025,
            "espn_s2": "dummy_s2",
            "swid": "{DUMMY-SWID}",
        }

    monkeypatch.setattr(espn_client, "get_espn_credentials", fake_get_creds)

    with pytest.raises(ValueError) as excinfo:
        _ = espn_client.create_league_from_env()

    assert "ESPN" in str(excinfo.value)


def test_create_league_from_env_uses_league_constructor(monkeypatch) -> None:
    """
    Summary:
        Verify that create_league_from_env passes the correct arguments
        into the League constructor when credentials are available.

    Args:
        monkeypatch:
            Pytest fixture used to stub out get_espn_credentials and
            the League class within the espn_client module.

    Result:
        The returned object is an instance of DummyLeague with fields
        that match the mocked credential values.
    """
    def fake_get_creds() -> Dict[str, Any]:
        return {
            "league_id": "123456",
            "year": 2025,
            "espn_s2": "dummy_s2",
            "swid": "{DUMMY-SWID}",
        }

    monkeypatch.setattr(espn_client, "get_espn_credentials", fake_get_creds)
    monkeypatch.setattr(espn_client, "League", DummyLeague)

    league = espn_client.create_league_from_env()

    assert isinstance(league, DummyLeague)
    assert league.league_id == 123456
    assert league.year == 2025
    assert league.espn_s2 == "dummy_s2"
    assert league.swid == "{DUMMY-SWID}"