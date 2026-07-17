"""Alpha generation: template grid + deterministic mutations + LLM, mode-selectable.

Generation runs in one of three modes:
  - COMBINATORIAL: template grid + mutations + random fill only. No LLM.
  - LLM: LLM proposals only. No template/mutation/random fill of the main
    budget (a caller-driven fallback is a separate, explicit decision — see
    PipelineEngine's llm_failure_policy).
  - HYBRID: an explicit fraction of the batch is reserved for the LLM and
    that call always happens first, before templates get a chance to fill
    the quota. This is the fix for the old behavior where the template grid
    alone (up to ~192 candidates for default fields/windows) would satisfy
    the batch size before the LLM step was ever reached, making it dead
    code whenever a batch size was achievable from templates alone —
    which was effectively always.

Every LLM call made during generate_batch() is recorded on
`self.last_report` (a GenerationReport) so callers can report real
telemetry — whether the LLM was actually invoked, how long it took, how
many candidates it returned/accepted, and the exact error if it failed —
instead of a static "LLM enabled" flag that says nothing about what
actually happened on this run.
"""

from __future__ import annotations

import itertools
import logging
import random
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Callable

from wadquant_brain.fingerprint import expression_fingerprint, structural_fingerprint
from wadquant_brain.hash_cache import config_sha256
from wadquant_brain.models import AlphaConfig
from wadquant_worker.pipeline.kb import MonotoneKB
from wadquant_worker.pipeline.llm import LLMCallResult, LlmCandidate

logger = logging.getLogger(__name__)

# Classic quantitative templates with {field} and {window} placeholders
TEMPLATES: list[str] = [
    "rank(ts_delta({field}, {window}))",
    "ts_zscore({field}, {window})",
    "rank(ts_delta({field}, {window}) / ts_std({field}, {window}))",
    "group_rank(ts_delta({field}, {window}), subindustry)",
    "group_zscore(ts_mean({field}, {window}), industry)",
    "-ts_delta({field}, {window})",
    "rank({field}) - group_rank({field}, sector)",
    "ts_rank({field}, {window})",
    "signed_power(ts_delta({field}, {window}), 0.5)",
    "ts_av_diff({field}, {window})",
    "rank(ts_corr({field}, volume, {window}))",
    "group_neutralize(ts_zscore({field}, {window}), subindustry)",
    "ts_mean({field}, {window}) - ts_mean({field}, {window2})",
    "rank(close / ts_mean(close, {window}) - 1)",
    "ts_delta(rank({field}), {window})",
]

DEFAULT_FIELDS = [
    "close",
    "open",
    "high",
    "low",
    "volume",
    "vwap",
    "returns",
    "cap",
    "adv20",
]

DEFAULT_WINDOWS = [5, 10, 20, 60, 120]
DEFAULT_DECAYS = [0, 3, 6, 10]
DEFAULT_NEUTRALIZATIONS = ["SUBINDUSTRY", "INDUSTRY", "MARKET", "SECTOR"]

# Cross-sectional normalizer used when assembling a multi-strand composite
# from the LLM's sub-signals.
_STRAND_NORMALIZERS = {"rank_sum": "rank", "zscore_sum": "zscore", "raw_sum": None}
_MAX_STRANDS_PER_CANDIDATE = 4


class GenerationMode(str, Enum):
    COMBINATORIAL = "COMBINATORIAL"
    LLM = "LLM"
    HYBRID = "HYBRID"


@dataclass
class GenerationPolicy:
    """Resolved generation mode plus whether it was explicitly requested.

    `explicit=True` means a caller (the web UI, an API payload) asked for
    this mode by name — if it requires an LLM and none is available, that
    is an error, not a silent downgrade. `explicit=False` means no mode was
    specified at all (legacy payloads, direct engine/test calls) — in that
    case we behave like the old "use LLM opportunistically if wired"
    default, without failing when it isn't.
    """

    mode: GenerationMode = GenerationMode.HYBRID
    explicit: bool = False

    @property
    def requires_llm(self) -> bool:
        return self.mode in (GenerationMode.LLM, GenerationMode.HYBRID)

    @property
    def uses_combinatorial(self) -> bool:
        return self.mode in (GenerationMode.COMBINATORIAL, GenerationMode.HYBRID)

    @classmethod
    def from_methods(cls, methods: list[str] | Any) -> "GenerationPolicy":
        if not methods:
            return cls(mode=GenerationMode.HYBRID, explicit=False)
        upper = {str(m).upper() for m in methods if str(m).strip()}
        if not upper:
            return cls(mode=GenerationMode.HYBRID, explicit=False)
        has_llm = "LLM" in upper
        has_template = "TEMPLATE" in upper
        if has_llm and has_template:
            mode = GenerationMode.HYBRID
        elif has_llm:
            mode = GenerationMode.LLM
        elif has_template:
            mode = GenerationMode.COMBINATORIAL
        else:
            # Only unimplemented methods requested (e.g. GP, MCTS) — fall
            # back to the deterministic engine rather than generating
            # nothing.
            mode = GenerationMode.COMBINATORIAL
        return cls(mode=mode, explicit=True)


