"""El plan por cuadro: tiempos de palabras, tomas, labios, énfasis y sonidos."""

import json
import re
import shutil
import subprocess
import wave

import pytest

from viral_video_analyzer.studio import director as d
from viral_video_analyzer.studio.justfilii_builder import MUNDOS_SRC, SONIDO, armar

GUION = "¿Qué pasaría si tu gato hablara por un solo día? Tú, esperando un te quiero. Y él: siéntate, tenemos que hablar."


def test_alinear_sigue_lo_que_se_oyo():
    oido = [("vi", 0.1, 0.3), ("a", 0.3, 0.4), ("las", 0.4, 0.6), ("3", 0.6, 0.9), ("gatos", 0.9, 1.3), ("hoy", 1.9, 2.2)]
    c = d.alinear("Vi a las tres gatos negros hoy", oido)
    assert [x["text"].strip() for x in c] == "Vi a las tres gatos negros hoy".split()
    assert (c[3]["startMs"], c[4]["startMs"], c[6]["startMs"]) == (600, 900, 1900)
    assert 1300 <= c[5]["startMs"] < c[5]["endMs"] <= 1900  # la que no se reconoció queda entre sus vecinas
    assert all(a["endMs"] <= b["startMs"] for a, b in zip(c, c[1:]))
    assert d.alinear("hola", []) == [] and len(d.alinear("nada que ver aquí", [("otra", 0, 1)])) == 4


def test_una_toma_larga_se_parte_y_no_repite_la_caida():
    caps, _ = d.estimar(GUION * 2)
    total = d._cuadro(caps[-1]["endMs"]) + 16
    s = d.partir([{"a": 0, "b": total, "camera": "frente", "action": "caer", "effect": "explosion", "marca_text": "HOLA"}], caps)
    assert s[0]["a"] == 0 and s[-1]["b"] == total and all(a["b"] == b["a"] for a, b in zip(s, s[1:]))
    assert max(x["b"] - x["a"] for x in s) <= 126 and sum(x["action"] == "caer" for x in s) == 1
    assert sum(bool(x["marca_text"]) for x in s) == 1 and all(a["camera"] != b["camera"] for a, b in zip(s, s[1:]))


def test_plan_mide_lo_mismo_en_todas_las_pistas(tmp_path):
    caps, _ = d.estimar(GUION)
    wav = tmp_path / "v.wav"
    with wave.open(str(wav), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(8000)
        w.writeframes(b"".join((12000 if i // 1600 % 2 else 0).to_bytes(2, "little") for i in range(8000 * 9)))
    p = d.plan({"shots": [{}, {"trigger_word": "esperando", "effect": "congelar"}, {"trigger_word": "siéntate", "action": "caer"}]}, caps, wav)
    assert len(p["boca"]) == len(p["letra"]) == p["total"] and set(p["boca"]) <= set("0123456789") and set(p["letra"]) <= set("aeiouflsm-")
    assert p["shots"][0]["a"] == 0 and p["shots"][-1]["b"] == p["total"] == p["musica"][-1]["b"]
    assert all(b - a >= 18 for a, b in zip(p["golpes"], p["golpes"][1:]))
    assert any(m["n"] == -1 for m in p["musica"]) and {"rayon", "caida", "impacto"} <= {s["s"] for s in p["sonidos"]}
    assert all(0 <= s["t"] < p["total"] / d.FPS for s in p["sonidos"])


def test_subtitulos_sin_articulos_colgados_ni_punto_final():
    caps, _ = d.estimar("Te dan 20 de escudo. Luego JustFilii se cae.")
    g = d.grupos(caps)
    textos = [" ".join(w["t"] for w in x["w"]) for x in g]
    assert not any(t.endswith((".", ",")) or t.split()[-1] in ("de", "se", "te") for t in textos)
    assert "JustFilii" in " ".join(textos) and textos[0].startswith("te")  # minúscula al empezar, salvo nombres
    assert all(a["b"] <= b["a"] for a, b in zip(g, g[1:]))


def test_bosquejo_se_arma_sin_voz():
    b = armar({"script_text": GUION, "style": "craft", "shots": [{"scene": "cueva"}, {"trigger_word": "siéntate", "scene": "noche"}]})
    assert b["props"]["totalFrames"] == b["props"]["shots"][-1]["b"] and b["subs"] and b["voz"] is None


def test_python_y_motor_comparten_nombres():
    capas, efectos = (MUNDOS_SRC / "Capas.tsx").read_text(encoding="utf-8"), SONIDO.with_name("efectos.mjs").read_text(encoding="utf-8")
    assert json.dumps(list(d.ENTRADAS)) in capas
    usados = {"pop", "sello", "burbuja", "rayon", "bombo", *d._SON_CORTE.values(), *(r[0] for r in d._REPITE.values())}
    usados |= {n for t in (d._SON_ACCION, d._SON_EFECTO) for v in t.values() for n, _ in v} | {"reloj"}
    for n in usados:
        assert re.search(rf"^  {n}: \(", efectos, re.M), n


@pytest.mark.skipif(not shutil.which("node"), reason="necesita Node")
def test_el_sintetizador_entrega_audio_y_respeta_el_silencio(tmp_path):
    cfg = {"total": 120, "animo": "phonk", "semilla": "x", "out": str(tmp_path), "musica": [{"a": 0, "b": 60, "n": 3}, {"a": 60, "b": 120, "n": -1}],
           "sonidos": [{"t": 0.5, "s": "barrido"}, {"t": 1, "s": "no-existe"}]}
    (tmp_path / "c.json").write_text(json.dumps(cfg), encoding="utf-8")
    subprocess.run(["node", str(SONIDO), str(tmp_path / "c.json")], check=True, capture_output=True)
    for n in ("musica.wav", "efectos.wav"):
        with wave.open(str(tmp_path / n)) as w:
            datos, sr = w.readframes(w.getnframes()), w.getframerate()
        nivel = lambda a, b: max(abs(int.from_bytes(datos[i:i + 2], "little", signed=True)) for i in range(int(a * sr) * 4, int(b * sr) * 4, 40))  # noqa: E731
        assert nivel(0.4, 1) > 1500
    with wave.open(str(tmp_path / "musica.wav")) as w:
        datos = w.readframes(w.getnframes())
    assert nivel(2.6, 3.9) < 60
