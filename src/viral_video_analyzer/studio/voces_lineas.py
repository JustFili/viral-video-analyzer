"""Genera varias líneas de voz con Gemini Live a la vez y se queda con la mejor toma de cada una.

Uso: python voces_lineas.py lineas.json
lineas.json: {"out": carpeta, "env": ruta .env, "whisper": exe, "modelo": bin,
              "lineas": [{id, voz, estilo, texto, alterno, maya, oido}]}
Es un programa aparte (no importa el paquete) para que el Studio pueda mostrar su avance línea por línea.
"""

import asyncio
import difflib
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
import wave
from pathlib import Path

MODEL = "gemini-2.5-flash-native-audio-preview-12-2025"


def load_key(env: str) -> str:
    if os.environ.get("GEMINI_API_KEY"):
        return os.environ["GEMINI_API_KEY"]
    for line in Path(env).read_text(encoding="utf-8").splitlines():
        if line.startswith("GEMINI_API_KEY="):
            return line.split("=", 1)[1].strip().strip("\"'")
    raise RuntimeError("Falta GEMINI_API_KEY en .env")


DIGITOS = {"1": "uno", "2": "dos", "3": "tres", "4": "cuatro", "5": "cinco"}


def norm(s: str) -> str:
    s = re.sub(r"\b[1-5]\b", lambda m: DIGITOS[m[0]], s.lower())  # Whisper escribe los números con cifra
    s = unicodedata.normalize("NFD", s)
    return re.sub(r"[^a-z0-9]", "", "".join(c for c in s if unicodedata.category(c) != "Mn"))


def seconds(wav: Path) -> float:
    with wave.open(str(wav), "rb") as w:
        return w.getnframes() / w.getframerate()


# Gemini Live contesta idéntico a la misma petición: cada intento cambia la forma de pedirla
PEDIR = ["Line: {}", "Say this line: {}", "Read aloud, clearly: {}", "Voice-over line: «{}»"]


async def take(client, types, line: dict, out: Path, n: int, attempt: int) -> float:
    text = line.get("alterno") or line["texto"] if n % 2 else line["texto"]
    cfg = types.LiveConnectConfig(
        response_modalities=["AUDIO"],
        speech_config=types.SpeechConfig(voice_config=types.VoiceConfig(
            prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=line["voz"]))),
        system_instruction="You are a voice actor. Read the user's line aloud EXACTLY as written, word for word, "
                           "nothing before or after. Delivery: " + line["estilo"],
    )
    pcm = b""
    async with client.aio.live.connect(model=MODEL, config=cfg) as session:
        await session.send_client_content(
            turns=types.Content(role="user", parts=[types.Part(text=PEDIR[(n + attempt) % len(PEDIR)].format(text))]), turn_complete=True)
        async for resp in session.receive():
            sc = resp.server_content
            if sc and sc.model_turn:
                pcm += b"".join(p.inline_data.data for p in sc.model_turn.parts if p.inline_data and p.inline_data.data)
            if sc and sc.turn_complete:
                break
    if len(pcm) < 4800:  # a veces contesta sin audio
        return 0.0
    raw = out.with_suffix(".raw.wav")
    with wave.open(str(raw), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(24000)
        w.writeframes(pcm)
    trim = "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB"
    tempo = "" if line["maya"] or len(line["texto"].split()) < 5 else "atempo=1.12,"  # lo corto ya se entiende justo
    await asyncio.to_thread(subprocess.run, [
        "ffmpeg", "-y", "-v", "error", "-i", str(raw), "-af",
        f"{trim},areverse,{trim},areverse,{tempo}loudnorm=I=-16:TP=-1.5:LRA=7,apad=pad_dur=0.05", "-ar", "44100", "-ac", "1", str(out),
    ], check=True)
    return seconds(out)


def heard(cfg: dict, wav: Path) -> str:
    """Lo que Whisper entiende de la toma; sirve para comparar tomas, no para certificar la pronunciación.

    Se rodea de silencio porque Whisper no transcribe audios de menos de un segundo.
    """
    w16, pre = wav.with_suffix(".16k.wav"), wav.with_suffix(".w")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(wav), "-af", "adelay=500,apad=pad_dur=1", "-ar", "16000",
                    "-ac", "1", str(w16)], check=True)
    subprocess.run([cfg["whisper"], "-m", cfg["modelo"], "-l", "es", "-f", str(w16), "-oj", "-of", str(pre), "-nt"],
                   capture_output=True, check=True)
    data = json.loads(Path(f"{pre}.json").read_text(encoding="utf-8", errors="replace"))
    return " ".join(x.get("text", "").strip() for x in data.get("transcription", []))


