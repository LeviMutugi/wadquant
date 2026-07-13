"""Typed models for BRAIN API interactions."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any


class CheckOutcome(str, Enum):
    PASS = "PASS"
    FAIL = "FAIL"
    WARNING = "WARNING"
    PENDING = "PENDING"
    ERROR = "ERROR"
    UNKNOWN = "UNKNOWN"


@dataclass
class AuthResult:
    ok: bool
    persona_required: bool = False
    persona_url: str | None = None
    message: str = ""
    user: dict[str, Any] | None = None


@dataclass
class RateLimitState:
    limit: int | None = None
    remaining: int | None = None
    reset_seconds: float | None = None

    @property
    def exhausted(self) -> bool:
        return self.remaining is not None and self.remaining <= 1

    def update_from_headers(self, headers: dict[str, str] | Any) -> None:
        def _get(key: str) -> str | None:
            for k, v in headers.items():
                if k.lower() == key.lower():
                    return str(v)
            return None

        lim = _get("X-Ratelimit-Limit")
        rem = _get("X-Ratelimit-Remaining")
        reset = _get("X-Ratelimit-Reset")
        if lim is not None:
            try:
                self.limit = int(float(lim))
            except ValueError:
                pass
        if rem is not None:
            try:
                self.remaining = int(float(rem))
            except ValueError:
                pass
        if reset is not None:
            try:
                self.reset_seconds = float(reset)
            except ValueError:
                pass


@dataclass
class CheckResult:
    name: str
    result: CheckOutcome
    value: float | None = None
    limit: float | None = None
    message: str | None = None
    raw: dict[str, Any] = field(default_factory=dict)

    @classmethod
    def from_api(cls, item: dict[str, Any]) -> CheckResult:
        raw_result = str(item.get("result", "UNKNOWN")).upper()
        try:
            outcome = CheckOutcome(raw_result)
        except ValueError:
            outcome = CheckOutcome.UNKNOWN
        value = item.get("value")
        limit = item.get("limit")
        try:
            value_f = float(value) if value is not None and not isinstance(value, (dict, list)) else None
        except (TypeError, ValueError):
            value_f = None
        try:
            limit_f = float(limit) if limit is not None and not isinstance(limit, (dict, list)) else None
        except (TypeError, ValueError):
            limit_f = None
        return cls(
            name=str(item.get("name", item.get("test", "UNKNOWN"))),
            result=outcome,
            value=value_f,
            limit=limit_f,
            message=item.get("message"),
            raw=item,
        )


@dataclass
class AlphaConfig:
    """Canonical simulation payload."""

    regular: str
    alpha_type: str = "REGULAR"
    instrument_type: str = "EQUITY"
    region: str = "USA"
    universe: str = "TOP3000"
    delay: int = 1
    decay: int = 0
    neutralization: str = "SUBINDUSTRY"
    truncation: float = 0.08
    pasteurization: str = "ON"
    test_period: str = "P0Y0M0D"
    unit_handling: str = "VERIFY"
    nan_handling: str = "OFF"
    language: str = "FASTEXPR"
    visualization: bool = False
    max_trade: str | None = None
    selection: str | None = None
    combo: str | None = None
    selection_handling: str = "POSITIVE"
    selection_limit: int = 100
    metadata: dict[str, Any] = field(default_factory=dict)

    def to_simulation_payload(self) -> dict[str, Any]:
        settings: dict[str, Any] = {
            "instrumentType": self.instrument_type,
            "region": self.region,
            "universe": self.universe,
            "delay": self.delay,
            "decay": self.decay,
            "neutralization": self.neutralization,
            "truncation": self.truncation,
            "pasteurization": self.pasteurization,
            "testPeriod": self.test_period,
            "unitHandling": self.unit_handling,
            "nanHandling": self.nan_handling,
            "language": self.language,
            "visualization": self.visualization,
        }
        if self.max_trade is not None:
            settings["maxTrade"] = self.max_trade

        if self.alpha_type.upper() == "SUPER":
            settings["selectionHandling"] = self.selection_handling
            settings["selectionLimit"] = self.selection_limit
            return {
                "type": "SUPER",
                "settings": settings,
                "selection": self.selection or "",
                "combo": self.combo or "",
            }
        return {
            "type": "REGULAR",
            "settings": settings,
            "regular": self.regular,
        }

    def canonical_dict(self) -> dict[str, Any]:
        """Stable dict for hashing (settings + expression only)."""
        base = {
            "type": self.alpha_type.upper(),
            "regular": _normalize_expr(self.regular),
            "settings": {
                "instrumentType": self.instrument_type,
                "region": self.region,
                "universe": self.universe,
                "delay": int(self.delay),
                "decay": int(self.decay),
                "neutralization": self.neutralization,
                "truncation": float(self.truncation),
                "pasteurization": self.pasteurization,
                "testPeriod": self.test_period,
                "unitHandling": self.unit_handling,
                "nanHandling": self.nan_handling,
                "language": self.language,
            },
        }
        if self.max_trade is not None:
            base["settings"]["maxTrade"] = self.max_trade
        if self.alpha_type.upper() == "SUPER":
            base["selection"] = _normalize_expr(self.selection or "")
            base["combo"] = _normalize_expr(self.combo or "")
            base["settings"]["selectionHandling"] = self.selection_handling
            base["settings"]["selectionLimit"] = self.selection_limit
        return base


def _normalize_expr(expr: str) -> str:
    """Collapse whitespace and strip spaces around punctuation for stable hashing."""
    import re

    s = " ".join(expr.strip().split())
    s = re.sub(r"\s*([(),+\-*/^%<>=!|&])\s*", r"\1", s)
    # Restore space around binary words if ever present; keep compact form
    return s


@dataclass
class AlphaResult:
    alpha_id: str
    sharpe: float | None = None
    fitness: float | None = None
    turnover: float | None = None
    returns: float | None = None
    drawdown: float | None = None
    margin: float | None = None
    checks: list[CheckResult] = field(default_factory=list)
    raw: dict[str, Any] = field(default_factory=dict)
    config: AlphaConfig | None = None
    error: str | None = None

    @property
    def all_pass(self) -> bool:
        if not self.checks:
            return False
        return all(c.result == CheckOutcome.PASS for c in self.checks if c.result != CheckOutcome.WARNING)

    @property
    def failed_checks(self) -> list[CheckResult]:
        return [c for c in self.checks if c.result == CheckOutcome.FAIL]

    @classmethod
    def from_api(cls, data: dict[str, Any], config: AlphaConfig | None = None) -> AlphaResult:
        is_block = data.get("is") or {}
        checks_raw = is_block.get("checks") or []
        checks = [CheckResult.from_api(c) for c in checks_raw]
        return cls(
            alpha_id=str(data.get("id", "")),
            sharpe=_maybe_float(is_block.get("sharpe")),
            fitness=_maybe_float(is_block.get("fitness")),
            turnover=_maybe_float(is_block.get("turnover")),
            returns=_maybe_float(is_block.get("returns")),
            drawdown=_maybe_float(is_block.get("drawdown")),
            margin=_maybe_float(is_block.get("margin")),
            checks=checks,
            raw=data,
            config=config,
        )


def _maybe_float(v: Any) -> float | None:
    if v is None:
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


@dataclass
class SimulationResult:
    completed: bool
    alpha: AlphaResult | None = None
    alphas: list[AlphaResult] = field(default_factory=list)
    error: str | None = None
    progress: float | None = None
