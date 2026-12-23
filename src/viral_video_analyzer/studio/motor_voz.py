"""Motor de VoiceStudio sin ventana: arranca junto con el Studio y se apaga al cerrarlo.

Se lanza igual que lo hace la app (mismo puerto y mismas carpetas). Si la app ya está abierta se usa su
motor, y si se abre después se conecta a este. El motor se apaga solo cuando el Studio cierra su entrada.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Callable, Iterator

import httpx

from .procesos import ALTO, Cancelado

PUERTO = 3900
ESPERA = 240  # s: la primera vez, cargar PyTorch en frío puede pasar del minuto
REGISTRO = Path(tempfile.gettempdir()) / "shorts-studio-voz.log"
FRAGMENTOS = Path(__file__).resolve().parents[3] / "data" / "voz" / "fragmentos.json"


def url() -> str:
    return ((os.getenv("VVA_VOICESTUDIO_URL") or "").strip() or f"http://127.0.0.1:{PUERTO}").rstrip("/")


def raiz() -> Path:
    return Path((os.getenv("VVA_VOICESTUDIO_DIR") or "").strip() or r"C:\VoiceStudio")


def salud() -> str | None:
    """'listo', 'cargando' (el motor existe pero aún no atiende) o None si no hay nadie."""
    try:
        r = httpx.get(f"{url()}/health", timeout=4)
    except httpx.TimeoutException:
        return "cargando"
    except httpx.HTTPError:
        return None
    if r.status_code == 200:
        return "listo"
    return "cargando" if r.headers.get("x-omnivoice-backend") else None


def instalado() -> bool:
    """Solo se arranca el motor de este equipo: con una URL propia manda quien la configuró."""
    return url() == f"http://127.0.0.1:{PUERTO}" and _python().is_file() and (raiz() / "project" / "backend" / "main.py").is_file()


def pedir(ruta: str, espera: float = ESPERA, **kw) -> httpx.Response:
    """POST al motor. Si contesta que está ocupado (cargando un modelo o con otra voz en fila), espera su turno."""
    limite = time.time() + espera
    while True:
        r = httpx.post(f"{url()}{ruta}", timeout=300, **kw)
        if r.status_code not in (429, 503) or time.time() > limite:
            return r
        try:
            pausa = float(r.headers.get("retry-after") or 5)
        except ValueError:
            pausa = 5
        if ALTO.wait(max(1.0, min(pausa, 6.0))):  # suele desocuparse antes de lo que avisa
            raise Cancelado


def _python() -> Path:
    return raiz() / "project" / ".venv" / "Scripts" / "python.exe"


class MotorVoz:
    def __init__(self) -> None:
        self.proc: subprocess.Popen | None = None
        self.estado, self.detalle = "apagado", ""
        self._lock = threading.Lock()
        self._calentando = threading.Lock()
        self._dibujando = threading.Event()

    def vista(self) -> dict:
        return {"estado": self.estado, "detalle": self.detalle, "propio": self.proc is not None and self.proc.poll() is None}

    def _pon(self, estado: str, detalle: str = "") -> None:
        self.estado, self.detalle = estado, detalle

    def _lanzar(self) -> None:
        base = raiz()
        (base / "tmp").mkdir(exist_ok=True)
        env = {k: v for k, v in os.environ.items() if k not in ("PYTHONHOME", "PYTHONPATH", "VIRTUAL_ENV")}
        env |= {"OMNIVOICE_DATA_DIR": str(base / "data"), "OMNIVOICE_CACHE_DIR": str(base / "models"), "OMNIVOICE_PORT": str(PUERTO),
                "TEMP": str(base / "tmp"), "TMP": str(base / "tmp"), "PYTHONUNBUFFERED": "1", "PYTHONUTF8": "1",
                "ORT_DISABLE_TELEMETRY": "1", "STUDIO_FRAGMENTOS": str(FRAGMENTOS),
                # con esta marca el motor vigila su entrada estándar y termina cuando el Studio se cierra
                "OMNIVOICE_DESKTOP_CONTAINED": "1"}
        with REGISTRO.open("wb") as reg:
            self.proc = subprocess.Popen(
                [str(_python()), "-B", "-m", "uvicorn", "arranque:app", "--app-dir", str(Path(__file__).with_name("voz_motor")), "--host", "127.0.0.1", "--port", str(PUERTO)],
                cwd=str(base / "project"), env=env, stdin=subprocess.PIPE, stdout=reg, stderr=subprocess.STDOUT,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))

    def asegurar(self, log: Callable[[str], None] = lambda _m: None) -> None:
        """Espera a que el motor atienda y lo arranca si hace falta. Falla con un mensaje claro."""
        if salud() == "listo":
            if self.estado in ("apagado", "arrancando", "error", "reposo"):
                self._pon("listo")
            return
        with self._lock:  # dos peticiones a la vez no deben abrir dos motores
            limite = time.time() + ESPERA
            while time.time() < limite:
                s = salud()
                if s == "listo":
                    return self._pon("listo")
                vivo = self.proc is not None and self.proc.poll() is None
                if s is None and not vivo:
                    if self.proc is not None and self.estado == "arrancando":
                        return self._falla(self._motivo())
                    if not instalado():
                        return self._falla("VoiceStudio no responde y no está instalado en este equipo. Elige otra voz en el guion.")
                    log("Encendiendo el motor de voz (la app de VoiceStudio no hace falta)")
                    self._lanzar()
                self._pon("arrancando")
                time.sleep(0.8)
            self._falla("El motor de voz tardó demasiado en encender. Cierra y abre el Studio, o elige otra voz en el guion.")

    def _falla(self, texto: str) -> None:
        self._pon("error", texto)
        raise RuntimeError(texto)

    def _motivo(self) -> str:
        try:
            cola = REGISTRO.read_text(encoding="utf-8", errors="replace").strip().splitlines()
        except OSError:
            cola = []
        if any("already using" in x for x in cola):
            return "VoiceStudio ya está abierto en otro puerto. Ciérralo y vuelve a intentar."
        if any("10048" in x or "address already in use" in x.lower() for x in cola):
            return f"Otro programa está usando el puerto {PUERTO}, el de la voz."
        return f"El motor de voz se cerró al encender: {cola[-1][:200] if cola else 'sin detalle'}"

    def calentar(self, perfil: str) -> None:
        """Carga los modelos con una frase corta para que la primera voz de verdad no tarde más de un minuto."""
        if self._dibujando.is_set() or not self._calentando.acquire(blocking=False):
            return
        try:
            self.asegurar()
            self._pon("calentando")
            r = pedir("/v1/audio/speech", json={"model": "omnivoice", "input": "Hola, ya estoy listo.", "voice": perfil,
                                                "language": "es", "response_format": "wav", "num_step": 8, "seed": 7})
            if r.status_code >= 400:
                return self._pon("error", f"VoiceStudio no pudo usar la voz «{perfil}»: {mensaje(r)}")
            pedir("/v1/audio/transcriptions", files={"file": ("v.wav", r.content, "audio/wav")},
                  data={"model": "whisper-1", "language": "es", "response_format": "json"})
            self._pon("listo")
        except (RuntimeError, httpx.HTTPError) as exc:
            if self.estado != "error":
                self._pon("error", str(exc) or "El motor de voz dejó de responder.")
        finally:
            if self._dibujando.is_set():
                self._soltar()
            self._calentando.release()

    @contextmanager
    def en_reposo(self) -> Iterator[None]:
        """Mientras se dibuja, la tarjeta de video es toda del 3D: con la voz cargada va casi tres veces más lento."""
        self._dibujando.set()
        try:
            if self.estado == "listo" or (self.estado == "apagado" and salud() == "listo"):
                self._soltar()
            yield
        finally:
            self._dibujando.clear()

    def _soltar(self) -> None:
        try:
            r = httpx.post(f"{url()}/system/flush-memory", params={"unload_model": "true"}, timeout=60)
        except httpx.HTTPError:
            return
        if r.status_code == 200 and self.estado in ("listo", "calentando"):
            self._pon("reposo")

    def apagar(self) -> None:
        """Apaga solo el motor que abrió el Studio; si la app ya estaba abierta, no se toca."""
        p, self.proc = self.proc, None
        if p is None or p.poll() is not None:
            return
        try:
            p.stdin.close()
            p.wait(6)
        except (OSError, subprocess.TimeoutExpired):
            p.kill()
        self._pon("apagado")


def mensaje(r: httpx.Response) -> str:
    try:
        d = r.json()
        d = d.get("detail") or d.get("error") or d
        return str(d.get("message") if isinstance(d, dict) and d.get("message") else d)[:240]
    except (json.JSONDecodeError, AttributeError):
        return r.text[:240]


MOTOR = MotorVoz()


if __name__ == "__main__":  # prueba suelta: enciende, calienta y apaga
    t = time.time()
    MOTOR.calentar(sys.argv[1] if len(sys.argv) > 1 else "FILI natural")
    print(MOTOR.vista(), f"{time.time() - t:.0f} s", flush=True)
    MOTOR.apagar()
    print(MOTOR.vista())