async def main() -> None:
    from google import genai
    from google.genai import types

    cfg = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    out = Path(cfg["out"])
    out.mkdir(parents=True, exist_ok=True)
    client = genai.Client(api_key=load_key(cfg["env"]), http_options={"api_version": "v1beta"})
    sem = asyncio.Semaphore(2)  # con más conexiones a la vez Gemini Live rechaza la mayoría
    cpu, pausa = asyncio.Semaphore(1), {"hasta": 0.0}
    can_hear = Path(cfg["whisper"]).exists() and Path(cfg["modelo"]).exists()

    async def one(line: dict, n: int) -> tuple[float, float, Path] | None:
        path, top = out / f"{line['id']}_{n}.wav", 0.9 + 0.13 * len(line["texto"])
        for vuelta in range(8):
            await asyncio.sleep(max(0, pausa["hasta"] - time.monotonic()))
            try:
                async with sem:
                    dur = await asyncio.wait_for(take(client, types, line, path, n, vuelta), 40)
            except Exception as exc:
                quota = "quota" in str(exc).lower()
                print(f"  {line['id']}: {'cuota por minuto de Gemini, espero 20 s' if quota else f'reintento ({type(exc).__name__})'}", flush=True)
                pausa["hasta"] = time.monotonic() + (20 if quota else 3)
                continue
            if 0.25 <= dur <= top + 1.2:
                break
            print(f"  {line['id']}: toma vacía o cortada ({dur:.2f}s)", flush=True)
        else:
            return None
        score = 0.0
        if can_hear:
            async with cpu:
                got = await asyncio.to_thread(heard, cfg, path)
            score = difflib.SequenceMatcher(None, norm(line["oido"]), norm(got)).ratio()
            print(f"  {line['id']} toma {n + 1}: {dur:.2f}s parecido={score:.2f} {got!r}", flush=True)
        return score, dur, path

    async def best(line: dict) -> None:
        done, mark = out / f"{line['id']}.wav", out / f"{line['id']}.txt"
        same = f"{line['voz']}|{line['texto']}|{line['estilo']}"
        if done.exists() and mark.exists() and mark.read_text(encoding="utf-8") == same:
            return  # ya grabada, con este mismo texto, en un intento anterior
        takes = [t for t in await asyncio.gather(*(one(line, n) for n in range(2 if line["maya"] else 1))) if t]
        if not line["maya"] and takes and can_hear and takes[0][0] < 0.88:  # el narrador dijo otra cosa
            takes += [t for t in [await one(line, 1)] if t]
        if not takes:
            raise RuntimeError(f"No se pudo generar la voz de «{line['texto']}». Gemini puede estar saturado: intenta de nuevo.")
        # entre tomas igual de claras gana la más larga: las muy cortas suelen venir cortadas
        max(takes, key=lambda t: (round(t[0], 1), t[1]))[2].replace(done)
        mark.write_text(same, encoding="utf-8")
        print(f"Voz lista: {line['texto']}", flush=True)

    await asyncio.gather(*(best(x) for x in cfg["lineas"]))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    try:
        asyncio.run(main())
    except RuntimeError as exc:
        sys.exit(str(exc))
