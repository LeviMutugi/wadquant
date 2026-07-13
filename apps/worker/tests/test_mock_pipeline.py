"""End-to-end mock pipeline test (BRAIN_MOCK=1)."""

from __future__ import annotations

import os

import pytest

from wadquant_brain.client import BrainClient
from wadquant_brain.hash_cache import config_sha256
from wadquant_brain.models import AlphaConfig
from wadquant_worker.config import WorkerConfig
from wadquant_worker.pipeline.engine import PipelineEngine
from wadquant_worker.pipeline.generator import AlphaGenerator
from wadquant_worker.pipeline.kb import MonotoneKB
from wadquant_worker.standalone import StandaloneStore
from wadquant_worker.worker import WorkerLoop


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
        default_batch_size=8,
        multi_sim_size=4,
        corr_threshold=0.7,
        review_mode=False,
        rate_limit_floor=1,
    )


def test_mock_brain_simulate():
    client = BrainClient(mock=True, email="a@b.com", password="x")
    assert client.start_session().ok
    cfg = AlphaConfig(regular="rank(ts_delta(close, 10))")
    result = client.simulate(cfg)
    assert result.completed
    assert result.alpha is not None
    assert result.alpha.alpha_id
    assert result.alpha.checks


def test_mock_force_pass_and_submit():
    client = BrainClient(mock=True, email="a@b.com", password="x")
    client.start_session()
    cfg = AlphaConfig(regular="force_pass_rank(close)")
    result = client.simulate(cfg)
    assert result.alpha is not None
    assert result.alpha.all_pass
    assert client.submit_alpha(result.alpha.alpha_id)


def test_mock_multi_simulate():
    client = BrainClient(mock=True, email="a@b.com", password="x")
    client.start_session()
    configs = [
        AlphaConfig(regular=f"rank(ts_delta(close, {w}))") for w in (5, 10, 20, 60)
    ]
    results = client.multi_simulate(configs)
    assert len(results) == 4
    assert all(r.completed for r in results)


def test_hash_cache_skips_resim(mock_config):
    client = BrainClient(mock=True, email="a@b.com", password="x", hash_cache=None)
    # use engine's cache
    engine = PipelineEngine(mock_config)
    engine.brain.start_session()
    cfg = AlphaConfig(regular="rank(volume)")
    r1 = engine.brain.simulate(cfg)
    rem_before = engine.brain.pacer.state.remaining
    r2 = engine.brain.simulate(cfg)  # cached
    assert r1.alpha and r2.alpha
    assert r1.alpha.alpha_id == r2.alpha.alpha_id
    # remaining should not decrease on cache hit (mock only decrements on start)
    rem_after = engine.brain.pacer.state.remaining
    assert rem_after == rem_before


def test_monotone_kb_never_repropose(tmp_path):
    kb = MonotoneKB(tmp_path / "kb.db")
    gen = AlphaGenerator(kb=kb, seed=1)
    batch1 = gen.generate_batch(5, include_llm=False)
    assert batch1
    loser = batch1[0]
    kb.mark_loser(config_hash=loser.config_hash, fingerprint=loser.fingerprint)
    # New generator with same KB should not accept loser
    gen2 = AlphaGenerator(kb=kb, seed=1)
    batch2 = gen2.generate_batch(20, include_llm=False)
    hashes = {c.config_hash for c in batch2}
    assert loser.config_hash not in hashes


def test_pipeline_run_e2e(mock_config):
    engine = PipelineEngine(mock_config)
    result = engine.run_job(
        {
            "id": "test1",
            "type": "pipeline_run",
            "payload": {
                "batch_size": 6,
                "multi_sim_size": 3,
                "refine": True,
                "submit": True,
                "autonomy": "auto",
            },
        }
    )
    assert result.candidates_generated > 0
    assert result.simulated > 0
    assert isinstance(result.alphas, list)
    # With mock, some may pass (force patterns or lucky metrics)
    assert result.losers_marked >= 0


def test_web_job_type_pipeline_run(mock_config):
    """Web enqueues PIPELINE_RUN (uppercase) — must not fall through incorrectly."""
    engine = PipelineEngine(mock_config)
    result = engine.run_job(
        {
            "id": "web1",
            "type": "PIPELINE_RUN",
            "tenantId": "tenant_x",
            "payload": {
                "pipelineRunId": "run_1",
                "brainAccountId": None,
                "tenantId": "tenant_x",
                "config": {
                    "settings": {
                        "region": "USA",
                        "universe": "TOP3000",
                        "delay": 1,
                    },
                    "maxSimulations": 4,
                },
                "autonomyMode": "AUTO",
                "reviewBeforeSubmit": True,
                "autoSubmit": False,
                "mock": True,
            },
        }
    )
    assert result.job_type == "pipeline_run"
    assert result.candidates_generated > 0
    assert result.submitted == 0  # review mode


def test_pipeline_review_mode_no_submit(mock_config):
    mock_config.review_mode = True
    engine = PipelineEngine(mock_config)
    result = engine.run_job(
        {
            "id": "test_review",
            "type": "pipeline_run",
            "payload": {"batch_size": 4, "refine": False, "submit": True},
        }
    )
    assert result.submitted == 0


def test_standalone_worker_loop(mock_config):
    loop = WorkerLoop(mock_config)
    job_id = loop.enqueue_standalone(
        "pipeline_run",
        {"batch_size": 4, "refine": False, "submit": False},
    )
    job = loop.lease()
    assert job is not None
    assert job["id"] == job_id
    result = loop.process_one(job)
    loop.report_complete(job_id, result)
    stored = loop.store.get_job(job_id)  # type: ignore
    assert stored["status"] == "completed"
    assert result.simulated > 0


def test_kb_ingest_job(mock_config):
    engine = PipelineEngine(mock_config)
    h = config_sha256(AlphaConfig(regular="never_again"))
    result = engine.run_job(
        {
            "id": "kb1",
            "type": "kb_ingest",
            "payload": {"losers": [{"config_hash": h, "reason": "manual"}]},
        }
    )
    assert result.losers_marked == 1
    assert engine.kb.is_loser(config_hash=h)


def test_simulate_batch_job(mock_config):
    engine = PipelineEngine(mock_config)
    result = engine.run_job(
        {
            "id": "sim1",
            "type": "simulate_batch",
            "payload": {
                "expressions": [
                    "rank(close)",
                    "force_pass_alpha",
                    "ts_zscore(volume, 20)",
                ],
                "multi_sim_size": 3,
            },
        }
    )
    assert result.simulated == 3
    assert result.passed >= 1  # force_pass


def test_persona_auth_flow():
    client = BrainClient(mock=True, email="user+persona@test.local", password="x")
    auth = client.start_session()
    assert auth.persona_required
    assert auth.persona_url
    resumed = client.resume_persona()
    assert resumed.ok
