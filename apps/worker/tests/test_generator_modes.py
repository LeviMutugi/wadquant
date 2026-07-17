"""Generation-mode behavior: COMBINATORIAL / LLM / HYBRID.

Covers the exact regression this feature was built to fix: the template
grid alone (up to ~192 candidates for default fields/windows) used to
satisfy the batch quota before the LLM step was ever reached, so a
configured LLM was silently never invoked. HYBRID must now call the LLM
every time, regardless of what the template grid could produce alone.
"""

from __future__ import annotations

from wadquant_worker.pipeline.generator import (
    AlphaGenerator,
    GenerationMode,
    GenerationPolicy,
    combine_strands,
)
from wadquant_worker.pipeline.llm import LLMCallResult, LlmCandidate


def _fake_llm(exprs: list[str]):
    def propose(payload, n):
        return LLMCallResult(
            ok=True,
            candidates=[LlmCandidate(expression=e) for e in exprs[:n]],
            model="test-model",
            provider_base_url="https://example.test",
            requested=n,
            attempts=1,
            latency_ms=5.0,
        )

    return propose


def test_combinatorial_mode_never_calls_llm():
    calls = {"n": 0}

    def propose(payload, n):
        calls["n"] += 1
        return LLMCallResult(ok=True, candidates=[LlmCandidate(expression="rank(close)")])

    gen = AlphaGenerator(seed=1, llm_propose=propose)
    batch = gen.generate_batch(10, mode=GenerationMode.COMBINATORIAL)
    assert calls["n"] == 0
    assert len(batch) == 10
    assert all(c.source in ("template", "mutation", "random") for c in batch)
    assert gen.last_report.llm_count == 0


def test_hybrid_mode_always_invokes_llm_even_when_templates_fill_quota():
    """Regression test for the starvation bug: templates alone can fill a
    batch of 20 several times over, but HYBRID must still call the LLM."""
    exprs = [f"rank(ts_delta(close, {5 + i}))" for i in range(20)]
    gen = AlphaGenerator(seed=2, llm_propose=_fake_llm(exprs))
    batch = gen.generate_batch(20, mode=GenerationMode.HYBRID)
    assert len(batch) == 20
    assert gen.last_report.llm_count > 0
    assert len(gen.last_report.llm_calls) > 0


def test_llm_only_mode_has_no_template_fallback():
    exprs = [f"rank(ts_delta(close, {5 + i}))" for i in range(10)]
    gen = AlphaGenerator(seed=3, llm_propose=_fake_llm(exprs))
    batch = gen.generate_batch(6, mode=GenerationMode.LLM)
    assert batch
    assert all(c.source.startswith("llm") for c in batch)


def test_llm_only_mode_with_no_client_yields_empty_batch_and_flags_unavailable():
    gen = AlphaGenerator(seed=4, llm_propose=None)
    batch = gen.generate_batch(6, mode=GenerationMode.LLM)
    assert batch == []
    assert gen.last_report.llm_unavailable is True


def test_legacy_default_mode_uses_llm_opportunistically_without_failing():
    """No generation_methods in payload at all (old callers, tests) should
    behave like the pre-existing default: use the LLM if wired, but never
    treat its absence as an error."""
    gen = AlphaGenerator(seed=5, llm_propose=None)
    batch = gen.generate_batch(5, payload={})
    assert len(batch) == 5
    assert gen.last_report.mode is GenerationMode.HYBRID
    assert gen.last_report.mode_explicit is False


def test_generation_policy_from_methods():
    assert GenerationPolicy.from_methods(["TEMPLATE"]).mode is GenerationMode.COMBINATORIAL
    assert GenerationPolicy.from_methods(["LLM"]).mode is GenerationMode.LLM
    assert GenerationPolicy.from_methods(["TEMPLATE", "LLM"]).mode is GenerationMode.HYBRID
    assert GenerationPolicy.from_methods(None).explicit is False
    assert GenerationPolicy.from_methods(["TEMPLATE"]).explicit is True
    # Unimplemented methods (GP/MCTS) fall back to combinatorial rather than nothing
    assert GenerationPolicy.from_methods(["GP"]).mode is GenerationMode.COMBINATORIAL


def test_llm_phase_stops_early_on_repeated_duplicates():
    """If the LLM keeps returning the same (already-accepted) candidates,
    the generator should stop calling it rather than hammering the API up
    to llm_max_calls_per_batch for zero benefit."""
    exprs = ["rank(ts_delta(close, 5))"]  # always the same single expression
    gen = AlphaGenerator(seed=6, llm_propose=_fake_llm(exprs), llm_call_size=1, llm_max_calls_per_batch=10)
    gen.generate_batch(5, mode=GenerationMode.LLM)
    assert len(gen.last_report.llm_calls) < 10


def test_multi_strand_candidate_assembles_composite_expression():
    def propose(payload, n):
        return LLMCallResult(
            ok=True,
            candidates=[
                LlmCandidate(
                    strands=[
                        {"expr": "ts_delta(close,5)", "rationale": "momentum"},
                        {"expr": "ts_zscore(volume,20)", "rationale": "volume shock"},
                    ],
                    weights=[0.6, 0.4],
                    combiner="rank_sum",
                    rationale="momentum + volume composite",
                )
            ],
            model="test-model",
            requested=n,
            attempts=1,
        )

    gen = AlphaGenerator(seed=7, llm_propose=propose)
    batch = gen.generate_batch(3, mode=GenerationMode.LLM)
    assert len(batch) == 1
    cand = batch[0]
    assert cand.source == "llm_multi_strand"
    assert cand.config.regular.startswith("scale(")
    assert "ts_delta(close,5)" in cand.config.regular
    assert "ts_zscore(volume,20)" in cand.config.regular
    assert gen.last_report.llm_multi_strand_count == 1


def test_combine_strands_normalizes_weights_and_wraps_with_combiner():
    expr = combine_strands(["a", "b"], [3.0, 1.0], "zscore_sum")
    assert expr == "scale(0.75*zscore(a) + 0.25*zscore(b))"
    expr_raw = combine_strands(["a", "b"], None, "raw_sum")
    assert expr_raw == "scale(0.5*(a) + 0.5*(b))"
