"""Formatos cortos de Zacilingua: reto, top, repite y chat, con maya tomado solo del banco verificado."""

from __future__ import annotations

import array
import json
import math
import random
import re
import shutil
import subprocess
import wave
from pathlib import Path
from typing import Callable

from ..analyzers.llm import LLMClient, LLMError, render_prompt
from ..config import Settings
from ..generators.next_video import format_rules
from ..memory.playbook import top_rules
from .justfilii_builder import free_slug, sync_mundos
from .paths import SHORTS_STUDIO_ROOT, ZACILINGUA_ROOT
from .styles import ESCENAS, HEROE
from .zacilingua_builder import UTF8_ENV, WHISPER_EXE, WHISPER_MODEL, slugify

BANCO = json.loads(Path(__file__).with_name("maya_banco.json").read_text(encoding="utf-8"))
ENTRADAS: dict[str, dict] = {e["maya"]: e for e in BANCO["entradas"]}
FPS, SR = 30, 44100

ELENCO = "elenco"
FORMATOS: list[dict] = [
    {"id": ELENCO, "name": "Elenco animado", "ref": "Diálogo + demo de la app",
     "desc": "Los cinco amigos platican y muestran la app. Ideal para frases y errores comunes."},
    {"id": "maya_reto", "name": "Adivina la palabra", "ref": "Reto con reloj",
     "desc": "Tres palabras, tres opciones y cuenta regresiva. Ideal para que comenten cuántas adivinaron.",
     "world": "juguete", "scene": "plaza", "hero": "alex", "min": 3, "max": 4, "n": 3, "tipos": ["palabra", "yucateco"]},
    {"id": "maya_top", "name": "Top de palabras", "ref": "Conteo 5 a 1",
     "desc": "Cuenta regresiva de palabras con su significado. Ideal para palabras que ya usas en Yucatán.",
     "world": "cubos", "scene": "piramide", "hero": "fili", "min": 3, "max": 5, "n": 5, "tipos": ["yucateco", "palabra"]},
    {"id": "maya_repite", "name": "Repite conmigo", "ref": "Escucha y habla",
     "desc": "La frase normal, luego lenta y te toca a ti. Ideal para aprender a pronunciar.",
     "world": "cubos", "scene": "cenote", "hero": "josue", "min": 2, "max": 4, "n": 3, "tipos": ["frase"]},
    {"id": "maya_chat", "name": "Chat en maya", "ref": "Conversación",
     "desc": "Dos amigos se escriben en maya con traducción. Ideal para enseñar cómo responder.",
     "world": "juguete", "scene": "cenote", "hero": "cristo", "min": 3, "max": 6, "n": 4, "tipos": ["frase"]},
]
FORMATO = {f["id"]: f for f in FORMATOS}
ELENCO_NOMBRES = {"alex": "Alex", "cristo": "Cristo", "gerson": "Gerson", "fili": "Fili", "josue": "Josué"}
MUNDOS = {"cubos": ("craft", "Cubos"), "juguete": ("blocks", "Juguete")}
NUMEROS = ["", "uno", "dos", "tres", "cuatro", "cinco"]

GUION_LOCAL = {
    "maya_reto": ("¿SABES MAYA?", "adivina las {n}", "A ver si adivinas estas {n} palabras en maya.", "¿Cuántas adivinaste?"),
    "maya_top": ("TOP {n} EN MAYA", "¿conoces la número 1?", "{n} palabras en maya que tienes que conocer.", "¿Cuál ya conocías?"),
    "maya_repite": ("HABLA MAYA", "repite conmigo", "Repite conmigo y habla maya en menos de un minuto.", "¿Cuál te salió mejor?"),
    "maya_chat": ("CHAT EN MAYA", "así se responde", "Así platican dos amigos en maya.", "¿Tú qué responderías?"),
}


def is_formato(style: str | None) -> bool:
    return style in GUION_LOCAL


def catalog() -> dict:
    return {"formats": FORMATOS, "bank": BANCO["entradas"], "cast": ELENCO_NOMBRES,
            "worlds": {k: {"name": n, "scenes": ESCENAS[f]} for k, (f, n) in MUNDOS.items()}}


def banco_para_prompt(tipos: list[str] | None = None) -> str:
    return "\n".join(f"- {e['maya']} = {e['es']}" for e in BANCO["entradas"] if not tipos or e["tipo"] in tipos)


