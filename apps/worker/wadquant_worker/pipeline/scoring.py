"""Score alphas using BRAIN is.checks only — PASS/FAIL authoritative."""

from __future__ import annotations

from dataclasses import dataclass

from wadquant_brain.models import AlphaResult, CheckOutcome, CheckResult


# Typical BRAIN consultant cutoffs (used for distance when limit missing)
DEFAULT_LIMITS: dict[str, tuple[str, float]] = {
    # name -> (direction, default_limit)  direction: "min" means value should be >= limit
    "LOW_SHARPE": ("min", 1.25),
    "LOW_FITNESS": ("min", 1.0),
    "HIGH_TURNOVER": ("max", 0.70),
    "LOW_SUB_UNIVERSE_SHARPE": ("min", 0.55),
    "CONCENTRATED_WEIGHT": ("pass_only", 0.0),
    "SELF_CORRELATION": ("max", 0.7),
    "PROD_CORRELATION": ("max", 0.7),
}


@dataclass
class CheckDistance:
    name: str
    result: CheckOutcome
    distance: float  # 0 = at/pass limit; higher = farther from pass
    fixability: float  # 0..1 heuristic
    value: float | None = None
    limit: float | None = None


@dataclass
class ScoreCard:
    alpha_id: str
    all_pass: bool
    failed: list[CheckDistance]
    priority: float  # distance_to_pass * fixability aggregate — higher = refine first
    distances: list[CheckDistance]


def distance_to_pass(check: CheckResult) -> CheckDistance:
    """
    Compute how far a check is from PASS and a fixability heuristic.

    FAIL checks with numeric value/limit get continuous distance;
    PASS → distance 0; ERROR/UNKNOWN → high distance, low fixability.
    """
    name = check.name.upper()
    meta = DEFAULT_LIMITS.get(name, ("min", 0.0))
    direction, default_limit = meta
    limit = check.limit if check.limit is not None else default_limit
    value = check.value

    if check.result == CheckOutcome.PASS or check.result == CheckOutcome.WARNING:
        return CheckDistance(name, check.result, 0.0, 0.0, value, limit)

    if check.result == CheckOutcome.ERROR:
        return CheckDistance(name, check.result, 10.0, 0.9, value, limit)  # syntax often fixable

    # FAIL / UNKNOWN
    if direction == "pass_only" or value is None:
        # Binary fail — moderate distance, medium fixability
        return CheckDistance(name, check.result, 1.0, 0.4, value, limit)

    if direction == "min":
        # need value >= limit
        gap = max(0.0, float(limit) - float(value))
        # normalize by limit magnitude
        denom = abs(float(limit)) if limit else 1.0
        dist = gap / denom
    else:  # max
        gap = max(0.0, float(value) - float(limit))
        denom = abs(float(limit)) if limit else 1.0
        dist = gap / denom

    fixability = _fixability(name, dist)
    return CheckDistance(name, check.result, dist, fixability, value, limit)


def _fixability(name: str, dist: float) -> float:
    """Heuristic: some failures are easier to mutate away than others."""
    easy = {
        "HIGH_TURNOVER": 0.85,  # increase decay / lookback
        "LOW_SHARPE": 0.55,
        "LOW_FITNESS": 0.5,
        "LOW_SUB_UNIVERSE_SHARPE": 0.45,
        "CONCENTRATED_WEIGHT": 0.35,
        "SELF_CORRELATION": 0.25,
        "PROD_CORRELATION": 0.2,
    }
    base = easy.get(name, 0.4)
    # Closer failures are more fixable
    proximity = 1.0 / (1.0 + dist)
    return min(1.0, base * 0.5 + proximity * 0.5)


def score_alpha(result: AlphaResult) -> ScoreCard:
    distances = [distance_to_pass(c) for c in result.checks]
    failed = [d for d in distances if d.result == CheckOutcome.FAIL or d.result == CheckOutcome.ERROR]
    # Priority for refine: sum(distance * fixability) — higher = more promising to refine
    priority = sum(d.distance * d.fixability for d in failed)
    # If nothing failed but not all pass (empty checks), low priority
    all_pass = result.all_pass
    if all_pass:
        priority = 0.0
    return ScoreCard(
        alpha_id=result.alpha_id,
        all_pass=all_pass,
        failed=failed,
        priority=priority,
        distances=distances,
    )


def is_syntax_failure(result: AlphaResult) -> bool:
    if result.error:
        return True
    return any(c.result == CheckOutcome.ERROR for c in result.checks)


def aggregate_distance(result: AlphaResult) -> float:
    card = score_alpha(result)
    return sum(d.distance for d in card.failed)
