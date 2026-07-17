"""Core pipeline engine: generate → dedupe → multi-sim → score → refine → corr → submit."""

from __future__ import annotations

import logging
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Callable

from wadquant_brain.client import BrainClient, BrainQuotaError
from wadquant_brain.hash_cache import HashCache, config_sha256
from wadquant_brain.models import AlphaResult
from wadquant_worker.config import WorkerConfig
from wadquant_worker.pipeline.correlation import CorrelationGate
from wadquant_worker.pipeline.generator import (
    AlphaGenerator,
    Candidate,
    GenerationMode,
    GenerationPolicy,
    chunk_for_multi_sim,
)
from wadquant_worker.pipeline.kb import MonotoneKB
from wadquant_worker.pipeline.llm import LLMCallResult, LLMClient
from wadquant_worker.pipeline.refine import RefineEngine
from wadquant_worker.pipeline.scoring import score_alpha

logger = logging.getLogger(__name__)

ProgressFn = Callable[[dict[str, Any]], None]
FetchCredsFn = Callable[[str], dict[str, Any] | None]
FetchLlmFn = Callable[[str, str | None], list[dict[str, Any]]]
UpdateBrainFn = Callable[[dict[str, Any]], bool]

# Web (uppercase) + standalone (lowercase) → internal handler key
_JOB_TYPE_MAP: dict[str, str] = {
    "PIPELINE_RUN": "pipeline_run",
    "pipeline_run": "pipeline_run",
    "SIMULATE_ALPHA": "simulate_alpha",
    "simulate_alpha": "simulate_alpha",
    "simulate_batch": "simulate_batch",
    "SUBMIT_ALPHA": "submit",
    "submit": "submit",
    "refine": "refine",
    "BRAIN_AUTH": "brain_auth",
    "BRAIN_PERSONA_POLL": "brain_auth",
    "brain_auth": "brain_auth",
    "QUOTA_SYNC": "quota_sync",
    "quota_sync": "quota_sync",
    "kb_ingest": "kb_ingest",
}


@dataclass
class PipelineResult:
    job_id: str
    job_type: str
    candidates_generated: int = 0
    simulated: int = 0
    passed: int = 0
    submitted: int = 0
    refined: int = 0
    abandoned: int = 0
    losers_marked: int = 0
    quota_paused: bool = False
    llm_paused: bool = False
    generation: dict[str, Any] = field(default_factory=dict)
    alphas: list[dict[str, Any]] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    review_queue: list[dict[str, Any]] = field(default_factory=list)


