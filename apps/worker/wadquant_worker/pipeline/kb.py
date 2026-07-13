"""Monotone knowledge base — persist loser hashes; never re-propose."""

from __future__ import annotations

import sqlite3
import threading
import time
from pathlib import Path
from typing import Any


class MonotoneKB:
    """
    Append-only loser registry.

    Once a config hash or expression fingerprint is marked as a loser,
    the generator must never re-propose it (monotone learning).
    """

    def __init__(self, db_path: str | Path | None = None) -> None:
        self.db_path = Path(db_path) if db_path else None
        self._lock = threading.RLock()
        self._losers: set[str] = set()
        self._fingerprints: set[str] = set()
        self._conn: sqlite3.Connection | None = None
        if self.db_path:
            self.db_path.parent.mkdir(parents=True, exist_ok=True)
            self._conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
            self._init_db()
            self._load()

    def _init_db(self) -> None:
        assert self._conn
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS losers (
                key TEXT PRIMARY KEY,
                kind TEXT NOT NULL,
                reason TEXT,
                meta_json TEXT,
                created_at REAL
            )
            """
        )
        self._conn.commit()

    def _load(self) -> None:
        assert self._conn
        rows = self._conn.execute("SELECT key, kind FROM losers").fetchall()
        for key, kind in rows:
            if kind == "fingerprint":
                self._fingerprints.add(key)
            else:
                self._losers.add(key)

    def is_loser(self, config_hash: str | None = None, fingerprint: str | None = None) -> bool:
        with self._lock:
            if config_hash and config_hash in self._losers:
                return True
            if fingerprint and fingerprint in self._fingerprints:
                return True
            return False

    def mark_loser(
        self,
        *,
        config_hash: str | None = None,
        fingerprint: str | None = None,
        reason: str = "fail",
        meta: dict[str, Any] | None = None,
    ) -> None:
        import json

        with self._lock:
            now = time.time()
            if config_hash:
                self._losers.add(config_hash)
                self._persist(config_hash, "hash", reason, meta, now)
            if fingerprint:
                self._fingerprints.add(fingerprint)
                self._persist(fingerprint, "fingerprint", reason, meta, now)

    def _persist(
        self,
        key: str,
        kind: str,
        reason: str,
        meta: dict[str, Any] | None,
        now: float,
    ) -> None:
        if not self._conn:
            return
        import json

        self._conn.execute(
            """
            INSERT OR IGNORE INTO losers (key, kind, reason, meta_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (key, kind, reason, json.dumps(meta or {}), now),
        )
        self._conn.commit()

    def filter_new(
        self,
        items: list[tuple[str, str]],
    ) -> list[tuple[str, str]]:
        """Filter (config_hash, fingerprint) pairs; keep only non-losers."""
        out = []
        for h, fp in items:
            if not self.is_loser(config_hash=h, fingerprint=fp):
                out.append((h, fp))
        return out

    def size(self) -> int:
        with self._lock:
            return len(self._losers) + len(self._fingerprints)

    def close(self) -> None:
        with self._lock:
            if self._conn:
                self._conn.close()
                self._conn = None
