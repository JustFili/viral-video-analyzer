"""Guiones y videos de JustFilii: voz → plan por cuadro (director.py) → música y mezcla → render 3D → subtítulos."""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import threading
from pathlib import Path
from typing import Callable

from ..analyzers.llm import LLMClient, render_prompt
from ..config import Settings
from ..generators.next_video import format_rules
from ..memory.playbook import top_rules
from .director import FPS, alinear, estimar, grupos, plan, subs_vista
from .paths import SHORTS_STUDIO_ROOT
from .styles import (
    ACCIONES, ANIMOS, CAMARAS, CARICATURA, COMPAS, EFECTOS, ESCENAS, EXPRESIONES, OBJETOS, STYLE_BY_ID, TRANSICIONES,
    es_carrera, normalize_spec,
)
from .motor_voz import MOTOR
from .procesos import SIN_VENTANA, correr
from .voz_propia import VOZ_PROPIA, comprobar, generar_voz, huella
from .zacilingua_builder import slugify

VOCES_GEMINI = ("Puck", "Fenrir", "Charon", "Orus")
MUNDOS_SRC = Path(__file__).with_name("remotion") / "mundos"
SONIDO = Path(__file__).with_name("audio") / "sonido.mjs"
FUENTES = Path(__file__).with_name("assets") / "fuentes"
VOCES = SHORTS_STUDIO_ROOT / "public" / "proyectos" / "_voces"
SITIO = SHORTS_STUDIO_ROOT / ".mundos"
REMOTION = SHORTS_STUDIO_ROOT / "node_modules" / ".bin" / "remotion.cmd"
_empacando = threading.Lock()


STYLE_NOTES = {
    "craft": "El protagonista vive la historia: camina, pica, huye o celebra según lo que se narra.",
    "blocks": "El protagonista actúa la historia con humor físico y reacciones exageradas.",
    "craft_parkour": "El protagonista corre y salta plataformas TODO el video: `action` y `camera` se ignoran y `scene` "
                     "cambia los materiales de la pista. El guion debe ser una historia o confesión que enganche por sí sola.",
    "blocks_obby": "El protagonista corre un obby sobre lava TODO el video: `action` y `camera` se ignoran y `scene` "
                   "cambia los colores de la pista. El guion debe ser un top, reto o historia que enganche por sí sola.",
    CARICATURA: "El protagonista es un dibujo a tinta muy expresivo que le cuenta a la cámara un dato o una curiosidad: explica, exagera y "
                "reacciona. Enseña con `mostrar` los objetos de los que habla (salen grandes) y sirve `laboratorio` para explicar algo.",
}


def generate_justfilii_spec(llm: LLMClient, settings: Settings, playbook: dict,
                            topic: str | None = None, n_rules: int = 12, style: str = CARICATURA) -> dict:
    """Usa el LLM y las reglas top del playbook para crear un storyboard 3D de JustFilii."""
    rules = top_rules(playbook, n_rules)
    st = STYLE_BY_ID[style]
    scenes = list(ESCENAS[st["family"]])
    prompt = render_prompt(
        settings.prompts_dir / "justfilii_short.md", rules=format_rules(rules), moods=" | ".join(ANIMOS),
        topic=topic or "(libre: elige un tema viral de entretenimiento general, curiosidad o gaming)",
        style_name=st["name"], style_ref=st["ref"], style_desc=st["desc"], style_notes=STYLE_NOTES[style],
        scenes=" | ".join(scenes), scene_example=scenes[0], scene_example_2=scenes[1], actions=" | ".join(ACCIONES),
        exprs=" | ".join(EXPRESIONES), cameras=" | ".join(CAMARAS), buddies=" | ".join(COMPAS),
        props=" | ".join(OBJETOS), transitions=" | ".join(TRANSICIONES), effects=" | ".join(EFECTOS),
    )
    spec = normalize_spec(llm.complete_json(prompt), style)
    spec["voice"] = VOZ_PROPIA
    spec["slug"] = slugify(spec.get("slug") or spec.get("title") or "short-justfilii", fallback="short-justfilii")
    return spec


def _ass_time(ms: float) -> str:
    cs = max(0, round(ms / 10))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


# entrada del subtítulo del canal: 50 → 88 → 106 → 115 → 102 → 100 % en seis cuadros
_REBOTE = "{\\fscx50\\fscy50" + "".join(
    f"\\t({i * 33},{(i + 1) * 33},\\fscx{v}\\fscy{v})" for i, v in enumerate((88, 106, 115, 102, 100))) + "}"
_CENTRO = "{\\an5\\pos(540,1296)}"
AMARILLO = "&H2ED1FF&"