def fonetica(maya: str) -> str:
    """Guía de lectura para la voz: x suena sh, j suena h y el corte entre vocales se marca con guion."""
    s = maya.lower().replace("j", "h").replace("x", "sh")
    s = re.sub(r"(?<=[aeiouáéíóú])'(?=[aeiouáéíóú])", "-", s)
    return s[:1].upper() + s[1:]


def _txt(value: object, default: str, limit: int) -> str:
    return (re.sub(r"\s+", " ", str(value or "")).strip() or default)[:limit].strip()


def local_spec(style: str, topic: str | None = None, rng: random.Random | None = None) -> dict:
    """Guion completo sin IA: plantilla del formato + entradas al azar del banco."""
    rng, f = rng or random.Random(), FORMATO[style]
    if style == "maya_chat":
        items = list(rng.choice(BANCO["charlas"])["items"])
    else:
        pool = [m for m, e in ENTRADAS.items() if e["tipo"] in f["tipos"][:1]]
        extra = [m for m, e in ENTRADAS.items() if e["tipo"] in f["tipos"]]
        items = _distintos(rng.sample(pool, len(pool)) + rng.sample(extra, len(extra)), f["n"])
    title, sub, hook, end = (t.format(n=len(items)) for t in GUION_LOCAL[style])
    return normalize({"title": _txt(topic, title.capitalize(), 70), "hook_title": title, "hook_subtitle": sub,
                      "hook": hook, "closing": end, "items": items}, style)


def _entrada(m: object) -> dict | None:
    """Busca en el banco aunque la IA copie la línea entera («xix = Residuos») o use apóstrofo curvo."""
    return ENTRADAS.get(re.split(r"\s+=\s+", str(m).strip())[0].replace("’", "'"))


def _distintos(items: list, limit: int) -> list[str]:
    """Entradas del banco sin repetir palabra ni significado («chiich» y «chichí» son abuela)."""
    out, seen = [], set()
    for m in items:
        e = _entrada(m)
        if e and e["es"] not in seen and len(out) < limit:
            seen.add(e["es"])
            out.append(e["maya"])
    return out


def normalize(spec: dict, style: str) -> dict:
    """Deja solo maya del banco y opciones que el motor sabe dibujar."""
    f, title = FORMATO[style], GUION_LOCAL[style]
    raw = spec.get("items") if isinstance(spec.get("items"), list) else []
    items = [e["maya"] for m in raw if (e := _entrada(m))][:f["max"]] \
        if style == "maya_chat" else _distintos(raw, f["max"])
    if len(items) < f["min"]:
        raise ValueError(f"«{f['name']}» necesita al menos {f['min']} entradas distintas del banco de maya.")
    world = spec.get("world") if spec.get("world") in MUNDOS else f["world"]
    scenes = ESCENAS[MUNDOS[world][0]]
    n = len(items)
    return {
        "style": style,
        "slug": slugify(str(spec.get("slug") or spec.get("title") or style), fallback=style.replace("_", "-")),
        "title": _txt(spec.get("title"), f["name"], 70),
        "hook_title": _txt(spec.get("hook_title"), title[0].format(n=n), 18),
        "hook_subtitle": _txt(spec.get("hook_subtitle"), title[1].format(n=n), 28),
        "hook": _txt(spec.get("hook"), title[2].format(n=n), 110),
        "closing": _txt(spec.get("closing"), title[3], 70),
        "world": world,
        "scene": spec.get("scene") if spec.get("scene") in scenes else (f["scene"] if f["scene"] in scenes else next(iter(scenes))),
        "hero": spec.get("hero") if spec.get("hero") in ELENCO_NOMBRES else f["hero"],
        "items": items,
    }


def generate_maya_spec(llm: LLMClient, settings: Settings, playbook: dict, style: str,
                       topic: str | None = None, n_rules: int = 8) -> tuple[dict, str | None]:
    """Guion con IA; si la IA falla o se sale del banco, guion local. Devuelve (guion, aviso)."""
    f = FORMATO[style]
    prompt = render_prompt(
        settings.prompts_dir / "zacilingua_formatos.md", rules=format_rules(top_rules(playbook, n_rules)),
        topic=topic or "(libre: elige el que más curiosidad dé)", format_name=f["name"], format_desc=f["desc"],
        n_items=str(f["n"]), bank=banco_para_prompt(f["tipos"]),
        order="Es una conversación: cada entrada responde a la anterior." if style == "maya_chat"
        else "Ordénalas de la más fácil a la más sorprendente.",
    )
    try:
        return normalize(llm.complete_json(prompt), style), None
    except (LLMError, ValueError, AttributeError, TypeError):
        return local_spec(style, topic), "La IA no respondió: este guion usa una plantilla y frases al azar del banco. Puedes cambiarlas abajo."


