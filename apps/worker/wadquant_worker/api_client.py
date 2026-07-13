"""Next.js control-plane API client for job lease / progress / complete / fail."""

from __future__ import annotations

import logging
from typing import Any

import requests

logger = logging.getLogger(__name__)


class ControlPlaneClient:
    def __init__(self, base_url: str, worker_token: str, timeout: float = 30.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.token = worker_token
        self.timeout = timeout
        self.session = requests.Session()
        self.session.headers.update(
            {
                "X-Worker-Token": worker_token,
                "Content-Type": "application/json",
                "Accept": "application/json",
            }
        )

    def lease_job(self) -> dict[str, Any] | None:
        """GET /api/jobs/lease — returns job dict or None if empty (204)."""
        try:
            r = self.session.get(f"{self.base_url}/api/jobs/lease", timeout=self.timeout)
        except requests.RequestException as e:
            logger.warning("lease failed: %s", e)
            return None
        if r.status_code == 204:
            return None
        if r.status_code == 401:
            logger.error("invalid WORKER_TOKEN")
            return None
        if r.status_code // 100 != 2:
            logger.warning("lease status %s: %s", r.status_code, r.text[:200])
            return None
        data = r.json()
        if not data:
            return None
        # Support both flat LeasedJob and { "job": LeasedJob }
        job = data.get("job") if isinstance(data.get("job"), dict) else data
        if not job.get("id"):
            return None
        return job

    def progress(self, job_id: str, payload: dict[str, Any]) -> bool:
        return self._post(f"/api/jobs/{job_id}/progress", payload)

    def complete(self, job_id: str, payload: dict[str, Any] | None = None) -> bool:
        """POST /api/jobs/:id/complete — body: { result?, message? }."""
        return self._post(f"/api/jobs/{job_id}/complete", payload or {})

    def fail(self, job_id: str, payload: dict[str, Any] | None = None) -> bool:
        """POST /api/jobs/:id/fail — body: { error, retryable? }."""
        return self._post(f"/api/jobs/{job_id}/fail", payload or {})

    def get_brain_credentials(self, brain_account_id: str) -> dict[str, Any] | None:
        """GET /api/internal/brain-credentials?brainAccountId=."""
        try:
            r = self.session.get(
                f"{self.base_url}/api/internal/brain-credentials",
                params={"brainAccountId": brain_account_id},
                timeout=self.timeout,
            )
        except requests.RequestException as e:
            logger.warning("brain-credentials failed: %s", e)
            return None
        if r.status_code // 100 != 2:
            logger.warning("brain-credentials %s: %s", r.status_code, r.text[:200])
            return None
        return r.json()

    def update_brain_status(self, payload: dict[str, Any]) -> bool:
        """POST /api/internal/brain-status — update persona/auth fields after BRAIN_AUTH."""
        return self._post("/api/internal/brain-status", payload)

    def get_llm_keys(self, tenant_id: str, provider: str | None = None) -> list[dict[str, Any]]:
        """GET /api/internal/llm-keys?tenantId=&provider=."""
        params: dict[str, str] = {"tenantId": tenant_id}
        if provider:
            params["provider"] = provider
        try:
            r = self.session.get(
                f"{self.base_url}/api/internal/llm-keys",
                params=params,
                timeout=self.timeout,
            )
        except requests.RequestException as e:
            logger.warning("llm-keys failed: %s", e)
            return []
        if r.status_code // 100 != 2:
            logger.warning("llm-keys %s: %s", r.status_code, r.text[:200])
            return []
        data = r.json()
        keys = data.get("keys") if isinstance(data, dict) else None
        return keys if isinstance(keys, list) else []

    def _post(self, path: str, payload: dict[str, Any]) -> bool:
        try:
            r = self.session.post(f"{self.base_url}{path}", json=payload, timeout=self.timeout)
            if r.status_code // 100 != 2:
                logger.warning("POST %s → %s: %s", path, r.status_code, r.text[:300])
                return False
            return True
        except requests.RequestException as e:
            logger.warning("POST %s failed: %s", path, e)
            return False
