"""Hybrid alpha generation: template grid + deterministic mutations + optional LLM."""

from __future__ import annotations

import hashlib
import itertools
import logging
import random
from dataclasses import dataclass, field
from typing import Any, Callable

from wadquant_brain.fingerprint import expression_fingerprint, structural_fingerprint
from wadquant_brain.hash_cache import config_sha256
from wadquant_brain.models import AlphaConfig
from wadquant_worker.pipeline.kb import MonotoneKB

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
        llm_propose: Callable[[dict[str, Any]], list[str]] | None = None,
    ) -> None:
        self.kb = kb or MonotoneKB()
        self.region = region
        self.universe = universe
        self.delay = delay
        self.rng = random.Random(seed)
        self.llm_propose = llm_propose
        self._seen_fp: set[str] = set()
        self._seen_hash: set[str] = set()

    def generate_batch(
        self,
        n: int = 20,
        *,
        fields: list[str] | None = None,
        windows: list[int] | None = None,
        payload: dict[str, Any] | None = None,
        include_llm: bool = True,
    ) -> list[Candidate]:
        payload = payload or {}
        fields = fields or payload.get("fields") or DEFAULT_FIELDS
        windows = windows or payload.get("windows") or DEFAULT_WINDOWS
        region = payload.get("region", self.region)
        universe = payload.get("universe", self.universe)
        delay = int(payload.get("delay", self.delay))

        candidates: list[Candidate] = []

        # 1) Template grid (deterministic order)
        for expr in self._template_grid(fields, windows):
            cand = self._make_candidate(expr, region, universe, delay, source="template")
            if cand and self._accept(cand):
                candidates.append(cand)
            if len(candidates) >= n:
                return candidates[:n]

        # 2) Deterministic mutations of accepted templates
        base = list(candidates)
        for parent in base:
            for mutant in self._mutate(parent, count=3):
                if self._accept(mutant):
                    candidates.append(mutant)
                if len(candidates) >= n:
                    return candidates[:n]

        # 3) Optional LLM propose
        if include_llm and self.llm_propose:
            try:
                exprs = self.llm_propose(payload) or []
                for expr in exprs:
                    cand = self._make_candidate(expr, region, universe, delay, source="llm")
                    if cand and self._accept(cand):
                        candidates.append(cand)
                    if len(candidates) >= n:
                        break
            except Exception as e:
                logger.warning("LLM propose failed: %s", e)

        # Fill remaining with more mutations / random template fills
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

        return candidates[:n]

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
