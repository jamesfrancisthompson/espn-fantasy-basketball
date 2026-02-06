from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Iterable, List, Optional

from espn_api.basketball import League

from src.api.cache import CacheSettings, load_json_cache, make_cache_key, write_json_cache
from src.config import get_cache_settings


def _to_json_safe(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, dict):
        return {str(k): _to_json_safe(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_to_json_safe(v) for v in value]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    if hasattr(value, "__dict__"):
        return _to_json_safe(value.__dict__)
    return str(value)


def _serialize_schedule(raw_schedule: Any) -> List[Dict[str, Any]]:
    if raw_schedule is None:
        return []
    if isinstance(raw_schedule, list):
        return [
            _to_json_safe(entry) if isinstance(entry, dict) else _to_json_safe(entry)
            for entry in raw_schedule
        ]
    return [_to_json_safe(raw_schedule)]


def _default_player_fetcher(league: League, player_id: int) -> Any:
    return league.player_info(playerId=player_id)


def fetch_player_schedules_for_roster(
    league: League,
    player_ids: Iterable[int],
    cache_settings: Optional[CacheSettings] = None,
    force_refresh: bool = False,
    player_fetcher: Optional[Any] = None,
) -> Dict[int, List[Dict[str, Any]]]:
    """
    Summary:
        Fetch per-player NBA schedules from ESPN and serialize them for caching.

    Args:
        league:
            ESPN League instance for the current season.
        player_ids:
            Iterable of ESPN player ids to fetch.
        cache_settings:
            Optional CacheSettings override.
        force_refresh:
            When True, bypass cache and fetch fresh data.
        player_fetcher:
            Optional callable for fetching a player by id (used for tests).

    Result:
        Dictionary keyed by player id containing serialized schedule lists.
    """
    settings = cache_settings or get_cache_settings()
    ids = sorted(int(pid) for pid in player_ids)
    cache_key = make_cache_key(
        ["player_schedule", str(getattr(league, "year", "")), ",".join(map(str, ids))]
    )

    if not force_refresh:
        cached = load_json_cache(cache_key, settings)
        if isinstance(cached, dict):
            return {
                int(k): v for k, v in cached.items() if isinstance(v, list)
            }

    fetcher = player_fetcher or _default_player_fetcher
    schedules: Dict[int, List[Dict[str, Any]]] = {}
    for player_id in ids:
        player = fetcher(league, player_id)
        raw_schedule = getattr(player, "schedule", None)
        schedules[player_id] = _serialize_schedule(raw_schedule)

    write_json_cache(cache_key, schedules, settings)
    return schedules
