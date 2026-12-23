"""Narración con la voz clonada de quien lleva el canal, usando VoiceStudio en este mismo equipo.

Genera la toma, comprueba con transcripción que diga el guion completo (si no, la repite) y quita
los suspiros de las pausas. Suelto: python -m viral_video_analyzer.studio.voz_propia guion.txt voz.wav
"""

from __future__ import annotations

import array
import difflib
import hashlib
import json
import math
import os
import re
import subprocess
import sys
import unicodedata
import wave
from pathlib import Path
from typing import Callable

import httpx

from .director import alinear
from .motor_voz import MOTOR, mensaje, pedir
from .procesos import seguir

VOZ_PROPIA = "propia"  # valor de `voice` en el guion
SR = 24000
H = SR // 100  # ventana de 10 ms
SEMILLAS = (7, 21, 33)
TEMPO = 1.05


def perfil() -> str:
    return (os.getenv("VVA_VOZ_PROPIA") or "").strip() or "FILI natural"


def comprobar(log: Callable[[str], None] = lambda _m: None) -> None:
    """Enciende el motor si hace falta y falla claro si no se puede: nunca se cambia la voz del canal sin avisar."""
    MOTOR.asegurar(log)


def huella(texto: str) -> str:
    """Identifica una toma: mismo texto y misma voz dan el mismo audio, así que no se graba dos veces."""
    return hashlib.sha1(f"{' '.join(texto.split())}|{perfil()}|{TEMPO}|v2".encode()).hexdigest()[:14]


def palabras(texto: str) -> list[str]:
    s = unicodedata.normalize("NFD", texto.lower())
    return re.findall(r"[a-z0-9]+", "".join(c for c in s if unicodedata.category(c) != "Mn"))


def diferencias(guion: str, oido: str) -> list[str]:
    """Palabras del guion que no se oyeron igual. Las cifras no cuentan: «tres» se transcribe como «3»."""
    a, b = palabras(guion), palabras(oido)
    mal: list[str] = []
    for op, i, j, k, m in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op != "equal" and not any(x.isdigit() for x in b[k:m]):
            mal += a[i:j] or [f"+{x}" for x in b[k:m]]
    return mal


def _niveles(x: array.array) -> list[float]:
    out = []
    for i in range(0, len(x) - H + 1, H):
        rms = math.sqrt(sum(v * v for v in x[i:i + H]) / H)
        out.append(20 * math.log10(max(1.0, rms) / 32768))
    return out


def limpiar_pausas(x: array.array, tiempos: list[tuple[float, float]] = (), pausa: float = 0.24,
                   mapa: list[tuple[int, int]] | None = None) -> array.array:
    """Silencia lo que suena entre frases (suspiros) y deja las pausas en `pausa` segundos como máximo.

    `tiempos` (inicio y fin de cada palabra) permite quitar también los suspiros más fuertes. En `mapa` se anota
    a dónde fue a dar cada tramo, para saber cuándo cae cada palabra en el audio limpio (ver `mover`).
    """
    mapa = [] if mapa is None else mapa
    niv = _niveles(x)
    if not niv:
        return x
    voz = sorted(niv)[int(len(niv) * 0.8)]
    hueco = [False] * len(niv)
    if tiempos:
        bordes = [(0.0, tiempos[0][0]), *((a[1], b[0]) for a, b in zip(tiempos, tiempos[1:])), (tiempos[-1][1], len(niv) / 100)]
        for a, b in bordes:
            for i in range(int((a + 0.08) * 100), min(len(niv), int((b - 0.06) * 100))):
                hueco[i] = True
    bajo = [n < voz - 15 or (h and n < voz - 8) for n, h in zip(niv, hueco)]
    tramos, ini = [], None
    for i, q in enumerate([*bajo, False]):
        if q and ini is None:
            ini = i
        elif not q and ini is not None:
            if i - ini >= 16 or ini == 0 or i == len(niv):
                tramos.append((ini, i))
            ini = None

    out, pos = array.array("h"), 0
    for a, b in tramos:
        final = b == len(niv)
        s, e = a * H, len(x) if final else b * H
        sale, entra = min(int(0.07 * SR), (e - s) // 2), min(int(0.04 * SR), (e - s) // 2)
        if a > 0:
            mapa.append((pos, len(out)))
            out.extend(x[pos:s])
            out.extend(int(x[s + i] * (1 - i / sale) ** 2) for i in range(sale))
            silencio = 0.1 if final else max(0.0, min((e - s) / SR, pausa) - 0.11)
            out.extend([0] * int(SR * silencio))
        if a == 0 and not final:  # margen al empezar: si no, se pierde el golpe de la primera consonante
            entra = min(int(0.09 * SR), e - s)
            out.extend([0] * int(0.06 * SR))
        if not final:
            mapa.append((e - entra, len(out)))
            out.extend(int(x[e - entra + i] * (i / entra) ** 2) for i in range(entra))
        pos = e
    mapa.append((pos, len(out)))
    out.extend(x[pos:])
    return out


def mover(t: float, mapa: list[tuple[int, int]]) -> float:
    """Segundo del audio limpio que corresponde al segundo `t` de la toma original."""
    s = int(t * SR)
    i = max((n for n, (desde, _) in enumerate(mapa) if desde <= s), default=0)
    tope = mapa[i + 1][1] if i + 1 < len(mapa) else s + mapa[i][1]
    return min(mapa[i][1] + max(0, s - mapa[i][0]), tope) / SR


def _pcm(audio: Path) -> array.array:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(audio), "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"],
                         check=True, capture_output=True).stdout
    return array.array("h", raw)


