"""Pruebas del módulo studio (builders y servidor local)."""

import json
import socket
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

from viral_video_analyzer.config import load_settings
from viral_video_analyzer.studio import procesos, server
from viral_video_analyzer.studio.director import find_word_frame, shot_starts
from viral_video_analyzer.studio.justfilii_builder import word_captions_ass
from viral_video_analyzer.studio.paths import SHORTS_STUDIO_ROOT, ZACILINGUA_ROOT
from viral_video_analyzer.studio.server import (
    BusyError,
    Job,
    StudioState,
    is_allowed_video_path,
    list_generated_videos,
    make_handler,
    parse_range,
)
from viral_video_analyzer.studio.zacilingua_builder import slugify


def test_slugify_and_word_frame():
    assert slugify("¿Qué pasa si no lavas?") == "que-pasa-si-no-lavas"
    assert slugify("!!!") == "video-maya"
    caps = [{"text": "Hola", "startMs": 0}, {"text": "bacterias", "startMs": 2000}]
    assert find_word_frame(caps, "bacterias", 0, 99) == 60
    assert find_word_frame(caps, "inexistente", 0, 99) == 99


def test_shot_starts_follow_words_and_stay_ordered():
    caps = [{"text": "uno", "startMs": 0}, {"text": "dos", "startMs": 2000}, {"text": "tres", "startMs": 4000}]
    shots = [{}, {"trigger_word": "dos"}, {"trigger_word": "tres"}]
    assert shot_starts(caps, shots, 200) == [0, 60, 120]
    # palabras ausentes, desordenadas o demasiadas tomas: siempre creciente y dentro del video
    for n, total in ((3, 200), (8, 180), (10, 60)):
        st = shot_starts(caps, [{"trigger_word": w} for w in ["", "tres", "dos", "nada"] * 3][:n], total)
        assert len(st) == n and st[0] == 0 and st[-1] < total
        assert all(b > a for a, b in zip(st, st[1:]))


def test_word_captions_highlight_one_word_without_overlap():
    caps = [{"text": " Hola", "startMs": 0, "endMs": 300}, {"text": " {mundo}", "startMs": 300, "endMs": 700},
            {"text": " cruel.", "startMs": 700, "endMs": 1100}, {"text": " Fin", "startMs": 1300, "endMs": 1500}]
    lines = [x for x in word_captions_ass(caps).splitlines() if x.startswith("Dialogue")]
    assert len(lines) == 4
    assert all(x.count("&H2ED1FF&") == 1 for x in lines)
    assert "{mundo}" not in lines[1] and "mundo" in lines[1]
    assert "cruel" in lines[2] and "cruel." not in lines[2]  # el canal no pone punto final
    ends = [x.split(",")[2] for x in lines]
    starts = [x.split(",")[1] for x in lines]
    assert all(e <= s for e, s in zip(ends, starts[1:]))


def test_allowed_video_path_blocks_traversal():
    assert not is_allowed_video_path(Path("C:/Windows/System32/cmd.exe"))
    assert not is_allowed_video_path(ZACILINGUA_ROOT / "secret.txt")
    assert not is_allowed_video_path(ZACILINGUA_ROOT / ".." / "otro.mp4")
    assert is_allowed_video_path(ZACILINGUA_ROOT / "video-test" / "renders" / "out.mp4")
    assert is_allowed_video_path(SHORTS_STUDIO_ROOT / "out" / "qp" / "demo.mp4")


@pytest.mark.parametrize("header,expected", [
    (None, None), ("bytes=0-", (0, 99)), ("bytes=10-19", (10, 19)), ("bytes=-30", (70, 99)),
    ("bytes=90-500", (90, 99)), ("bytes=200-", None), ("bytes=-", None), ("basura", None),
])
def test_parse_range(header, expected):
    assert parse_range(header, 100) == expected


def test_job_progress_from_logs():
    j = Job(job_id="x", kind="render-justfilii")
    for m in ("[JustFilii] Grabando la voz...", "[JustFilii] Sincronizando cada palabra...", "[JustFilii] Componiendo música y efectos...",
              "[JustFilii] Dibujando tu short en 3D..."):
        j.add_log(m)
    antes, dibujo, total = sum(server.PASOS["render-justfilii"][:3]), server.PASOS["render-justfilii"][3], sum(server.PASOS["render-justfilii"])
    j.step_started -= 300  # tarda en dar el primer cuadro: la barra espera, no se adelanta para luego retroceder
    vistos = [j.view()["progress"]]
    for n in (1, 50, 100):
        j.add_log(f"Rendered {n}/100, time remaining: 3s")
        vistos.append(j.view()["progress"])
    assert vistos == sorted(vistos)
    assert vistos[2] == pytest.approx((antes + dibujo * 0.55) / total)
    assert j.view()["step"] == "Dibujando tu short en 3D"
    assert not any("Rendered" in x for x in j.logs)
    j.status = "done"
    assert j.view()["progress"] == 1.0


def test_el_registro_no_trae_avisos_del_navegador(tmp_path):
    lineas = ["Bundling 40%", "\x1b[40m Tab 3, three.core.js:2022 \x1b[49m THREE.Clock", "(209,41): warning X4122: sum", "\x1b[33mlisto\x1b[39m"]
    visto = []
    procesos.correr("JustFilii", visto.append, [sys.executable, "-c", f"print({chr(10).join(lineas)!r})"], cwd=tmp_path)
    assert visto == ["listo"]


@pytest.fixture
def studio(tmp_path):
    (tmp_path / "config").mkdir()
    (tmp_path / "config" / "channels.yaml").write_text("reference_channels: []\nniche: {}\n", encoding="utf-8")
    settings = load_settings(tmp_path)
    settings.ensure_dirs()
    state = StudioState(settings, Path("python"))
    srv = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(state))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield state, f"http://127.0.0.1:{srv.server_port}"
    srv.shutdown()
    srv.server_close()


