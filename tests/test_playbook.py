import json

import pytest

from viral_video_analyzer.memory.playbook import (
    empty_playbook,
    load_playbook,
    normalize_rule,
    save_playbook,
    top_rules,
    update_playbook,
)
from viral_video_analyzer.models import Rule, VideoAnalysis

NOW = "2026-12-06T12:00:00+00:00"


def analysis(video_id: str, *rules: tuple[str, int] | tuple[str, int, str]) -> VideoAnalysis:
    return VideoAnalysis(
        video_id=video_id,
        rules=[Rule(rule=r[0], priority=r[1], category=r[2] if len(r) > 2 else "gancho")
               for r in rules],
    )


def test_normalize_rule():
    assert normalize_rule("  Mostrar el RESULTADO final, ¡en el 1er segundo!  ") == \
        "mostrar el resultado final en el 1er segundo"
    assert normalize_rule("Añadir subtítulos grandes") == "anadir subtitulos grandes"


def test_new_rule_is_created():
    pb = update_playbook(empty_playbook(), analysis("v1", ("Empieza con una pregunta", 4)), now=NOW)
    (entry,) = pb["rules"].values()
    assert entry["frequency"] == 1
    assert entry["score"] == 4
    assert entry["video_ids"] == ["v1"]
    assert pb["total_videos_analyzed"] == 1
    assert pb["updated_at"] == NOW


def test_repeated_rule_accumulates_frequency_and_priority():
    pb = empty_playbook()
    update_playbook(pb, analysis("v1", ("Empieza con una pregunta", 4)), now=NOW)
    update_playbook(pb, analysis("v2", ("empieza con una pregunta.", 2)), now=NOW)
    update_playbook(pb, analysis("v3", ("Empieza con una pregunta!", 5)), now=NOW)
    (entry,) = pb["rules"].values()
    assert entry["frequency"] == 3
    assert entry["priority_sum"] == 11
    assert entry["avg_priority"] == pytest.approx(3.67)
    assert entry["score"] == pytest.approx(11.01)
    assert entry["video_ids"] == ["v1", "v2", "v3"]
    assert pb["total_videos_analyzed"] == 3


def test_similar_wording_is_merged():
    pb = empty_playbook()
    update_playbook(pb, analysis("v1", ("Mostrar el resultado final en el primer segundo", 5)))
    update_playbook(pb, analysis("v2", ("Muestra el resultado final en el primer segundo", 5)))
    assert len(pb["rules"]) == 1
    assert next(iter(pb["rules"].values()))["frequency"] == 2


def test_different_rules_stay_separate():
    pb = empty_playbook()
    update_playbook(pb, analysis("v1", ("Empieza con una pregunta", 4),
                                 ("Usa subtítulos grandes y centrados", 3, "texto_en_pantalla")))
    assert len(pb["rules"]) == 2


def test_same_video_is_idempotent():
    pb = empty_playbook()
    a = analysis("v1", ("Empieza con una pregunta", 4))
    update_playbook(pb, a)
    update_playbook(pb, a)
    (entry,) = pb["rules"].values()
    assert entry["frequency"] == 1
    assert pb["total_videos_analyzed"] == 1


def test_top_rules_orders_by_score_and_filters_category():
    pb = empty_playbook()
    update_playbook(pb, analysis("v1", ("Regla A gancho fuerte", 5), ("Regla B ritmo rápido", 2, "ritmo")))
    update_playbook(pb, analysis("v2", ("Regla B ritmo rápido", 2, "ritmo")))
    update_playbook(pb, analysis("v3", ("Regla B ritmo rápido", 2, "ritmo")))
    top = top_rules(pb, 5)
    assert [r["rule"] for r in top] == ["Regla B ritmo rápido", "Regla A gancho fuerte"]  # 6 > 5
    assert [r["rule"] for r in top_rules(pb, 5, category="gancho")] == ["Regla A gancho fuerte"]
    assert len(top_rules(pb, 1)) == 1


def test_save_and_load_roundtrip(tmp_path):
    path = tmp_path / "data" / "playbook.json"
    assert load_playbook(path) == empty_playbook()
    pb = update_playbook(empty_playbook(), analysis("v1", ("Cierra en loop con el inicio", 4, "cta")))
    save_playbook(path, pb)
    raw = json.loads(path.read_text(encoding="utf-8"))
    assert raw["rules"]["cierra en loop con el inicio"]["category"] == "cta"
    assert load_playbook(path) == pb
    assert not list(path.parent.glob("*.tmp"))


def test_rule_priority_is_clamped():
    assert Rule(rule="x", priority=9).priority == 5
    assert Rule(rule="x", priority=0).priority == 1
    assert Rule(rule="x", priority="alto").priority == 3
