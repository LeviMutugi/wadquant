"""Always-on worker loop: lease jobs from control plane or standalone store."""

from __future__ import annotations

import logging
import time
import traceback
from typing import Any

from wadquant_worker.api_client import ControlPlaneClient
from wadquant_worker.config import WorkerConfig
from wadquant_worker.pipeline.engine import PipelineEngine, PipelineResult
from wadquant_worker.standalone import StandaloneStore

logger = logging.getLogger(__name__)

# Map engine stage names → UI percent (JobProgressBodySchema)
_STAGE_PERCENT: dict[str, int] = {
    "auth": 5,
    "generate": 10,
    "dedupe": 20,
    "simulate": 45,
    "alpha": 55,
    "refine": 70,
    "refine_round": 75,
    "quota_pause": 50,
    "submit": 90,
    "quota_sync": 50,
    "kb_ingest": 60,
    "done": 100,
}


class WorkerLoop:
    def __init__(self, config: WorkerConfig) -> None:
        self.config = config
        self.store: StandaloneStore | None = None
        self.api: ControlPlaneClient | None = None
        self._current_job: dict[str, Any] | None = None

        if config.standalone:
            self.store = StandaloneStore(config.db_path)
            logger.info("Standalone mode — SQLite at %s", config.db_path)
        else:
            self.api = ControlPlaneClient(config.api_url, config.worker_token)
            logger.info("Control-plane mode — %s", config.api_url)

        def on_alpha(rec: dict[str, Any]) -> None:
            if self.store:
                self.store.save_alpha(rec)
            # Alphas are persisted via progress.alphaUpdates (not session-auth /api/alphas)

        def on_sim(rec: dict[str, Any]) -> None:
            if self.store:
                self.store.save_simulation(rec)

        def fetch_creds(brain_account_id: str) -> dict[str, Any] | None:
            if self.api:
                return self.api.get_brain_credentials(brain_account_id)
            return None

        def fetch_llm(tenant_id: str, provider: str | None = None) -> list[dict[str, Any]]:
            if self.api:
                return self.api.get_llm_keys(tenant_id, provider)
            return []

        def update_brain(payload: dict[str, Any]) -> bool:
            if self.api:
                return self.api.update_brain_status(payload)
            return True

        self.engine = PipelineEngine(
            config,
            on_alpha=on_alpha,
            on_simulation=on_sim,
            fetch_brain_credentials=fetch_creds,
            fetch_llm_keys=fetch_llm,
            update_brain_status=update_brain,
        )

    def lease(self) -> dict[str, Any] | None:
        if self.store:
            return self.store.lease()
        assert self.api
        return self.api.lease_job()

    def report_progress(self, job_id: str, payload: dict[str, Any]) -> None:
        body = self._to_progress_body(payload)
        if self.store:
            self.store.progress(job_id, body)
        if self.api:
            ok = self.api.progress(job_id, body)
            if not ok:
                logger.warning("progress report rejected for job %s", job_id)

    def report_complete(self, job_id: str, result: PipelineResult) -> None:
        result_dict = {
            "candidates_generated": result.candidates_generated,
            "simulated": result.simulated,
            "passed": result.passed,
            "submitted": result.submitted,
            "refined": result.refined,
            "abandoned": result.abandoned,
            "losers_marked": result.losers_marked,
            "quota_paused": result.quota_paused,
            "llm_paused": result.llm_paused,
            "generation": result.generation,
            "alphas": result.alphas[:50],
            "review_queue": result.review_queue,
            "errors": result.errors[:20],
        }
        # JobCompleteBodySchema: { result?, message? }
        body = {"result": result_dict, "message": "completed"}
        if self.store:
            self.store.complete(job_id, result_dict)
        if self.api:
            ok = self.api.complete(job_id, body)
            if not ok:
                logger.warning("complete rejected for job %s", job_id)

    def report_fail(self, job_id: str, error: str) -> None:
        # JobFailBodySchema: { error, retryable? }
        body = {"error": error, "retryable": False}
        if self.store:
            self.store.fail(job_id, error)
        if self.api:
            self.api.fail(job_id, body)

    def process_one(self, job: dict[str, Any]) -> PipelineResult:
        self._current_job = job
        job_id = str(job["id"])

        def progress(payload: dict[str, Any]) -> None:
            self.report_progress(job_id, payload)

        try:
            return self.engine.run_job(job, progress=progress)
        finally:
            self._current_job = None

    def run_forever(self, *, idle_sleep: float | None = None) -> None:
        sleep_for = idle_sleep if idle_sleep is not None else self.config.poll_interval_sec
        logger.info("Worker loop started (idle_sleep=%.1fs)", sleep_for)
        while True:
            try:
                job = self.lease()
                if not job:
                    time.sleep(sleep_for)
                    continue
                job_id = str(job.get("id"))
                logger.info("Leased job %s type=%s", job_id, job.get("type"))
                try:
                    result = self.process_one(job)
                    self.report_complete(job_id, result)
                    logger.info(
                        "Completed %s: sim=%s pass=%s submit=%s",
                        job_id,
                        result.simulated,
                        result.passed,
                        result.submitted,
                    )
                except Exception as e:
                    logger.exception("Job %s failed", job_id)
                    self.report_fail(job_id, f"{e}\n{traceback.format_exc()}")
            except KeyboardInterrupt:
                logger.info("Shutting down")
                break
            except Exception:
                logger.exception("Worker loop error")
                time.sleep(sleep_for)

    def enqueue_standalone(self, job_type: str, payload: dict[str, Any] | None = None) -> str:
        if not self.store:
            raise RuntimeError("enqueue only available in standalone mode")
        return self.store.enqueue(job_type, payload)

    def _to_progress_body(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Normalize engine stage dict → JobProgressBodySchema for the web API."""
        # Already in schema shape
        if "message" in payload or "percent" in payload or "alphaUpdates" in payload:
            body = dict(payload)
        else:
            stage = str(payload.get("stage") or "running")
            extras = {k: v for k, v in payload.items() if k not in ("stage", "job_id")}
            msg_bits = [stage]
            for k, v in extras.items():
                if k in ("pipelineRunId", "pipelineStatus", "alphaUpdates", "quota"):
                    continue
                msg_bits.append(f"{k}={v}")
            body: dict[str, Any] = {
                "message": " ".join(str(b) for b in msg_bits),
                "percent": int(payload.get("percent") or _STAGE_PERCENT.get(stage, 50)),
                "meta": payload,
            }
            if stage in ("quota_pause", "llm_pause"):
                body["pipelineStatus"] = "PAUSED"
            elif stage == "done":
                body["pipelineStatus"] = "COMPLETED"
                body["percent"] = 100
            else:
                body["pipelineStatus"] = "RUNNING"

        # Attach pipelineRunId from leased job payload when missing
        job = self._current_job or {}
        job_payload = job.get("payload") if isinstance(job.get("payload"), dict) else {}
        if "pipelineRunId" not in body and job_payload.get("pipelineRunId"):
            body["pipelineRunId"] = job_payload["pipelineRunId"]
        elif "pipelineRunId" not in body and payload.get("pipelineRunId"):
            body["pipelineRunId"] = payload["pipelineRunId"]

        return body
