"""Formatos de Zacilingua: el maya sale siempre del banco y los tiempos encajan."""

import json
import random
import wave
from pathlib import Path

import pytest

from viral_video_analyzer.analyzers.llm import LLMError
from viral_video_analyzer.config import load_settings
from viral_video_analyzer.studio import maya_builder as m
from viral_video_analyzer.studio import zacilingua_builder as z
from viral_video_analyzer.studio.justfilii_builder import MUNDOS_SRC, free_slug

ROOT = Path(__file__).resolve().parents[1]
ESTILOS = list(m.GUION_LOCAL)


class FakeLLM:
    def __init__(self, answer):
        self.answer, self.prompt = answer, ""

    def complete_json(self, prompt, **_):
        self.prompt = prompt
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


def test_la_tarjeta_nunca_tapa_al_personaje():
    """Cada toma dice qué franja queda libre bajo su tarjeta; ahí la cámara acomoda la cabeza, con todo y salto."""
    for st in m.GUION_LOCAL:
        tl = m.armar(m.local_spec(st, rng=random.Random(5)))["props"]
        for s in tl["shots"]:
            paso = next(p for p in tl["pasos"] if p["a"] <= (s["a"] + s["b"]) / 2 <= p["b"])
            techo, piso = s["zona"]
            assert techo == pytest.approx(m._bajo_tarjeta(paso) / 1920, abs=0.001)
            assert 0.2 < techo and techo + 0.2 < piso <= 1  # siempre queda lugar para verle la cara
    larga = {"tipo": "repite", "maya": "Ki'imak in wóol in wilikech"}
    assert m._bajo_tarjeta(larga) > m._bajo_tarjeta({"tipo": "repite", "maya": "Mix ba'al"}) + 100  # más renglones, más abajo


def test_bank_is_complete_and_sourced():
    assert len(m.ENTRADAS) == len(m.BANCO["entradas"])
    for e in m.BANCO["entradas"]:
        assert e["es"] and e["emoji"] and e["tipo"] in {"palabra", "yucateco", "frase"} and e["fuente"] in m.BANCO["fuentes"]
    for c in m.BANCO["charlas"]:
        assert set(c["items"]) <= set(m.ENTRADAS)


@pytest.mark.parametrize("style", ESTILOS)
def test_local_specs_are_always_valid(style):
    f = m.FORMATO[style]
    for seed in range(40):
        s = m.local_spec(style, rng=random.Random(seed))
        assert f["min"] <= len(s["items"]) <= f["max"] and set(s["items"]) <= set(m.ENTRADAS)
        assert m.normalize(json.loads(json.dumps(s)), style) == s
        if style != "maya_chat":  # sin dos respuestas con el mismo significado
            assert len({m.ENTRADAS[i]["es"] for i in s["items"]}) == len(s["items"])


@pytest.mark.parametrize("style", ESTILOS)
def test_invented_maya_never_reaches_the_video(style):
    good = m.local_spec(style, rng=random.Random(1))
    llm = FakeLLM({**good, "items": [*good["items"], "xkukul inventado"]})
    spec, notice = m.generate_maya_spec(llm, load_settings(ROOT), {"rules": {}}, style, "tema")
    assert "{{" not in llm.prompt and spec["items"] == good["items"][: m.FORMATO[style]["max"]] and notice is None
    for bad in ({"items": ["inventado"]}, ["lista"], LLMError("503")):
        spec, notice = m.generate_maya_spec(FakeLLM(bad), load_settings(ROOT), {"rules": {}}, style, "tema")
        assert set(spec["items"]) <= set(m.ENTRADAS) and notice


