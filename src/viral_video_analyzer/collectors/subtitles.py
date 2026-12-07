"""Selección, descarga y limpieza de subtítulos a partir de la info de yt-dlp."""

from __future__ import annotations

import html
import json
import re
import time
from dataclasses import dataclass
from typing import Callable

import httpx

PREFERRED_EXTS = ("json3", "vtt", "srt", "srv1")
_TIMING_RE = re.compile(r"(\d+):(\d{2}):(\d{2})[.,](\d{3})\s+-->")
_TIMING_SHORT_RE = re.compile(r"(\d{2}):(\d{2})[.,](\d{3})\s+-->")
_TAG_RE = re.compile(r"<[^>]+>")


@dataclass
class Segment:
    start: float
    text: str


@dataclass
class SubtitleResult:
    status: str  # ok | missing | error
    text: str | None = None
    lang: str | None = None
    automatic: bool = False
    detail: str = ""


def pick_track(
    info: dict, languages: list[str]
) -> tuple[str, dict, bool] | None:
    """Devuelve (idioma, formato, es_automatico) del mejor subtítulo disponible."""
    manual = info.get("subtitles") or {}
    auto = info.get("automatic_captions") or {}

    def best_format(tracks: list[dict]) -> dict | None:
        for ext in PREFERRED_EXTS:
            for t in tracks:
                if t.get("ext") == ext and t.get("url"):
                    return t
        return None

    for source, is_auto in ((manual, False), (auto, True)):
        # En automáticos, "<lang>-orig" es la pista original (no traducida): va primero.
        candidates = []
        for lang in languages:
            candidates += [f"{lang}-orig", lang]
        # Coincidencia por prefijo (p. ej. "es" -> "es-419")
        for lang in languages:
            candidates += [k for k in source if k.split("-")[0] == lang.split("-")[0]]
        seen: set[str] = set()
        for lang in candidates:
            if lang in seen or lang not in source:
                continue
            seen.add(lang)
            fmt = best_format(source[lang])
            if fmt:
                return lang, fmt, is_auto
    return None


def parse_json3(raw: str) -> list[Segment]:
    data = json.loads(raw)
    segments: list[Segment] = []
    for ev in data.get("events", []):
        segs = ev.get("segs")
        if not segs:
            continue
        text = "".join(s.get("utf8", "") for s in segs).replace("\n", " ").strip()
        if text:
            segments.append(Segment(start=ev.get("tStartMs", 0) / 1000.0, text=text))
    return _dedupe(segments)


def parse_vtt(raw: str) -> list[Segment]:
    segments: list[Segment] = []
    current_start: float | None = None
    for line in raw.splitlines():
        line = line.strip()
        if not line or line.startswith(("WEBVTT", "Kind:", "Language:", "NOTE")):
            continue
        m = _TIMING_RE.match(line)
        if m:
            h, mi, s, ms = (int(x) for x in m.groups())
            current_start = h * 3600 + mi * 60 + s + ms / 1000
            continue
        m = _TIMING_SHORT_RE.match(line)
        if m:
            mi, s, ms = (int(x) for x in m.groups())
            current_start = mi * 60 + s + ms / 1000
            continue
        if line.isdigit():
            continue
        text = html.unescape(_TAG_RE.sub("", line)).strip()
        if text and current_start is not None:
            segments.append(Segment(start=current_start, text=text))
    return _dedupe(segments)


def parse_srv1(raw: str) -> list[Segment]:
    segments = []
    for m in re.finditer(r'<text start="([\d.]+)"[^>]*>(.*?)</text>', raw, re.S):
        text = html.unescape(_TAG_RE.sub("", m.group(2))).replace("\n", " ").strip()
        if text:
            segments.append(Segment(start=float(m.group(1)), text=text))
    return _dedupe(segments)


def _dedupe(segments: list[Segment]) -> list[Segment]:
    """Los subtítulos automáticos repiten líneas al hacer scroll; se eliminan duplicados."""
    out: list[Segment] = []
    for seg in segments:
        if out and (seg.text == out[-1].text or out[-1].text.endswith(seg.text)):
            continue
        out.append(seg)
    return out


def format_segments(segments: list[Segment]) -> str:
    lines = []
    for seg in segments:
        m, s = divmod(int(seg.start), 60)
        lines.append(f"[{m:02d}:{s:02d}] {seg.text}")
    return "\n".join(lines)


def parse_track(raw: str, ext: str) -> list[Segment]:
    if ext == "json3":
        return parse_json3(raw)
    if ext in ("vtt", "srt"):  # SRT usa el mismo formato de tiempos (con coma)
        return parse_vtt(raw)
    return parse_srv1(raw)


def _httpx_fetch(url: str) -> str:
    with httpx.Client(timeout=30, follow_redirects=True) as client:
        resp = client.get(url)
        resp.raise_for_status()
        return resp.text


def fetch_subtitles(
    info: dict,
    languages: list[str],
    fetch: Callable[[str], str] | None = None,
    retries: int = 3,
) -> SubtitleResult:
    """Descarga y limpia el mejor subtítulo. Nunca lanza excepción: devuelve un estado.

    `fetch(url) -> texto` permite usar la sesión de yt-dlp (cabeceras/cookies), que YouTube
    acepta mejor que una petición directa.
    """
    track = pick_track(info, languages)
    if not track:
        return SubtitleResult(status="missing", detail="El video no tiene subtítulos ni automáticos.")
    lang, fmt, is_auto = track
    fetch = fetch or _httpx_fetch
    last_error = ""
    for attempt in range(retries):
        try:
            raw = fetch(fmt["url"])
            segments = parse_track(raw, fmt.get("ext", "vtt"))
            if not segments:
                return SubtitleResult(status="missing", lang=lang, automatic=is_auto,
                                      detail="Subtítulo vacío.")
            return SubtitleResult(status="ok", text=format_segments(segments), lang=lang,
                                  automatic=is_auto)
        except Exception as exc:  # noqa: BLE001 - fallback limpio
            last_error = str(exc)[:200]
            if "429" not in last_error:
                break
            time.sleep(3 * (attempt + 1))
    return SubtitleResult(status="error", lang=lang, automatic=is_auto, detail=last_error)
