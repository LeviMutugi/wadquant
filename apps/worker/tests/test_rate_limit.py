"""Tests for rate-limit pacer."""

from wadquant_brain.rate_limit import RateLimitPacer


def test_allows_when_unknown():
    p = RateLimitPacer(floor=1)
    d = p.can_simulate(1)
    assert d.allowed


def test_stops_at_floor():
    p = RateLimitPacer(floor=1)
    p.update({"X-Ratelimit-Limit": "100", "X-Ratelimit-Remaining": "1", "X-Ratelimit-Reset": "10"})
    d = p.can_simulate(1)
    assert not d.allowed
    assert d.reason in ("quota_exhausted", "would_breach_floor")


def test_allows_above_floor():
    p = RateLimitPacer(floor=1)
    p.update({"X-Ratelimit-Limit": "100", "X-Ratelimit-Remaining": "5", "X-Ratelimit-Reset": "100"})
    d = p.can_simulate(2)
    assert d.allowed


def test_would_breach_with_cost():
    p = RateLimitPacer(floor=1)
    p.update({"X-Ratelimit-Limit": "100", "X-Ratelimit-Remaining": "3", "X-Ratelimit-Reset": "50"})
    # cost 3 → remaining after = 0 < floor 1
    d = p.can_simulate(3)
    assert not d.allowed


def test_mark_exhausted():
    p = RateLimitPacer(floor=1)
    p.update({"X-Ratelimit-Remaining": "50", "X-Ratelimit-Reset": "1"})
    p.mark_exhausted(0.01)
    d = p.can_simulate(1)
    assert not d.allowed


def test_snapshot():
    p = RateLimitPacer(floor=1)
    p.update({"X-Ratelimit-Limit": "200", "X-Ratelimit-Remaining": "40", "X-Ratelimit-Reset": "3600"})
    snap = p.snapshot()
    assert snap["limit"] == 200
    assert snap["remaining"] == 40
    assert snap["floor"] == 1