def word_captions_ass(captions: list[dict], golpes: list[int] = ()) -> str:
    """Subtítulos con la letra y el rebote del canal, y la palabra dicha en amarillo."""
    lines = []
    for g in grupos(captions, golpes):
        largo = len(" ".join(w["t"] for w in g["w"]))
        for i, w in enumerate(g["w"]):
            end = g["w"][i + 1]["a"] if i + 1 < len(g["w"]) else g["b"]
            if end <= w["a"]:
                continue
            fuerte = w["x"] and len(g["w"]) == 1  # palabra golpe: condensada, en mayúsculas e inclinada
            txt = " ".join(f"{{\\1c{AMARILLO}}}{x['t']}{{\\1c&HFFFFFF&}}" if x is w else x["t"] for x in g["w"])
            tam = f"{{\\fs{round(143 * min(1, 14.3 / largo))}}}" if largo > 14.3 and not fuerte else ""
            lines.append(f"Dialogue: 0,{_ass_time(w['a'])},{_ass_time(end)},{'G' if fuerte else 'S'},,0,0,0,,{_CENTRO}{tam}{_REBOTE if i == 0 else ''}"
                         + (f"{{\\frz{4 if g['a'] % 2 else -4}\\fs{round(min(214, 214 * 11 / max(1, largo)))}}}{txt.replace(w['t'], w['t'].upper())}" if fuerte else txt))
    return (
        "[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\n"
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
        "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, "
        "MarginR, MarginV, Encoding\n"
        "Style: S,JF Fuerte,143,&H00FFFFFF,&H00FFFFFF,&H001C1217,&H64000000,0,0,0,0,100,100,0,0,1,10,3,5,40,40,40,1\n"
        "Style: G,JF Grande,214,&H00FFFFFF,&H00FFFFFF,&H001C1217,&H64000000,0,0,0,0,100,100,1,0,1,14,5,5,40,40,40,1\n\n"
        "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
        + "\n".join(lines) + "\n"
    )


def free_slug(out_dir: Path, slug: str) -> str:
    """Numera el nombre para no pisar un video ya hecho."""
    base, n = slug, 2
    while (out_dir / f"{slug}.mp4").exists():
        slug, n = f"{base}-{n}", n + 1
    return slug


def sync_mundos() -> None:
    """Copia el motor 3D versionado en este repo a ShortsStudio/src/mundos."""
    dst = SHORTS_STUDIO_ROOT / "src" / "mundos"
    dst.mkdir(parents=True, exist_ok=True)
    for f in [*MUNDOS_SRC.glob("*.ts*"), *FUENTES.glob("*.ttf")]:
        shutil.copy2(f, dst / f.name)


def version_motor() -> str:
    """Huella del motor 3D: solo cambia si cambian su código, sus letras o sus paquetes."""
    h = hashlib.sha1()
    for f in sorted([*MUNDOS_SRC.glob("*.ts*"), *FUENTES.glob("*.ttf"), SHORTS_STUDIO_ROOT / "package.json"]):
        h.update(f.name.encode() + f.read_bytes())
    return h.hexdigest()[:12]


def sitio(canal: str = "Studio", log: Callable[[str], None] = print) -> Path:
    """El motor 3D ya empaquetado para dibujar: se rehace solo si cambió, y cada video se ahorra esos segundos."""
    listo = SITIO / version_motor()
    with _empacando:
        if not (listo / "completo").is_file():
            shutil.rmtree(SITIO, ignore_errors=True)
            (SITIO / "vacio").mkdir(parents=True, exist_ok=True)
            sync_mundos()
            log("Preparando el motor 3D: solo pasa cuando cambia")
            correr(canal, log, [str(REMOTION), "bundle", "src/mundos/index.tsx", f"--out-dir={listo}", f"--public-dir={SITIO / 'vacio'}"])
            (listo / "public").mkdir(exist_ok=True)
            (listo / "completo").touch()
    return listo


def _lufs(wav: Path) -> float:
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(wav), "-af", "ebur128", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=SIN_VENTANA)
    m = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    return float(m[-1]) if m else -14.0


