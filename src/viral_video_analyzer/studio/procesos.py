"""Programas que lanza el Studio (Remotion, ffmpeg, Node): registro en vivo y cancelación."""

from __future__ import annotations

import os
import re
import subprocess
import sys
import threading
from pathlib import Path
from typing import Callable

from .paths import SHORTS_STUDIO_ROOT

SIN_VENTANA = getattr(subprocess, "CREATE_NO_WINDOW", 0)
# sin esto, un acento raro tumba el proceso en Windows (consola cp1252)
UTF8_ENV = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1"}
_COLOR = re.compile(r"\x1b\[[0-9;]*m")
_RUIDO = re.compile(r"^\s*Tab \d+,|warning X\d+:|^Bundling \d+%")  # avisos del navegador que dibuja: no dicen nada útil
ALTO = threading.Event()  # hay un solo proceso pesado a la vez: el servidor la baja al empezar otro
_vivos: set[subprocess.Popen] = set()


class Cancelado(RuntimeError):
    def __init__(self) -> None:
        super().__init__("Cancelado")


def seguir() -> None:
    """Corta el trabajo entre paso y paso si se pidió cancelar."""
    if ALTO.is_set():
        raise Cancelado


def cancelar() -> None:
    ALTO.set()
    for p in list(_vivos):
        if p.poll() is not None:
            continue
        if sys.platform == "win32":  # Remotion abre navegadores y ffmpeg: se cierra todo su árbol
            subprocess.run(["taskkill", "/PID", str(p.pid), "/T", "/F"], capture_output=True, creationflags=SIN_VENTANA)
        else:
            p.kill()


def correr(canal: str, log: Callable[[str], None], cmd: list[str], desc: str = "", cwd: Path | None = None) -> None:
    """Ejecuta un paso; `desc` lo anuncia en la barra de avance."""
    seguir()
    if desc:
        log(f"[{canal}] {desc}...")
    proc = subprocess.Popen(cmd, cwd=str(cwd or SHORTS_STUDIO_ROOT), env=UTF8_ENV, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            text=True, encoding="utf-8", errors="replace", creationflags=SIN_VENTANA)
    _vivos.add(proc)
    ultima = ""
    try:
        assert proc.stdout is not None
        for line in proc.stdout:
            if (s := _COLOR.sub("", line).rstrip()) and not _RUIDO.search(s):
                ultima = s
                log(s)
        code = proc.wait()
    finally:
        _vivos.discard(proc)
    seguir()
    if code != 0:
        raise RuntimeError(f"Falló «{desc or Path(cmd[0]).name}»: {ultima[:300]}")
