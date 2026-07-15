"""WorldQuant BRAIN HTTP client — clean rewrite inspired by ace_lib / WQ-Brain."""

from __future__ import annotations

import logging
import os
import time
from typing import Any
from urllib.parse import urljoin

import requests

from wadquant_brain.hash_cache import HashCache, config_sha256
from wadquant_brain.mock import MockBrainBackend
from wadquant_brain.models import (
    AlphaConfig,
    AlphaResult,
    AuthResult,
    CheckOutcome,
    CheckResult,
    SimulationResult,
)
from wadquant_brain.rate_limit import RateLimitPacer

logger = logging.getLogger(__name__)

DEFAULT_BRAIN_URL = "https://api.worldquantbrain.com"


class BrainAuthError(Exception):
    pass


class BrainQuotaError(Exception):
    def __init__(self, message: str, reset_seconds: float | None = None) -> None:
        super().__init__(message)
        self.reset_seconds = reset_seconds


class BrainClient:
    """
    Authenticated BRAIN session with simulation, alpha fetch, corr, and submit.

    Set BRAIN_MOCK=1 to use an in-memory fake backend.
    """

    def __init__(
        self,
        *,
        base_url: str | None = None,
        email: str | None = None,
        password: str | None = None,
        mock: bool | None = None,
        rate_floor: int = 1,
        hash_cache: HashCache | None = None,
        session: requests.Session | None = None,
    ) -> None:
        self.base_url = (base_url or os.getenv("BRAIN_API_URL") or DEFAULT_BRAIN_URL).rstrip("/")
        self.email = email or os.getenv("BRAIN_EMAIL") or ""
        self.password = password or os.getenv("BRAIN_PASSWORD") or ""
        if mock is None:
            mock = os.getenv("BRAIN_MOCK", "0").strip() in ("1", "true", "True", "yes")
        self.mock = bool(mock)
        self.pacer = RateLimitPacer(floor=rate_floor)
        self.hash_cache = hash_cache or HashCache()
        self.session = session or requests.Session()
        self._auth: AuthResult | None = None
        self._persona_url: str | None = None
        self._mock_backend = MockBrainBackend() if self.mock else None

    # ------------------------------------------------------------------ auth
    def start_session(self, email: str | None = None, password: str | None = None) -> AuthResult:
        """
        Authenticate. On persona 401, returns AuthResult with persona_url for UI;
        call resume_persona() after the user completes biometrics.
        """
        if email:
            self.email = email
        if password:
            self.password = password

        if self.mock and self._mock_backend:
            result = self._mock_backend.authenticate(self.email, self.password)
            self._auth = result
            self._persona_url = result.persona_url
            return result

        self.session.auth = (self.email, self.password)
        r = self.session.post(f"{self.base_url}/authentication", timeout=60)
        self.pacer.update(r.headers)

        if r.status_code == 401:
            www = r.headers.get("WWW-Authenticate", "")
            if www.lower() == "persona":
                location = r.headers.get("Location", "")
                persona_url = urljoin(r.url, location)
                self._persona_url = persona_url
                result = AuthResult(
                    ok=False,
                    persona_required=True,
                    persona_url=persona_url,
                    message="Complete biometrics authentication",
                )
                self._auth = result
                return result
            result = AuthResult(ok=False, message="Incorrect email or password")
            self._auth = result
            return result

        if r.status_code // 100 != 2:
            result = AuthResult(ok=False, message=f"auth failed: {r.status_code} {r.text[:200]}")
            self._auth = result
            return result

        try:
            body = r.json()
        except Exception:
            body = {}
        result = AuthResult(ok=True, user=body.get("user") or body, message="ok")
        self._auth = result
        self._persona_url = None
        return result

    def resume_persona(self, persona_url: str | None = None) -> AuthResult:
        """Resume after user completes persona/biometrics in browser."""
        if self.mock and self._mock_backend:
            result = self._mock_backend.resume_persona()
            self._auth = result
            return result

        url = persona_url or self._persona_url
        if not url:
            return AuthResult(ok=False, message="no persona URL to resume")

        # Poll until persona completes (201) or give up after attempts
        for attempt in range(150):
            r = self.session.post(url, timeout=60)
            self.pacer.update(r.headers)
            if r.status_code == 201:
                result = AuthResult(ok=True, message="persona complete")
                self._auth = result
                self._persona_url = None
                return result
            if attempt < 149:
                time.sleep(2.0)
        return AuthResult(ok=False, persona_required=True, persona_url=url, message="persona not complete")

    def ensure_auth(self) -> None:
        if self._auth and self._auth.ok:
            return
        result = self.start_session()
        if result.persona_required:
            raise BrainAuthError(f"persona required: {result.persona_url}")
        if not result.ok:
            raise BrainAuthError(result.message or "authentication failed")

    # -------------------------------------------------------------- simulate
    def simulate(self, config: AlphaConfig, *, use_cache: bool = True) -> SimulationResult:
        """Simulate a single alpha; polls Location until Retry-After clears."""
        self.ensure_auth()
        cfg_hash = config_sha256(config)
        if use_cache:
            cached = self.hash_cache.get(cfg_hash)
            if cached and cached.get("alpha_id"):
                alpha = self.get_alpha(cached["alpha_id"], config=config)
                return SimulationResult(completed=True, alpha=alpha)

        decision = self.pacer.can_simulate(1)
        if not decision.allowed:
            raise BrainQuotaError(decision.reason, decision.sleep_seconds)

        payload = config.to_simulation_payload()

        if self.mock and self._mock_backend:
            sim_id, headers = self._mock_backend.start_simulation(payload)
            self.pacer.update(headers)
            if not sim_id:
                self.pacer.mark_exhausted()
                raise BrainQuotaError("mock quota exhausted", self.pacer.state.reset_seconds)
            return self._poll_and_resolve(sim_id, [config], multi=False)

        r = self.session.post(f"{self.base_url}/simulations", json=payload, timeout=120)
        self.pacer.update(r.headers)
        if r.status_code == 429 or (self.pacer.state.remaining is not None and self.pacer.state.remaining <= self.pacer.floor):
            self.pacer.mark_exhausted(self.pacer.state.reset_seconds)
            raise BrainQuotaError("rate limit", self.pacer.state.reset_seconds)
        if r.status_code // 100 != 2:
            return SimulationResult(completed=False, error=f"{r.status_code}: {r.text[:300]}")

        location = r.headers.get("Location")
        if not location:
            return SimulationResult(completed=False, error="missing Location header")
        sim_id = location.rstrip("/").split("/")[-1]
        return self._poll_and_resolve(sim_id, [config], multi=False, location=urljoin(self.base_url + "/", location.lstrip("/")))

    def multi_simulate(
        self,
        configs: list[AlphaConfig],
        *,
        use_cache: bool = True,
    ) -> list[SimulationResult]:
        """
        Multi-simulate 2–10 alphas in one request.
        Cached configs are returned without consuming quota.
        """
        if not configs:
            return []
        if len(configs) == 1:
            return [self.simulate(configs[0], use_cache=use_cache)]
        if len(configs) > 10:
            raise ValueError("multi_simulate supports at most 10 configs")

        self.ensure_auth()

        to_sim: list[AlphaConfig] = []
        results: list[SimulationResult | None] = [None] * len(configs)
        index_map: list[int] = []

        for i, cfg in enumerate(configs):
            if use_cache:
                h = config_sha256(cfg)
                cached = self.hash_cache.get(h)
                if cached and cached.get("alpha_id"):
                    alpha = self.get_alpha(cached["alpha_id"], config=cfg)
                    results[i] = SimulationResult(completed=True, alpha=alpha)
                    continue
            to_sim.append(cfg)
            index_map.append(i)

        if not to_sim:
            return [r for r in results if r is not None]

        n = len(to_sim)
        if n == 1:
            results[index_map[0]] = self.simulate(to_sim[0], use_cache=use_cache)
            return [r if r is not None else SimulationResult(completed=False, error="missing") for r in results]

        decision = self.pacer.can_simulate(n)
        if not decision.allowed:
            raise BrainQuotaError(decision.reason, decision.sleep_seconds)

        payloads = [c.to_simulation_payload() for c in to_sim]

        if self.mock and self._mock_backend:
            sim_id, headers = self._mock_backend.start_simulation(payloads)
            self.pacer.update(headers)
            if not sim_id:
                raise BrainQuotaError("mock quota exhausted", self.pacer.state.reset_seconds)
            batch = self._poll_and_resolve(sim_id, to_sim, multi=True)
            for j, res in enumerate(batch.alphas if batch.completed else []):
                results[index_map[j]] = SimulationResult(completed=True, alpha=res)
            if not batch.completed:
                for idx in index_map:
                    if results[idx] is None:
                        results[idx] = SimulationResult(completed=False, error=batch.error)
            return [r if r is not None else SimulationResult(completed=False, error="missing") for r in results]

        r = self.session.post(f"{self.base_url}/simulations", json=payloads, timeout=120)
        self.pacer.update(r.headers)
        if r.status_code // 100 != 2:
            err = SimulationResult(completed=False, error=f"{r.status_code}: {r.text[:300]}")
            return [err for _ in configs]

        location = r.headers.get("Location")
        if not location:
            return [SimulationResult(completed=False, error="missing Location") for _ in configs]
        sim_id = location.rstrip("/").split("/")[-1]
        full_url = urljoin(self.base_url + "/", location.lstrip("/"))
        batch = self._poll_and_resolve(sim_id, to_sim, multi=True, location=full_url)
        if batch.completed and batch.alphas:
            for j, alpha in enumerate(batch.alphas):
                results[index_map[j]] = SimulationResult(completed=True, alpha=alpha)
        else:
            for idx in index_map:
                results[idx] = SimulationResult(completed=False, error=batch.error)
        return [r if r is not None else SimulationResult(completed=False, error="missing") for r in results]

    def _poll_and_resolve(
        self,
        sim_id: str,
        configs: list[AlphaConfig],
        *,
        multi: bool,
        location: str | None = None,
    ) -> SimulationResult:
        data = self._poll_simulation(sim_id, location=location)
        if data.get("status") == "ERROR":
            msg = data.get("message") or "simulation error"
            for cfg in configs:
                self.hash_cache.put_config(cfg, outcome="ERROR")
            return SimulationResult(completed=False, error=str(msg))

        if multi or data.get("children"):
            children = data.get("children") or []
            alphas: list[AlphaResult] = []
            for i, child in enumerate(children):
                child_id = child if isinstance(child, str) else str(child)
                child_data = self._get_simulation(child_id)
                alpha_id = child_data.get("alpha")
                cfg = configs[i] if i < len(configs) else configs[-1]
                if not alpha_id:
                    alphas.append(AlphaResult(alpha_id="", config=cfg, error="no alpha id"))
                    continue
                alpha = self.get_alpha(str(alpha_id), config=cfg)
                self._cache_result(cfg, alpha)
                alphas.append(alpha)
            return SimulationResult(completed=True, alphas=alphas, alpha=alphas[0] if alphas else None)

        alpha_id = data.get("alpha")
        if not alpha_id:
            return SimulationResult(completed=False, error="no alpha in simulation result")
        cfg = configs[0]
        alpha = self.get_alpha(str(alpha_id), config=cfg)
        self._cache_result(cfg, alpha)
        return SimulationResult(completed=True, alpha=alpha, alphas=[alpha])

    def _poll_simulation(self, sim_id: str, location: str | None = None) -> dict[str, Any]:
        if self.mock and self._mock_backend:
            data, headers = self._mock_backend.poll_simulation(sim_id)
            self.pacer.update(headers)
            return data

        url = location or f"{self.base_url}/simulations/{sim_id}"
        while True:
            r = self.session.get(url, timeout=60)
            self.pacer.update(r.headers)
            retry = r.headers.get("Retry-After")
            if retry is not None and str(retry).strip() not in ("", "0"):
                try:
                    wait = float(retry)
                except ValueError:
                    wait = 2.0
                time.sleep(max(wait, 0.5))
                continue
            try:
                return r.json()
            except Exception:
                return {"status": "ERROR", "message": r.text[:300]}

    def _get_simulation(self, sim_id: str) -> dict[str, Any]:
        if self.mock and self._mock_backend:
            data, headers = self._mock_backend.poll_simulation(sim_id)
            self.pacer.update(headers)
            return data
        r = self.session.get(f"{self.base_url}/simulations/{sim_id}", timeout=60)
        self.pacer.update(r.headers)
        retry = r.headers.get("Retry-After")
        while retry and str(retry).strip() not in ("", "0"):
            time.sleep(float(retry))
            r = self.session.get(f"{self.base_url}/simulations/{sim_id}", timeout=60)
            self.pacer.update(r.headers)
            retry = r.headers.get("Retry-After")
        try:
            return r.json()
        except Exception:
            return {}

    def _cache_result(self, config: AlphaConfig, alpha: AlphaResult) -> None:
        outcome = "PASS" if alpha.all_pass else ("ERROR" if alpha.error else "FAIL")
        self.hash_cache.put_config(
            config,
            alpha_id=alpha.alpha_id or None,
            outcome=outcome,
            sharpe=alpha.sharpe,
            fitness=alpha.fitness,
            turnover=alpha.turnover,
        )

    # --------------------------------------------------------------- alphas
    def get_alpha(self, alpha_id: str, config: AlphaConfig | None = None) -> AlphaResult:
        if self.mock and self._mock_backend:
            data = self._mock_backend.get_alpha(alpha_id)
            return AlphaResult.from_api(data, config=config)

        r = self.session.get(f"{self.base_url}/alphas/{alpha_id}", timeout=60)
        self.pacer.update(r.headers)
        if r.status_code // 100 != 2:
            return AlphaResult(alpha_id=alpha_id, config=config, error=f"{r.status_code}")
        return AlphaResult.from_api(r.json(), config=config)

    def get_check_submission(self, alpha_id: str) -> list[CheckResult]:
        if self.mock and self._mock_backend:
            data = self._mock_backend.get_check_submission(alpha_id)
            checks = (data.get("is") or {}).get("checks") or []
            return [CheckResult.from_api(c) for c in checks]

        while True:
            r = self.session.get(f"{self.base_url}/alphas/{alpha_id}/check", timeout=60)
            self.pacer.update(r.headers)
            retry = r.headers.get("Retry-After") or r.headers.get("retry-after")
            if retry:
                time.sleep(float(retry))
                continue
            break
        if r.status_code // 100 != 2:
            return []
        data = r.json()
        checks = (data.get("is") or {}).get("checks") or []
        return [CheckResult.from_api(c) for c in checks]

    def get_self_corr(self, alpha_id: str) -> float:
        records = self._get_corr_records(f"/alphas/{alpha_id}/correlations/self")
        if not records:
            return 0.0
        # records may be list of lists or dicts
        vals: list[float] = []
        for rec in records:
            if isinstance(rec, dict):
                v = rec.get("correlation")
            elif isinstance(rec, (list, tuple)) and rec:
                v = rec[0]
            else:
                continue
            try:
                vals.append(float(v))
            except (TypeError, ValueError):
                pass
        return max(vals) if vals else 0.0

    def get_prod_corr(self, alpha_id: str) -> float:
        records = self._get_corr_records(f"/alphas/{alpha_id}/correlations/prod")
        if not records:
            return 0.0
        vals: list[float] = []
        for rec in records:
            if isinstance(rec, dict):
                # prefer max among rows with alphas > 0
                alphas_n = rec.get("alphas", 1)
                if alphas_n is not None and float(alphas_n) <= 0:
                    continue
                v = rec.get("max", rec.get("correlation"))
            elif isinstance(rec, (list, tuple)) and rec:
                v = rec[0]
            else:
                continue
            try:
                vals.append(float(v))
            except (TypeError, ValueError):
                pass
        return max(vals) if vals else 0.0

    def _get_corr_records(self, path: str) -> list[Any]:
        if self.mock and self._mock_backend:
            if "self" in path:
                data = self._mock_backend.get_self_corr(path.split("/")[2])
            else:
                data = self._mock_backend.get_prod_corr(path.split("/")[2])
            return data.get("records") or []

        while True:
            r = self.session.get(f"{self.base_url}{path}", timeout=60)
            self.pacer.update(r.headers)
            retry = r.headers.get("Retry-After") or r.headers.get("retry-after")
            if retry:
                time.sleep(float(retry))
                continue
            break
        if r.status_code // 100 != 2:
            return []
        try:
            return r.json().get("records") or []
        except Exception:
            return []

    def get_pnl(self, alpha_id: str) -> list[float]:
        if self.mock and self._mock_backend:
            return self._mock_backend.get_pnl(alpha_id)
        # recordsets/pnl — best-effort parse
        r = self.session.get(f"{self.base_url}/alphas/{alpha_id}/recordsets/pnl", timeout=60)
        self.pacer.update(r.headers)
        if r.status_code // 100 != 2:
            return []
        try:
            data = r.json()
        except Exception:
            return []
        records = data.get("records") or data.get("pnl") or []
        out: list[float] = []
        for row in records:
            if isinstance(row, (int, float)):
                out.append(float(row))
            elif isinstance(row, (list, tuple)) and len(row) >= 2:
                try:
                    out.append(float(row[-1]))
                except (TypeError, ValueError):
                    pass
            elif isinstance(row, dict) and "pnl" in row:
                try:
                    out.append(float(row["pnl"]))
                except (TypeError, ValueError):
                    pass
        return out

    def submit_alpha(self, alpha_id: str, *, poll: bool = True) -> bool:
        if self.mock and self._mock_backend:
            self._mock_backend.submit_alpha(alpha_id)
            return True

        r = self.session.post(f"{self.base_url}/alphas/{alpha_id}/submit", timeout=60)
        self.pacer.update(r.headers)
        if not poll:
            return r.status_code // 100 == 2
        while True:
            retry = r.headers.get("Retry-After") or r.headers.get("retry-after")
            if retry:
                time.sleep(float(retry))
                r = self.session.get(f"{self.base_url}/alphas/{alpha_id}/submit", timeout=60)
                self.pacer.update(r.headers)
                continue
            break
        return r.status_code == 200

    def session_expiry(self) -> float:
        if self.mock:
            return 99999.0
        try:
            r = self.session.get(f"{self.base_url}/authentication", timeout=30)
            return float(r.json()["token"]["expiry"])
        except Exception:
            return 0.0
