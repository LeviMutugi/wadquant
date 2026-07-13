"""Local SQLite job queue for WORKER_STANDALONE=1."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from pathlib import Path
from typing import Any


class StandaloneStore:
    """Minimal job lease/progress/complete/fail + alpha result storage."""

    def __init__(self, db_path: str | Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init()

    def _init(self) -> None:
        with self._lock:
            self._conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS jobs (
                    id TEXT PRIMARY KEY,
                    type TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'queued',
                    payload_json TEXT,
                    progress_json TEXT,
                    result_json TEXT,
                    error TEXT,
                    created_at REAL,
                    updated_at REAL,
                    leased_at REAL
                );
                CREATE TABLE IF NOT EXISTS alphas (
                    id TEXT PRIMARY KEY,
                    expression TEXT,
                    config_hash TEXT,
                    alpha_id TEXT,
                    sharpe REAL,
                    fitness REAL,
                    turnover REAL,
                    outcome TEXT,
                    checks_json TEXT,
                    created_at REAL
                );
                CREATE TABLE IF NOT EXISTS simulations (
                    id TEXT PRIMARY KEY,
                    job_id TEXT,
                    expression TEXT,
                    alpha_id TEXT,
                    status TEXT,
                    payload_json TEXT,
                    created_at REAL
                );
                """
            )
            self._conn.commit()

    def enqueue(self, job_type: str, payload: dict[str, Any] | None = None) -> str:
        job_id = f"job_{uuid.uuid4().hex[:12]}"
        now = time.time()
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO jobs (id, type, status, payload_json, created_at, updated_at)
                VALUES (?, ?, 'queued', ?, ?, ?)
                """,
                (job_id, job_type, json.dumps(payload or {}), now, now),
            )
            self._conn.commit()
        return job_id

    def lease(self) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute(
                """
                SELECT * FROM jobs
                WHERE status = 'queued'
                ORDER BY created_at ASC
                LIMIT 1
                """
            ).fetchone()
            if not row:
                return None
            now = time.time()
            self._conn.execute(
                "UPDATE jobs SET status='running', leased_at=?, updated_at=? WHERE id=?",
                (now, now, row["id"]),
            )
            self._conn.commit()
            return self._row_to_job(row)

    def progress(self, job_id: str, payload: dict[str, Any]) -> None:
        with self._lock:
            self._conn.execute(
                "UPDATE jobs SET progress_json=?, updated_at=? WHERE id=?",
                (json.dumps(payload), time.time(), job_id),
            )
            self._conn.commit()

    def complete(self, job_id: str, result: dict[str, Any] | None = None) -> None:
        with self._lock:
            self._conn.execute(
                "UPDATE jobs SET status='completed', result_json=?, updated_at=? WHERE id=?",
                (json.dumps(result or {}), time.time(), job_id),
            )
            self._conn.commit()

    def fail(self, job_id: str, error: str | dict[str, Any] | None = None) -> None:
        err = error if isinstance(error, str) else json.dumps(error or {})
        with self._lock:
            self._conn.execute(
                "UPDATE jobs SET status='failed', error=?, updated_at=? WHERE id=?",
                (err, time.time(), job_id),
            )
            self._conn.commit()

    def get_job(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
            return self._row_to_job(row) if row else None

    def list_jobs(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
            return [self._row_to_job(r) for r in rows]

    def save_alpha(self, record: dict[str, Any]) -> None:
        with self._lock:
            self._conn.execute(
                """
                INSERT OR REPLACE INTO alphas
                (id, expression, config_hash, alpha_id, sharpe, fitness, turnover, outcome, checks_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record.get("id") or f"a_{uuid.uuid4().hex[:10]}",
                    record.get("expression"),
                    record.get("config_hash"),
                    record.get("alpha_id"),
                    record.get("sharpe"),
                    record.get("fitness"),
                    record.get("turnover"),
                    record.get("outcome"),
                    json.dumps(record.get("checks") or []),
                    time.time(),
                ),
            )
            self._conn.commit()

    def save_simulation(self, record: dict[str, Any]) -> None:
        with self._lock:
            self._conn.execute(
                """
                INSERT OR REPLACE INTO simulations
                (id, job_id, expression, alpha_id, status, payload_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record.get("id") or f"s_{uuid.uuid4().hex[:10]}",
                    record.get("job_id"),
                    record.get("expression"),
                    record.get("alpha_id"),
                    record.get("status"),
                    json.dumps(record.get("payload") or {}),
                    time.time(),
                ),
            )
            self._conn.commit()

    def _row_to_job(self, row: sqlite3.Row) -> dict[str, Any]:
        payload = {}
        try:
            payload = json.loads(row["payload_json"] or "{}")
        except json.JSONDecodeError:
            pass
        progress = None
        if row["progress_json"]:
            try:
                progress = json.loads(row["progress_json"])
            except json.JSONDecodeError:
                progress = row["progress_json"]
        result = None
        if row["result_json"]:
            try:
                result = json.loads(row["result_json"])
            except json.JSONDecodeError:
                result = row["result_json"]
        return {
            "id": row["id"],
            "type": row["type"],
            "status": row["status"],
            "payload": payload,
            "progress": progress,
            "result": result,
            "error": row["error"],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    def close(self) -> None:
        with self._lock:
            self._conn.close()