# ---------------------------------------------------------------- voz y tiempos
NARRA = ("Charon", "Native Spanish speaker from Merida, Yucatan, energetic viral TikTok narrator, crisp fast delivery, zero hesitation. "
                   "Pronounce Zacilingua as sah-see-LEEN-gwah.")
MAYA_EST = ("Native peninsular Yucatec Maya speaker, warm and very clear articulation for learners. "
            "x = [sh], j = soft [h], apostrophe or hyphen = crisp glottal catch.")


def voice_lines(spec: dict) -> list[dict]:
    """Todas las líneas que hay que grabar, en orden."""
    out: list[dict] = []

    def narra(i: str, text: str, tts: str | None = None) -> None:
        estilo = NARRA[1] + (" This is a short line: medium pace, very clear diction." if len(text.split()) < 5 else "")
        out.append({"id": i, "voz": NARRA[0], "estilo": estilo, "texto": tts or text, "sub": text, "maya": False, "oido": tts or text})

    def maya(i: str, m: str, voz: str = "Kore") -> None:
        # una palabra suelta se dice con calma: rápida, «tuch» se oye como «puch»
        estilo = MAYA_EST + (" Say this single word once at a calm, natural pace, like a dictionary recording, with a clear first and last consonant." if " " not in m else "")
        out.append({"id": i, "voz": voz, "estilo": estilo, "texto": fonetica(m), "alterno": m, "sub": "", "maya": True, "oido": fonetica(m)})

    st, items = spec["style"], spec["items"]
    narra("hook", spec["hook"])
    for k, m in enumerate(items):
        es = ENTRADAS[m]["es"].split(" / ")[0]
        if st == "maya_reto":
            narra(f"q{k}", ["¿Qué significa?", "Esta es más difícil.", "Y esta, casi nadie la sabe.", "¡La última!"][min(k, 3)])
            maya(f"m{k}", m)
            narra(f"r{k}", f"¡Significa {es.lower()}!")
        elif st == "maya_top":
            narra(f"q{k}", f"Número {NUMEROS[len(items) - k]}.")
            maya(f"m{k}", m)
            narra(f"r{k}", f"Significa {es.lower()}.")
        elif st == "maya_repite":
            maya(f"m{k}", m)
            narra(f"r{k}", es if es[-1] in "?!" else f"{es}.")
        else:
            maya(f"m{k}", m, "Umbriel" if k % 2 else "Kore")
    narra("fin", f"{spec['closing']} Practica en zacilingua punto com.", f"{spec['closing']} Practica en sasilingua punto com.")
    return out


def _subs(text: str, a: int, b: int) -> list[dict]:
    """Subtítulos de hasta 3 palabras; el tiempo se reparte según la longitud de cada palabra."""
    words, groups = text.split(), []
    for w in words:
        if groups and len(groups[-1]) < 3 and len(" ".join(groups[-1] + [w])) <= 17 and groups[-1][-1][-1] not in ".,?!":
            groups[-1].append(w)
        else:
            groups.append([w])
    total, acc, out = sum(len(w) + 1 for w in words) or 1, 0, []
    for g in groups:
        n = sum(len(w) + 1 for w in g)
        out.append({"a": a + round((b - a) * acc / total), "b": a + round((b - a) * (acc + n) / total), "t": " ".join(g).upper()})
        acc += n
    return out


