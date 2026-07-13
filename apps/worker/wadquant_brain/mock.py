"""Mock BRAIN backend for offline pipeline testing (BRAIN_MOCK=1)."""

from __future__ import annotations

import hashlib
import random
import uuid
from typing import Any

from wadquant_brain.models import (
    AlphaConfig,
    AuthResult,
    CheckOutcome,
    CheckResult,
)


def _seed_from(expr: str) -> int:
    return int(hashlib.sha256(expr.encode()).hexdigest()[:8], 16)


def _plausible_metrics(config: AlphaConfig) -> dict[str, Any]:
    rng = random.Random(_seed_from(config.regular + str(config.decay)))
    # Deterministic but varied outcomes based on expression content
    base = abs(_seed_from(config.regular)) % 1000 / 1000.0
    sharpe = round(0.4 + base * 1.6 + (config.decay % 7) * 0.05, 4)
    fitness = round(0.3 + base * 1.4, 4)
    turnover = round(0.05 + (1 - base) * 0.5, 4)

    # Certain patterns force fail / pass for tests
    expr_l = config.regular.lower()
    if "force_pass" in expr_l:
        sharpe, fitness, turnover = 1.8, 1.5, 0.12
    elif "force_fail" in expr_l:
        sharpe, fitness, turnover = 0.3, 0.2, 0.85
    elif "syntax_error" in expr_l:
        return {"error": "Invalid operator pairing at line 1"}

    checks = [
        CheckResult("LOW_SHARPE", CheckOutcome.PASS if sharpe >= 1.25 else CheckOutcome.FAIL, sharpe, 1.25),
        CheckResult("LOW_FITNESS", CheckOutcome.PASS if fitness >= 1.0 else CheckOutcome.FAIL, fitness, 1.0),
        CheckResult(
            "HIGH_TURNOVER",
            CheckOutcome.PASS if turnover <= 0.7 else CheckOutcome.FAIL,
            turnover,
            0.7,
        ),
        CheckResult("CONCENTRATED_WEIGHT", CheckOutcome.PASS, None, None),
        CheckResult("LOW_SUB_UNIVERSE_SHARPE", CheckOutcome.PASS if sharpe >= 0.8 else CheckOutcome.FAIL, sharpe * 0.7, 0.55),
    ]
    alpha_id = f"mock_{uuid.uuid5(uuid.NAMESPACE_URL, config.regular + str(config.decay)).hex[:12]}"
    return {
        "id": alpha_id,
        "type": config.alpha_type,
        "settings": config.to_simulation_payload()["settings"],
        "regular": {"code": config.regular},
        "is": {
            "sharpe": sharpe,
            "fitness": fitness,
            "turnover": turnover,
            "returns": round(sharpe * 0.1, 4),
            "drawdown": round(0.05 + (1 - base) * 0.2, 4),
            "margin": round(0.001 + base * 0.002, 6),
            "checks": [
                {
                    "name": c.name,
                    "result": c.result.value,
                    "value": c.value,
                    "limit": c.limit,
                }
                for c in checks
            ],
        },
    }


