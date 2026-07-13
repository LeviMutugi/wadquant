"""Rate-limit pacer: never exceed BRAIN quota; stop at remaining <= floor."""

from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass

from wadquant_brain.models import RateLimitState

logger = logging.getLogger(__name__)


@dataclass
class PaceDecision:
    allowed: bool
    reason: str = ""
    sleep_seconds: float = 0.0


class RateLimitPacer:
    """
    Tracks X-Ratelimit-* headers and gates simulation submissions.

    Policy: never exceed limit; stop when remaining <= floor (default 1).
    On exhaust, callers should continue local generation/ranking and sleep until reset.
    """

    def __init__(self, floor: int = 1) -> None:
        self.floor = max(0, int(floor))
        self.state = RateLimitState()
        self._lock = threading.RLock()
        self._quota_exhausted_until: float | None = None

    def update(self, headers: dict | object) -> RateLimitState:
        with self._lock:
            self.state.update_from_headers(headers)
            if self.state.remaining is not None and self.state.remaining <= self.floor:
                reset = self.state.reset_seconds or 60.0
                self._quota_exhausted_until = time.time() + max(reset, 1.0)
                logger.warning(
                    "Rate limit floor reached (remaining=%s, floor=%s); pause %.0fs",
                    self.state.remaining,
                    self.floor,
                    reset,
                )
            return RateLimitState(
                limit=self.state.limit,
                remaining=self.state.remaining,
                reset_seconds=self.state.reset_seconds,
            )

    def can_simulate(self, cost: int = 1) -> PaceDecision:
        with self._lock:
            now = time.time()
            if self._quota_exhausted_until and now < self._quota_exhausted_until:
                sleep_for = self._quota_exhausted_until - now
                return PaceDecision(False, "quota_exhausted", sleep_for)

            if self._quota_exhausted_until and now >= self._quota_exhausted_until:
                self._quota_exhausted_until = None

            rem = self.state.remaining
            if rem is None:
                return PaceDecision(True, "unknown_remaining")

            if rem - cost < self.floor:
                reset = self.state.reset_seconds or 60.0
                self._quota_exhausted_until = now + max(reset, 1.0)
                return PaceDecision(False, "would_breach_floor", max(reset, 1.0))

            return PaceDecision(True, "ok")

    def wait_if_needed(self, cost: int = 1) -> PaceDecision:
        decision = self.can_simulate(cost)
        if not decision.allowed and decision.sleep_seconds > 0:
            logger.info("Sleeping %.1fs for rate-limit reset (%s)", decision.sleep_seconds, decision.reason)
            time.sleep(min(decision.sleep_seconds, 3600.0))
            with self._lock:
                self._quota_exhausted_until = None
            return self.can_simulate(cost)
        return decision

    def mark_exhausted(self, reset_seconds: float | None = None) -> None:
        with self._lock:
            reset = reset_seconds if reset_seconds is not None else (self.state.reset_seconds or 60.0)
            self._quota_exhausted_until = time.time() + max(float(reset), 1.0)
            if self.state.remaining is None or self.state.remaining > self.floor:
                self.state.remaining = self.floor

    def snapshot(self) -> dict:
        with self._lock:
            return {
                "limit": self.state.limit,
                "remaining": self.state.remaining,
                "reset_seconds": self.state.reset_seconds,
                "floor": self.floor,
                "exhausted_until": self._quota_exhausted_until,
            }