@dataclass
class LlmCallLog:
    """One LLM propose_batch() call, for telemetry/progress reporting."""

    ok: bool
    error: str | None
    error_type: str | None
    latency_ms: float
    attempts: int
    model: str
    provider_base_url: str
    requested: int
    returned: int
    accepted: int
    multi_strand_count: int = 0


@dataclass
class GenerationReport:
    """Summary of one generate_batch() call — what actually happened,
    broken down by source, plus the full LLM call log."""

    mode: GenerationMode = GenerationMode.HYBRID
    mode_explicit: bool = False
    template_count: int = 0
    mutation_count: int = 0
    llm_count: int = 0
    llm_multi_strand_count: int = 0
    random_count: int = 0
    llm_calls: list[LlmCallLog] = field(default_factory=list)
    llm_unavailable: bool = False  # LLM required by mode but no client wired
    llm_all_calls_failed: bool = False

    def to_meta(self) -> dict[str, Any]:
        return {
            "mode": self.mode.value,
            "modeExplicit": self.mode_explicit,
            "templateCount": self.template_count,
            "mutationCount": self.mutation_count,
            "llmCount": self.llm_count,
            "llmMultiStrandCount": self.llm_multi_strand_count,
            "randomCount": self.random_count,
            "llmCalls": [
                {
                    "ok": c.ok,
                    "error": c.error,
                    "errorType": c.error_type,
                    "latencyMs": round(c.latency_ms, 1),
                    "attempts": c.attempts,
                    "model": c.model,
                    "requested": c.requested,
                    "returned": c.returned,
                    "accepted": c.accepted,
                    "multiStrandCount": c.multi_strand_count,
                }
                for c in self.llm_calls
            ],
            "llmUnavailable": self.llm_unavailable,
            "llmAllCallsFailed": self.llm_all_calls_failed,
        }


@dataclass
class Candidate:
    config: AlphaConfig
    config_hash: str
    fingerprint: str
    structural_fp: str
    source: str = "template"
    parent_hash: str | None = None
    meta: dict[str, Any] = field(default_factory=dict)