def _escuchar(audio: bytes) -> httpx.Response:
    return pedir("/v1/audio/transcriptions", files={"file": ("voz.wav", audio, "audio/wav")}, data={
        "model": "whisper-1", "language": "es", "response_format": "verbose_json", "timestamp_granularities[]": "word"})


def generar_voz(texto: str, salida: Path, log: Callable[[str], None] = print) -> Path:
    """Crea `salida` con la voz del canal, la toma sin limpiar (<salida>_raw.wav) y subtitulos.json con el tiempo de cada palabra."""
    comprobar(log)
    texto = " ".join(texto.split())
    crudo = salida.with_name(f"{salida.stem}_raw.wav")
    mejor: tuple[list[str], bytes, list[tuple[str, float, float]]] | None = None
    for n, semilla in enumerate(SEMILLAS, 1):
        seguir()
        log(f"Grabando la toma {n}")
        try:
            r = pedir("/v1/audio/speech", json={
                "model": "omnivoice", "input": texto, "voice": perfil(), "language": "es",
                "response_format": "wav", "num_step": 32, "seed": semilla})
            t = _escuchar(r.content) if r.status_code < 400 else r
        except httpx.HTTPError as exc:
            raise RuntimeError("El motor de voz dejó de responder a media grabación. Vuelve a intentar.") from exc
        if t.status_code >= 400:
            raise RuntimeError(f"VoiceStudio no pudo {'revisar' if t is not r else 'grabar'} la voz «{perfil()}»: {mensaje(t)}")
        oido = t.json()
        mal = diferencias(texto, oido.get("text") or "")
        log(f"Toma {n}: " + (f"revisar {', '.join(mal[:8])}" if mal else "dice el guion completo"))
        if mejor is None or len(mal) < len(mejor[0]):
            mejor = (mal, r.content, [(w["word"], float(w["start"]), float(w["end"])) for w in oido.get("words") or [] if w.get("start") is not None])
        if not mal:
            break
    mal, audio, oidas = mejor
    if mal:
        log(f"Aviso: escucha el video antes de publicar, estas palabras pueden sonar distinto: {', '.join(mal[:8])}")
    crudo.write_bytes(audio)
    # si no se entendió todo, los tiempos no son de fiar: solo se tocan las pausas claras
    mapa: list[tuple[int, int]] = []
    limpio = limpiar_pausas(_pcm(crudo), [] if mal else [(a, b) for _, a, b in oidas], mapa=mapa)
    tmp = salida.with_name(f"{salida.stem}_tmp.wav")
    with wave.open(str(tmp), "wb") as w:
        w.setparams((1, 2, SR, 0, "NONE", ""))
        w.writeframes(limpio.tobytes())
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(tmp), "-af",
                    f"highpass=f=70,atempo={TEMPO},loudnorm=I=-15:TP=-1.5:LRA=7", "-ar", "44100", "-ac", "1", str(salida)], check=True)
    tmp.unlink()
    # se sabe a dónde se movió cada pedazo: no hace falta escuchar otra vez el audio terminado
    caps = alinear(texto, [(w, mover(a, mapa) / TEMPO, mover(b, mapa) / TEMPO) for w, a, b in oidas])
    destino = salida.with_name("subtitulos.json")
    destino.unlink(missing_ok=True)  # si no hay tiempos, el constructor usa el transcriptor local
    if caps:
        destino.write_text(json.dumps(caps, ensure_ascii=False, indent=1), encoding="utf-8")
    return salida


if __name__ == "__main__":
    print(generar_voz(Path(sys.argv[1]).read_text(encoding="utf-8-sig"), Path(sys.argv[2])))
