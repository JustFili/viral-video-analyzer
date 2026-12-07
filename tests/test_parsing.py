"""Pruebas de soporte: JSON del LLM, subtítulos y persistencia SQLite."""

from datetime import date

import pytest

from viral_video_analyzer.analyzers.llm import LLMError, parse_json_strict
from viral_video_analyzer.collectors.subtitles import fetch_subtitles, parse_vtt, pick_track
from viral_video_analyzer.memory.db import Database
from viral_video_analyzer.models import VideoAnalysis, VideoMeta


def test_parse_json_strict_handles_fences_and_noise():
    assert parse_json_strict('```json\n{"a": 1}\n```') == {"a": 1}
    assert parse_json_strict('Aquí está: {"a": {"b": 2}} gracias') == {"a": {"b": 2}}
    with pytest.raises(LLMError):
        parse_json_strict("sin json")


def test_parse_vtt_dedupes_rolling_captions():
    vtt = """WEBVTT
Kind: captions

00:00:00.000 --> 00:00:01.500
<c>sabías</c> que en maya

00:00:01.500 --> 00:00:03.000
sabías que en maya

00:00:03.000 --> 00:00:04.000
se dice ba'ax ka wa'alik
"""
    segs = parse_vtt(vtt)
    assert [s.text for s in segs] == ["sabías que en maya", "se dice ba'ax ka wa'alik"]
    assert segs[1].start == 3.0


def test_pick_track_prefers_manual_then_original_auto():
    info = {"subtitles": {}, "automatic_captions": {
        "es": [{"ext": "vtt", "url": "u-es"}], "es-orig": [{"ext": "json3", "url": "u-orig"}]}}
    lang, fmt, auto = pick_track(info, ["es"])
    assert (lang, fmt["url"], auto) == ("es-orig", "u-orig", True)
    info["subtitles"] = {"es-419": [{"ext": "vtt", "url": "u-man"}]}
    assert pick_track(info, ["es"])[1]["url"] == "u-man"


def test_fetch_subtitles_missing_and_error_fallbacks():
    assert fetch_subtitles({}, ["es"]).status == "missing"

    def boom(url):
        raise RuntimeError("HTTP 403")

    info = {"subtitles": {"es": [{"ext": "vtt", "url": "x"}]}}
    res = fetch_subtitles(info, ["es"], fetch=boom)
    assert res.status == "error" and "403" in res.detail


def test_database_roundtrip_keeps_good_transcript():
    db = Database(":memory:")
    v = VideoMeta(video_id="v1", url="u", views=10, upload_date=date(2026, 1, 1),
                  transcript="[00:00] hola", transcript_status="ok", tags=["maya"])
    db.upsert_video(v)
    db.upsert_video(v.model_copy(update={"views": 20, "transcript": None, "transcript_status": "error"}))
    got = db.get_video("v1")
    assert got.views == 20 and got.transcript == "[00:00] hola" and got.tags == ["maya"]
    assert len(db.snapshots("v1")) == 2

    db.save_analysis(VideoAnalysis(video_id="v1", summary="s"), "gemini", "m", ["r1"])
    assert db.analyzed_ids() == {"v1"}
    assert db.recent_analyses()[0][0].summary == "s"
