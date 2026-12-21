"""El catálogo de Python y el motor 3D (TypeScript) deben hablar el mismo idioma."""

import re
from pathlib import Path

import pytest

from viral_video_analyzer.studio import styles as st
from viral_video_analyzer.studio.justfilii_builder import MUNDOS_SRC, STYLE_NOTES, generate_justfilii_spec
from viral_video_analyzer.config import load_settings


def _ts(name: str) -> str:
    return (MUNDOS_SRC / name).read_text(encoding="utf-8")


def test_catalog_matches_engine():
    esc, kit, mundo, sprites = _ts("escenas.ts"), _ts("kit.ts"), _ts("Mundo.tsx"), _ts("sprites.ts")
    for scenes in st.ESCENAS.values():
        for s in scenes:
            assert re.search(rf"^  {s}: \(\) =>", esc, re.M), s
    for p in st.OBJETOS:
        assert re.search(rf"^  {p}: ", sprites, re.M), p
    for a in st.ACCIONES:
        assert f'accion === "{a}"' in kit, a
    for e in st.EXPRESIONES:
        assert e in kit, e
    for c in set(st.CAMARAS) - {"frente"}:  # frente es la cámara por defecto
        assert f's.camera === "{c}"' in mundo, c
    for b in set(st.COMPAS) - {"ninguno"}:
        assert b in kit, b
    assert set(STYLE_NOTES) == {s["id"] for s in st.STYLES if st.is_mundo(s["id"])}


def test_normalize_repairs_llm_output():
    spec = {"script_text": "hola", "hero": {"shirt": "rojo", "hair": "#112233"}, "shots": [
        {"scene": "luna", "action": "BAILAR", "props": ["diamante", "nave", "diamante"], "marca_color": "red;}", "trigger_word": "x"},
        {"props": "corazon", "marca_text": "x" * 80}, "basura"]}
    out = st.normalize_spec(spec, "blocks")
    a, b = out["shots"]
    assert (a["scene"], a["action"], a["props"], a["trigger_word"]) == ("parque", "bailar", ["diamante"], "")
    assert b["props"] == [] and len(b["marca_text"]) == 24
    assert out["hero"]["shirt"] == st.HEROE["shirt"] and out["hero"]["hair"] == "#112233"
    assert re.fullmatch(r"#[0-9a-f]{6}", a["marca_color"])


def test_normalize_needs_script():
    with pytest.raises(ValueError):
        st.normalize_spec({"script_text": " "}, "craft")


@pytest.mark.parametrize("style", [s["id"] for s in st.STYLES])
def test_prompt_is_complete_for_every_style(style):
    seen = {}

    class FakeLLM:
        def complete_json(self, prompt, **_):
            seen["p"] = prompt
            return {"title": "T", "script_text": "hola mundo", "shots": [{}]}

    settings = load_settings(Path(__file__).resolve().parents[1])
    spec = generate_justfilii_spec(FakeLLM(), settings, {"rules": {}}, "tema", style=style)
    assert "{{" not in seen["p"]
    assert spec["style"] == style and spec["slug"] == "t"
