"""Servidor web local para Shorts Studio (Zacilingua + JustFilii + Playbook)."""

from __future__ import annotations

import json
import mimetypes
import re
import subprocess
import sys
import threading
import time
import uuid
import webbrowser
from dataclasses import asdict, dataclass, field
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from ..analyzers.llm import build_llm
from ..config import Settings, load_settings
from ..generators.next_video import generate_next_video
from ..generators.publish import build_publish_kit, channel_videos, kit_path, rank_hashtags
from ..memory.db import Database
from ..memory.playbook import load_playbook, save_playbook, top_rules, update_playbook
from ..pipeline import analyze, run_auto
from .justfilii_builder import build_justfilii_video, generate_justfilii_spec
from . import maya_builder as maya
from .paths import SHORTS_STUDIO_ROOT, ZACILINGUA_ROOT
from .styles import CARICATURA, STYLE_BY_ID, catalog
from .zacilingua_builder import build_zacilingua_video, generate_zacilingua_spec

UI_PATH = Path(__file__).with_name("ui.html")
ASSETS_DIR = Path(__file__).with_name("assets")
STEP_RE = re.compile(r"^\[(?:Zacilingua|JustFilii|Studio)\] (.+?)\.\.\.$")
PCT_RE = re.compile(r"(?:Rendered|Encoded|Rendering|Capturing)\D{0,20}(\d+)\s*/\s*(\d+)")
KIT_TIMEOUT = 45  # s por intento: si la IA está lenta, el kit sale de los datos medidos
# Pasos que anuncia cada proceso (para la barra de avance)
STEPS = {"render-justfilii": 9, "render-zacilingua": 8, "render-maya": 6}


@dataclass
class Job:
    job_id: str
    kind: str
    status: str = "running"
    logs: list[str] = field(default_factory=list)
    output_path: str | None = None
    error: str | None = None
    title: str = ""
    step: str = ""
    step_n: int = 0
    step_pct: float = 0.0
    kit: dict | None = None
    started: float = field(default_factory=time.time)
    ended: float | None = None

    def add_log(self, msg: str) -> None:
        self.logs.append(msg)
        if m := STEP_RE.match(msg):
            self.step, self.step_n, self.step_pct = m[1], self.step_n + 1, 0.0
        elif (m := PCT_RE.search(msg)) and int(m[2]):
            self.step_pct = min(1.0, int(m[1]) / int(m[2]))

    def view(self) -> dict:
        d = asdict(self)
        total = STEPS.get(self.kind)
        d["steps_total"] = total
        d["progress"] = 1.0 if self.status == "done" else (
            min(0.99, max(0.0, self.step_n - 1 + self.step_pct) / total) if total else None)
        d["elapsed"] = round((self.ended or time.time()) - self.started)
        return d


class BusyError(RuntimeError):
    pass


class StudioState:
    def __init__(self, settings: Settings, py_exe: Path):
        self.settings = settings
        self.py_exe = py_exe
        self.jobs: dict[str, Job] = {}
        self._lock = threading.Lock()

    def start_job(self, kind: str, fn, title: str = "") -> str:
        """Un solo proceso pesado a la vez: dos renders 3D en paralelo saturan la GPU y el playbook se pisaría."""
        job_id = uuid.uuid4().hex[:10]
        job = Job(job_id=job_id, kind=kind, title=title)
        with self._lock:
            if any(j.status == "running" for j in self.jobs.values()):
                raise BusyError("Ya hay un proceso en marcha. Espera a que termine para iniciar otro.")
            self.jobs[job_id] = job

        def log(msg: str) -> None:
            with self._lock:
                job.add_log(msg)

        def on_output(path: Path) -> None:
            """El MP4 ya se puede ver aunque falte el kit de publicación."""
            with self._lock:
                job.output_path = str(path)

        def runner() -> None:
            try:
                out = fn(log, on_output)
                kit = out[1] if isinstance(out, tuple) else None
                path = out[0] if isinstance(out, tuple) else out
                with self._lock:
                    job.kit = kit
                    if path is not None:
                        job.output_path = str(path)
                    job.status, job.ended = "done", time.time()
            except Exception as exc:
                with self._lock:
                    job.status, job.ended = "error", time.time()
                    job.error = str(exc)
                    job.logs.append(f"ERROR: {exc}")

        threading.Thread(target=runner, daemon=True).start()
        return job_id

    def get_job(self, job_id: str) -> dict | None:
        with self._lock:
            j = self.jobs.get(job_id)
            return j.view() if j else None

    def last_job(self) -> dict | None:
        """Proceso más reciente, para recuperar el avance al recargar la página."""
        with self._lock:
            return list(self.jobs.values())[-1].view() if self.jobs else None


