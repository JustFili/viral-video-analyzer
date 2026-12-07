"""Historial en SQLite: videos, snapshots de métricas, análisis y corridas."""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import date, datetime
from pathlib import Path
from typing import Iterator

from ..models import VideoAnalysis, VideoMeta, utcnow

SCHEMA = """
CREATE TABLE IF NOT EXISTS videos (
    video_id          TEXT PRIMARY KEY,
    url               TEXT NOT NULL,
    title             TEXT,
    channel           TEXT,
    channel_handle    TEXT,
    source            TEXT NOT NULL,
    query             TEXT,
    views             INTEGER,
    likes             INTEGER,
    comments          INTEGER,
    duration          REAL,
    upload_date       TEXT,
    description       TEXT,
    tags              TEXT,
    transcript        TEXT,
    transcript_lang   TEXT,
    transcript_status TEXT,
    engagement_rate   REAL,
    views_per_day     REAL,
    first_seen_at     TEXT NOT NULL,
    updated_at        TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS video_snapshots (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    video_id        TEXT NOT NULL REFERENCES videos(video_id),
    views           INTEGER,
    likes           INTEGER,
    comments        INTEGER,
    engagement_rate REAL,
    views_per_day   REAL,
    captured_at     TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS analyses (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    video_id      TEXT NOT NULL REFERENCES videos(video_id),
    provider      TEXT,
    model         TEXT,
    reference_ids TEXT,
    result_json   TEXT NOT NULL,
    created_at    TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS runs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    command     TEXT,
    started_at  TEXT NOT NULL,
    finished_at TEXT,
    stats_json  TEXT
);
CREATE INDEX IF NOT EXISTS idx_videos_source ON videos(source);
CREATE INDEX IF NOT EXISTS idx_analyses_video ON analyses(video_id);
"""

_VIDEO_COLS = (
    "video_id url title channel channel_handle source query views likes comments duration "
    "upload_date description tags transcript transcript_lang transcript_status "
    "engagement_rate views_per_day"
).split()


class Database:
    def __init__(self, path: Path | str):
        self.path = Path(path)
        if str(path) != ":memory:":
            self.path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(str(path))
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA foreign_keys = ON")
        self.conn.executescript(SCHEMA)

    def close(self) -> None:
        self.conn.close()

    def __enter__(self) -> "Database":
        return self

    def __exit__(self, *exc) -> None:
        self.close()

    @contextmanager
    def tx(self) -> Iterator[sqlite3.Connection]:
        try:
            yield self.conn
            self.conn.commit()
        except Exception:
            self.conn.rollback()
            raise

    # ---------------- videos ----------------
    def upsert_video(self, v: VideoMeta) -> None:
        now = utcnow().isoformat()
        values = v.model_dump(include=set(_VIDEO_COLS))
        values["upload_date"] = v.upload_date.isoformat() if v.upload_date else None
        values["tags"] = json.dumps(v.tags, ensure_ascii=False)
        existing = self.conn.execute(
            "SELECT transcript, transcript_lang, transcript_status FROM videos WHERE video_id = ?",
            (v.video_id,),
        ).fetchone()
        # No perder una transcripción buena si en esta corrida falló la descarga
        if existing and existing["transcript_status"] == "ok" and v.transcript_status != "ok":
            values["transcript"] = existing["transcript"]
            values["transcript_lang"] = existing["transcript_lang"]
            values["transcript_status"] = "ok"
        cols = ", ".join(_VIDEO_COLS)
        placeholders = ", ".join(f":{c}" for c in _VIDEO_COLS)
        updates = ", ".join(f"{c} = excluded.{c}" for c in _VIDEO_COLS if c != "video_id")
        with self.tx() as c:
            c.execute(
                f"INSERT INTO videos ({cols}, first_seen_at, updated_at) "
                f"VALUES ({placeholders}, :now, :now) "
                f"ON CONFLICT(video_id) DO UPDATE SET {updates}, updated_at = :now",
                {**values, "now": now},
            )
            c.execute(
                "INSERT INTO video_snapshots (video_id, views, likes, comments, engagement_rate, "
                "views_per_day, captured_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (v.video_id, v.views, v.likes, v.comments, v.engagement_rate, v.views_per_day, now),
            )

    @staticmethod
    def _row_to_video(row: sqlite3.Row) -> VideoMeta:
        d = {k: row[k] for k in _VIDEO_COLS}
        d["tags"] = json.loads(d["tags"] or "[]")
        d["upload_date"] = date.fromisoformat(d["upload_date"]) if d["upload_date"] else None
        d["collected_at"] = datetime.fromisoformat(row["updated_at"])
        return VideoMeta.model_validate(d)

    def get_video(self, video_id: str) -> VideoMeta | None:
        row = self.conn.execute("SELECT * FROM videos WHERE video_id = ?", (video_id,)).fetchone()
        return self._row_to_video(row) if row else None

    def list_videos(self, source: str | None = None, order_by: str = "views_per_day") -> list[VideoMeta]:
        if order_by not in {"views_per_day", "views", "engagement_rate", "updated_at"}:
            raise ValueError(order_by)
        sql = "SELECT * FROM videos"
        params: tuple = ()
        if source:
            sql += " WHERE source = ?"
            params = (source,)
        sql += f" ORDER BY {order_by} DESC"
        return [self._row_to_video(r) for r in self.conn.execute(sql, params)]

    def known_ids(self) -> set[str]:
        return {r[0] for r in self.conn.execute("SELECT video_id FROM videos")}

    def snapshots(self, video_id: str) -> list[dict]:
        rows = self.conn.execute(
            "SELECT * FROM video_snapshots WHERE video_id = ? ORDER BY captured_at", (video_id,)
        )
        return [dict(r) for r in rows]

    # ---------------- análisis ----------------
    def analyzed_ids(self) -> set[str]:
        return {r[0] for r in self.conn.execute("SELECT DISTINCT video_id FROM analyses")}

    def save_analysis(self, analysis: VideoAnalysis, provider: str, model: str,
                      reference_ids: list[str]) -> int:
        with self.tx() as c:
            cur = c.execute(
                "INSERT INTO analyses (video_id, provider, model, reference_ids, result_json, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (analysis.video_id, provider, model, json.dumps(reference_ids),
                 analysis.model_dump_json(), utcnow().isoformat()),
            )
            return int(cur.lastrowid)

    def recent_analyses(self, limit: int = 20) -> list[tuple[VideoAnalysis, str]]:
        rows = self.conn.execute(
            "SELECT result_json, created_at FROM analyses ORDER BY id DESC LIMIT ?", (limit,)
        )
        return [(VideoAnalysis.model_validate_json(r[0]), r[1]) for r in rows]

    # ---------------- corridas ----------------
    def start_run(self, command: str) -> int:
        with self.tx() as c:
            cur = c.execute("INSERT INTO runs (command, started_at) VALUES (?, ?)",
                            (command, utcnow().isoformat()))
            return int(cur.lastrowid)

    def finish_run(self, run_id: int, stats: dict) -> None:
        with self.tx() as c:
            c.execute("UPDATE runs SET finished_at = ?, stats_json = ? WHERE id = ?",
                      (utcnow().isoformat(), json.dumps(stats, ensure_ascii=False), run_id))