class AlphaGenerator:
    def __init__(
        self,
        kb: MonotoneKB | None = None,
        *,
        region: str = "USA",
        universe: str = "TOP3000",
        delay: int = 1,
        seed: int = 42,
        llm_propose: Callable[[dict[str, Any], int], LLMCallResult] | None = None,
        llm_batch_fraction: float = 0.4,
        llm_call_size: int = 8,
        llm_max_calls_per_batch: int = 6,
    ) -> None:
        self.kb = kb or MonotoneKB()
        self.region = region
        self.universe = universe
        self.delay = delay
        self.rng = random.Random(seed)
        # Callable(payload, n) -> LLMCallResult. Set by PipelineEngine when
        # a client can be constructed for the run.
        self.llm_propose = llm_propose
        self.llm_batch_fraction = min(1.0, max(0.05, llm_batch_fraction))
        self.llm_call_size = max(1, llm_call_size)
        self.llm_max_calls_per_batch = max(1, llm_max_calls_per_batch)
        self._seen_fp: set[str] = set()
        self._seen_hash: set[str] = set()
        self.last_report = GenerationReport()

    def generate_batch(
        self,
        n: int = 20,
        *,
        fields: list[str] | None = None,
        windows: list[int] | None = None,
        payload: dict[str, Any] | None = None,
        include_llm: bool = True,
        mode: GenerationMode | GenerationPolicy | None = None,
    ) -> list[Candidate]:
        payload = payload or {}
        fields = fields or payload.get("fields") or DEFAULT_FIELDS
        windows = windows or payload.get("windows") or DEFAULT_WINDOWS
        region = payload.get("region", self.region)
        universe = payload.get("universe", self.universe)
        delay = int(payload.get("delay", self.delay))

        policy = self._resolve_policy(mode, payload)
        report = GenerationReport(mode=policy.mode, mode_explicit=policy.explicit)
        self.last_report = report

        candidates: list[Candidate] = []

        llm_enabled = include_llm and policy.requires_llm and self.llm_propose is not None
        if include_llm and policy.requires_llm and self.llm_propose is None:
            report.llm_unavailable = True

        # ---------------------------------------------------- LLM (first!)
        # Runs before the template grid so it is never starved by templates
        # alone satisfying the batch quota.
        if llm_enabled and policy.mode in (GenerationMode.LLM, GenerationMode.HYBRID):
            llm_budget = n if policy.mode is GenerationMode.LLM else max(1, round(n * self.llm_batch_fraction))
            self._run_llm_phase(candidates, llm_budget, payload, region, universe, delay, report)
            report.llm_all_calls_failed = bool(report.llm_calls) and not any(c.ok for c in report.llm_calls)
            if policy.mode is GenerationMode.LLM:
                # Pure LLM mode: the template/mutation/random phases below
                # are intentionally skipped. Whatever the LLM produced is
                # the batch; shortfalls are the caller's (engine's)
                # decision to retry, pause, or explicitly fall back.
                return candidates[:n]

        if not policy.uses_combinatorial:
            return candidates[:n]

        # 1) Template grid (deterministic order)
        for expr in self._template_grid(fields, windows):
            cand = self._make_candidate(expr, region, universe, delay, source="template")
            if cand and self._accept(cand):
                candidates.append(cand)
                report.template_count += 1
            if len(candidates) >= n:
                return candidates[:n]

        # 2) Deterministic mutations of accepted templates
        base = [c for c in candidates if c.source == "template"]
        for parent in base:
            for mutant in self._mutate(parent, count=3):
                if self._accept(mutant):
                    candidates.append(mutant)
                    report.mutation_count += 1
                if len(candidates) >= n:
                    return candidates[:n]

        # 3) Fill remaining with more mutations / random template fills
        guard = 0
        while len(candidates) < n and guard < n * 20:
            guard += 1
            field = self.rng.choice(fields)
            window = self.rng.choice(windows)
            tmpl = self.rng.choice(TEMPLATES)
            expr = tmpl.format(field=field, window=window, window2=max(window * 2, window + 5))
            decay = self.rng.choice(DEFAULT_DECAYS)
            neut = self.rng.choice(DEFAULT_NEUTRALIZATIONS)
            cand = self._make_candidate(
                expr, region, universe, delay, source="random", decay=decay, neutralization=neut
            )
            if cand and self._accept(cand):
                candidates.append(cand)
                report.random_count += 1

        return candidates[:n]

    def _resolve_policy(
        self, mode: GenerationMode | GenerationPolicy | None, payload: dict[str, Any]
    ) -> GenerationPolicy:
        if isinstance(mode, GenerationPolicy):
            return mode
        if isinstance(mode, GenerationMode):
            return GenerationPolicy(mode=mode, explicit=True)
        methods = payload.get("generation_methods") or payload.get("generationMethods")
        return GenerationPolicy.from_methods(methods)

    def _run_llm_phase(
        self,
        candidates: list[Candidate],
        budget: int,
        payload: dict[str, Any],
        region: str,
        universe: str,
        delay: int,
        report: GenerationReport,
    ) -> int:
        """Call the LLM (possibly multiple times) until `budget` accepted
        candidates are collected or the per-batch call cap is hit. Every
        call — success or failure — is logged onto `report`."""
        assert self.llm_propose is not None
        accepted_before = len(candidates)
        remaining = budget
        calls = 0
        consecutive_zero_accept = 0
        while remaining > 0 and calls < self.llm_max_calls_per_batch:
            calls += 1
            request_n = min(remaining, self.llm_call_size)
            try:
                result = self.llm_propose(payload, request_n)
            except Exception as e:  # LLMConfigError or anything unexpected
                logger.error("LLM propose call failed hard: %s", e)
                report.llm_calls.append(
                    LlmCallLog(
                        ok=False,
                        error=str(e),
                        error_type="config",
                        latency_ms=0.0,
                        attempts=0,
                        model=payload.get("llm_model", ""),
                        provider_base_url="",
                        requested=request_n,
                        returned=0,
                        accepted=0,
                    )
                )
                break

            accepted_this_call = 0
            multi_strand_this_call = 0
            for item in result.candidates:
                expr = self._assemble_llm_expression(item)
                if not expr:
                    continue
                source = "llm_multi_strand" if len(item.strands) >= 2 else "llm"
                cand = self._make_candidate(
                    expr, region, universe, delay, source=source,
                )
                if cand:
                    cand.meta["rationale"] = item.rationale
                if cand and self._accept(cand):
                    candidates.append(cand)
                    accepted_this_call += 1
                    if source == "llm_multi_strand":
                        multi_strand_this_call += 1
                    if len(candidates) - accepted_before >= budget:
                        break

            report.llm_calls.append(
                LlmCallLog(
                    ok=result.ok,
                    error=result.error,
                    error_type=result.error_type,
                    latency_ms=result.latency_ms,
                    attempts=result.attempts,
                    model=result.model,
                    provider_base_url=result.provider_base_url,
                    requested=request_n,
                    returned=len(result.candidates),
                    accepted=accepted_this_call,
                    multi_strand_count=multi_strand_this_call,
                )
            )
            report.llm_count += accepted_this_call
            report.llm_multi_strand_count += multi_strand_this_call
            remaining = budget - (len(candidates) - accepted_before)

            if not result.ok:
                # Don't hammer a failing endpoint repeatedly within one batch.
                break

            if accepted_this_call == 0:
                consecutive_zero_accept += 1
                if consecutive_zero_accept >= 2:
                    # Same prompt/context is very likely to keep returning
                    # duplicates/losers — stop burning LLM calls on it
                    # rather than exhausting llm_max_calls_per_batch for
                    # zero benefit.
                    logger.info(
                        "LLM propose returning only duplicates/losers after %d calls; stopping this batch's LLM phase early.",
                        calls,
                    )
                    break
            else:
                consecutive_zero_accept = 0

        return len(candidates) - accepted_before

    def _assemble_llm_expression(self, item: LlmCandidate) -> str | None:
        if item.strands and len(item.strands) >= 2:
            exprs = [s["expr"].strip() for s in item.strands[:_MAX_STRANDS_PER_CANDIDATE] if s.get("expr", "").strip()]
            if len(exprs) < 2:
                return None
            weights = item.weights[: len(exprs)] if item.weights else None
            return combine_strands(exprs, weights, item.combiner)
        if item.expression:
            return item.expression.strip() or None
        return None

    def _template_grid(self, fields: list[str], windows: list[int]) -> list[str]:
        exprs: list[str] = []
        # Bounded cartesian product for predictability
        for tmpl, field, window in itertools.product(TEMPLATES[:8], fields[:6], windows[:4]):
            try:
                exprs.append(tmpl.format(field=field, window=window, window2=window * 2))
            except KeyError:
                continue
        return exprs

    def _mutate(self, parent: Candidate, count: int = 3) -> list[Candidate]:
        out: list[Candidate] = []
        expr = parent.config.regular
        ops_swap = [
            ("ts_mean", "ts_rank"),
            ("ts_zscore", "ts_av_diff"),
            ("ts_delta", "ts_delay"),
            ("group_rank", "group_zscore"),
            ("rank", "zscore"),
        ]
        for i in range(count):
            new_expr = expr
            # Operator swap
            for a, b in ops_swap:
                if a in new_expr and self.rng.random() < 0.5:
                    new_expr = new_expr.replace(a, b, 1)
                    break
            # Window tweak via simple digit replacement near common windows
            for w in (5, 10, 20, 60, 120):
                if f", {w})" in new_expr or f",{w})" in new_expr:
                    new_w = self.rng.choice([x for x in DEFAULT_WINDOWS if x != w] or [w + 1])
                    new_expr = new_expr.replace(f", {w})", f", {new_w})", 1)
                    break
            # Settings mutation
            decay = parent.config.decay
            if self.rng.random() < 0.4:
                decay = self.rng.choice(DEFAULT_DECAYS)
            neut = parent.config.neutralization
            if self.rng.random() < 0.3:
                neut = self.rng.choice(DEFAULT_NEUTRALIZATIONS)

            cand = self._make_candidate(
                new_expr,
                parent.config.region,
                parent.config.universe,
                parent.config.delay,
                source="mutation",
                decay=decay,
                neutralization=neut,
                parent_hash=parent.config_hash,
            )
            if cand:
                out.append(cand)
        return out

    def mutate_for_refine(
        self,
        parent: Candidate | AlphaConfig,
        failed_checks: list[str],
        *,
        budget: int = 5,
    ) -> list[Candidate]:
        """Targeted mutations based on failed check names."""
        if isinstance(parent, AlphaConfig):
            cfg = parent
            parent_hash = config_sha256(cfg)
        else:
            cfg = parent.config
            parent_hash = parent.config_hash

        expr = cfg.regular
        out: list[Candidate] = []
        fails = {f.upper() for f in failed_checks}

        for i in range(budget):
            new_expr = expr
            decay = cfg.decay
            neut = cfg.neutralization
            truncation = cfg.truncation

            if "HIGH_TURNOVER" in fails:
                decay = min(decay + 3 + i, 20)
                # stretch windows
                for w in sorted(DEFAULT_WINDOWS, reverse=True):
                    if f", {w})" in new_expr:
                        new_expr = new_expr.replace(f", {w})", f", {min(w * 2, 252)})", 1)
                        break
            if "LOW_SHARPE" in fails or "LOW_FITNESS" in fails:
                if "rank(" not in new_expr:
                    new_expr = f"rank({new_expr})"
                elif "group_neutralize" not in new_expr:
                    new_expr = f"group_neutralize({new_expr}, subindustry)"
            if "CONCENTRATED_WEIGHT" in fails:
                neut = "SUBINDUSTRY"
                truncation = min(0.08, truncation)
                if "scale(" not in new_expr:
                    new_expr = f"scale({new_expr})"
            if "LOW_SUB_UNIVERSE_SHARPE" in fails:
                neut = self.rng.choice(["INDUSTRY", "SECTOR", "MARKET"])

            cand = self._make_candidate(
                new_expr,
                cfg.region,
                cfg.universe,
                cfg.delay,
                source="refine",
                decay=decay,
                neutralization=neut,
                truncation=truncation,
                parent_hash=parent_hash,
            )
            if cand and self._accept(cand):
                out.append(cand)
        return out

    def _make_candidate(
        self,
        expr: str,
        region: str,
        universe: str,
        delay: int,
        *,
        source: str,
        decay: int = 0,
        neutralization: str = "SUBINDUSTRY",
        truncation: float = 0.08,
        parent_hash: str | None = None,
    ) -> Candidate | None:
        expr = expr.strip()
        if not expr:
            return None
        config = AlphaConfig(
            regular=expr,
            region=region,
            universe=universe,
            delay=delay,
            decay=decay,
            neutralization=neutralization,
            truncation=truncation,
        )
        h = config_sha256(config)
        fp = expression_fingerprint(expr)
        sfp = structural_fingerprint(expr)
        return Candidate(
            config=config,
            config_hash=h,
            fingerprint=fp,
            structural_fp=sfp,
            source=source,
            parent_hash=parent_hash,
        )

    def _accept(self, cand: Candidate) -> bool:
        if cand.config_hash in self._seen_hash or cand.fingerprint in self._seen_fp:
            return False
        if self.kb.is_loser(config_hash=cand.config_hash, fingerprint=cand.fingerprint):
            return False
        self._seen_hash.add(cand.config_hash)
        self._seen_fp.add(cand.fingerprint)
        return True