def sonorizar(canal: str, log: Callable[[str], None], proj: Path, a: dict) -> Path:
    """Compone música y efectos de un corto armado y los mezcla con voz.wav a -14 LUFS. La música baja sola cuando hay voz."""
    cfg, total = proj / "audio_cfg.json", a["total"]
    cfg.write_text(json.dumps({"total": total, "animo": a["animo"], "semilla": a["spec"].get("slug") or "short", "cortes": a["cortes"],
                               "sonidos": a["sonidos"], "musica": a["musica"], "voz": str(proj / "voz.wav"), "out": str(proj)}, ensure_ascii=False, indent=1), encoding="utf-8")
    correr(canal, log, ["node", str(SONIDO), str(cfg)], "Componiendo música y efectos")
    crudo, mezcla = proj / "mezcla_cruda.wav", proj / "mezcla.wav"
    correr(canal, log, [
        "ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(proj / "voz.wav"), "-i", str(proj / "musica.wav"), "-i", str(proj / "efectos.wav"),
        "-filter_complex",
        "[0:a]aresample=44100,pan=stereo|c0=c0|c1=c0,equalizer=f=280:t=q:w=1:g=-1.5,equalizer=f=3600:t=q:w=1.1:g=2,"
        "acompressor=threshold=0.14:ratio=2.5:attack=8:release=110:makeup=1.25,asplit=2[v][s1];"
        f"[1:a]volume={a['volumen']}[m];[m][s1]sidechaincompress=threshold=0.035:ratio=5:attack=18:release=340[md];"
        f"[2:a]volume=0.95[e];[v][md][e]amix=inputs=3:duration=longest:normalize=0,apad,atrim=0:{total / FPS}[a]",
        "-map", "[a]", "-ar", "44100", "-c:a", "pcm_f32le", str(crudo)])
    correr(canal, log, ["ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(crudo), "-af",
                        f"volume={-14 - _lufs(crudo):.2f}dB,alimiter=limit=0.7:level=disabled:attack=4:release=60", "-c:a", "pcm_s16le", str(mezcla)])
    crudo.unlink()
    return mezcla


def dibujar(canal: str, log: Callable[[str], None], composicion: str, props: Path, mudo: Path, logo: Path | None = None) -> None:
    """Render 3D con Remotion."""
    with MOTOR.en_reposo():
        origen = sitio(canal, log)
        if logo:
            shutil.copy2(logo, origen / "public" / "logo.png")
        correr(canal, log, [
            str(REMOTION), "render", str(origen), composicion, str(mudo), "--gl=angle", "--muted", "--concurrency=4",
            "--codec", "h264", "--crf", "16", "--jpeg-quality=93", f"--props={props}",
        ], "Dibujando tu short en 3D")


def _limpiar_spec(spec: dict) -> dict:
    spec = normalize_spec(spec, spec.get("style") if spec.get("style") in STYLE_BY_ID else CARICATURA)
    spec["voice"] = spec.get("voice") if spec.get("voice") in VOCES_GEMINI else VOZ_PROPIA
    return spec


def _caja(spec: dict) -> Path:
    """Carpeta de la voz de este guion: con el mismo texto y la misma voz, siempre es la misma."""
    texto = " ".join(spec["script_text"].split())
    return VOCES / (huella(texto) if spec["voice"] == VOZ_PROPIA else huella(f"{texto}|{spec['voice']}"))


def _tiene(caja: Path) -> bool:
    return (caja / "voz.wav").is_file() and (caja / "subtitulos.json").is_file()


def grabar(spec: dict, py_exe: Path, log: Callable[[str], None] = print) -> Path:
    """Graba la voz del guion y marca cuándo se dice cada palabra. Si ya estaba grabada, la reutiliza."""
    spec = _limpiar_spec(spec)
    if not SHORTS_STUDIO_ROOT.exists():
        raise RuntimeError(f"No existe {SHORTS_STUDIO_ROOT}. Define VVA_SHORTS_STUDIO_DIR en .env.")
    texto, voice, caja = " ".join(spec["script_text"].split()), spec["voice"], _caja(spec)
    log("[JustFilii] Grabando la voz...")
    if _tiene(caja):
        log("Esta voz ya estaba grabada: se reutiliza")
        os.utime(caja)
    else:
        if voice == VOZ_PROPIA:
            comprobar(log)  # antes de crear nada
        caja.mkdir(parents=True, exist_ok=True)
        (caja / "guion.txt").write_text(texto, encoding="utf-8")
        if voice == VOZ_PROPIA:
            generar_voz(texto, caja / "voz.wav", log)
        else:
            correr("JustFilii", log, [str(py_exe), "scripts/voz-gemini-live.py", f"_voces/{caja.name}", "guion.txt", voice, "1.15"])
    log("[JustFilii] Sincronizando cada palabra...")
    if not _tiene(caja):
        correr("JustFilii", log, ["node", "scripts/subtitular.mjs", f"_voces/{caja.name}", "voz.wav"])
        subs = caja / "subtitulos.json"
        oido: list[tuple[str, float, float]] = []
        for c in json.loads(subs.read_text(encoding="utf-8")):  # Whisper local entrega pedazos: se juntan en palabras
            if oido and not c["text"].startswith(" "):
                oido[-1] = (oido[-1][0] + c["text"], oido[-1][1], c["endMs"] / 1000)
            else:
                oido.append((c["text"].strip(), c["startMs"] / 1000, c["endMs"] / 1000))
        subs.write_text(json.dumps(alinear(texto, oido), ensure_ascii=False, indent=1), encoding="utf-8")
    podar_voces()
    return caja