def timeline(spec: dict, durs: dict[str, float]) -> dict:
    """Convierte las duraciones reales de cada voz en pasos, tomas, subtítulos y sonidos (en cuadros)."""
    st, items, t = spec["style"], spec["items"], 0.15
    pasos, shots, subs, voces, sfx = [], [], [], [], []
    fr = lambda s: round(s * FPS)  # noqa: E731

    def di(i: str, gap: float = 0.12, tempo: float = 1.0) -> dict:
        nonlocal t
        a, t = t, t + durs[i] / tempo
        voces.append({"id": i, "t": a, "tempo": tempo})
        v = {"a": fr(a), "b": fr(t)}
        t += gap
        return v

    def di_dos_veces(i: str, gap: float) -> dict:
        """Normal y despacio: las palabras sueltas duran medio segundo y se pierden si suenan una sola vez."""
        return {"a": di(i, 0.22)["a"], "b": di(i, gap, 0.8)["b"]}

    def toma(a: float, b: float, action: str, expr: str, camera: str, dy: float, habla: bool) -> None:
        shots.append({"a": fr(a), "b": fr(b), "scene": spec["scene"], "action": action, "expr": expr, "camera": camera, "dy": dy,
                      "habla": habla, "buddy": "ninguno", "props": [], "marca_text": "", "marca_sub": "", "marca_color": "#ffd23f"})

    lines = {x["id"]: x["sub"] for x in voice_lines(spec)}
    v = di("hook", 0.2)
    subs += _subs(lines["hook"], v["a"], v["b"])
    pasos.append({"tipo": "titulo", "a": 0, "b": fr(t), "texto": spec["hook_title"].upper(), "sub": spec["hook_subtitle"]})
    toma(0, t, "hablar", "feliz", "frente", -0.06, True)

    if st == "maya_chat":
        a0, msgs = t, []
        t += 0.45
        for k, m in enumerate(items):
            t += 0.5
            sfx.append({"t": t - 0.03, "s": "pop"})
            v = di(f"m{k}", 0.75)
            msgs.append({"yo": bool(k % 2), "maya": m, "es": ENTRADAS[m]["es"], "a": v["a"], "voz": v})
        amigo = "gerson" if spec["hero"] != "gerson" else "alex"
        pasos.append({"tipo": "chat", "a": fr(a0), "b": fr(t), "nombre": ELENCO_NOMBRES[amigo], "inicial": ELENCO_NOMBRES[amigo][0], "msgs": msgs})
        cut = a0
        for k, m in enumerate(msgs):  # el personaje reacciona: escucha al amigo y contesta
            end = msgs[k + 1]["a"] / FPS - 0.5 if k + 1 < len(msgs) else t
            toma(cut, end, "hablar" if m["yo"] else "pensar", "risa" if m["yo"] else "feliz", "frente", -0.25, m["yo"])
            cut = end
    for k, m in enumerate(items if st != "maya_chat" else []):
        a0, e = t, ENTRADAS[m]
        t += 0.2
        sfx.append({"t": a0, "s": "whoosh"})
        if st == "maya_reto":
            di(f"q{k}")
            voz = di_dos_veces(f"m{k}", 0.1)
            c0, t = t, t + 3.0
            rev = t
            sfx += [{"t": c0 + i, "s": "tic"} for i in range(3)] + [{"t": rev, "s": "bien"}]
            di(f"r{k}", 0.75)
            others = [x["es"] for x in BANCO["entradas"] if x["tipo"] in ("palabra", "yucateco") and x["es"] != e["es"]]
            rnd = random.Random(f"{m}{k}")
            ops = [e["es"], *rnd.sample(sorted(set(others)), 2)]
            rnd.shuffle(ops)
            emoji = {x["es"]: x["emoji"] for x in BANCO["entradas"]}
            pasos.append({"tipo": "reto", "a": fr(a0), "b": fr(t), "n": k + 1, "total": len(items), "maya": m, "voz": voz,
                          "opciones": [{"es": o, "emoji": emoji[o]} for o in ops], "ok": ops.index(e["es"]),
                          "cuenta": {"a": fr(c0), "b": fr(rev)}, "revela": fr(rev)})
            toma(a0, rev, "pensar", "pensando", "lejos", 0.15, False)
            toma(rev, t, "celebrar", "risa", "lejos", 0.15, True)
        elif st == "maya_top":
            di(f"q{k}", 0.08)
            voz = di_dos_veces(f"m{k}", 0.25)
            rev = t
            sfx.append({"t": rev, "s": "bien"})
            di(f"r{k}", 0.55)
            pasos.append({"tipo": "palabra", "a": fr(a0), "b": fr(t), "n": len(items) - k, "maya": m, "es": e["es"], "emoji": e["emoji"],
                          "voz": voz, "revela": fr(rev)})
            toma(a0, rev, "senalar" if k % 2 else "hablar", "feliz", ["frente", "orbita", "baja"][k % 3], -0.17, True)
            toma(rev, t, "bailar" if k == len(items) - 1 else "celebrar", "risa", "frente", -0.17, True)
        else:
            voz = di(f"m{k}", 0.2)
            di(f"r{k}", 0.25)
            lento = di(f"m{k}", 0.2, 0.72)
            c0, t = t, t + max(1.7, durs[f"m{k}"] * 1.5 + 0.5)
            sfx.append({"t": c0, "s": "tic"})
            pasos.append({"tipo": "repite", "a": fr(a0), "b": fr(t), "n": k + 1, "total": len(items), "maya": m, "es": e["es"], "emoji": e["emoji"],
                          "voz": voz, "lento": lento, "turno": {"a": fr(c0), "b": fr(t)}})
            toma(a0, c0, "hablar", "feliz", "frente", -0.12, True)
            toma(c0, t, "senalar", "feliz", "lejos", 0.03, False)
    a0 = t
    t += 0.1
    sfx.append({"t": a0, "s": "bien"})
    v = di("fin", 0.7)
    subs += _subs(spec["closing"], v["a"], v["a"] + round((v["b"] - v["a"]) * len(spec["closing"]) / len(lines["fin"])))
    pasos.append({"tipo": "cierre", "a": fr(a0), "b": fr(t) + 1, "texto": spec["closing"]})
    toma(a0, t, "celebrar", "risa", "frente", -0.14, True)
    shots[-1]["b"] = fr(t) + 1
    subs = [s for s in subs if not s["a"] >= pasos[-1]["a"]]  # el cierre ya lleva el texto en la tarjeta
    return {"total": fr(t), "pasos": pasos, "shots": shots, "subs": subs, "voces": voces, "sfx": sfx}


