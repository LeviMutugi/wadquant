"""SHA-256 hash cache for alpha simulation configs."""

from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

from wadquant_brain.models import AlphaConfig


def config_sha256(config: AlphaConfig | dict[str, Any]) -> str:
    """Deterministic SHA-256 of canonical alpha config."""
    if isinstance(config, AlphaConfig):
        payload = config.canonical_dict()
    else:
        payload = config
    blob = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()


class HashCache:
    """Persist seen config hashes → alpha_id / outcome to skip duplicate sims."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        self.db_path = Path(db_path) if db_path else Path(":memory:")
        self._lock = threading.RLock()
        self._mem: dict[str, dict[str, Any]] = {}
        if str(self.db_path) != ":memory:":
            self.db_path.parent.mkdir(parents=True, exist_ok=True)
            self._conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
            self._conn.row_factory = sqlite3.Row
            self._init_db()
        else:
            self._conn = None

    def _init_db(self) -> None:
        assert self._conn is not None
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS hash_cache (
                config_hash TEXT PRIMARY KEY,
                alpha_id TEXT,
                outcome TEXT,
                sharpe REAL,
                fitness REAL,
                turnover REAL,
                payload_json TEXT,
                created_at REAL,
                updated_at REAL
            )
            """
        )
        self._conn.commit()

    def get(self, config_hash: str) -> dict[str, Any] | None:
        with self._lock:
            if config_hash in self._mem:
                return dict(self._mem[config_hash])
            if self._conn is None:
                return None
            row = self._conn.execute(
                "SELECT * FROM hash_cache WHERE config_hash = ?", (config_hash,)
            ).fetchone()
            if not row:
                return None
            data = dict(row)
            self._mem[config_hash] = data
            return data

    def has(self, config_hash: str) -> bool:
        return self.get(config_hash) is not None

    def put(
        self,
        config_hash: str,
        *,
        alpha_id: str | None = None,
        outcome: str | None = None,
        sharpe: float | None = None,
        fitness: float | None = None,
        turnover: float | None = None,
        payload: dict[str, Any] | None = None,
    ) -> None:
        now = time.time()
        record = {
            "config_hash": config_hash,
            "alpha_id": alpha_id,
            "outcome": outcome,
            "sharpe": sharpe,
            "fitness": fitness,
            "turnover": turnover,
            "payload_json": json.dumps(payload) if payload else None,
            "created_at": now,
            "updated_at": now,
        }
        with self._lock:
            existing = self._mem.get(config_hash)
            if existing:
                record["created_at"] = existing.get("created_at", now)
            self._mem[config_hash] = record
            if self._conn is None:
                return
            self._conn.execute(
                """
                INSERT INTO hash_cache (
                    config_hash, alpha_id, outcome, sharpe, fitness, turnover,
                    payload_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(config_hash) DO UPDATE SET
                    alpha_id=excluded.alpha_id,
                    outcome=excluded.outcome,
                    sharpe=excluded.sharpe,
                    fitness=excluded.fitness,
                    turnover=excluded.turnover,
                    payload_json=excluded.payload_json,
                    updated_at=excluded.updated_at
                """,
                (
                    config_hash,
                    alpha_id,
                    outcome,
                    sharpe,
                    fitness,
                    turnover,
                    record["payload_json"],
                    record["created_at"],
                    now,
                ),
            )
            self._conn.commit()

    def put_config(self, config: AlphaConfig, **kwargs: Any) -> str:
        h = config_sha256(config)
        self.put(h, payload=config.canonical_dict(), **kwargs)
        return h

    def close(self) -> None:
        with self._lock:
            if self._conn is not None:
                self._conn.close()
                self._conn = None
