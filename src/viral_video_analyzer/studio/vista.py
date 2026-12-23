"""Vista previa en vivo: lleva el motor 3D al navegador y le pone sonido a un guion que aún no tiene voz."""

from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import threading
import wave
from pathlib import Path

from .justfilii_builder import sonorizar, sync_mundos, version_motor
from .paths import SHORTS_STUDIO_ROOT
from .procesos import SIN_VENTANA

_candado = threading.Lock()


def _correr(cmd: list[str]) -> None:
    r = subprocess.run(cmd, cwd=str(SHORTS_STUDIO_ROOT), capture_output=True, text=True, encoding="utf-8", errors="replace",
                       timeout=90, creationflags=SIN_VENTANA)
    if r.returncode:
        raise RuntimeError((r.stderr or r.stdout).strip()[-400:])


def motor(cache: Path) -> Path:
    """JavaScript con el motor completo. Se vuelve a empaquetar solo si cambió su código."""
    out = cache / f"motor-{version_motor()}.js"
    with _candado:
        if not out.is_file():
            cache.mkdir(parents=True, exist_ok=True)
            sync_mundos()
            tmp = out.with_suffix(".tmp.js")
            _correr(["node", "node_modules/esbuild/bin/esbuild", "src/mundos/vista.tsx", "--bundle", "--minify", "--format=iife", "--jsx=automatic",
                     "--loader:.ttf=dataurl", '--define:process.env.NODE_ENV="production"', "--log-level=warning", f"--outfile={tmp}"])
            for viejo in cache.glob("motor-*.js"):
                if viejo != tmp:
                    viejo.unlink(missing_ok=True)
            tmp.replace(out)
    return out


def clave(a: dict) -> str:
    """Identifica el sonido de un corto: si solo cambian cámaras o caras, no se vuelve a mezclar."""
    datos = [a["total"], a["animo"], a["sonidos"], a["musica"], a["cortes"], str(a["voz"]), a["spec"].get("slug")]
    return hashlib.sha1(json.dumps(datos, sort_keys=True).encode()).hexdigest()[:16]


def sonido(cache: Path, a: dict) -> Path:
    """Lo que se oye en la vista previa: la mezcla final si ya hay voz, o solo música y efectos."""
    out = cache / f"sonido-{clave(a)}.m4a"
    with _candado:
        if not out.is_file():
            tmp = cache / f"tmp-{out.stem}"
            tmp.mkdir(parents=True, exist_ok=True)
            try:
                if a["voz"]:
                    shutil.copy2(a["voz"], tmp / "voz.wav")
                else:  # la mezcla es la misma, con la voz en silencio
                    with wave.open(str(tmp / "voz.wav"), "wb") as w:
                        w.setparams((1, 2, 44100, 0, "NONE", ""))
                        w.writeframes(bytes(2 * 44100 * a["total"] // 30))
                mezcla = sonorizar("Studio", lambda _m: None, tmp, a)
                _correr(["ffmpeg", "-v", "error", "-y", "-i", str(mezcla), "-af", "volume=0dB" if a["voz"] else "volume=-7dB", "-c:a", "aac",
                         "-b:a", "192k", "-movflags", "+faststart", str(out)])
            finally:
                shutil.rmtree(tmp, ignore_errors=True)
            for viejo in sorted(cache.glob("sonido-*.m4a"), key=lambda p: p.stat().st_mtime, reverse=True)[24:]:
                viejo.unlink(missing_ok=True)
    return out
