"""Correlation gates: local hash/fingerprint + optional PnL pearson + platform corr."""

from __future__ import annotations

import logging
import math
from dataclasses import dataclass, field

from wadquant_brain.client import BrainClient
from wadquant_worker.pipeline.generator import Candidate

logger = logging.getLogger(__name__)


def pearson(a: list[float], b: list[float]) -> float:
    n = min(len(a), len(b))
    if n < 3:
        return 0.0
    x = a[:n]
    y = b[:n]
    mx = sum(x) / n
    my = sum(y) / n
    num = sum((xi - mx) * (yi - my) for xi, yi in zip(x, y))
    denx = math.sqrt(sum((xi - mx) ** 2 for xi in x))
    deny = math.sqrt(sum((yi - my) ** 2 for yi in y))
    if denx == 0 or deny == 0:
        return 0.0
    return num / (denx * deny)


@dataclass
class CorrDecision:
    allowed: bool
    reason: str = ""
    self_corr: float | None = None
    prod_corr: float | None = None
    pnl_corr: float | None = None


@dataclass
class CorrelationGate:
    threshold: float = 0.7
    pnl_threshold: float = 0.7
    known_hashes: set[str] = field(default_factory=set)
    known_fingerprints: set[str] = field(default_factory=set)
    known_structural: set[str] = field(default_factory=set)
    pnl_library: dict[str, list[float]] = field(default_factory=dict)

    def register_local(self, candidate: Candidate) -> CorrDecision:
        if candidate.config_hash in self.known_hashes:
            return CorrDecision(False, "duplicate_hash")
        if candidate.fingerprint in self.known_fingerprints:
            return CorrDecision(False, "duplicate_fingerprint")
        if candidate.structural_fp in self.known_structural:
            return CorrDecision(False, "near_dupe_structure")
        return CorrDecision(True, "ok")

    def remember(self, candidate: Candidate, pnl: list[float] | None = None) -> None:
        self.known_hashes.add(candidate.config_hash)
        self.known_fingerprints.add(candidate.fingerprint)
        self.known_structural.add(candidate.structural_fp)
        if pnl and candidate.config_hash:
            self.pnl_library[candidate.config_hash] = pnl

    def check_pnl(self, pnl: list[float]) -> CorrDecision:
        if not pnl or not self.pnl_library:
            return CorrDecision(True, "no_pnl_library")
        best = 0.0
        for other in self.pnl_library.values():
            c = abs(pearson(pnl, other))
            if c > best:
                best = c
        if best >= self.pnl_threshold:
            return CorrDecision(False, "pnl_corr", pnl_corr=best)
        return CorrDecision(True, "ok", pnl_corr=best)

    def check_platform(
        self,
        client: BrainClient,
        alpha_id: str,
    ) -> CorrDecision:
        try:
            self_c = client.get_self_corr(alpha_id)
            prod_c = client.get_prod_corr(alpha_id)
        except Exception as e:
            logger.warning("platform corr fetch failed: %s", e)
            return CorrDecision(True, "corr_fetch_failed")

        if self_c >= self.threshold:
            return CorrDecision(False, "self_corr", self_corr=self_c, prod_corr=prod_c)
        if prod_c >= self.threshold:
            return CorrDecision(False, "prod_corr", self_corr=self_c, prod_corr=prod_c)
        return CorrDecision(True, "ok", self_corr=self_c, prod_corr=prod_c)