def _tone(kind: str) -> list[float]:
    def nota(f: float, dur: float, at: float, vol: float, buf: list[float]) -> None:
        a = int(at * SR)
        for i in range(int(dur * SR)):
            x = i / SR
            if a + i < len(buf):
                buf[a + i] += vol * math.exp(-x * 9 / dur * 0.6) * min(1, x * 400) * (math.sin(2 * math.pi * f * x) + 0.25 * math.sin(4 * math.pi * f * x))

    if kind == "whoosh":
        rnd, y, buf = random.Random(4), 0.0, []
        n = int(0.28 * SR)
        for i in range(n):
            u = i / n
            y += (0.05 + 0.3 * u) * (rnd.uniform(-1, 1) - y)
            buf.append(y * 0.4 * math.sin(math.pi * u) ** 2)
        return buf
    buf = [0.0] * int(0.7 * SR)
    for args in {"tic": [(1250, 0.07, 0, 0.3)], "pop": [(520, 0.08, 0, 0.3), (880, 0.1, 0.04, 0.22)],
                 "bien": [(659, 0.3, 0, 0.2), (880, 0.3, 0.08, 0.2), (1319, 0.5, 0.16, 0.2)]}[kind]:
        nota(*args, buf)
    return buf


def mix_voice(tl: dict, wav_of: Callable[[dict], Path], out: Path) -> None:
    """Coloca cada voz y efecto en su segundo exacto en un solo WAV."""
    voz, fx = array.array("f", bytes(4 * int((tl["total"] / FPS + 1) * SR))), {}
    for v in tl["voces"]:
        with wave.open(str(wav_of(v)), "rb") as w:
            if (w.getframerate(), w.getnchannels(), w.getsampwidth()) != (SR, 1, 2):
                raise RuntimeError(f"Formato de voz inesperado en {v['id']}")
            data = array.array("h", w.readframes(w.getnframes()))
        i0 = int(v["t"] * SR)
        for i, x in enumerate(data[:max(0, len(voz) - i0)]):
            voz[i0 + i] += x / 32768
    for s in tl["sfx"]:
        fx.setdefault(s["s"], _tone(s["s"]))
        i0 = max(0, int(s["t"] * SR))
        for i, x in enumerate(fx[s["s"]][:max(0, len(voz) - i0)]):
            voz[i0 + i] += x
    pcm = array.array("h", (int(max(-1, min(1, x)) * 32767) for x in voz))
    with wave.open(str(out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def render_props(spec: dict, tl: dict, logo: str = "") -> dict:
    return {"style": MUNDOS[spec["world"]][0], "hero": HEROE, "elenco": spec["hero"], "limpio": True, "logo": logo,
            "totalFrames": tl["total"], "shots": tl["shots"], "pasos": tl["pasos"], "subs": tl["subs"]}


def build_maya_video(spec: dict, settings: Settings, py_exe: Path, log: Callable[[str], None] = print) -> Path:
    spec = normalize(spec, spec["style"])
    if not SHORTS_STUDIO_ROOT.exists():
        raise RuntimeError(f"No existe {SHORTS_STUDIO_ROOT}. Define VVA_SHORTS_STUDIO_DIR en .env.")
    out_dir = SHORTS_STUDIO_ROOT / "out" / "zaci"
    out_dir.mkdir(parents=True, exist_ok=True)
    slug = spec["slug"] = free_slug(out_dir, spec["slug"])
    proj_name = f"zaci_{slug}"
    proj = SHORTS_STUDIO_ROOT / "public" / "proyectos" / proj_name
    voz_dir = proj / "voces"
    voz_dir.mkdir(parents=True, exist_ok=True)
    (proj / "spec.json").write_text(json.dumps(spec, ensure_ascii=False, indent=2), encoding="utf-8")

    def run_step(cmd: list[str], desc: str) -> None:
        log(f"[Zacilingua] {desc}...")
        proc = subprocess.Popen(cmd, cwd=str(SHORTS_STUDIO_ROOT), env=UTF8_ENV, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                text=True, encoding="utf-8", errors="replace")
        assert proc.stdout is not None
        last = ""
        for line in proc.stdout:
            if line.strip():
                last = line.rstrip()
                log(last)
        if proc.wait() != 0:
            raise RuntimeError(f"Falló «{desc}»: {last[:300]}")

    lines = voice_lines(spec)
    cfg = proj / "lineas.json"
    cfg.write_text(json.dumps({"out": str(voz_dir), "env": str(settings.root / ".env"), "whisper": str(WHISPER_EXE),
                               "modelo": str(WHISPER_MODEL), "lineas": lines}, ensure_ascii=False, indent=1), encoding="utf-8")
    run_step([str(py_exe), str(Path(__file__).with_name("voces_lineas.py")), str(cfg)], f"Grabando {len(lines)} voces")

    durs = {}
    for x in lines:
        with wave.open(str(voz_dir / f"{x['id']}.wav"), "rb") as w:
            durs[x["id"]] = w.getnframes() / w.getframerate()
    tl = timeline(spec, durs)

    def wav_of(v: dict) -> Path:
        src = voz_dir / f"{v['id']}.wav"
        if v["tempo"] == 1.0:
            return src
        dst = voz_dir / f"{v['id']}_x{v['tempo']}.wav"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-af", f"atempo={v['tempo']}", "-ar", str(SR), "-ac", "1", str(dst)], check=True)
        return dst

    log("[Zacilingua] Sincronizando voces y efectos...")
    mix_voice(tl, wav_of, proj / "voz.wav")
    audio_cfg = proj / "audio_cfg.json"
    audio_cfg.write_text(json.dumps({"cortes": [], "golpes": [], "total": tl["total"], "bpm": 104, "out": str(proj / "fondo.wav")}), encoding="utf-8")
    run_step(["node", "scripts/qp-audio.mjs", "custom", str(audio_cfg)], "Componiendo la música")

    logo_src = next(iter(sorted(ZACILINGUA_ROOT.glob("video-*/assets/img/logo-venado.png"))), None)
    logo = ""
    if logo_src:
        shutil.copy2(logo_src, proj / "logo.png")
        logo = "logo.png"
    props = proj / "maya_props.json"
    props.write_text(json.dumps(render_props(spec, tl, logo), ensure_ascii=False, indent=1), encoding="utf-8")
    sync_mundos()
    mudo, final = proj / "mudo.mp4", out_dir / f"{slug}.mp4"
    # public-dir: sin esto Remotion copia todos los proyectos anteriores (más de 1 GB) en cada render
    run_step([str(SHORTS_STUDIO_ROOT / "node_modules" / ".bin" / "remotion.cmd"), "render", "src/mundos/index.tsx", "Maya", str(mudo),
              "--gl=angle", "--muted", "--concurrency=4", "--codec", "h264", "--crf", "17", f"--props={props}",
              f"--public-dir={proj}"], "Dibujando el video en 3D")
    dur = tl["total"] / FPS
    run_step([
        "ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(mudo), "-i", str(proj / "voz.wav"), "-i", str(proj / "fondo.wav"),
        "-filter_complex",
        "[1:a]pan=stereo|c0=c0|c1=c0,asplit=2[v][sc];[2:a]volume=0.5[m];"
        "[m][sc]sidechaincompress=threshold=0.04:ratio=6:attack=15:release=300[md];"
        f"[v][md]amix=inputs=2:duration=longest:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9,apad,atrim=0:{dur}[a]",
        "-map", "0:v:0", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-shortest",
        "-movflags", "+faststart", str(final),
    ], "Mezclando el audio final")
    return final
