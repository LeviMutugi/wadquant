"""Configuration from environment / .env."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv


def _bool(val: str | None, default: bool = False) -> bool:
    if val is None:
        return default
    return val.strip().lower() in ("1", "true", "yes", "on")


@dataclass
class WorkerConfig:
    api_url: str = "http://localhost:3000"
    worker_token: str = ""
    standalone: bool = False
    db_path: str = "./data/worker.db"
    brain_api_url: str = "https://api.worldquantbrain.com"
    brain_email: str = ""
    brain_password: str = ""
    brain_mock: bool = False
    rate_limit_floor: int = 1
    corr_threshold: float = 0.7
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_model: str = "deepseek/deepseek-chat"
    default_generation_mode: str = "HYBRID"  # COMBINATORIAL | LLM | HYBRID
    llm_failure_policy: str = "pause"  # pause | fail | fallback_combinatorial
    llm_max_retries: int = 3
    default_batch_size: int = 20
    multi_sim_size: int = 5
    poll_interval_sec: float = 2.0
    log_level: str = "INFO"
    review_mode: bool = False
    hash_cache_path: str = "./data/hash_cache.db"
    kb_path: str = "./data/kb.db"

    @classmethod
    def from_env(cls, env_file: str | Path | None = None) -> WorkerConfig:
        if env_file:
            load_dotenv(env_file)
        else:
            # Prefer apps/worker/.env then cwd
            here = Path(__file__).resolve().parent.parent / ".env"
            if here.exists():
                load_dotenv(here)
            load_dotenv()

        return cls(
            api_url=os.getenv("WADQUANT_API_URL", "https://wadquant-production.up.railway.app").rstrip("/"),
            worker_token=os.getenv("WORKER_TOKEN", ""),
            standalone=_bool(os.getenv("WORKER_STANDALONE"), False),
            db_path=os.getenv("WORKER_DB_PATH", "./data/worker.db"),
            brain_api_url=os.getenv("BRAIN_API_URL", "https://api.worldquantbrain.com").rstrip("/"),
            brain_email=os.getenv("BRAIN_EMAIL", ""),
            brain_password=os.getenv("BRAIN_PASSWORD", ""),
            brain_mock=_bool(os.getenv("BRAIN_MOCK"), False),
            rate_limit_floor=int(os.getenv("BRAIN_RATE_LIMIT_FLOOR", "1")),
            corr_threshold=float(os.getenv("CORR_THRESHOLD", "0.7")),
            openrouter_api_key=os.getenv("OPENROUTER_API_KEY", ""),
            openrouter_base_url=os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"),
            openrouter_model=os.getenv("OPENROUTER_MODEL", "deepseek/deepseek-chat"),
            default_generation_mode=os.getenv("DEFAULT_GENERATION_MODE", "HYBRID").upper(),
            llm_failure_policy=os.getenv("LLM_FAILURE_POLICY", "pause").lower(),
            llm_max_retries=int(os.getenv("LLM_MAX_RETRIES", "3")),
            default_batch_size=int(os.getenv("DEFAULT_BATCH_SIZE", "20")),
            multi_sim_size=max(2, min(10, int(os.getenv("MULTI_SIM_SIZE", "5")))),
            poll_interval_sec=float(os.getenv("POLL_INTERVAL_SEC", "2")),
            log_level=os.getenv("LOG_LEVEL", "INFO"),
            review_mode=_bool(os.getenv("REVIEW_MODE"), False),
            hash_cache_path=os.getenv("HASH_CACHE_PATH", "./data/hash_cache.db"),
            kb_path=os.getenv("KB_PATH", "./data/kb.db"),
        )