class MockBrainBackend:
    """In-memory fake of BRAIN endpoints used by BrainClient."""

    def __init__(self, daily_limit: int = 100) -> None:
        self.daily_limit = daily_limit
        self.remaining = daily_limit
        self.reset_seconds = 86400.0
        self._sims: dict[str, dict[str, Any]] = {}
        self._alphas: dict[str, dict[str, Any]] = {}
        self._submitted: set[str] = set()
        self.authenticated = False
        self.persona_pending = False
        self.persona_inquiry = "inq_mock_test"

    def authenticate(self, email: str, password: str, *, force_persona: bool = False) -> AuthResult:
        # Mock mode accepts empty credentials for offline testing
        if force_persona or (email and email.endswith("+persona@test.local")):
            self.persona_pending = True
            self.authenticated = False
            url = f"https://api.worldquantbrain.com/authentication/persona?inquiry={self.persona_inquiry}"
            return AuthResult(ok=False, persona_required=True, persona_url=url, message="persona required")
        self.authenticated = True
        return AuthResult(ok=True, user={"email": email or "mock@local"}, message="ok")

    def resume_persona(self) -> AuthResult:
        self.persona_pending = False
        self.authenticated = True
        return AuthResult(ok=True, message="persona complete")

    def rate_headers(self) -> dict[str, str]:
        return {
            "X-Ratelimit-Limit": str(self.daily_limit),
            "X-Ratelimit-Remaining": str(self.remaining),
            "X-Ratelimit-Reset": str(self.reset_seconds),
        }

    def start_simulation(self, payload: dict[str, Any] | list[dict[str, Any]]) -> tuple[str, dict[str, str]]:
        if self.remaining <= 1:
            return "", {**self.rate_headers(), "Retry-After": "1"}

        sim_id = f"sim_{uuid.uuid4().hex[:10]}"
        if isinstance(payload, list):
            cost = len(payload)
            children = []
            for p in payload:
                child_id = f"sim_{uuid.uuid4().hex[:10]}"
                cfg = _payload_to_config(p)
                result = _plausible_metrics(cfg)
                if "error" in result:
                    self._sims[child_id] = {"status": "ERROR", "message": result["error"], "config": cfg}
                else:
                    self._alphas[result["id"]] = result
                    self._sims[child_id] = {"status": "COMPLETE", "alpha": result["id"], "config": cfg}
                children.append(child_id)
            self.remaining = max(0, self.remaining - cost)
            self._sims[sim_id] = {"status": "COMPLETE", "children": children, "multi": True}
        else:
            cfg = _payload_to_config(payload)
            result = _plausible_metrics(cfg)
            self.remaining = max(0, self.remaining - 1)
            if "error" in result:
                self._sims[sim_id] = {"status": "ERROR", "message": result["error"], "config": cfg}
            else:
                self._alphas[result["id"]] = result
                self._sims[sim_id] = {"status": "COMPLETE", "alpha": result["id"], "config": cfg}

        headers = {**self.rate_headers(), "Location": f"/simulations/{sim_id}"}
        return sim_id, headers

    def poll_simulation(self, sim_id: str) -> tuple[dict[str, Any], dict[str, str]]:
        data = self._sims.get(sim_id, {"status": "ERROR", "message": "unknown simulation"})
        # First poll can pretend still running for realism — but keep tests fast:
        return data, self.rate_headers()

    def get_alpha(self, alpha_id: str) -> dict[str, Any]:
        return self._alphas.get(alpha_id, {"id": alpha_id, "is": {"checks": []}})

    def get_check_submission(self, alpha_id: str) -> dict[str, Any]:
        alpha = self.get_alpha(alpha_id)
        return {"is": {"checks": (alpha.get("is") or {}).get("checks", [])}}

    def get_self_corr(self, alpha_id: str) -> dict[str, Any]:
        rng = random.Random(_seed_from(alpha_id))
        corr = round(rng.uniform(0.1, 0.55), 4)
        if "force_pass" in alpha_id or corr < 0.7:
            return {
                "schema": {"properties": [{"name": "correlation"}, {"name": "id"}]},
                "records": [[corr, "other_alpha"]],
            }
        return {
            "schema": {"properties": [{"name": "correlation"}, {"name": "id"}]},
            "records": [[0.85, "other_alpha"]],
        }

    def get_prod_corr(self, alpha_id: str) -> dict[str, Any]:
        rng = random.Random(_seed_from(alpha_id + "prod"))
        mx = round(rng.uniform(0.05, 0.5), 4)
        return {
            "schema": {"properties": [{"name": "max"}, {"name": "alphas"}]},
            "records": [[mx, 3]],
        }

    def submit_alpha(self, alpha_id: str) -> dict[str, Any]:
        self._submitted.add(alpha_id)
        return {"status": "COMPLETE", "alpha": alpha_id}

    def get_pnl(self, alpha_id: str) -> list[float]:
        rng = random.Random(_seed_from(alpha_id + "pnl"))
        return [rng.gauss(0, 1) for _ in range(60)]


def _payload_to_config(payload: dict[str, Any]) -> AlphaConfig:
    settings = payload.get("settings") or {}
    regular = payload.get("regular", "")
    if isinstance(regular, dict):
        regular = regular.get("code", "")
    return AlphaConfig(
        regular=str(regular),
        alpha_type=str(payload.get("type", "REGULAR")),
        instrument_type=settings.get("instrumentType", "EQUITY"),
        region=settings.get("region", "USA"),
        universe=settings.get("universe", "TOP3000"),
        delay=int(settings.get("delay", 1)),
        decay=int(settings.get("decay", 0)),
        neutralization=settings.get("neutralization", "SUBINDUSTRY"),
        truncation=float(settings.get("truncation", 0.08)),
        pasteurization=settings.get("pasteurization", "ON"),
        test_period=settings.get("testPeriod", "P0Y0M0D"),
        unit_handling=settings.get("unitHandling", "VERIFY"),
        nan_handling=settings.get("nanHandling", "OFF"),
        max_trade=settings.get("maxTrade"),
        selection=payload.get("selection"),
        combo=payload.get("combo"),
    )