def combine_strands(strands: list[str], weights: list[float] | None, combiner: str) -> str:
    """Assemble N sub-signal expressions into one composite FASTEXPR string,
    e.g. scale(0.5*rank(ts_delta(close,5)) + 0.5*rank(ts_zscore(volume,20))).
    This is what "multi-strand" alphas are: several economically distinct
    ideas combined, rather than a single operator applied once."""
    n = len(strands)
    if not weights or len(weights) != n or any(w <= 0 for w in weights):
        weights = [1.0] * n
    total = sum(weights) or 1.0
    norm_weights = [w / total for w in weights]
    wrap = _STRAND_NORMALIZERS.get(combiner, "rank")
    terms = []
    for w, s in zip(norm_weights, strands):
        wt = round(w, 4)
        base = f"{wrap}({s})" if wrap else f"({s})"
        terms.append(f"{wt}*{base}")
    return f"scale({' + '.join(terms)})"


def chunk_for_multi_sim(candidates: list[Candidate], size: int = 5) -> list[list[Candidate]]:
    size = max(2, min(10, size))
    chunks: list[list[Candidate]] = []
    # Only REGULAR alphas are multi-sim compatible
    regular = [c for c in candidates if c.config.alpha_type.upper() == "REGULAR"]
    for i in range(0, len(regular), size):
        batch = regular[i : i + size]
        if len(batch) == 1 and chunks:
            # attach singleton to previous if room
            if len(chunks[-1]) < 10:
                chunks[-1].extend(batch)
            else:
                chunks.append(batch)
        else:
            chunks.append(batch)
    return chunks
