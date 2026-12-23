"""Voz del canal: revisión del guion, limpieza de suspiros y fallo claro si VoiceStudio está cerrado."""

import array
import math
import random
from pathlib import Path

import pytest

from viral_video_analyzer.studio import justfilii_builder as jb
from viral_video_analyzer.studio import motor_voz
from viral_video_analyzer.studio import voz_propia as vp


def _tono(seg, amp=8000):
    return [int(amp * math.sin(2 * math.pi * 200 * i / vp.SR)) for i in range(int(seg * vp.SR))]


def _soplo(seg, amp):
    r = random.Random(1)
    return [int(r.uniform(-amp, amp)) for _ in range(int(seg * vp.SR))]


def _pico(x, a, b):
    return max(abs(v) for v in x[int(a * vp.SR):int(b * vp.SR)])


def test_diferencias_ignora_acentos_y_cifras():
    assert vp.diferencias("¿Qué pasó a las tres?", "que paso a las 3") == []
    assert vp.diferencias("cero amigos conectados", "cero amigos conecta solos") == ["conectados"]
    assert vp.diferencias("se me heló la sangre", "se me la sangre") == ["helo"]
    assert vp.diferencias("hola gente", "hola hola gente") == ["+hola"]


def test_limpiar_quita_suspiros_y_conserva_la_voz():
    x = array.array("h", _soplo(0.4, 700) + _tono(1) + _soplo(0.8, 700) + _tono(1) + _soplo(0.5, 700))
    y = vp.limpiar_pausas(x)
    assert len(y) / vp.SR == pytest.approx(2.55, abs=0.1)  # 2 s de voz + pausa corta + cola
    assert _pico(y, 1.24, 1.30) == 0
    assert sum(abs(v) > 4000 for v in y) == pytest.approx(sum(abs(v) > 4000 for v in x), rel=0.02)


def test_suspiro_fuerte_necesita_los_tiempos_de_las_palabras():
    x = array.array("h", _tono(1) + _soplo(0.8, 2800) + _tono(1))
    assert len(vp.limpiar_pausas(x)) == len(x)
    y = vp.limpiar_pausas(x, [(0.0, 1.0), (1.8, 2.8)])
    assert len(y) < len(x) - 0.3 * vp.SR


def test_limpiar_audio_vacio():
    assert len(vp.limpiar_pausas(array.array("h"))) == 0


def test_sin_voicestudio_no_crea_nada_ni_cambia_de_voz(tmp_path, monkeypatch):
    monkeypatch.setenv("VVA_VOICESTUDIO_URL", "http://127.0.0.1:9")
    monkeypatch.setattr(jb, "SHORTS_STUDIO_ROOT", tmp_path)
    monkeypatch.setattr(jb, "VOCES", tmp_path / "_voces")
    with pytest.raises(RuntimeError, match="VoiceStudio no responde"):
        jb.build_justfilii_video({"script_text": "hola", "style": "blocks"}, tmp_path / "python")
    assert list(tmp_path.iterdir()) == []


def test_el_fragmento_elegido_se_recuerda_entre_sesiones(tmp_path, monkeypatch):
    import importlib.util
    import sys
    import types

    def motor():  # imita la memoria del motor de VoiceStudio: se pierde al cerrarse
        t, memoria = types.ModuleType("services.tts_backend"), {}
        t._passage_choice_key = lambda ref: (ref, (1, 2), "whisperx:large-v3")
        t._recall_passage = lambda ref: memoria.get(t._passage_choice_key(ref))
        t._remember_passage = lambda ref, i, texto, recortado=True: memoria.__setitem__(t._passage_choice_key(ref), (i, texto, recortado))
        servicios = types.ModuleType("services")
        servicios.tts_backend = t
        for nombre, m in (("main", types.SimpleNamespace(app=object())), ("services", servicios), ("services.tts_backend", t)):
            monkeypatch.setitem(sys.modules, nombre, m)
        ruta = Path(motor_voz.__file__).with_name("voz_motor") / "arranque.py"
        spec = importlib.util.spec_from_file_location("arranque_prueba", ruta)
        spec.loader.exec_module(importlib.util.module_from_spec(spec))
        return t

    monkeypatch.setenv("STUDIO_FRAGMENTOS", str(tmp_path / "voz" / "fragmentos.json"))
    monkeypatch.setattr(sys, "path", list(sys.path))
    uno = motor()
    assert uno._recall_passage("yo.wav") is None
    uno._remember_passage("mudo.wav", -1, "")
    uno._remember_passage("yo.wav", 2, "hola a todos")
    dos = motor()
    assert dos._recall_passage("yo.wav") == (2, "hola a todos", True)
    assert dos._recall_passage("mudo.wav") is None


def test_la_voz_suelta_la_tarjeta_mientras_se_dibuja(monkeypatch):
    pedidos = []
    monkeypatch.setattr(motor_voz.httpx, "post", lambda u, **kw: pedidos.append(u) or motor_voz.httpx.Response(200))
    monkeypatch.setattr(motor_voz, "salud", lambda: "listo")
    m = motor_voz.MotorVoz()
    m.estado = "listo"
    with m.en_reposo():
        assert m.estado == "reposo" and pedidos == [f"{motor_voz.url()}/system/flush-memory"]
        m.calentar("yo")  # no vuelve a cargar los modelos a medio dibujo
        assert len(pedidos) == 1
    m.asegurar()
    assert m.estado == "listo"
