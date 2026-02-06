import os
from typing import Dict, Any
from src import config


def _set_env(env: Dict[str, str]) -> None:
    """
    Summary:
        Helper function to apply a dictionary of environment variables.

    Args:
        env:
            A dictionary mapping environment variable names to values
            that should be set for the duration of a test.

    Result:
        The provided environment variables are applied to os.environ.
        Existing entries with the same keys are overwritten.
    """
    for key, value in env.items():
        os.environ[key] = value


def test_get_espn_credentials_returns_expected_dict(monkeypatch) -> None:
    """
    Summary:
        Verify that get_espn_credentials returns the correct dictionary
        when all expected environment variables are present and valid.

    Args:
        monkeypatch:
            Pytest fixture used to isolate environment variable changes
            within this test.

    Result:
        The function under test returns a dictionary containing the
        configured league id, year, espn_s2, and swid values with the
        year converted to an integer.
    """
    env_values = {
        "ESPN_LEAGUE_ID": "123456",
        "ESPN_YEAR": "2025",
        "ESPN_S2": "dummy_s2",
        "ESPN_SWID": "{DUMMY-SWID}",
    }

    def fake_getenv(name: str, default: Any = None) -> Any:
        return env_values.get(name, default)

    monkeypatch.setattr(config.os, "environ", env_values, raising=False)

    creds = config.get_espn_credentials()

    assert creds["league_id"] == "123456"
    assert creds["year"] == 2025
    assert creds["espn_s2"] == "dummy_s2"
    assert creds["swid"] == "{DUMMY-SWID}"


def test_get_cache_settings_defaults(monkeypatch) -> None:
    """
    Summary:
        Verify default cache settings when no environment variables
        are provided.
    """
    monkeypatch.setattr(config.os, "environ", {}, raising=False)
    settings = config.get_cache_settings()
    assert settings.enabled is True
    assert settings.ttl_seconds == 21600
    assert str(settings.cache_dir).endswith("data/cache")