def video_source(mp4: Path) -> dict:
    """Canal, título y guion de un video ya generado (lo que se pueda recuperar del disco)."""
    elenco = ZACILINGUA_ROOT.resolve() in mp4.resolve().parents
    formato = mp4.parent.name == "zaci"
    name = mp4.stem.replace(" (con subtitulos)", "")
    folder = mp4.parent.parent if elenco else SHORTS_STUDIO_ROOT / "public" / "proyectos" / f"{'zaci' if formato else 'qp'}_{name}"
    spec: dict = {}
    try:
        spec = json.loads((folder / "spec.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass
    script = spec.get("script_text") or " ".join(
        str(x.get("text", "")) for x in (spec.get("lines") or {}).values() if isinstance(x, dict))
    if maya.is_formato(spec.get("style")):
        script = " ".join(x["sub"] or x["texto"] for x in maya.voice_lines(spec))
    return {"channel": "zacilingua" if elenco or formato else "justfilii", "script": script, "style": spec.get("style"),
            "title": spec.get("title") or spec.get("hook_title") or name.replace("-", " ")}


def make_kit(s: Settings, mp4: Path) -> dict:
    """Crea y guarda el kit de publicación de un video."""
    src = video_source(mp4)
    try:
        llm = build_llm(s)
        if llm is not None:
            llm.client.timeout = KIT_TIMEOUT
    except Exception:  # sin clave válida: el kit sale de los datos medidos
        llm = None
    with Database(s.db_path) as db:
        videos = db.list_videos()
    kit = build_publish_kit(s, videos, load_playbook(s.playbook_path), src["channel"], src["title"], src["script"], llm)
    out = kit_path(s, mp4)
    prev = saved_kit(s, mp4)
    if kit["warning"] and prev and prev.get("source") != "datos":
        return {**prev, "warning": "La IA no respondió: se conserva la recomendación anterior."}
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(kit, ensure_ascii=False, indent=2), encoding="utf-8")
    return kit


def saved_kit(s: Settings, mp4: Path) -> dict | None:
    try:
        return json.loads(kit_path(s, mp4).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


_thumb_slots = threading.Semaphore(3)


def thumbnail(s: Settings, mp4: Path) -> Path | None:
    key = uuid.uuid5(uuid.NAMESPACE_URL, f"{mp4.resolve()}|{mp4.stat().st_mtime_ns}").hex
    out = s.data_dir / "thumbs" / f"{key}.jpg"
    if out.exists():
        return out
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(f"{key}.{uuid.uuid4().hex[:6]}.tmp.jpg")
    with _thumb_slots:
        try:
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "1", "-i", str(mp4), "-frames:v", "1",
                            "-vf", "scale=360:-2", "-q:v", "4", str(tmp)], check=True, timeout=30, capture_output=True)
            tmp.replace(out)
        except (OSError, subprocess.SubprocessError):
            return None
    return out


def list_generated_videos() -> list[dict]:
    qp = SHORTS_STUDIO_ROOT / "out" / "qp"
    files = list(ZACILINGUA_ROOT.glob("video-*/renders/*.mp4")) + list((SHORTS_STUDIO_ROOT / "out" / "zaci").glob("*.mp4")) + [
        p for p in qp.glob("*.mp4")
        # la versión sin subtítulos se ofrece dentro de la que sí los tiene
        if not p.stem.endswith("_mudo") and not p.with_name(f"{p.stem} (con subtitulos).mp4").exists()
    ]
    items = []
    for mp4 in files:
        st = mp4.stat()
        src = video_source(mp4)
        clean = mp4.with_name(mp4.name.replace(" (con subtitulos)", ""))
        title = src["title"]
        items.append({
            "channel": src["channel"], "name": mp4.name, "path": str(mp4), "title": title[:1].upper() + title[1:],
            "style": {**STYLE_BY_ID, **maya.FORMATO}.get(src["style"] or "", {}).get("name"), "mtime": st.st_mtime,
            "size_mb": round(st.st_size / (1024 * 1024), 1),
            "clean_path": str(clean) if clean != mp4 and clean.exists() else None,
        })
    return sorted(items, key=lambda v: v["mtime"], reverse=True)


def is_allowed_video_path(p: Path) -> bool:
    try:
        resolved = p.resolve()
    except OSError:
        return False
    allowed_roots = [ZACILINGUA_ROOT.resolve(), (SHORTS_STUDIO_ROOT / "out").resolve()]
    return any(r in resolved.parents for r in allowed_roots) and resolved.suffix.lower() == ".mp4"


def parse_range(header: str | None, size: int) -> tuple[int, int] | None:
    """Rango pedido por el reproductor, o None para mandar el archivo completo."""
    m = re.fullmatch(r"bytes=(\d*)-(\d*)", (header or "").strip())
    if not m or not (m[1] or m[2]) or not size:
        return None
    if not m[1]:  # últimos N bytes
        return max(0, size - int(m[2])), size - 1
    start, end = int(m[1]), min(int(m[2]) if m[2] else size - 1, size - 1)
    return (start, end) if start <= end else None


