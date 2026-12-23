"""Abre el motor de VoiceStudio (lo ejecuta su propio Python) y recuerda entre sesiones el fragmento que usa cada voz.

Con muestras de más de 20 s el motor transcribe toda la grabación para elegir los mejores 15 s, y lo olvida al cerrarse:
repetirlo en cada arranque cuesta más de dos minutos. Aquí esa misma elección se guarda en un archivo del Studio.
La clave trae la versión del audio y el transcriptor, así que si cambias la muestra se vuelve a elegir.
Está en su propia carpeta para que el motor no confunda los demás módulos del Studio con los suyos.
"""

import json
import logging
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path.cwd() / "backend"))
from main import app  # noqa: E402,F401  (uvicorn sirve esta misma aplicación)


def recordar(memoria: Path, t) -> None:
    busca, guarda, clave = t._recall_passage, t._remember_passage, t._passage_choice_key

    def leer() -> dict:
        try:
            return json.loads(memoria.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def recuerda(ref_audio, index, text, trimmed=True):
        guarda(ref_audio, index, text, trimmed)
        if index >= 0 and text:  # un intento sin palabras no se guarda: pudo fallar el transcriptor
            datos = leer() | {json.dumps(clave(ref_audio)): [index, text, bool(trimmed)]}
            memoria.parent.mkdir(parents=True, exist_ok=True)
            memoria.write_text(json.dumps(datos, ensure_ascii=False, indent=1), encoding="utf-8")

    def recupera(ref_audio):
        hallado = busca(ref_audio)
        if hallado is None and (previo := leer().get(json.dumps(clave(ref_audio)))):
            guarda(ref_audio, *previo)
            hallado = tuple(previo)
        return hallado

    t._remember_passage, t._recall_passage = recuerda, recupera


try:
    from services import tts_backend

    recordar(Path(os.environ["STUDIO_FRAGMENTOS"]), tts_backend)
except Exception:  # otra versión de VoiceStudio: el motor funciona igual, solo tarda más en estar listo
    logging.getLogger("omnivoice.studio").warning("No se pudo recordar el fragmento de la voz", exc_info=True)