@pytest.mark.parametrize("style", ESTILOS)
def test_timeline_is_continuous(style):
    s = m.local_spec(style, rng=random.Random(3))
    lines = m.voice_lines(s)
    assert len({x["id"] for x in lines}) == len(lines)
    durs = {x["id"]: 0.6 + 0.05 * len(x["texto"]) for x in lines}
    tl = m.timeline(s, durs)
    for track in (tl["pasos"], tl["shots"]):
        assert track[0]["a"] == 0 and track[-1]["b"] >= tl["total"]
        assert all(a["b"] == b["a"] and a["b"] > a["a"] for a, b in zip(track, track[1:]))
    ends = [(v["t"], v["t"] + durs[v["id"]] / v["tempo"]) for v in tl["voces"]]
    assert all(a[1] <= b[0] for a, b in zip(ends, ends[1:])), "dos voces encimadas"
    assert {v["id"] for v in tl["voces"]} == set(durs) and ends[-1][1] * m.FPS <= tl["total"]
    for p in tl["pasos"]:
        if p["tipo"] == "reto":
            assert p["opciones"][p["ok"]]["es"] == m.ENTRADAS[p["maya"]]["es"] and len({o["es"] for o in p["opciones"]}) == 3
            assert p["voz"]["b"] <= p["cuenta"]["a"] < p["revela"] < p["b"]


def test_mix_places_voice_at_its_time(tmp_path):
    src = tmp_path / "v.wav"
    with wave.open(str(src), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(m.SR)
        w.writeframes(b"\x00\x40" * m.SR)
    out = tmp_path / "o.wav"
    m.mix_voice({"total": 90, "voces": [{"id": "v", "t": 1.0, "tempo": 1.0}], "sfx": []}, lambda _: src, out)
    with wave.open(str(out), "rb") as w:
        data = w.readframes(w.getnframes())
    at = lambda s: int.from_bytes(data[int(s * m.SR) * 2:][:2], "little", signed=True)  # noqa: E731
    assert at(0.5) == 0 and at(1.5) > 16000 and at(2.5) == 0


def test_phonetics_guide():
    assert m.fonetica("Mix ba'al") == "Mish ba-al" and m.fonetica("janal") == "Hanal"


def test_engine_knows_formats_and_cast():
    ts, kit = ((MUNDOS_SRC / n).read_text(encoding="utf-8") for n in ("Maya.tsx", "kit.ts"))
    for tipo in ("titulo", "reto", "palabra", "repite", "chat", "cierre"):
        assert f'tipo === "{tipo}"' in ts
    for c in m.ELENCO_NOMBRES:
        assert f"  {c}: {{ shirt" in kit


def test_elenco_prompt_uses_bank():
    llm = FakeLLM({"hook_title": "Hola", "lines": {}})
    spec = z.generate_zacilingua_spec(llm, load_settings(ROOT), {"rules": {}}, "saludos")
    assert "{{" not in llm.prompt and "Bix a beel? = ¿Cómo estás?" in llm.prompt and spec["style"] == "elenco"


def test_elenco_text_and_folders(tmp_path, monkeypatch):
    assert z._corto("Es verdad, pero para saludar bien en maya se dice esto otro muy largo") == "Es verdad, pero para saludar bien en maya se dice esto…"
    monkeypatch.setattr(z, "ZACILINGUA_ROOT", tmp_path)
    (tmp_path / "video-hola").mkdir()
    (tmp_path / "video-hola" / "spec.json").write_text('{"lines": {"n1": 1}}', encoding="utf-8")
    assert not z._otro_guion("hola", {"lines": {"n1": 1}}) and z._otro_guion("hola", {"lines": {"n1": 2}}) and not z._otro_guion("nuevo", {})
    (tmp_path / "x.mp4").touch()
    assert free_slug(tmp_path, "x") == "x-2" and free_slug(tmp_path, "y") == "y"


def test_items_copied_with_meaning_are_accepted():
    items = ["nojoch = Grande", "mulix = Cabello rizado", "xix = Residuos", "tuch = Ombligo", "xic = Axila"]
    assert m.normalize({"items": items}, "maya_top")["items"] == ["nojoch", "mulix", "xix", "tuch", "xic"]
    assert m.normalize({"items": ["Ba’ax ka wa’alik?", "Mix ba'al = Nada", "Ko'ox!"]}, "maya_chat")["items"][0] == "Ba'ax ka wa'alik?"