def podar_voces() -> None:
    """Guarda las 40 voces más recientes; las de los videos terminados siguen en la carpeta de cada proyecto."""
    for viejo in sorted((p for p in VOCES.iterdir() if p.is_dir()), key=lambda p: p.stat().st_mtime, reverse=True)[40:]:
        shutil.rmtree(viejo, ignore_errors=True)


def armar(spec: dict) -> dict:
    """El corto completo, cuadro por cuadro. Con la voz ya grabada usa sus tiempos; si no, los estima."""
    spec = _limpiar_spec(spec)
    caja = _caja(spec)
    if _tiene(caja):
        caps, nivel, voz = json.loads((caja / "subtitulos.json").read_text(encoding="utf-8")), caja / "voz.wav", caja / "voz.wav"
    else:
        (caps, nivel), voz = estimar(spec["script_text"]), None
    p = plan(spec, caps, nivel, es_carrera(spec["style"]))
    props = {"style": spec["style"], "hero": spec["hero"], "fps": 60, "totalFrames": p["total"], "shots": p["shots"],
             "boca": p["boca"], "letra": p["letra"], "golpes": p["golpes"]}
    return {"spec": spec, "props": props, "subs": subs_vista(p["grupos"]), "total": p["total"], "voz": voz, "animo": spec["animo"],
            "sonidos": p["sonidos"], "musica": p["musica"], "cortes": [s["a"] for s in p["shots"][1:]], "volumen": 0.42, "vivo": True,
            "palabras": [c["startMs"] * FPS / 1000 for c in caps],
            "ass": word_captions_ass(caps, p["golpes"])}


def preparar(spec: dict, py_exe: Path, log: Callable[[str], None] = print) -> Path:
    """Voz, tiempos, música y mezcla. Devuelve la carpeta del proyecto, lista para dibujarse."""
    caja = grabar(spec, py_exe, log)
    a = armar(spec)
    spec, out_dir = a["spec"], SHORTS_STUDIO_ROOT / "out" / "qp"
    out_dir.mkdir(parents=True, exist_ok=True)
    spec["slug"] = free_slug(out_dir, slugify(spec.get("slug") or spec.get("title") or "short-justfilii", fallback="short-justfilii"))
    proj = SHORTS_STUDIO_ROOT / "public" / "proyectos" / f"qp_{spec['slug']}"
    proj.mkdir(parents=True, exist_ok=True)
    for n in ("voz.wav", "voz_raw.wav", "subtitulos.json", "guion.txt"):
        if (caja / n).is_file():
            shutil.copy2(caja / n, proj / n)
    (proj / "spec.json").write_text(json.dumps(spec, ensure_ascii=False, indent=2), encoding="utf-8")
    (proj / "studio_props.json").write_text(json.dumps(a["props"], ensure_ascii=False, indent=1), encoding="utf-8")
    (proj / "subs.ass").write_text(a["ass"], encoding="utf-8")
    sonorizar("JustFilii", log, proj, a)
    return proj


def renderizar(proj: Path, log: Callable[[str], None] = print) -> Path:
    """Dibuja un proyecto preparado y entrega el MP4 limpio y el MP4 con subtítulos."""
    spec = json.loads((proj / "spec.json").read_text(encoding="utf-8"))
    slug = spec["slug"]
    out_dir = SHORTS_STUDIO_ROOT / "out" / "qp"
    mudo, limpio, final = proj / "mudo.mp4", out_dir / f"{slug}.mp4", out_dir / f"{slug} (con subtitulos).mp4"
    dibujar("JustFilii", log, "Mundos", proj / "studio_props.json", mudo)
    ass = str(proj / "subs.ass").replace("\\", "/").replace(":", "\\:")
    fuentes = str(FUENTES).replace("\\", "/").replace(":", "\\:")
    correr("JustFilii", log, [
        "ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(mudo), "-i", str(proj / "mezcla.wav"),
        "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-shortest", "-movflags", "+faststart", str(limpio),
    ], "Pegando voz y subtítulos")
    correr("JustFilii", log, [
        "ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(limpio), "-vf", f"ass='{ass}':fontsdir='{fuentes}'",
        "-c:v", "libx264", "-crf", "17", "-preset", "fast", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", str(final)])
    mudo.unlink(missing_ok=True)  # el MP4 limpio trae la misma imagen
    return final


def build_justfilii_video(spec: dict, py_exe: Path, log: Callable[[str], None] = print) -> Path:
    return renderizar(preparar(spec, py_exe, log), log)
