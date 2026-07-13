"""Dynamic refine with soft-slope abandon and separate syntax/metric budgets."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field

from wadquant_brain.models import AlphaResult
from wadquant_worker.pipeline.generator import AlphaGenerator, Candidate
from wadquant_worker.pipeline.scoring import ScoreCard, is_syntax_failure, score_alpha

logger = logging.getLogger(__name__)


@dataclass
class RefineTrack:
    candidate: Candidate
    history: list[ScoreCard] = field(default_factory=list)
    syntax_budget_used: int = 0
    metric_budget_used: int = 0
    abandoned: bool = False
    abandon_reason: str = ""


@dataclass
class RefineConfig:
    syntax_budget: int = 3
    metric_budget: int = 8
    soft_slope_window: int = 3
    soft_slope_epsilon: float = 0.02  # min improvement in aggregate distance


class RefineEngine:
    """
    Priority = distance_to_pass × fixability (from ScoreCard.priority).
    Soft-slope abandon: if limbo (not passing) and distance not improving
    over soft_slope_window steps by epsilon, abandon that lineage.
    Separate budgets for syntax errors vs metric failures.
    """

    def __init__(
        self,
        generator: AlphaGenerator,
        config: RefineConfig | None = None,
    ) -> None:
        self.generator = generator
        self.config = config or RefineConfig()
        self.tracks: list[RefineTrack] = []

    def seed_from_results(
        self,
        pairs: list[tuple[Candidate, AlphaResult]],
    ) -> list[RefineTrack]:
        tracks: list[RefineTrack] = []
        for cand, result in pairs:
            if result.all_pass:
                continue
            card = score_alpha(result)
            track = RefineTrack(candidate=cand, history=[card])
            tracks.append(track)
        # Higher priority first
        tracks.sort(key=lambda t: t.history[-1].priority, reverse=True)
        self.tracks = tracks
        return tracks

    def should_abandon(self, track: RefineTrack) -> bool:
        cfg = self.config
        if is_syntax_failure_from_card(track.history[-1]) if track.history else False:
            if track.syntax_budget_used >= cfg.syntax_budget:
                track.abandoned = True
                track.abandon_reason = "syntax_budget"
                return True
        else:
            if track.metric_budget_used >= cfg.metric_budget:
                track.abandoned = True
                track.abandon_reason = "metric_budget"
                return True

        # Soft slope: look at last window of aggregate distances
        if len(track.history) >= cfg.soft_slope_window:
            dists = [sum(d.distance for d in c.failed) for c in track.history[-cfg.soft_slope_window :]]
            # improvement = reduction in distance
            improved = dists[0] - dists[-1]
            if improved < cfg.soft_slope_epsilon:
                track.abandoned = True
                track.abandon_reason = "soft_slope"
                return True
        return False

    def next_mutations(self, track: RefineTrack) -> list[Candidate]:
        if track.abandoned or self.should_abandon(track):
            return []
        card = track.history[-1]
        failed_names = [f.name for f in card.failed]
        syntax = any(f.result.value == "ERROR" for f in card.failed) if card.failed else False
        budget = 2 if syntax else 3
        mutants = self.generator.mutate_for_refine(
            track.candidate,
            failed_names,
            budget=budget,
        )
        if syntax:
            track.syntax_budget_used += 1
        else:
            track.metric_budget_used += 1
        return mutants

    def record_result(self, track: RefineTrack, candidate: Candidate, result: AlphaResult) -> ScoreCard:
        card = score_alpha(result)
        track.candidate = candidate
        track.history.append(card)
        self.should_abandon(track)
        return card

    def active_tracks(self) -> list[RefineTrack]:
        return [t for t in self.tracks if not t.abandoned]


def is_syntax_failure_from_card(card: ScoreCard) -> bool:
    return any(f.result.value == "ERROR" for f in card.failed)
