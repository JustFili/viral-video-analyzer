"""El catálogo de Python y el motor 3D (TypeScript) deben hablar el mismo idioma."""

import json
import re
from pathlib import Path

import pytest

from viral_video_analyzer.studio import styles as st
from viral_video_analyzer.studio.justfilii_builder import MUNDOS_SRC, STYLE_NOTES, generate_justfilii_spec
from viral_video_analyzer.config import load_settings


def _ts(name: str) -> str:
    return (MUNDOS_SRC / name).read_text(encoding="utf-8")


def test_catalog_matches_engine():
    esc, kit, motor, sprites = _ts("escenas.ts"), _ts("kit.ts"), _ts("motor.ts"), _ts("sprites.ts")
    cuerpo, cara, fx, capas = _ts("cuerpo.ts"), _ts("cara.ts"), motor, _ts("Capas.tsx")
    for scenes in st.ESCENAS.values():
        for s in scenes:
            assert re.search(rf"^  {s}: \(\) =>", esc, re.M), s
    for p in st.OBJETOS:
        assert re.search(rf"^  {p}: ", sprites, re.M), p
    for a in st.ACCIONES:
        assert f'accion === "{a}"' in cuerpo, a
    for e in st.EXPRESIONES:
        assert re.search(rf"\b{e}: ", cara), e
    for c in set(st.CAMARAS) - {"frente"}:  # frente es la cámara por defecto
        assert f's.camera === "{c}"' in motor, c
    for x in set(st.EFECTOS) - {"ninguno"}:
        assert f'"{x}"' in fx, x
    for x in set(st.TRANSICIONES) - {"corte"}:
        assert f'tipo === "{x}"' in motor or f'transition === "{x}"' in capas, x
    tinta = _ts("tinta.ts")
    for b in set(st.COMPAS) - {"ninguno"}:
        assert b in kit, b
        assert re.search(rf"\b{b}: [{{\[]", tinta), b
    dibujados = lambda t: set(re.findall(r"^  (\w+): (?:\{ p:|\(p\) =>)", t, re.M))  # noqa: E731
    assert dibujados(sprites) == dibujados(_ts("estampas.ts")) >= set(st.OBJETOS)  # cada objeto tiene su versión en tinta
    assert set(STYLE_NOTES) == set(st.STYLE_BY_ID)
    assert {s["family"] for s in st.STYLES} == set(st.ESCENAS)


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


def test_guiones_del_motor_anterior_se_abren_en_el_nuevo():
    viejo = {"script_text": "hola", "theme": "gamer", "outfit": "gamer", "shots": [
        {"theme": "gamer", "character_expr": "shock", "props": ["teclado", "microbios"], "marca_text": "400×"},
        {"theme": "ciencia", "character_expr": "laugh", "props": ["cerebro", "pc", "computadora"], "trigger_word": "x"},
        {"theme": "casa", "character_expr": "raro", "props": [["x"], None], "trigger_word": "y"}]}
    a, b, c = st.normalize_spec(viejo, st.CARICATURA)["shots"]
    assert (a["scene"], a["expr"], a["props"], a["marca_text"]) == ("cuarto", "sorpresa", ["teclado", "microbio"], "400×")
    assert (b["scene"], b["expr"], b["props"]) == ("laboratorio", "risa", ["cerebro", "computadora"])
    assert (c["scene"], c["expr"], c["props"]) == ("sala", "feliz", [])


def test_normalize_adds_variety():
    crudo = {"script_text": "hola", "animo": "raro", "shots": [{"camera": "baja", "scene": "parque"}] * 3 + [{"camera": "baja", "scene": "ciudad", "effect": "nada", "transition": "??"}]}
    s = st.normalize_spec(crudo, "blocks_obby")
    cam = [x["camera"] for x in s["shots"]]
    assert all(a != b for a, b in zip(cam, cam[1:])) and s["shots"][0]["transition"] == "corte"
    assert s["shots"][-1]["transition"] in ("zoom", "bloques", "barrido") and s["shots"][-1]["effect"] == "ninguno" and s["animo"] == "retro"
    assert st.normalize_spec(json.loads(json.dumps(s)), "blocks_obby") == s  # guardar y volver a abrir no cambia nada


def test_colores_del_canal_sin_repetir_en_tomas_vecinas():
    tomas = [{"marca_color": "#ff0000"} for _ in range(6)]
    spec = st.normalize_spec({"script_text": "hola", "shots": tomas}, "blocks")
    c = [s["marca_color"] for s in spec["shots"]]
    assert set(c) == set(st.COLORES) and c[0] == "#ff5e57"  # el más parecido al que pidió la IA
    assert all(a != b for a, b in zip(c, c[1:])) and all(a != b for a, b in zip(c, c[2:]))
    spec["shots"][1]["marca_color"] = "#123456"  # lo que elige la persona se respeta
    assert st.normalize_spec(spec, "blocks")["shots"][1]["marca_color"] == "#123456"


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
