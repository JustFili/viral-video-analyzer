"""Generador paramétrico de guiones y videos MP4 para JustFilii (Three.js + Remotion + Gemini Live)."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path
from typing import Callable

from ..analyzers.llm import LLMClient, render_prompt
from ..config import Settings
from ..generators.next_video import format_rules
from ..memory.playbook import top_rules
from .paths import SHORTS_STUDIO_ROOT
from .styles import (
    ACCIONES, CAMARAS, CARICATURA, COMPAS, ESCENAS, EXPRESIONES, OBJETOS, STYLE_BY_ID, is_mundo, normalize_spec,
)
from .zacilingua_builder import UTF8_ENV, slugify

MUNDOS_SRC = Path(__file__).with_name("remotion") / "mundos"


STYLE_NOTES = {
    "craft": "El protagonista vive la historia: camina, pica, huye o celebra según lo que se narra.",
    "blocks": "El protagonista actúa la historia con humor físico y reacciones exageradas.",
    "craft_parkour": "El protagonista corre y salta plataformas TODO el video: `action` y `camera` se ignoran y `scene` "
                     "cambia los materiales de la pista. El guion debe ser una historia o confesión que enganche por sí sola.",
    "blocks_obby": "El protagonista corre un obby sobre lava TODO el video: `action` y `camera` se ignoran y `scene` "
                   "cambia los colores de la pista. El guion debe ser un top, reto o historia que enganche por sí sola.",
}


def generate_justfilii_spec(llm: LLMClient, settings: Settings, playbook: dict,
                            topic: str | None = None, n_rules: int = 12, style: str = CARICATURA) -> dict:
    """Usa el LLM y las reglas top del playbook para crear un storyboard 3D de JustFilii."""
    rules = top_rules(playbook, n_rules)
    common = {
        "rules": format_rules(rules),
        "topic": topic or "(libre: elige un tema viral de entretenimiento general, curiosidad o gaming)",
    }
    if is_mundo(style):
        st = STYLE_BY_ID[style]
        scenes = list(ESCENAS[st["family"]])
        prompt = render_prompt(
            settings.prompts_dir / "justfilii_bloques.md", **common,
            style_name=st["name"], style_ref=st["ref"], style_desc=st["desc"], style_notes=STYLE_NOTES[style],
            scenes=" | ".join(scenes), scene_example=scenes[0], actions=" | ".join(ACCIONES),
            exprs=" | ".join(EXPRESIONES), cameras=" | ".join(CAMARAS), buddies=" | ".join(COMPAS),
            props=" | ".join(OBJETOS),
        )
    else:
        prompt = render_prompt(settings.prompts_dir / "justfilii_video.md", **common)
    spec = normalize_spec(llm.complete_json(prompt), style)
    spec["slug"] = slugify(spec.get("slug") or spec.get("title") or "short-justfilii", fallback="short-justfilii")
    return spec


def _find_word_frame(captions: list[dict], word: str, min_frame: int, fallback: int) -> int:
    if not word:
        return fallback
    target = re.sub(r"[^\w]", "", word.lower())
    for c in captions:
        txt = re.sub(r"[^\w]", "", c.get("text", "").lower())
        fr = round((c.get("startMs", 0) * 30) / 1000)
        if fr >= min_frame and target and target in txt:
            return fr
    return fallback


def shot_starts(captions: list[dict], shots: list[dict], total: int) -> list[int]:
    """Cuadro inicial de cada toma: sobre su palabra clave, siempre en orden y sin tomas de duración cero."""
    n = max(1, len(shots))
    gap = max(1, min(24, total // (n + 1)))
    starts = [0]
    for i in range(1, n):
        lo, hi = starts[-1] + gap, total - gap * (n - i)
        fr = _find_word_frame(captions, shots[i].get("trigger_word", ""), lo, -1)
        if fr < 0 or fr > hi:  # sin palabra clave: reparte lo que queda
            fr = starts[-1] + round((total - starts[-1]) / (n - i + 1))
        starts.append(max(lo, min(fr, hi)))
    return starts


def _color_ass(value: object) -> str:
    v = str(value or "")
    v = v if re.fullmatch(r"#[0-9a-fA-F]{6}", v) else "#ffd23f"
    return f"&H{v[5:7]}{v[3:5]}{v[1:3]}&"


def _ass_time(ms: float) -> str:
    cs = max(0, round(ms / 10))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def word_captions_ass(captions: list[dict], shots: list[dict] | None = None) -> str:
    """Subtítulos de hasta 3 palabras con la palabra dicha resaltada; `shots` agrega el texto grande de cada toma."""
    words = [{"t": re.sub(r"[{}\\\\]", "", c["text"]).strip(), "a": c["startMs"], "b": c["endMs"]} for c in captions]
    words = [w for w in words if w["t"]]
    groups: list[list[dict]] = [[]]
    for w in words:
        g = groups[-1]
        if g and (len(g) >= 3 or len(" ".join(x["t"] for x in g)) + len(w["t"]) > 15 or re.search(r"[.,:?!…]$", g[-1]["t"])):
            groups.append([])
        groups[-1].append(w)
    lines = []
    for gi, g in enumerate(groups):
        for i, w in enumerate(g):
            if i + 1 < len(g):
                end = g[i + 1]["a"]
            elif gi + 1 < len(groups):
                end = min(groups[gi + 1][0]["a"], w["b"] + 400)
            else:
                end = w["b"] + 300
            if end <= w["a"]:
                continue
            txt = " ".join(
                f"{{\\1c&H2ED1FF&}}{x['t'].upper()}{{\\1c&HFFFFFF&}}" if x is w else x["t"].upper() for x in g
            )
            pop = "{\\fscx84\\fscy84\\t(0,80,\\fscx100\\fscy100)}" if i == 0 else ""
            lines.append(f"Dialogue: 0,{_ass_time(w['a'])},{_ass_time(end)},S,,0,0,0,,{pop}{txt}")
    for s in shots or []:
        a, b = (s["a"] + 5) * 1000 / 30, (s["b"] - 3) * 1000 / 30
        big, sub = (re.sub(r"[{}\\\\]", "", str(s.get(k) or "")).strip() for k in ("marca_text", "marca_sub"))
        if not big or b <= a:
            continue
        c = _color_ass(s.get("marca_color"))
        pop = "\\fscx60\\fscy60\\t(0,110,\\fscx108\\fscy108)\\t(110,190,\\fscx100\\fscy100)\\fad(0,90)"
        # debajo de la cara del personaje y encima de los subtítulos
        lines.append(f"Dialogue: 1,{_ass_time(a)},{_ass_time(b)},S,,0,0,0,,{{\\an5\\pos(540,1150)\\fs{min(136, 1330 // max(6, len(big)))}\\1c{c}{pop}}}{big.upper()}")
        if sub:
            lines.append(f"Dialogue: 1,{_ass_time(a)},{_ass_time(b)},S,,0,0,0,,{{\\an5\\pos(540,1255)\\fs54\\bord7{pop}}}{sub}")
    return (
        "[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\n\n[V4+ Styles]\n"
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
        "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, "
        "MarginR, MarginV, Encoding\n"
        "Style: S,Arial Black,96,&H00FFFFFF,&H00FFFFFF,&H001C1217,&H64000000,1,0,0,0,100,100,0,0,1,10,4,2,60,60,430,1\n\n"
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
    """Copia el motor de bloques versionado en este repo a ShortsStudio/src/mundos."""
    dst = SHORTS_STUDIO_ROOT / "src" / "mundos"
    dst.mkdir(parents=True, exist_ok=True)
    for f in MUNDOS_SRC.glob("*.ts*"):
        shutil.copy2(f, dst / f.name)


def build_justfilii_video(
    spec: dict,
    py_exe: Path,
    log: Callable[[str], None] = print,
) -> Path:
    """Genera voz Gemini Live, subtítulos Whisper, audio mix, render 3D Remotion y MP4 final con subtítulos."""
    style = spec.get("style") if spec.get("style") in STYLE_BY_ID else CARICATURA
    spec = normalize_spec(spec, style)
    mundo = is_mundo(style)
    if not SHORTS_STUDIO_ROOT.exists():
        raise RuntimeError(f"No existe {SHORTS_STUDIO_ROOT}. Define VVA_SHORTS_STUDIO_DIR en .env.")
    slug = slugify(spec.get("slug") or spec.get("title") or "short-justfilii", fallback="short-justfilii")
    out_dir = SHORTS_STUDIO_ROOT / "out" / "qp"
    slug = spec["slug"] = free_slug(out_dir, slug)
    proj_name = f"qp_{slug}"
    proj_dir = SHORTS_STUDIO_ROOT / "public" / "proyectos" / proj_name
    proj_dir.mkdir(parents=True, exist_ok=True)
    (SHORTS_STUDIO_ROOT / "out" / "qp").mkdir(parents=True, exist_ok=True)

    (proj_dir / "guion.txt").write_text(spec["script_text"].strip(), encoding="utf-8")
    (proj_dir / "spec.json").write_text(json.dumps(spec, ensure_ascii=False, indent=2), encoding="utf-8")

    def run_step(cmd: list[str], desc: str) -> None:
        log(f"[JustFilii] {desc}...")
        proc = subprocess.Popen(
            cmd,
            cwd=str(SHORTS_STUDIO_ROOT),
            env=UTF8_ENV, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        assert proc.stdout is not None
        for line in proc.stdout:
            s = line.rstrip()
            if s:
                log(s)
        code = proc.wait()
        if code != 0:
            raise RuntimeError(f"Falló '{desc}' (exit {code})")

    voice = spec.get("voice") or "Puck"
    run_step([str(py_exe), "scripts/voz-gemini-live.py", proj_name, "guion.txt", voice, "1.15"],
             f"Generando voz Gemini Live ({voice})")
    run_step(["node", "scripts/subtitular.mjs", proj_name, "voz.wav", "--guion", "guion.txt"],
             "Transcribiendo y sincronizando con Whisper local")

    captions = json.loads((proj_dir / "subtitulos.json").read_text(encoding="utf-8"))
    last_ms = captions[-1]["endMs"] if captions else 16000
    total_frames = max(180, round((last_ms * 30) / 1000) + 18)

    raw_shots = spec.get("shots") or []
    starts = shot_starts(captions, raw_shots, total_frames)
    n_shots = len(starts)

    studio_shots, marcas = [], []
    for i, s in enumerate(raw_shots):
        a = starts[i]
        b = starts[i + 1] if i + 1 < n_shots else total_frames
        if mundo:
            studio_shots.append({**{k: v for k, v in s.items() if k != "trigger_word"}, "a": a, "b": b})
            continue
        # Con 1 o 3 objetos la composición pone uno justo delante del personaje: siempre van 2, a los lados
        props = (s.get("props") or ["estrella"])[:2]
        studio_shots.append({
            "a": a,
            "b": b,
            "theme": s.get("theme") or spec.get("theme") or "gamer",
            "character_expr": s.get("character_expr") or "grin",
            "props": props if len(props) == 2 else props * 2,
            # la composición los dibuja encima de la cara: van con los subtítulos
            "marca_text": "", "marca_sub": "", "marca_color": "#ffd23f",
        })
        marcas.append({**s, "a": a, "b": b})

    props_payload = {
        "id": "QP-Studio",
        "title": spec.get("title") or slug,
        "theme": spec.get("theme") or "gamer",
        "outfit": spec.get("outfit") or "gamer",
        "totalFrames": total_frames,
        "shots": studio_shots,
    }
    if mundo:
        props_payload = {"style": style, "hero": spec["hero"], "totalFrames": total_frames, "shots": studio_shots}
        sync_mundos()
    props_path = proj_dir / "studio_props.json"
    props_path.write_text(json.dumps(props_payload, ensure_ascii=False, indent=2), encoding="utf-8")

    audio_cfg = {
        "cortes": starts[1:],
        "golpes": starts[1:],
        "total": total_frames,
        "bpm": int(spec.get("bpm") or 116),
        "out": str(proj_dir / "fondo.wav"),
    }
    audio_cfg_path = proj_dir / "audio_cfg.json"
    audio_cfg_path.write_text(json.dumps(audio_cfg, ensure_ascii=False, indent=2), encoding="utf-8")
    run_step(["node", "scripts/qp-audio.mjs", "custom", str(audio_cfg_path)], "Sintetizando música y SFX")

    mudo_mp4 = SHORTS_STUDIO_ROOT / "out" / "qp" / f"QP-Studio-{slug}_mudo.mp4"
    run_step([
        str(SHORTS_STUDIO_ROOT / "node_modules" / ".bin" / "remotion.cmd"),
        "render", *(["src/mundos/index.tsx", "Mundos"] if mundo else ["src/index.ts", "QP-Studio"]), str(mudo_mp4),
        "--gl=angle", "--muted", f"--concurrency={4 if mundo else 2}", "--codec", "h264", "--crf", "16",
        f"--props={props_path}",
        *([f"--public-dir={proj_dir}"] if mundo else []),  # evita copiar todos los proyectos anteriores en cada render
    ], "Renderizando escena 3D con Remotion")

    # Mezcla -14 LUFS + subtítulos quemados ASS
    dur_sec = float(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(mudo_mp4)]
    ).strip())
    mezcla_wav = proj_dir / "mezcla.wav"
    clean_mp4 = SHORTS_STUDIO_ROOT / "out" / "qp" / f"{slug}.mp4"
    final_mp4 = SHORTS_STUDIO_ROOT / "out" / "qp" / f"{slug} (con subtitulos).mp4"

    run_step([
        "ffmpeg", "-hide_banner", "-v", "error", "-y",
        "-i", str(proj_dir / "voz.wav"), "-i", str(proj_dir / "fondo.wav"),
        "-filter_complex",
        f"[0:a]aresample=44100,pan=stereo|c0=c0|c1=c0,asplit=2[v][sc];"
        f"[1:a]volume=0.55[m];[m][sc]sidechaincompress=threshold=0.04:ratio=6:attack=15:release=300[md];"
        f"[v][md]amix=inputs=2:duration=longest:normalize=0,loudnorm=I=-13.2:TP=-1.5:LRA=9,apad,atrim=0:{dur_sec}[a]",
        "-map", "[a]", "-ar", "44100", str(mezcla_wav),
    ], "Mezclando voz y música a -14 LUFS")

    run_step([
        "ffmpeg", "-hide_banner", "-v", "error", "-y",
        "-i", str(mudo_mp4), "-i", str(mezcla_wav),
        "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
        "-shortest", "-movflags", "+faststart", str(clean_mp4),
    ], "Ensamblando MP4 limpio")

    log("[JustFilii] Generando subtítulos ASS...")
    (proj_dir / "subs.ass").write_text(word_captions_ass(captions, None if mundo else marcas), encoding="utf-8")
    ass_escaped = str(proj_dir / "subs.ass").replace("\\", "/").replace(":", "\\:")
    run_step([
        "ffmpeg", "-hide_banner", "-v", "error", "-y",
        "-i", str(clean_mp4),
        "-vf", f"ass='{ass_escaped}':fontsdir='C\\:/Windows/Fonts'",
        "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-c:a", "copy",
        "-movflags", "+faststart", str(final_mp4),
    ], "Quemando subtítulos en MP4 final")

    return final_mp4
