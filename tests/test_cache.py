from src.api.cache import CacheSettings, load_json_cache, make_cache_key, write_json_cache


def test_cache_round_trip(tmp_path) -> None:
    settings = CacheSettings(cache_dir=tmp_path, ttl_seconds=60, enabled=True)
    key = make_cache_key(["player_stats", "2026", "15-day"])
    payload = {"123": {"PTS": 10.0}}

    write_json_cache(key, payload, settings, now=1000.0)
    loaded = load_json_cache(key, settings, now=1000.0)

    assert loaded == payload


def test_cache_expires(tmp_path) -> None:
    settings = CacheSettings(cache_dir=tmp_path, ttl_seconds=60, enabled=True)
    key = make_cache_key(["player_stats", "2026", "15-day"])
    payload = {"123": {"PTS": 10.0}}

    write_json_cache(key, payload, settings, now=1000.0)
    loaded = load_json_cache(key, settings, now=1101.0)

    assert loaded is None


def test_cache_disabled(tmp_path) -> None:
    settings = CacheSettings(cache_dir=tmp_path, ttl_seconds=60, enabled=False)
    key = make_cache_key(["player_stats", "2026", "15-day"])
    payload = {"123": {"PTS": 10.0}}

    write_json_cache(key, payload, settings, now=1000.0)
    loaded = load_json_cache(key, settings, now=1000.0)

    assert loaded is None