def make_handler(state: StudioState):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):  # noqa: A002
            return

        def _local(self) -> bool:
            """Solo la propia página: evita que otra web abierta en el navegador use el Studio (CSRF / DNS rebinding)."""
            host = self.headers.get("Host", "")
            origin = self.headers.get("Origin")
            bound = self.server.server_address[0]
            ok_names = {"127.0.0.1", "localhost", "[::1]", str(bound)}
            if bound != "0.0.0.0" and host.rsplit(":", 1)[0] not in ok_names:
                return False
            return origin is None or urlparse(origin).netloc == host

        def _file(self, p: Path, cache: str = "max-age=86400") -> None:
            raw = p.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(p.name)[0] or "application/octet-stream")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", cache)
            self.end_headers()
            self.wfile.write(raw)

        def _video_arg(self, raw: str) -> Path | None:
            p = Path(raw)
            return p if is_allowed_video_path(p) and p.is_file() else None

        def _json(self, code: int, payload: dict) -> None:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def _read_json(self) -> dict:
            length = int(self.headers.get("Content-Length", "0") or 0)
            body = self.rfile.read(length) if length else b"{}"
            return json.loads(body.decode("utf-8"))

        def do_GET(self) -> None:  # noqa: N802
            if not self._local():
                return self.send_error(403)
            try:
                self._get()
            except (ConnectionError, TimeoutError):
                pass  # el navegador cortó la descarga al cambiar de video

        def _get(self) -> None:
            parsed = urlparse(self.path)
            arg = (parse_qs(parsed.query).get("path") or [""])[0]
            if parsed.path == "/":
                return self._file(UI_PATH, "no-cache")

            if parsed.path.startswith("/assets/"):
                p = ASSETS_DIR / Path(parsed.path).name
                return self._file(p) if p.is_file() else self.send_error(404)

            if parsed.path == "/api/state":
                pb = load_playbook(state.settings.playbook_path)
                with Database(state.settings.db_path) as db:
                    videos = db.list_videos()
                    total_analyzed = len(db.analyzed_ids())
                return self._json(200, {
                    "total_videos": len(videos),
                    "total_analyzed": total_analyzed,
                    "total_rules": len(pb.get("rules", {})),
                    "top_rules": top_rules(pb, 60),
                    "hashtags": {c: [h for h in rank_hashtags(channel_videos(videos, c)) if not h["generic"] and h["videos"] >= 3][:14]
                                 for c in ("zacilingua", "justfilii")},
                    "videos": list_generated_videos(),
                    "catalog": {**catalog(), "zaci": maya.catalog()},
                    "job": state.last_job(),
                })

            if parsed.path.startswith("/api/jobs/"):
                job = state.get_job(parsed.path.split("/")[-1])
                return self._json(200, job) if job else self._json(404, {"error": "Proceso no encontrado"})

            if parsed.path in ("/api/video", "/api/thumb", "/api/kit"):
                p = self._video_arg(arg)
                if not p:
                    return self.send_error(404, "Video no encontrado")
                if parsed.path == "/api/kit":
                    return self._json(200, {"kit": saved_kit(state.settings, p)})
                if parsed.path == "/api/thumb":
                    t = thumbnail(state.settings, p)
                    return self._file(t) if t else self.send_error(404)
                return self._send_video(p)

            self.send_error(404)

        def _send_video(self, p: Path) -> None:
            size = p.stat().st_size
            rng = parse_range(self.headers.get("Range"), size)
            start, end = rng or (0, size - 1)
            remaining = end - start + 1
            self.send_response(206 if rng else 200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(remaining))
            if rng:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.end_headers()
            with p.open("rb") as fh:
                fh.seek(start)
                while remaining > 0 and (chunk := fh.read(min(262144, remaining))):
                    self.wfile.write(chunk)
                    remaining -= len(chunk)

        def do_POST(self) -> None:  # noqa: N802
            parsed = urlparse(self.path)
            if not self._local() or "application/json" not in self.headers.get("Content-Type", ""):
                return self._json(403, {"error": "Petición no permitida"})
            try:
                body = self._read_json()
                s = load_settings(state.settings.root)
                s.ensure_dirs()
                if parsed.path == "/api/generate-ideas":
                    llm = build_llm(s)
                    if llm is None:
                        return self._json(400, {"error": "Configura LLM_PROVIDER en .env"})
                    pb = load_playbook(s.playbook_path)
                    _, data = generate_next_video(
                        llm, s, pb, channel=body.get("channel", "zacilingua"),
                        topic=body.get("topic"), n_ideas=3, n_rules=12,
                    )
                    return self._json(200, data)

                if parsed.path == "/api/generate-spec" and maya.is_formato(body.get("style")) and body.get("channel") == "zacilingua":
                    style, topic, notice = body["style"], body.get("topic"), None
                    try:
                        llm = None if body.get("local") else build_llm(s)
                    except Exception:  # sin clave: el guion sale del banco
                        llm = None
                    if llm is None:
                        spec = maya.local_spec(style, topic)
                    else:
                        llm.client.timeout = KIT_TIMEOUT
                        spec, notice = maya.generate_maya_spec(llm, s, load_playbook(s.playbook_path), style, topic)
                    return self._json(200, {"spec": spec, "notice": notice})

                if parsed.path == "/api/generate-spec":
                    llm = build_llm(s)
                    if llm is None:
                        return self._json(400, {"error": "Configura LLM_PROVIDER en .env"})
                    pb = load_playbook(s.playbook_path)
                    ch = body.get("channel", "zacilingua")
                    topic = body.get("topic")
                    style = body.get("style") if body.get("style") in STYLE_BY_ID else CARICATURA
                    if ch == "zacilingua":
                        spec = generate_zacilingua_spec(llm, s, pb, topic=topic)
                    else:
                        spec = generate_justfilii_spec(llm, s, pb, topic=topic, style=style)
                    return self._json(200, {"spec": spec})

                if parsed.path == "/api/render-video":
                    ch = body.get("channel", "zacilingua")
                    spec = body.get("spec") or {}

                    formato = ch == "zacilingua" and maya.is_formato(spec.get("style"))
                    if formato:
                        spec = maya.normalize(spec, spec["style"])

                    def render(log, on_output):
                        if formato:
                            mp4 = maya.build_maya_video(spec, s, state.py_exe, log)
                        elif ch == "zacilingua":
                            mp4 = build_zacilingua_video(spec, s, state.py_exe, log)
                        else:
                            mp4 = build_justfilii_video(spec, state.py_exe, log)
                        on_output(mp4)
                        log("[Studio] Preparando título y hashtags...")
                        try:
                            return mp4, make_kit(s, mp4)
                        except Exception as exc:  # el video ya está listo: el kit se puede reintentar
                            log(f"No se pudo crear el kit de publicación: {exc}")
                            return mp4

                    title = spec.get("title") or spec.get("hook_title") or "Short"
                    job_id = state.start_job("render-maya" if formato else f"render-{'zacilingua' if ch == 'zacilingua' else 'justfilii'}", render, title)
                    return self._json(200, {"job_id": job_id})

                if parsed.path in ("/api/kit", "/api/reveal"):
                    p = self._video_arg(str(body.get("path") or ""))
                    if not p:
                        return self._json(404, {"error": "Video no encontrado"})
                    if parsed.path == "/api/kit":
                        return self._json(200, {"kit": make_kit(s, p)})
                    if sys.platform != "win32":
                        return self._json(400, {"error": "Abrir la carpeta solo está disponible en Windows"})
                    subprocess.Popen(f'explorer /select,"{p.resolve()}"')
                    return self._json(200, {"ok": True})

                if parsed.path == "/api/run-analyze":
                    llm = build_llm(s)
                    if llm is None:
                        return self._json(400, {"error": "Configura LLM_PROVIDER en .env"})
                    only_analyze = bool(body.get("only_analyze", True))

                    def task(log, _on_output):
                        if only_analyze:
                            log("Analizando virales pendientes con el LLM...")
                            pb = load_playbook(s.playbook_path)

                            def on_a(a):
                                update_playbook(pb, a)
                                save_playbook(s.playbook_path, pb)
                                log(f"Analizado {a.video_id}: {len(a.rules)} reglas")

                            with Database(s.db_path) as db:
                                res = analyze(s, db, llm, on_analysis=on_a)
                            log(f"Listo: {len(res)} análisis nuevos.")
                            return None
                        log("Ejecutando flujo completo (recolectar + analizar + reporte)...")
                        rep = run_auto(s, llm, generate=False)
                        log(f"Reporte actualizado: {rep}")
                        return None

                    job_id = state.start_job("analyze", task)
                    return self._json(200, {"job_id": job_id})

                self._json(404, {"error": "Ruta no encontrada"})
            except BusyError as exc:
                self._json(409, {"error": str(exc)})
            except Exception as exc:
                self._json(500, {"error": str(exc)})

    return Handler


def run_studio_server(settings: Settings, host: str = "127.0.0.1", port: int = 8765, open_browser: bool = True) -> None:
    """Inicia la página web local de Shorts Studio."""
    py_exe = Path(sys.executable)
    state = StudioState(settings, py_exe)
    srv = ThreadingHTTPServer((host, port), make_handler(state))
    url = f"http://{host}:{port}/"
    print(f"Shorts Studio local activo en {url} (Ctrl+C para detener)", flush=True)
    if open_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()