class PipelineEngine:
    def __init__(
        self,
        config: WorkerConfig,
        brain: BrainClient | None = None,
        *,
        on_alpha: Callable[[dict[str, Any]], None] | None = None,
        on_simulation: Callable[[dict[str, Any]], None] | None = None,
        fetch_brain_credentials: FetchCredsFn | None = None,
        fetch_llm_keys: FetchLlmFn | None = None,
        update_brain_status: UpdateBrainFn | None = None,
    ) -> None:
        self.config = config
        self.kb = MonotoneKB(config.kb_path)
        self.hash_cache = HashCache(config.hash_cache_path)
        self.brain = brain or BrainClient(
            base_url=config.brain_api_url,
            email=config.brain_email,
            password=config.brain_password,
            mock=config.brain_mock,
            rate_floor=config.rate_limit_floor,
            hash_cache=self.hash_cache,
        )
        self.corr_gate = CorrelationGate(threshold=config.corr_threshold)
        self.on_alpha = on_alpha
        self.on_simulation = on_simulation
        self.fetch_brain_credentials = fetch_brain_credentials
        self.fetch_llm_keys = fetch_llm_keys
        self.update_brain_status = update_brain_status
        self.generator = AlphaGenerator(kb=self.kb)
        self.refine = RefineEngine(self.generator)
        self._progress: ProgressFn | None = None

    def run_job(
        self,
        job: dict[str, Any],
        *,
        progress: ProgressFn | None = None,
    ) -> PipelineResult:
        raw_type = str(job.get("type") or job.get("job_type") or "pipeline_run")
        job_type = _JOB_TYPE_MAP.get(raw_type, _JOB_TYPE_MAP.get(raw_type.upper(), "pipeline_run"))
        job_id = str(job.get("id") or f"local_{uuid.uuid4().hex[:8]}")
        payload = job.get("payload") or job.get("params") or {}
        if not isinstance(payload, dict):
            payload = {}
        # Web may also put tenantId on the leased job root
        if "tenantId" not in payload and job.get("tenantId"):
            payload = {**payload, "tenantId": job["tenantId"]}

        payload = self._normalize_payload(job_type, payload)
        self._progress = progress

        handlers = {
            "pipeline_run": self._run_pipeline,
            "simulate_batch": self._run_simulate_batch,
            "simulate_alpha": self._run_simulate_alpha,
            "refine": self._run_refine,
            "submit": self._run_submit,
            "kb_ingest": self._run_kb_ingest,
            "brain_auth": self._run_brain_auth,
            "quota_sync": self._run_quota_sync,
        }
        handler = handlers.get(job_type, self._run_pipeline)
        try:
            return handler(job_id, job_type, payload, progress=progress)
        finally:
            self._progress = None

    def _normalize_payload(self, job_type: str, payload: dict[str, Any]) -> dict[str, Any]:
        """Flatten web PipelineRunJobPayload (nested config.settings) for the engine."""
        out = dict(payload)
        config = out.get("config") if isinstance(out.get("config"), dict) else {}
        settings = config.get("settings") if isinstance(config.get("settings"), dict) else {}
        if isinstance(out.get("settings"), dict):
            settings = {**settings, **out["settings"]}

        for key in ("region", "universe", "delay", "decay", "neutralization", "instrumentType", "language"):
            if key in settings and key not in out:
                out[key] = settings[key]

        if "batch_size" not in out and config.get("maxSimulations"):
            # Cap a single generation wave; full maxSimulations is a run budget
            out["batch_size"] = min(int(config["maxSimulations"]), self.config.default_batch_size)

        if config.get("correlationThreshold") is not None:
            out.setdefault("correlation_threshold", config["correlationThreshold"])
            self.corr_gate.threshold = float(config["correlationThreshold"])

        if config.get("injectExpressions"):
            out.setdefault("inject_expressions", config["injectExpressions"])

        if config.get("generationMethods") is not None:
            out.setdefault("generation_methods", config["generationMethods"])
        if config.get("llmFailurePolicy"):
            out.setdefault("llm_failure_policy", config["llmFailurePolicy"])
        if config.get("llmMaxRetries") is not None:
            out.setdefault("llm_max_retries", config["llmMaxRetries"])

        # Autonomy / review from web enums
        autonomy = out.get("autonomyMode") or out.get("autonomy") or "AUTO"
        if isinstance(autonomy, str):
            autonomy_l = autonomy.lower()
        else:
            autonomy_l = "auto"
        if out.get("reviewBeforeSubmit") or autonomy_l in ("assisted", "manual", "review"):
            out["review_mode"] = True
            out["autonomy"] = "review"
        else:
            out.setdefault("autonomy", "auto")

        auto_submit = out.get("autoSubmit")
        if auto_submit is False or out.get("review_mode"):
            out["submit"] = False
        elif auto_submit is True:
            out["submit"] = True

        if out.get("mock") and not self.config.brain_mock:
            self.brain.mock = True
            self.config.brain_mock = True

        return out

    # ---------------------------------------------------------- pipeline_run
    def _run_pipeline(
        self,
        job_id: str,
        job_type: str,
        payload: dict[str, Any],
        *,
        progress: ProgressFn | None = None,
    ) -> PipelineResult:
        result = PipelineResult(job_id=job_id, job_type=job_type)
        autonomy = payload.get("autonomy", "auto")  # auto | review
        review_mode = self.config.review_mode or autonomy == "review" or payload.get("review_mode")
        batch_size = int(payload.get("batch_size") or self.config.default_batch_size)
        multi_size = int(payload.get("multi_sim_size") or self.config.multi_sim_size)
        multi_size = max(2, min(10, multi_size))
        do_refine = payload.get("refine", True)
        do_submit = payload.get("submit", True) and not review_mode

        self._ensure_brain(payload)
        self._wire_llm(payload)

        def report(stage: str, **extra: Any) -> None:
            if progress:
                progress({"stage": stage, "job_id": job_id, **extra})

        policy = GenerationPolicy.from_methods(payload.get("generation_methods"))
        if policy.explicit and policy.requires_llm and self.generator.llm_propose is None:
            raise RuntimeError(
                f"Generation mode '{policy.mode.value}' requires an LLM, but no LLM provider/key "
                "resolved for this run. Configure an LLM key (or pick Combinatorial mode) before "
                "starting the pipeline."
            )

        # Prefer injected expressions from web when present
        inject = payload.get("inject_expressions") or payload.get("injectExpressions") or []
        if inject:
            candidates = []
            for expr in inject:
                c = self.generator._make_candidate(
                    str(expr),
                    payload.get("region", "USA"),
                    payload.get("universe", "TOP3000"),
                    int(payload.get("delay", 1)),
                    source="inject",
                )
                if c and self.generator._accept(c):
                    candidates.append(c)
            # Fill remaining with generated
            if len(candidates) < batch_size:
                more = self.generator.generate_batch(
                    batch_size - len(candidates), payload=payload, mode=policy
                )
                candidates.extend(more)
        else:
            candidates = self.generator.generate_batch(batch_size, payload=payload, mode=policy)
        result.candidates_generated = len(candidates)

        gen_report = self.generator.last_report
        result.generation = gen_report.to_meta()

        report(
            "generate",
            batch_size=batch_size,
            pipelineRunId=payload.get("pipelineRunId"),
            template_count=sum(1 for c in candidates if c.source == "template"),
            llm_count=sum(1 for c in candidates if c.source in ("llm", "llm_multi_strand")),
            llm_multi_strand_count=gen_report.llm_multi_strand_count,
            mutation_count=sum(1 for c in candidates if c.source == "mutation"),
            random_count=sum(1 for c in candidates if c.source == "random"),
            inject_count=sum(1 for c in candidates if c.source == "inject"),
            llm_model=payload.get("llm_model"),
            llm_provider=payload.get("llm_provider"),
            generationMode=gen_report.mode.value,
            generationModeExplicit=gen_report.mode_explicit,
        )

        for idx, call in enumerate(gen_report.llm_calls):
            report(
                "llm_call",
                pipelineRunId=payload.get("pipelineRunId"),
                callIndex=idx,
                ok=call.ok,
                error=call.error,
                errorType=call.error_type,
                latencyMs=round(call.latency_ms, 1),
                attempts=call.attempts,
                model=call.model,
                requested=call.requested,
                returned=call.returned,
                accepted=call.accepted,
                multiStrandCount=call.multi_strand_count,
            )

        if gen_report.llm_unavailable and not (policy.explicit and policy.requires_llm):
            # Legacy/implicit hybrid default: LLM was never wired, so this
            # run is combinatorial-only. Not an error, but say so plainly.
            result.errors.append("LLM not configured — this run used the combinatorial engine only.")

        if policy.mode is GenerationMode.LLM and gen_report.llm_all_calls_failed:
            failure_policy = str(payload.get("llm_failure_policy") or self.config.llm_failure_policy or "pause").lower()
            last_error = gen_report.llm_calls[-1].error if gen_report.llm_calls else "unknown error"
            msg = f"LLM generation failed in LLM-only mode: {last_error}"
            if failure_policy == "fail":
                raise RuntimeError(msg)
            if failure_policy == "fallback_combinatorial":
                result.errors.append(f"degraded: {msg}; falling back to combinatorial engine")
                report("llm_fallback", pipelineRunId=payload.get("pipelineRunId"), reason=msg)
                more = self.generator.generate_batch(
                    batch_size - len(candidates), payload=payload, mode=GenerationMode.COMBINATORIAL
                )
                candidates.extend(more)
                result.candidates_generated = len(candidates)
            else:  # "pause" (default) — stop cleanly, wait for the user to fix config and resume
                result.llm_paused = True
                result.errors.append(msg)
                report("llm_pause", pipelineRunId=payload.get("pipelineRunId"), reason=msg)
                return result
        elif policy.mode is GenerationMode.HYBRID and gen_report.llm_all_calls_failed:
            # HYBRID already filled the shortfall from templates — this is
            # a visible degradation flag, not a run-stopping condition.
            last_error = gen_report.llm_calls[-1].error if gen_report.llm_calls else "unknown error"
            msg = f"LLM unavailable this run ({last_error}); used combinatorial fallback for the LLM-reserved slots."
            result.errors.append(f"degraded: {msg}")
            report("llm_degraded", pipelineRunId=payload.get("pipelineRunId"), reason=msg)

        # Local correlation / near-dupe filter
        filtered: list[Candidate] = []
        dupe_hash_count = 0
        duplicate_fp_count = 0
        near_dupe_count = 0
        for c in candidates:
            decision = self.corr_gate.register_local(c)
            if decision.allowed:
                filtered.append(c)
            else:
                if decision.reason == "duplicate_hash":
                    dupe_hash_count += 1
                elif decision.reason == "duplicate_fingerprint":
                    duplicate_fp_count += 1
                elif decision.reason == "near_dupe_structure":
                    near_dupe_count += 1
                logger.debug("filtered %s: %s", c.config.regular[:40], decision.reason)

        report(
            "dedupe",
            count=len(filtered),
            pre_filter_count=len(candidates),
            post_filter_count=len(filtered),
            duplicate_hash_count=dupe_hash_count,
            duplicate_fp_count=duplicate_fp_count,
            near_dupe_count=near_dupe_count,
            pipelineRunId=payload.get("pipelineRunId")
        )

        report("simulate", count=len(filtered), pipelineRunId=payload.get("pipelineRunId"))
        sim_pairs = self._simulate_batches(filtered, multi_size, result, report)

        passed_pairs: list[tuple[Candidate, AlphaResult]] = []
        fail_pairs: list[tuple[Candidate, AlphaResult]] = []

        for cand, alpha in sim_pairs:
            self._emit_alpha(cand, alpha, result)
            if alpha.all_pass:
                passed_pairs.append((cand, alpha))
                result.passed += 1
            else:
                fail_pairs.append((cand, alpha))
                self._mark_loser(cand, alpha, result)

        # Dynamic refine
        if do_refine and fail_pairs and not result.quota_paused:
            report("refine", fail_count=len(fail_pairs), pipelineRunId=payload.get("pipelineRunId"))
            refined_passed = self._refine_loop(fail_pairs, multi_size, result, report, pipeline_run_id=payload.get("pipelineRunId"))
            for cand, alpha in refined_passed:
                passed_pairs.append((cand, alpha))
                result.passed += 1

        # Correlation + submit
        for cand, alpha in passed_pairs:
            ok = self._gate_and_maybe_submit(cand, alpha, result, do_submit=do_submit, review_mode=bool(review_mode))
            if ok and do_submit:
                result.submitted += 1

        report(
            "done",
            passed=result.passed,
            submitted=result.submitted,
            simulated=result.simulated,
        )
        return result

    def _simulate_batches(
        self,
        candidates: list[Candidate],
        multi_size: int,
        result: PipelineResult,
        report: Callable[..., None],
    ) -> list[tuple[Candidate, AlphaResult]]:
        pairs: list[tuple[Candidate, AlphaResult]] = []
        chunks = chunk_for_multi_sim(candidates, multi_size)

        for chunk in chunks:
            if result.quota_paused:
                # Continue local ranking without sims
                break
            decision = self.brain.pacer.can_simulate(len(chunk))
            if not decision.allowed:
                result.quota_paused = True
                result.errors.append(f"quota: {decision.reason}")
                report("quota_pause", sleep=decision.sleep_seconds)
                # Local generation continues elsewhere; sleep briefly then break sim
                if decision.sleep_seconds and decision.sleep_seconds < 5:
                    time.sleep(decision.sleep_seconds)
                break

            try:
                if len(chunk) == 1:
                    sim_results = [self.brain.simulate(chunk[0].config)]
                else:
                    sim_results = self.brain.multi_simulate([c.config for c in chunk])
            except BrainQuotaError as e:
                result.quota_paused = True
                result.errors.append(str(e))
                report("quota_pause", reset=e.reset_seconds)
                break
            except Exception as e:
                result.errors.append(str(e))
                logger.exception("simulate batch failed")
                continue

            for cand, sim in zip(chunk, sim_results):
                result.simulated += 1
                if self.on_simulation:
                    self.on_simulation(
                        {
                            "expression": cand.config.regular,
                            "alpha_id": sim.alpha.alpha_id if sim.alpha else None,
                            "status": "ok" if sim.completed else "error",
                            "payload": cand.config.canonical_dict(),
                        }
                    )
                if not sim.completed or not sim.alpha:
                    err_alpha = AlphaResult(
                        alpha_id="",
                        config=cand.config,
                        error=sim.error or "incomplete",
                    )
                    pairs.append((cand, err_alpha))
                    continue
                pairs.append((cand, sim.alpha))
                self.corr_gate.remember(cand)
        return pairs

    def _refine_loop(
        self,
        fail_pairs: list[tuple[Candidate, AlphaResult]],
        multi_size: int,
        result: PipelineResult,
        report: Callable[..., None],
        pipeline_run_id: str | None = None,
    ) -> list[tuple[Candidate, AlphaResult]]:
        tracks = self.refine.seed_from_results(fail_pairs)
        # Cap tracks for budget
        tracks = tracks[: min(10, len(tracks))]
        passed: list[tuple[Candidate, AlphaResult]] = []

        rounds = 0
        max_rounds = 5
        while rounds < max_rounds and not result.quota_paused:
            rounds += 1
            active = self.refine.active_tracks()
            if not active:
                break
            mutants: list[Candidate] = []
            track_for: list = []
            for track in active[:5]:
                ms = self.refine.next_mutations(track)
                for m in ms:
                    mutants.append(m)
                    track_for.append(track)

            if not mutants:
                break

            pairs = self._simulate_batches(mutants, multi_size, result, report)
            result.refined += len(pairs)

            for (cand, alpha), track in zip(pairs, track_for[: len(pairs)]):
                self.refine.record_result(track, cand, alpha)
                self._emit_alpha(cand, alpha, result)
                if alpha.all_pass:
                    passed.append((cand, alpha))
                    track.abandoned = True
                    track.abandon_reason = "passed"
                else:
                    self._mark_loser(cand, alpha, result)

            result.abandoned = sum(1 for t in self.refine.tracks if t.abandoned)
            report("refine_round", round=rounds, passed=len(passed), abandoned=result.abandoned, pipelineRunId=pipeline_run_id)

        return passed

    def _gate_and_maybe_submit(
        self,
        cand: Candidate,
        alpha: AlphaResult,
        result: PipelineResult,
        *,
        do_submit: bool,
        review_mode: bool,
    ) -> bool:
        # Platform corr before submit
        if alpha.alpha_id:
            # Optional PnL pearson
            try:
                pnl = self.brain.get_pnl(alpha.alpha_id)
                if pnl:
                    pnl_dec = self.corr_gate.check_pnl(pnl)
                    if not pnl_dec.allowed:
                        result.errors.append(f"pnl_corr block {alpha.alpha_id}")
                        self._mark_loser(cand, alpha, result, reason="pnl_corr")
                        return False
                    self.corr_gate.remember(cand, pnl)
            except Exception:
                pass

            corr = self.corr_gate.check_platform(self.brain, alpha.alpha_id)
            if not corr.allowed:
                result.errors.append(f"corr block {alpha.alpha_id}: {corr.reason}")
                self._mark_loser(cand, alpha, result, reason=corr.reason)
                return False

            # Refresh submission checks
            try:
                checks = self.brain.get_check_submission(alpha.alpha_id)
                if checks:
                    alpha.checks = checks
                    if not alpha.all_pass:
                        self._mark_loser(cand, alpha, result, reason="check_submission")
                        return False
            except Exception as e:
                logger.warning("check_submission failed: %s", e)

        record = {
            "expression": cand.config.regular,
            "alpha_id": alpha.alpha_id,
            "sharpe": alpha.sharpe,
            "fitness": alpha.fitness,
            "turnover": alpha.turnover,
            "config_hash": cand.config_hash,
        }

        if review_mode or not do_submit:
            result.review_queue.append(record)
            return False

        if not alpha.alpha_id:
            return False

        try:
            ok = self.brain.submit_alpha(alpha.alpha_id)
            if ok:
                record["submitted"] = True
                result.alphas.append(record)
            return ok
        except Exception as e:
            result.errors.append(f"submit failed: {e}")
            return False

    # ------------------------------------------------------ other job types
    def _run_simulate_batch(
        self,
        job_id: str,
        job_type: str,
        payload: dict[str, Any],
        *,
        progress: ProgressFn | None = None,
    ) -> PipelineResult:
        result = PipelineResult(job_id=job_id, job_type=job_type)
        self._ensure_brain(payload)
        expressions = payload.get("expressions") or payload.get("alphas") or []
        settings = payload.get("settings") or {}
        if not isinstance(settings, dict):
            settings = {}
        candidates: list[Candidate] = []
        for expr in expressions:
            if isinstance(expr, dict):
                code = expr.get("regular") or expr.get("expression") or expr.get("code") or ""
                decay = int(expr.get("decay", settings.get("decay", 0)))
                neut = expr.get("neutralization", settings.get("neutralization", "SUBINDUSTRY"))
            else:
                code = str(expr)
                decay = int(settings.get("decay", payload.get("decay", 0)))
                neut = settings.get("neutralization", payload.get("neutralization", "SUBINDUSTRY"))
            c = self.generator._make_candidate(
                code,
                settings.get("region", payload.get("region", "USA")),
                settings.get("universe", payload.get("universe", "TOP3000")),
                int(settings.get("delay", payload.get("delay", 1))),
                source="batch",
                decay=decay,
                neutralization=neut,
            )
            if c and self.generator._accept(c):
                candidates.append(c)

        result.candidates_generated = len(candidates)
        multi = max(2, min(10, int(payload.get("multi_sim_size") or self.config.multi_sim_size)))

        def report(stage: str, **extra: Any) -> None:
            if progress:
                progress({"stage": stage, "job_id": job_id, **extra})

        pairs = self._simulate_batches(candidates, multi, result, report)
        for cand, alpha in pairs:
            self._emit_alpha(cand, alpha, result)
            if alpha.all_pass:
                result.passed += 1
            else:
                self._mark_loser(cand, alpha, result)
        return result

    def _run_simulate_alpha(
        self,
        job_id: str,
        job_type: str,
        payload: dict[str, Any],
        *,
        progress: ProgressFn | None = None,
    ) -> PipelineResult:
        """Web SIMULATE_ALPHA job: single expression + settings."""
        expression = payload.get("expression") or ""
        settings = payload.get("settings") if isinstance(payload.get("settings"), dict) else {}
        return self._run_simulate_batch(
            job_id,
            job_type,
            {
                **payload,
                "expressions": [expression] if expression else [],
                "settings": settings,
            },
            progress=progress,
        )

    def _run_brain_auth(
        self,
        job_id: str,
        job_type: str,
        payload: dict[str, Any],
        *,
        progress: ProgressFn | None = None,
    ) -> PipelineResult:
        result = PipelineResult(job_id=job_id, job_type=job_type)
        brain_account_id = payload.get("brainAccountId")
        if progress:
            progress({"stage": "auth", "job_id": job_id, "reason": payload.get("reason")})
        try:
            self._ensure_brain(payload)
            if self.update_brain_status and brain_account_id:
                self.update_brain_status(
                    {
                        "brainAccountId": brain_account_id,
                        "personaStatus": "COMPLETED",
                        "lastAuthError": None,
                        "ok": True,
                    }
                )
        except RuntimeError as e:
            msg = str(e)
            result.errors.append(msg)
            persona_pending = "persona" in msg.lower()
            if self.update_brain_status and brain_account_id:
                self.update_brain_status(
                    {
                        "brainAccountId": brain_account_id,
                        "personaStatus": "PENDING" if persona_pending else "FAILED",
                        "lastAuthError": msg[:500],
                        "ok": False,
                    }
                )
            if not persona_pending:
                raise
        return result

    def _run_quota_sync(
        self,
        job_id: str,
        job_type: str,
        payload: dict[str, Any],
        *,
        progress: ProgressFn | None = None,
    ) -> PipelineResult:
        result = PipelineResult(job_id=job_id, job_type=job_type)
        self._ensure_brain(payload)
        state = self.brain.pacer.state
        if progress:
            body: dict[str, Any] = {
                "stage": "quota_sync",
                "job_id": job_id,
                "remaining": state.remaining,
                "limit": state.limit,
            }
            if payload.get("brainAccountId"):
                body["quota"] = {
                    "brainAccountId": payload["brainAccountId"],
                    "remaining": int(state.remaining or 0),
                    "limit": int(state.limit) if state.limit is not None else None,
                }
            progress(body)
        return result

    def _run_refine(
        self,
        job_id: str,
        job_type: str,
        payload: dict[str, Any],
        *,
        progress: ProgressFn | None = None,
    ) -> PipelineResult:
        # Treat as pipeline with small batch focused on refine of given expressions
        payload = {**payload, "batch_size": payload.get("batch_size", 5), "refine": True, "submit": payload.get("submit", False)}
        # Seed generator by simulating provided expressions first
        return self._run_pipeline(job_id, job_type, payload, progress=progress)

    def _run_submit(
        self,
        job_id: str,
        job_type: str,
        payload: dict[str, Any],
        *,
        progress: ProgressFn | None = None,
    ) -> PipelineResult:
        result = PipelineResult(job_id=job_id, job_type=job_type)
        self._ensure_brain(payload)
        # Web: alphaId / brainAlphaId; standalone: alpha_ids list
        alpha_ids: list[Any] = list(payload.get("alpha_ids") or payload.get("alphas") or [])
        if payload.get("brainAlphaId"):
            alpha_ids.append(payload["brainAlphaId"])
        elif payload.get("alphaId") and not alpha_ids:
            # May be BRAIN id when force-submitted from queue after sync
            alpha_ids.append(payload["alphaId"])
        for aid in alpha_ids:
            alpha_id = aid if isinstance(aid, str) else aid.get("alpha_id") or aid.get("id") or aid.get("brainAlphaId")
            if not alpha_id:
                continue
            corr = self.corr_gate.check_platform(self.brain, str(alpha_id))
            if not corr.allowed:
                result.errors.append(f"corr block {alpha_id}")
                continue
            checks = self.brain.get_check_submission(str(alpha_id))
            if checks and not all(c.result.value == "PASS" for c in checks if c.result.value != "WARNING"):
                result.errors.append(f"checks fail {alpha_id}")
                continue
            if self.brain.submit_alpha(str(alpha_id)):
                result.submitted += 1
                result.alphas.append({"alpha_id": alpha_id, "submitted": True})
            if progress:
                progress({"stage": "submit", "alpha_id": alpha_id, "submitted": result.submitted})
        return result

    def _run_kb_ingest(
        self,
        job_id: str,
        job_type: str,
        payload: dict[str, Any],
        *,
        progress: ProgressFn | None = None,
    ) -> PipelineResult:
        """Standalone CLI utility: mark loser hashes/fingerprints in the monotone KB.

        Unrelated to document knowledge base uploads (see apps/web `/api/knowledge`,
        which extracts and injects doc text into LLM prompts on its own — the web app
        never enqueues this job type).
        """
        result = PipelineResult(job_id=job_id, job_type=job_type)
        losers = payload.get("losers") or payload.get("hashes") or []
        for item in losers:
            if isinstance(item, str):
                self.kb.mark_loser(config_hash=item, reason="ingest")
            elif isinstance(item, dict):
                self.kb.mark_loser(
                    config_hash=item.get("config_hash") or item.get("hash"),
                    fingerprint=item.get("fingerprint"),
                    reason=item.get("reason", "ingest"),
                    meta=item,
                )
            result.losers_marked += 1
        if progress:
            progress({"stage": "kb_ingest", "count": result.losers_marked})
        return result

    # --------------------------------------------------------------- helpers
    def _ensure_brain(self, payload: dict[str, Any]) -> None:
        email = payload.get("brain_email") or self.config.brain_email
        password = payload.get("brain_password") or self.config.brain_password

        brain_account_id = payload.get("brainAccountId")
        if brain_account_id and self.fetch_brain_credentials and not (email and password):
            creds = self.fetch_brain_credentials(str(brain_account_id))
            if creds:
                email = creds.get("email") or email
                password = creds.get("password") or password
                # If UI already completed persona, prefer resume path when needed
                if creds.get("personaStatus") == "COMPLETED" and self.brain._persona_url:
                    resumed = self.brain.resume_persona()
                    if resumed.ok:
                        return

        if (payload.get("mock") or self.config.brain_mock or self.brain.mock) and not email:
            email = "mock@local"
            password = password or "mock"
            self.brain.mock = True

        if email:
            self.brain.email = email
        if password:
            self.brain.password = password
        auth = self.brain.start_session()
        if auth.persona_required:
            if self.update_brain_status and brain_account_id:
                self.update_brain_status(
                    {
                        "brainAccountId": brain_account_id,
                        "personaStatus": "PENDING",
                        "lastAuthError": "Biometric persona required",
                        "ok": False,
                    }
                )
            if self._progress:
                self._progress({
                    "stage": "auth",
                    "progressMessage": f"BRAIN persona authentication required. Open: {auth.persona_url}\nWaiting 5 minutes for you to complete the scan..."
                })
            
            auth = self.brain.resume_persona(auth.persona_url)
            
            if auth.ok:
                if self.update_brain_status and brain_account_id:
                    self.update_brain_status(
                        {
                            "brainAccountId": brain_account_id,
                            "personaStatus": "COMPLETED",
                            "lastAuthError": None,
                            "ok": True,
                        }
                    )
            else:
                raise RuntimeError(
                    f"BRAIN persona authentication required. Open: {auth.persona_url} "
                    "then mark biometrics complete in the UI and retry."
                )
        if not auth.ok:
            if self.update_brain_status and brain_account_id:
                self.update_brain_status(
                    {
                        "brainAccountId": brain_account_id,
                        "personaStatus": "FAILED",
                        "lastAuthError": auth.message,
                        "ok": False,
                    }
                )
            raise RuntimeError(f"BRAIN auth failed: {auth.message}")

    def _wire_llm(self, payload: dict[str, Any]) -> None:
        # Prefer BYOK from control plane when tenantId present
        tenant_id = payload.get("tenantId")
        provider = None
        config = payload.get("config") if isinstance(payload.get("config"), dict) else {}
        if config.get("llmProvider"):
            provider = str(config["llmProvider"])
        
        # Mapping of default base URLs per provider
        PROVIDER_DEFAULTS = {
            "OPENROUTER": "https://openrouter.ai/api/v1",
            "GOOGLE_AI_STUDIO": "https://generativelanguage.googleapis.com/v1beta/openai",
            "NVIDIA_NIM": "https://integrate.api.nvidia.com/v1",
            "DEEPSEEK": "https://api.deepseek.com/v1",
            "MINIMAX": "https://api.minimax.chat/v1",
            "OPENAI": "https://api.openai.com/v1",
            "ANTHROPIC": "https://api.anthropic.com",
        }

        env_key = self.config.openrouter_api_key
        env_base = PROVIDER_DEFAULTS.get(provider, self.config.openrouter_base_url)
        env_model = config.get("llmModel") or self.config.openrouter_model

        if tenant_id and self.fetch_llm_keys:
            keys = self.fetch_llm_keys(str(tenant_id), provider)
            if keys:
                k0 = keys[0]
                env_key = k0.get("apiKey") or env_key
                env_base = k0.get("baseUrl") or PROVIDER_DEFAULTS.get(k0.get("provider"), env_base)

        max_retries = int(payload.get("llm_max_retries") or self.config.llm_max_retries)
        client = LLMClient.from_payload_or_env(
            payload,
            env_key=env_key,
            env_base=env_base,
            env_model=env_model,
            max_retries=max_retries,
        )
        # Web resolves config.knowledgeDocIds -> plaintext server-side and hands it to
        # the worker as a plain string, so this reaches every provider identically.
        knowledge_context = payload.get("knowledgeContext") or payload.get("knowledge_context")
        if client:
            def propose(p: dict[str, Any], n: int) -> LLMCallResult:
                # LLMConfigError intentionally propagates — the generator
                # logs it as a hard-stop for this batch rather than
                # retrying against a broken config.
                return client.propose_batch(
                    n=n,
                    region=p.get("region", "USA"),
                    fields=p.get("fields"),
                    feedback=p.get("llm_feedback"),
                    knowledge_context=knowledge_context,
                    system_prompt=config.get("systemPrompt"),
                    user_prompt_template=config.get("userPromptTemplate"),
                    multi_strand=config.get("multiStrand", True),
                )
            self.generator.llm_propose = propose
        else:
            self.generator.llm_propose = None

    def _emit_alpha(self, cand: Candidate, alpha: AlphaResult, result: PipelineResult) -> None:
        # Build raw checks list
        checks_list = []
        for c in alpha.checks:
            val = c.value
            if val is None and c.raw and isinstance(c.raw, dict):
                val = c.raw.get("value")
            lim = c.limit
            if lim is None and c.raw and isinstance(c.raw, dict):
                lim = c.raw.get("limit")
            checks_list.append({
                "name": c.name,
                "result": c.result.value,
                "value": val,
                "limit": lim,
            })

        record = {
            "id": f"rec_{uuid.uuid4().hex[:10]}",
            "expression": cand.config.regular,
            "config_hash": cand.config_hash,
            "alpha_id": alpha.alpha_id,
            "sharpe": alpha.sharpe,
            "fitness": alpha.fitness,
            "turnover": alpha.turnover,
            "outcome": "PASS" if alpha.all_pass else ("ERROR" if alpha.error else "FAIL"),
            "checks": checks_list,
        }
        result.alphas.append(record)
        if self.on_alpha:
            self.on_alpha(record)

        if self._progress:
            status = "PASSED" if alpha.all_pass else ("ERROR" if alpha.error else "FAILED")
            
            # Map checks objects including complex types
            checks_obj = {}
            for c in alpha.checks:
                val = c.value
                if val is None and c.raw and isinstance(c.raw, dict):
                    val = c.raw.get("value")
                lim = c.limit
                if lim is None and c.raw and isinstance(c.raw, dict):
                    lim = c.raw.get("limit")
                checks_obj[c.name] = {
                    "result": c.result.value,
                    "value": val,
                    "limit": lim,
                }

            # Map all metrics fields
            metrics_dict = {}
            if alpha.sharpe is not None: metrics_dict["sharpe"] = alpha.sharpe
            if alpha.fitness is not None: metrics_dict["fitness"] = alpha.fitness
            if alpha.turnover is not None: metrics_dict["turnover"] = alpha.turnover
            if alpha.returns is not None: metrics_dict["returns"] = alpha.returns
            if alpha.drawdown is not None: metrics_dict["drawdown"] = alpha.drawdown
            if alpha.margin is not None: metrics_dict["margin"] = alpha.margin

            if alpha.raw and isinstance(alpha.raw, dict):
                is_block = alpha.raw.get("is") or {}
                for k, val in is_block.items():
                    if k != "checks" and val is not None:
                        if isinstance(val, (dict, list)):
                            metrics_dict[k] = val
                        else:
                            try:
                                metrics_dict[k] = float(val)
                            except (ValueError, TypeError):
                                metrics_dict[k] = val

            # Include source in settings payload
            settings_dict = cand.config.canonical_dict()
            settings_dict["source"] = cand.source
            self._progress(
                {
                    "stage": "alpha",
                    "message": f"alpha {status}",
                    "alphaUpdates": [
                        {
                            "expression": cand.config.regular,
                            "brainAlphaId": alpha.alpha_id or None,
                            "hash": cand.config_hash,
                            "astFingerprint": cand.fingerprint,
                            "metrics": metrics_dict,
                            "checks": checks_obj,
                            "status": status,
                            "settings": settings_dict,
                        }
                    ],
                }
            )

    def _mark_loser(
        self,
        cand: Candidate,
        alpha: AlphaResult,
        result: PipelineResult,
        reason: str = "fail",
    ) -> None:
        self.kb.mark_loser(
            config_hash=cand.config_hash,
            fingerprint=cand.fingerprint,
            reason=reason,
            meta={"sharpe": alpha.sharpe, "expression": cand.config.regular[:200]},
        )
        result.losers_marked += 1