def _status(req) -> int:
    try:
        return urllib.request.urlopen(req).status
    except urllib.error.HTTPError as exc:
        return exc.code


def test_se_apaga_al_cerrar_la_ultima_ventana(studio, monkeypatch):
    state, url = studio
    monkeypatch.setattr(server, "GRACIA", 0.1)
    state.cerrar_solo = True

    def abrir():
        antes = len(state.paginas)
        s = socket.create_connection(("127.0.0.1", int(url.rsplit(":", 1)[1])), timeout=5)
        s.sendall(f"GET /api/ventana HTTP/1.1\r\nHost: {url[7:]}\r\n\r\n".encode())
        while len(state.paginas) == antes:
            time.sleep(0.01)
        return s

    una, otra = abrir(), abrir()
    una.close()  # sin despedirse, como cuando el navegador se cae
    assert not state.fin.wait(0.6) and len(state.paginas) == 1
    otra.close()
    assert state.fin.wait(3) and not state.paginas


def test_abrirlo_dos_veces_muestra_la_ventana_que_ya_esta(monkeypatch):
    nuevas = []
    monkeypatch.setattr(server, "_ya_abierto", lambda _url: True)
    monkeypatch.setattr(server, "abrir_ventana", nuevas.append)
    for sigue_abierta, esperadas in ((True, 0), (False, 1)):
        monkeypatch.setattr(server, "_al_frente", lambda: sigue_abierta)
        server.run_studio_server(None)
        assert len(nuevas) == esperadas


def test_studio_http_endpoints(studio):
    _, url = studio
    assert "<title>Shorts Studio</title>" in urllib.request.urlopen(url + "/").read().decode("utf-8")
    st = json.loads(urllib.request.urlopen(url + "/api/state").read().decode("utf-8"))
    assert {"top_rules", "videos", "hashtags", "catalog", "job"} <= set(st)
    for s in st["catalog"]["styles"]:
        assert _status(f"{url}/assets/{s['id']}.mp4") == 200
        assert _status(f"{url}/assets/{s['id']}.jpg") == 200
    assert _status(url + "/assets/..%2fserver.py") == 404
    assert _status(url + "/api/video?path=C:/Windows/notepad.exe") == 404


def test_studio_rejects_other_origins(studio):
    _, url = studio
    js = {"Content-Type": "application/json"}

    def post(headers):
        return _status(urllib.request.Request(url + "/api/reveal", data=b"{}", headers=headers, method="POST"))

    assert post(js) == 404  # permitido, pero sin video
    assert post({**js, "Origin": "https://malo.example"}) == 403
    assert post({"Content-Type": "text/plain"}) == 403
    assert _status(urllib.request.Request(url + "/api/state", headers={"Host": "malo.example"})) == 403


def test_only_one_job_and_early_output(studio):
    state, _ = studio
    go, ready = threading.Event(), threading.Event()

    def work(log, on_output):
        on_output(Path("a.mp4"))
        ready.set()
        go.wait(5)
        return Path("a.mp4"), {"title": "ok"}

    jid = state.start_job("render-justfilii", work, "T")
    assert ready.wait(5)
    assert state.get_job(jid)["output_path"] == "a.mp4" and state.get_job(jid)["status"] == "running"
    with pytest.raises(BusyError):
        state.start_job("analyze", work)
    go.set()
    for _ in range(100):
        if state.get_job(jid)["status"] == "done":
            break
        time.sleep(0.02)
    assert state.get_job(jid)["kit"] == {"title": "ok"}


def test_list_generated_videos_hides_intermediate_files(tmp_path, monkeypatch):
    monkeypatch.setattr(server, "SHORTS_STUDIO_ROOT", tmp_path / "s")
    monkeypatch.setattr(server, "ZACILINGUA_ROOT", tmp_path / "z")
    assert list_generated_videos() == []
    qp = tmp_path / "s" / "out" / "qp"
    qp.mkdir(parents=True)
    for n in ("a_mudo.mp4", "a.mp4", "a (con subtitulos).mp4", "b.mp4"):
        (qp / n).write_bytes(b"x")
    vids = {v["name"]: v for v in list_generated_videos()}
    assert set(vids) == {"a (con subtitulos).mp4", "b.mp4"}
    assert vids["a (con subtitulos).mp4"]["clean_path"].endswith("a.mp4")


def test_formats_without_ai_and_in_library(studio, tmp_path, monkeypatch):
    _, url = studio
    req = urllib.request.Request(url + "/api/generate-spec", method="POST", headers={"Content-Type": "application/json"},
                                 data=json.dumps({"channel": "zacilingua", "style": "maya_chat", "local": True}).encode())
    spec = json.loads(urllib.request.urlopen(req).read())["spec"]
    assert spec["style"] == "maya_chat" and len(spec["items"]) >= 3
    monkeypatch.setattr(server, "SHORTS_STUDIO_ROOT", tmp_path / "s")
    monkeypatch.setattr(server, "ZACILINGUA_ROOT", tmp_path / "z")
    out, proj = tmp_path / "s" / "out" / "zaci", tmp_path / "s" / "public" / "proyectos" / "zaci_x"
    out.mkdir(parents=True), proj.mkdir(parents=True)
    (out / "x.mp4").write_bytes(b"x")
    (proj / "spec.json").write_text(json.dumps(spec), encoding="utf-8")
    v = list_generated_videos()[0]
    assert v["channel"] == "zacilingua" and v["style"] == "Chat en maya" and v["title"] == spec["title"]
    assert spec["hook"] in server.video_source(out / "x.mp4")["script"]
