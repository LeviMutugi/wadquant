"""Tests for distance-to-pass scoring."""

from wadquant_brain.models import AlphaResult, CheckOutcome, CheckResult
from wadquant_worker.pipeline.scoring import (
    aggregate_distance,
    distance_to_pass,
    score_alpha,
)


def _result(checks: list[CheckResult], **kwargs) -> AlphaResult:
    return AlphaResult(alpha_id="t1", checks=checks, **kwargs)


def test_pass_has_zero_distance():
    c = CheckResult("LOW_SHARPE", CheckOutcome.PASS, value=1.5, limit=1.25)
    d = distance_to_pass(c)
    assert d.distance == 0.0


def test_low_sharpe_distance():
    c = CheckResult("LOW_SHARPE", CheckOutcome.FAIL, value=0.5, limit=1.25)
    d = distance_to_pass(c)
    assert d.distance > 0
    # (1.25 - 0.5) / 1.25 = 0.6
    assert abs(d.distance - 0.6) < 1e-9
    assert 0 < d.fixability <= 1


def test_high_turnover_distance():
    c = CheckResult("HIGH_TURNOVER", CheckOutcome.FAIL, value=0.9, limit=0.7)
    d = distance_to_pass(c)
    assert d.distance > 0
    assert d.fixability > 0.5  # turnover is relatively fixable


def test_score_priority_orders_fixable():
    near = _result(
        [
            CheckResult("LOW_SHARPE", CheckOutcome.FAIL, value=1.2, limit=1.25),
            CheckResult("LOW_FITNESS", CheckOutcome.PASS, value=1.1, limit=1.0),
        ]
    )
    far = _result(
        [
            CheckResult("LOW_SHARPE", CheckOutcome.FAIL, value=0.1, limit=1.25),
            CheckResult("PROD_CORRELATION", CheckOutcome.FAIL, value=0.95, limit=0.7),
        ]
    )
    s_near = score_alpha(near)
    s_far = score_alpha(far)
    assert s_near.priority > 0
    assert s_far.priority > 0
    # near miss on sharpe should have positive priority; far has larger distance component
    assert aggregate_distance(far) > aggregate_distance(near)


def test_all_pass_priority_zero():
    r = _result(
        [
            CheckResult("LOW_SHARPE", CheckOutcome.PASS, 1.5, 1.25),
            CheckResult("LOW_FITNESS", CheckOutcome.PASS, 1.2, 1.0),
        ]
    )
    card = score_alpha(r)
    assert card.all_pass
    assert card.priority == 0.0


def test_error_check_high_fixability():
    c = CheckResult("SYNTAX", CheckOutcome.ERROR, message="bad op")
    d = distance_to_pass(c)
    assert d.distance >= 1.0
    assert d.fixability >= 0.8
