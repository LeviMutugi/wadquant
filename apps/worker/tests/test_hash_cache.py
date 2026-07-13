"""Tests for SHA-256 hash cache."""

from wadquant_brain.hash_cache import HashCache, config_sha256
from wadquant_brain.models import AlphaConfig


def test_config_sha256_stable():
    a = AlphaConfig(regular="rank(close)", decay=5)
    b = AlphaConfig(regular="rank(close)", decay=5)
    c = AlphaConfig(regular="rank(close)", decay=6)
    assert config_sha256(a) == config_sha256(b)
    assert config_sha256(a) != config_sha256(c)


def test_config_sha256_normalizes_whitespace():
    a = AlphaConfig(regular="rank( close )")
    b = AlphaConfig(regular="rank(close)")
    assert config_sha256(a) == config_sha256(b)


def test_hash_cache_memory_put_get():
    cache = HashCache()
    cfg = AlphaConfig(regular="ts_delta(close, 10)")
    h = cache.put_config(cfg, alpha_id="abc123", outcome="PASS", sharpe=1.5)
    assert cache.has(h)
    row = cache.get(h)
    assert row is not None
    assert row["alpha_id"] == "abc123"
    assert row["outcome"] == "PASS"
    assert abs(row["sharpe"] - 1.5) < 1e-9


def test_hash_cache_sqlite(tmp_path):
    db = tmp_path / "cache.db"
    cache = HashCache(db)
    cfg = AlphaConfig(regular="volume / adv20", region="USA")
    h = cache.put_config(cfg, alpha_id="x1", outcome="FAIL")
    cache.close()

    cache2 = HashCache(db)
    assert cache2.has(h)
    assert cache2.get(h)["alpha_id"] == "x1"
    cache2.close()


def test_different_settings_different_hash():
    a = AlphaConfig(regular="close", neutralization="MARKET")
    b = AlphaConfig(regular="close", neutralization="SUBINDUSTRY")
    assert config_sha256(a) != config_sha256(b)
