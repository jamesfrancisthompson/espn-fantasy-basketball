from __future__ import annotations

from typing import Any, Dict, Iterable, Optional

from espn_api.basketball import League

from src.api.cache import CacheSettings, load_json_cache, make_cache_key, write_json_cache
from src.config import get_cache_settings
from src.features.stats_processing import NINE_CATEGORIES


def _normalize_category_key(key: str) -> str:
    cleaned = key.strip().upper()
    if cleaned in {"FG%", "FG_PCT", "FGP"}:
        return "FG_PCT"
    if cleaned in {"FT%", "FT_PCT", "FTP"}:
        return "FT_PCT"
    if cleaned in {"3PM", "3PTM", "FG3M"}:
        return "3PM"
    return cleaned


def _extract_category_stats(payload: Any) -> Optional[Dict[str, float]]:
    if payload is None:
        return None

    if isinstance(payload, dict):
        # Prefer per-game / average stats if available
        for key in ("avg", "average", "per_game", "perGame"):
            if key in payload and isinstance(payload[key], dict):
                payload = payload[key]
                break

        results: Dict[str, float] = {}
        for cat in NINE_CATEGORIES:
            value = None
            for raw_key, raw_val in payload.items():
                if _normalize_category_key(str(raw_key)) == cat:
                    value = raw_val
                    break
            if value is not None:
                try:
                    results[cat] = float(value)
                except (TypeError, ValueError):
                    results[cat] = 0.0
        return results if results else None

    return None


def _extract_stats_from_payload(stats: Any) -> Optional[Dict[str, float]]:
    if isinstance(stats, list):
        for entry in stats:
            if not isinstance(entry, dict):
                continue
            payload = entry.get("stats") or entry.get("total") or entry.get("avg")
            extracted = _extract_category_stats(payload)
            if extracted:
                return extracted
        return None

    if isinstance(stats, dict):
        # Attempt to parse top-level payload
        extracted = _extract_category_stats(stats)
        if extracted:
            return extracted

        # Try nested dicts if present
        for value in stats.values():
            extracted = _extract_category_stats(value)
            if extracted:
                return extracted

    return None


def extract_stats_from_player(player: Any) -> Optional[Dict[str, float]]:
    stats = getattr(player, "stats", None)
    if stats is None:
        return None
    return _extract_stats_from_payload(stats)


def _default_player_fetcher(league: League, player_id: int) -> Any:
    return league.player_info(playerId=player_id)


def fetch_player_stats_for_roster(
    league: League,
    player_ids: Iterable[int],
    cache_settings: Optional[CacheSettings] = None,
    force_refresh: bool = False,
    player_fetcher: Optional[Any] = None,
) -> Dict[int, Dict[str, float]]:
    """
    Summary:
        Fetch per-player stats from ESPN for a specific window and season.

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
        Dictionary keyed by player id containing extracted stat dicts.
    """
    settings = cache_settings or get_cache_settings()
    ids = sorted(int(pid) for pid in player_ids)
    cache_key = make_cache_key(
        ["player_stats", str(getattr(league, "year", "")), ",".join(map(str, ids))]
    )

    if not force_refresh:
        cached = load_json_cache(cache_key, settings)
        if isinstance(cached, dict):
            return {
                int(k): v for k, v in cached.items() if isinstance(v, dict)
            }

    fetcher = player_fetcher or _default_player_fetcher

    stats_by_player: Dict[int, Dict[str, float]] = {}
    for player_id in ids:
        player = fetcher(league, player_id)
        extracted = extract_stats_from_player(player)
        if extracted:
            stats_by_player[player_id] = extracted

    write_json_cache(cache_key, stats_by_player, settings)
    return stats_by_player
