from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import hashlib
import json
import time
from typing import Any, Iterable, Optional


@dataclass(frozen=True)
class CacheSettings:
    cache_dir: Path
    ttl_seconds: int
    enabled: bool = True


def make_cache_key(parts: Iterable[str]) -> str:
    """
    Summary:
        Build a stable cache key hash from a list of string parts.

    Args:
        parts:
            Iterable of strings that uniquely identify the cached payload.

    Result:
        Hex digest string suitable for filename usage.
    """
    joined = "|".join(str(p) for p in parts)
    return hashlib.sha256(joined.encode("utf-8")).hexdigest()


def _cache_path(cache_dir: Path, key: str) -> Path:
    return cache_dir / f"{key}.json"


def load_json_cache(
    key: str,
    settings: CacheSettings,
    now: Optional[float] = None,
) -> Optional[Any]:
    """
    Summary:
        Load a JSON payload from cache if the entry is still valid.

    Args:
        key:
            Cache key string (hashed).
        settings:
            CacheSettings defining directory, TTL, and enabled flag.
        now:
            Optional epoch time override for deterministic tests.

    Result:
        Cached payload if present and valid; otherwise None.
    """
    if not settings.enabled:
        return None

    cache_file = _cache_path(settings.cache_dir, key)
    if not cache_file.exists():
        return None

    try:
        raw = json.loads(cache_file.read_text())
    except (OSError, json.JSONDecodeError):
        return None

    cached_at = raw.get("cached_at")
    if cached_at is None:
        return None

    now_ts = time.time() if now is None else now
    if now_ts - float(cached_at) > settings.ttl_seconds:
        return None

    return raw.get("payload")


def write_json_cache(
    key: str,
    payload: Any,
    settings: CacheSettings,
    now: Optional[float] = None,
) -> None:
    """
    Summary:
        Write a JSON payload to cache with a timestamp.

    Args:
        key:
            Cache key string (hashed).
        payload:
            JSON-serializable payload to store.
        settings:
            CacheSettings defining directory, TTL, and enabled flag.
        now:
            Optional epoch time override for deterministic tests.

    Result:
        None. Writes the payload to disk when caching is enabled.
    """
    if not settings.enabled:
        return

    settings.cache_dir.mkdir(parents=True, exist_ok=True)
    cache_file = _cache_path(settings.cache_dir, key)
    now_ts = time.time() if now is None else now
    cache_file.write_text(json.dumps({"cached_at": now_ts, "payload": payload}))
