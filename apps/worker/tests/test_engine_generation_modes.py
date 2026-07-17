"""Engine-level behavior for generation modes: fail-fast on missing LLM,
llm_failure_policy branches, and llm_call telemetry events."""

from __future__ import annotations

from unittest.mock import patch

import httpx
import pytest

from wadquant_worker.config import WorkerConfig
from wadquant_worker.pipeline.engine import PipelineEngine


@pytest.fixture
def mock_config(tmp_path):
    return WorkerConfig(
        standalone=True,
        db_path=str(tmp_path / "worker.db"),
        brain_mock=True,
        brain_email="test@example.com",
        brain_password="secret",
        hash_cache_path=str(tmp_path / "hash.db"),
        kb_path=str(tmp_path / "kb.db"),
        default_batch_size=10,
        multi_sim_size=4,
        llm_max_retries=1,
    )


def test_llm_mode_without_client_fails_fast(mock_config):
    engine = PipelineEngine(mock_config)
    with pytest.raises(RuntimeError, match="requires an LLM"):
        engine.run_job(
            {
                "id": "t1",
                "type": "pipeline_run",
                "payload": {"batch_size": 5, "generation_methods": ["LLM"], "submit": False, "refine": False},
            }
        )


def test_hybrid_mode_without_client_fails_fast(mock_config):
    engine = PipelineEngine(mock_config)
    with pytest.raises(RuntimeError, match="requires an LLM"):
        engine.run_job(
            {
                "id": "t2",
                "type": "pipeline_run",
                "payload": {
                    "batch_size": 5,
                    "generation_methods": ["TEMPLATE", "LLM"],
                    "submit": False,
                    "refine": False,
                },
            }
        )


def test_combinatorial_mode_never_requires_llm(mock_config):
    engine = PipelineEngine(mock_config)
    result = engine.run_job(
        {
            "id": "t3",
            "type": "pipeline_run",
            "payload": {"batch_size": 5, "generation_methods": ["TEMPLATE"], "submit": False, "refine": False},
        }
    )
    assert result.candidates_generated == 5
    assert result.generation["mode"] == "COMBINATORIAL"


def test_hybrid_mode_invokes_llm_and_emits_call_telemetry(mock_config):
    engine = PipelineEngine(mock_config)
    events = []
    with patch(
        "wadquant_worker.pipeline.llm.LLMClient._chat",
        return_value='["rank(ts_delta(close, 7))", "rank(ts_delta(open, 9))"]',
    ):
        result = engine.run_job(
            {
                "id": "t4",
                "type": "pipeline_run",
                "payload": {
                    "batch_size": 10,
                    "generation_methods": ["TEMPLATE", "LLM"],
                    "submit": False,
                    "refine": False,
                    "openrouter_api_key": "fake-key",
                },
            },
            progress=events.append,
        )

    assert result.generation["llmCount"] > 0
    llm_call_events = [e for e in events if e.get("stage") == "llm_call"]
    assert llm_call_events, "expected at least one llm_call telemetry event"
    assert all("latencyMs" in e and "model" in e for e in llm_call_events)


def _always_fails(self, system, user):
    raise httpx.HTTPStatusError(
        "500", request=httpx.Request("POST", "http://x"), response=httpx.Response(500, request=httpx.Request("POST", "http://x"))
    )


def test_llm_only_failure_policy_pause_stops_without_simulating(mock_config):
    engine = PipelineEngine(mock_config)
    with patch("wadquant_worker.pipeline.llm.LLMClient._chat", _always_fails):
        result = engine.run_job(
            {
                "id": "t5",
                "type": "pipeline_run",
                "payload": {
                    "batch_size": 5,
                    "generation_methods": ["LLM"],
                    "submit": False,
                    "refine": False,
                    "openrouter_api_key": "fake-key",
                },
            }
        )
    assert result.llm_paused is True
    assert result.candidates_generated == 0
    assert result.simulated == 0


def test_llm_only_failure_policy_fallback_combinatorial(mock_config):
    engine = PipelineEngine(mock_config)
    with patch("wadquant_worker.pipeline.llm.LLMClient._chat", _always_fails):
        result = engine.run_job(
            {
                "id": "t6",
                "type": "pipeline_run",
                "payload": {
                    "batch_size": 5,
                    "generation_methods": ["LLM"],
                    "submit": False,
                    "refine": False,
                    "openrouter_api_key": "fake-key",
                    "llm_failure_policy": "fallback_combinatorial",
                },
            }
        )
    assert result.candidates_generated == 5
    assert any("degraded" in e for e in result.errors)


def test_llm_only_failure_policy_fail_raises(mock_config):
    engine = PipelineEngine(mock_config)
    with patch("wadquant_worker.pipeline.llm.LLMClient._chat", _always_fails):
        with pytest.raises(RuntimeError, match="LLM generation failed"):
            engine.run_job(
                {
                    "id": "t7",
                    "type": "pipeline_run",
                    "payload": {
                        "batch_size": 5,
                        "generation_methods": ["LLM"],
                        "submit": False,
                        "refine": False,
                        "openrouter_api_key": "fake-key",
                        "llm_failure_policy": "fail",
                    },
                }
            )


def test_hybrid_mode_degrades_visibly_when_llm_fails(mock_config):
    """HYBRID keeps running on template fallback when LLM fails, but must
    say so — not silently succeed as if nothing happened."""
    engine = PipelineEngine(mock_config)
    with patch("wadquant_worker.pipeline.llm.LLMClient._chat", _always_fails):
        result = engine.run_job(
            {
                "id": "t8",
                "type": "pipeline_run",
                "payload": {
                    "batch_size": 10,
                    "generation_methods": ["TEMPLATE", "LLM"],
                    "submit": False,
                    "refine": False,
                    "openrouter_api_key": "fake-key",
                },
            }
        )
    assert result.candidates_generated == 10
    assert result.llm_paused is False
    assert any("degraded" in e for e in result.errors)
