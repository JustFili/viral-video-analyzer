"""Memoria acumulativa de reglas de mejora (data/playbook.json).

Cada regla que el LLM propone se normaliza y se fusiona con reglas equivalentes ya
existentes. Cuanto más se repite una regla en distintos videos virales, más sube su
`frequency` y su `score` (frequency x prioridad promedio).
"""

from __future__ import annotations

import json
import os
import re
import tempfile
import unicodedata
from difflib import SequenceMatcher
from pathlib import Path

from ..models import VideoAnalysis, utcnow

PLAYBOOK_VERSION = 1
MAX_VIDEO_IDS = 50
MAX_EXAMPLES = 5
DEFAULT_SIMILARITY = 0.86


def empty_playbook() -> dict:
    return {
        "version": PLAYBOOK_VERSION,
        "updated_at": None,
        "total_videos_analyzed": 0,
        "analyzed_video_ids": [],
        "rules": {},
    }


def normalize_rule(text: str) -> str:
    """minúsculas, sin acentos, sin puntuación, espacios colapsados."""
    text = unicodedata.normalize("NFKD", text.lower())
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = re.sub(r"[^a-z0-9ñ ]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _find_similar(key: str, rules: dict, threshold: float) -> str | None:
    if key in rules:
        return key
    best, best_ratio = None, threshold
    for existing in rules:
        ratio = SequenceMatcher(None, key, existing).ratio()
        if ratio >= best_ratio:
            best, best_ratio = existing, ratio
    return best


def _recompute(entry: dict) -> None:
    entry["avg_priority"] = round(entry["priority_sum"] / max(entry["frequency"], 1), 2)
    entry["score"] = round(entry["frequency"] * entry["avg_priority"], 2)


def update_playbook(playbook: dict, analysis: VideoAnalysis, now: str | None = None,
                    similarity: float = DEFAULT_SIMILARITY) -> dict:
    """Suma las reglas de un análisis al playbook. Es idempotente por video."""
    now = now or utcnow().isoformat()
    rules: dict = playbook.setdefault("rules", {})
    analyzed: list = playbook.setdefault("analyzed_video_ids", [])
    vid = analysis.video_id

    for r in analysis.rules:
        key = normalize_rule(r.rule)
        if not key:
            continue
        match = _find_similar(key, rules, similarity)
        if match is None:
            rules[key] = {
                "rule": r.rule.strip(),
                "category": r.category,
                "frequency": 1,
                "priority_sum": r.priority,
                "avg_priority": float(r.priority),
                "score": float(r.priority),
                "first_seen": now,
                "last_seen": now,
                "video_ids": [vid],
                "examples": [r.example] if r.example else [],
            }
            continue
        entry = rules[match]
        if vid in entry["video_ids"]:
            continue  # el mismo video no suma dos veces a la misma regla
        entry["frequency"] += 1
        entry["priority_sum"] += r.priority
        entry["last_seen"] = now
        entry["video_ids"] = (entry["video_ids"] + [vid])[-MAX_VIDEO_IDS:]
        if r.example and r.example not in entry["examples"]:
            entry["examples"] = (entry["examples"] + [r.example])[-MAX_EXAMPLES:]
        _recompute(entry)

    if vid not in analyzed:
        analyzed.append(vid)
        playbook["total_videos_analyzed"] = len(analyzed)
    playbook["updated_at"] = now
    playbook["version"] = PLAYBOOK_VERSION
    return playbook


def top_rules(playbook: dict, n: int = 10, category: str | None = None) -> list[dict]:
    rules = list(playbook.get("rules", {}).values())
    if category:
        rules = [r for r in rules if r.get("category") == category]
    rules.sort(key=lambda r: (r["score"], r["frequency"], r["last_seen"]), reverse=True)
    return rules[:n]


def load_playbook(path: Path) -> dict:
    if not path.exists():
        return empty_playbook()
    with path.open(encoding="utf-8") as fh:
        data = json.load(fh)
    base = empty_playbook()
    base.update(data)
    return base


def save_playbook(path: Path, playbook: dict) -> None:
    """Escritura atómica para no corromper el archivo si el proceso se interrumpe."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(playbook, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        os.replace(tmp, path)
    except Exception:
        Path(tmp).unlink(missing_ok=True)
        raise
