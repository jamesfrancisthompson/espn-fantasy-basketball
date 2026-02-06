import os
from pathlib import Path
from typing import Optional, Dict, Any

from src.api.cache import CacheSettings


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


def _parse_bool(value: Any, default: bool = False) -> bool:
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    text = str(value).strip().lower()
    if text in {"1", "true", "yes", "y", "on"}:
        return True
    if text in {"0", "false", "no", "n", "off"}:
        return False
    return default


def _parse_int(value: Any, default: int) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def get_cache_settings() -> CacheSettings:
    """
    Summary:
        Retrieve cache settings for ESPN API responses.

    Args:
        None

    Result:
        CacheSettings instance with directory, TTL, and enabled flag.
    """
    enabled = _parse_bool(os.environ.get("ESPN_CACHE_ENABLED", "true"), default=True)
    ttl_seconds = _parse_int(os.environ.get("ESPN_CACHE_TTL_SECONDS"), default=21600)
    cache_dir = Path(os.environ.get("ESPN_CACHE_DIR", "data/cache"))
    return CacheSettings(cache_dir=cache_dir, ttl_seconds=ttl_seconds, enabled=enabled)
