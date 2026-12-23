"""Convierte guion + voz en un plan exacto por cuadro: tomas, labios, énfasis, sonidos y subtítulos.

La vista previa del Studio y el video final usan el mismo plan, así lo que se ve es lo que sale.
Los tiempos van en cuadros de 1/30 s, aunque el video se dibuje a 60.
"""

from __future__ import annotations

import array
import difflib
import math
import re
import unicodedata
import wave
from pathlib import Path

FPS = 30
ENTRADAS = ("salta", "cae", "sello", "lado", "gira")  # mismas que ENTRADAS en Capas.tsx


# al partir una toma larga: otra cámara, y sin repetir una acción que solo pasa una vez
_OTRA_CAMARA = {"primer_plano": "frente", "frente": "primer_plano", "orbita": "primer_plano", "baja": "holandesa", "cenital": "frente",
                "lejos": "primer_plano", "vertigo": "frente", "giro": "primer_plano", "holandesa": "primer_plano"}
_OTRA_ACCION = {"caer": "encoger", "desmayo": "pensar", "explotar": "asustado", "mostrar": "hablar", "hablar": "senalar", "facepalm": "encoger", "encoger": "hablar"}


def _plana(texto: str) -> str:
    s = unicodedata.normalize("NFD", texto.lower())
    return re.sub(r"[^a-z0-9]", "", "".join(c for c in s if unicodedata.category(c) != "Mn"))


def _cuadro(ms: float) -> int:
    return round(ms * FPS / 1000)


# ------------------------------------------------------------------ tomas

def find_word_frame(captions: list[dict], word: str, min_frame: int, fallback: int) -> int:
    """Cuadro donde se dice `word` a partir de `min_frame`; acepta frases (cuenta la primera palabra)."""
    target = _plana((word or "").split(" ")[0]) if word else ""
    if not target:
        return fallback
    dichas = [(_cuadro(c.get("startMs", 0)), _plana(c.get("text", ""))) for c in captions]
    for igual in (True, False):  # primero la palabra exacta; si no está, una que la contenga
        for fr, txt in dichas:
            if fr >= min_frame and (txt == target if igual else len(target) > 2 and target in txt):
                return fr
    return fallback


def shot_starts(captions: list[dict], shots: list[dict], total: int) -> list[int]:
    """Cuadro inicial de cada toma: sobre su palabra clave, siempre en orden y sin tomas de duración cero."""
    n = max(1, len(shots))
    gap = max(1, min(24, total // (n + 1)))
    starts = [0]
    for i in range(1, n):
        lo, hi = starts[-1] + gap, total - gap * (n - i)
        palabra, k, fr = shots[i].get("trigger_word", ""), shots[i].get("n_palabra"), -1
        # palabra elegida en el editor: su lugar exacto, por si se repite en el guion
        if isinstance(k, int) and 0 <= k < len(captions) and palabra and _plana(captions[k]["text"]) == _plana(palabra.split(" ")[0]):
            fr = _cuadro(captions[k]["startMs"])
        if fr < 0:
            fr = find_word_frame(captions, palabra, lo, -1)
        if fr < 0 or fr > hi:  # sin palabra clave: reparte lo que queda
            fr = starts[-1] + round((total - starts[-1]) / (n - i + 1))
        starts.append(max(lo, min(fr, hi)))
    return starts


def _trozos(a: int, b: int, cortes: list[int], maximo: int, minimo: int) -> list[tuple[int, int]]:
    validos = [k for k in cortes if a + minimo <= k <= b - minimo]
    if b - a <= maximo or not validos:
        return [(a, b)]
    en = min(validos, key=lambda k: abs(k - (a + b) / 2))
    return _trozos(a, en, cortes, maximo, minimo) + _trozos(en, b, cortes, maximo, minimo)


def partir(shots: list[dict], captions: list[dict], maximo: int = 126, minimo: int = 48) -> list[dict]:
    """Una toma de más de 4 s se parte sobre una palabra y cambia de cámara: en un short algo debe moverse siempre."""
    out: list[dict] = []
    cortes = [_cuadro(c["startMs"]) for c in captions]
    for i, s in enumerate(shots):
        trozos = _trozos(s["a"], s["b"], cortes, maximo, minimo)
        for n, (a, b) in enumerate(trozos):
            p = {**s, "a": a, "b": b}
            if n:
                antes = out[-1]
                vecinas = {antes.get("camera"), shots[i + 1].get("camera") if n == len(trozos) - 1 and i + 1 < len(shots) else None}
                opciones = (_OTRA_CAMARA.get(antes.get("camera", ""), "frente"), "frente", "primer_plano", "orbita")
                accion = antes.get("action", "")
                p |= {"transition": "corte", "effect": "ninguno", "marca_text": "", "marca_sub": "", "punch": "",
                      "camera": next(c for c in opciones if c not in vecinas), "action": _OTRA_ACCION.get(accion, accion)}
            out.append(p)
    return out


# ------------------------------------------------------------------ palabras

def alinear(guion: str, oido: list[tuple[str, float, float]]) -> list[dict]:
    """Pone a cada palabra del guion el segundo en que se oyó. Lo que no se reconoció se reparte entre sus vecinas."""
    palabras = guion.split()
    if not palabras or not oido:
        return []
    a, b = [_plana(w) for w in palabras], [_plana(t) for t, _, _ in oido]
    t: list[tuple[float, float] | None] = [None] * len(a)
    for op, i, j, k, m in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == "equal":
            for q in range(j - i):
                t[i + q] = oido[k + q][1:]
        elif op == "replace":  # «tres» oído como «3», o una palabra partida en dos
            ini, fin = oido[k][1], oido[m - 1][2]
            pesos = [max(1, len(x)) for x in a[i:j]]
            for q, p in enumerate(pesos):
                t[i + q] = (ini + (fin - ini) * sum(pesos[:q]) / sum(pesos), ini + (fin - ini) * (sum(pesos[:q]) + p) / sum(pesos))
    i = 0
    while i < len(t):
        if t[i]:
            i += 1
            continue
        j = i
        while j < len(t) and not t[j]:
            j += 1
        ini = t[i - 1][1] if i else 0.0
        fin = t[j][0] if j < len(t) else max(oido[-1][2], ini + 0.3 * (j - i))
        for q in range(i, j):
            t[q] = (ini + (fin - ini) * (q - i) / (j - i), ini + (fin - ini) * (q - i + 1) / (j - i))
        i = j
    out, previo = [], 0
    for w, (x, y) in zip(palabras, t):
        ini = max(previo, round(x * 1000))
        fin = max(ini + 60, round(y * 1000))
        out.append({"text": f" {w}" if out else w, "startMs": ini, "endMs": fin})
        previo = ini + 40
    for c, sig in zip(out, out[1:]):
        c["endMs"] = max(c["startMs"] + 40, min(c["endMs"], sig["startMs"]))
    return out


def estimar(guion: str) -> tuple[list[dict], list[float]]:
    """Palabras y volumen de mentira, para ver las tomas antes de grabar la voz."""
    t, caps = 120.0, []
    for w in guion.split():
        d = 45 + 30 * len(_plana(w))  # medido con la voz del canal: unas 4.4 palabras por segundo
        caps.append({"text": f" {w}" if caps else w, "startMs": round(t), "endMs": round(t + d)})
        t += d + (230 if re.search(r"[.!?…]$", w) else 120 if re.search(r"[,:;]$", w) else 12)
    nivel = [0.0] * (_cuadro(t) + 60)
    for c in caps:
        a, b = _cuadro(c["startMs"]), max(_cuadro(c["startMs"]) + 1, _cuadro(c["endMs"]))
        for k in range(a, b):
            nivel[k] = 0.5 + 0.45 * abs(math.sin(k * 1.15))
    return caps, nivel


# ------------------------------------------------------------------ labios

_BOCA = {**dict.fromkeys("a", "a"), **dict.fromkeys("e", "e"), **dict.fromkeys("iy", "i"), **dict.fromkeys("o", "o"), **dict.fromkeys("uw", "u"),
         **dict.fromkeys("mbpv", "m"), "f": "f", **dict.fromkeys("sczxjgkq", "s"), **dict.fromkeys("lnrdt", "l")}


def niveles(wav: Path, total: int) -> list[float]:
    """Volumen de la voz por cuadro, de 0 a 1, relativo a lo más fuerte de la toma."""
    with wave.open(str(wav), "rb") as w:
        sr, ch = w.getframerate(), w.getnchannels()
        if w.getsampwidth() != 2:
            raise RuntimeError(f"Se esperaba audio de 16 bits en {wav.name}")
        x = array.array("h", w.readframes(w.getnframes()))[::ch]
    paso, salto = sr / FPS, 3
    db = []
    for k in range(total):
        tramo = x[int(k * paso):int((k + 1) * paso):salto]
        rms = math.sqrt(sum(v * v for v in tramo) / len(tramo)) if tramo else 0
        db.append(20 * math.log10(max(1.0, rms) / 32768))
    fuerte = sorted(db)[int(len(db) * 0.92)] if db else 0
    return [max(0.0, min(1.0, (v - fuerte + 25) / 24)) for v in db]


def labios(captions: list[dict], nivel: list[float]) -> tuple[str, str]:
    """(boca, letra): un dígito 0-9 de apertura y una forma de boca por cuadro."""
    total = len(nivel)
    letra = ["-"] * total
    for c in captions:
        formas = [_BOCA[q] for q in _plana(c.get("text", "")) if q in _BOCA]
        a, b = c["startMs"] * FPS / 1000, c["endMs"] * FPS / 1000
        if not formas or b <= a:
            continue
        pesos = [1.0 if q in "aeiou" else 0.45 for q in formas]
        suma, t = sum(pesos), a
        for q, p in zip(formas, pesos):
            fin = t + (b - a) * p / suma
            for k in range(max(0, int(t)), min(total, max(int(t) + 1, int(fin)))):
                letra[k] = q
            t = fin
    # fuera de las palabras la boca se cierra aunque quede algo de aire
    boca = "".join(str(round(9 * (v ** 0.85 if q != "-" else min(v, 0.25)))) for v, q in zip(nivel, letra))
    return boca, "".join(letra)


# ------------------------------------------------------------------ énfasis

_COMUNES = set("para pero como cuando porque entonces desde hasta sobre donde esta este esto estos estas todo toda todos todas algo nada solo cada tiene tienes estaba habia sido".split())


def enfasis(captions: list[dict], shots: list[dict], nivel: list[float]) -> list[int]:
    """Una palabra fuerte por toma: la que marca el guion en `punch` o, si falta, la que mejor suena."""
    golpes: list[int] = []
    for s in shots:
        a, b = s["a"], s["b"]
        dentro = [(c, _cuadro(c["startMs"])) for c in captions if a + 7 <= _cuadro(c["startMs"]) < b - 8]
        fr = find_word_frame([c for c, _ in dentro], s.get("punch", ""), a, -1)
        if fr < 0 and b - a >= 40:
            def puntos(par: tuple[dict, int]) -> float:
                txt, k = _plana(par[0]["text"]), par[1]
                fin = max(k + 1, _cuadro(par[0]["endMs"]))
                return -1 if len(txt) < 4 or txt in _COMUNES else min(len(txt), 9) * 0.06 + max(nivel[k:fin], default=0)
            mejor = max(dentro, key=puntos, default=None)
            fr = mejor[1] if mejor and puntos(mejor) > 0 else -1
        if fr >= 0 and (not golpes or fr - golpes[-1] >= 18):
            golpes.append(fr)
    return golpes


# ------------------------------------------------------------------ sonido

_SON_CORTE = {"barrido": "barrido", "zoom": "zoom", "bloques": "bloques", "destello": "destello", "glitch": "glitch", "corte": "tic"}
# sonido y segundo (desde que empieza la toma) en que cae cada acción o efecto; van con la animación de cuerpo.ts y fx.ts
_SON_ACCION = {"caer": [("caida", 0.0), ("impacto", 0.62)], "desmayo": [("mareo", 0.0), ("costalazo", 0.97)], "explotar": [("sube", 0.0), ("explosion", 0.35)],
               "mostrar": [("logro", 0.12)], "facepalm": [("palmada", 0.24)], "encoger": [("duda", 0.1)], "llorar": [("trombon", 0.25)],
               "celebrar": [("fanfarria", 0.05)], "volar": [("viento", 0.0)], "asustado": [("susto", 0.0)], "jugar": [("maquinita", 0.1)]}
_SON_EFECTO = {"explosion": [("explosion", 0.05)], "confeti": [("confeti", 0.0)], "dinero": [("caja", 0.05)], "corazones": [("arpa", 0.05)],
               "lluvia": [("lluvia", 0.0)], "terremoto": [("temblor", 0.0)], "foco": [("foco", 0.0)], "velocidad": [("viento", 0.0)]}
_REPITE = {"saltar": ("resorte", 0.8, 0.16), "picar": ("pico", 0.52, None), "atacar": ("espada", 0.62, None)}  # (sonido, cada cuánto, desfase)


def congelado(s: dict, golpes: list[int]) -> int | None:
    """Cuadro en que se congela la toma (mismo cálculo que `congela` en motor.ts)."""
    if s.get("effect") != "congelar":
        return None
    return next((g for g in golpes if s["a"] + 8 < g < s["b"] - 14), round(s["a"] + (s["b"] - s["a"]) * 0.42))


def sonidos(shots: list[dict], golpes: list[int], carrera: bool = False) -> list[dict]:
    """Efectos con su segundo exacto. Pocos por toma: el chiste lo carga la voz."""
    ev: list[dict] = []

    def pon(t: float, s: str, v: float = 1.0, d: float = 0.0) -> None:
        ev.append({"t": round(max(0.0, t), 3), "s": s, "v": v, **({"d": round(d, 3)} if d else {})})

    for i, s in enumerate(shots):
        a, dur = s["a"] / FPS, (s["b"] - s["a"]) / FPS
        if i:
            pon(a, _SON_CORTE.get(s.get("transition") or "corte", "tic"))
        principal = _SON_EFECTO.get(s.get("effect", ""), []) or ([] if carrera else _SON_ACCION.get(s.get("action", ""), []))
        for nombre, en in principal:
            if en < dur:
                pon(a + en, nombre, 1.0, dur - en)
        if not principal and not carrera and s.get("action") in _REPITE:
            nombre, cada, desfase = _REPITE[s["action"]]
            t = a + desfase if desfase is not None else (math.floor(a / cada) + 0.62) * cada  # picar y atacar siguen el reloj del video
            n = 0
            while t < a + dur - 0.1 and n < 4:
                if t >= a:
                    pon(t, nombre, 0.8 - n * 0.12)
                    n += 1
                t += cada
        if s.get("marca_text"):
            pon(a + 3 / FPS, "sello" if s.get("entrada") == "sello" else "pop", 0.8)
        for n in range(min(2, len(s.get("props") or []))):
            pon(a + 0.1 + n * 0.15, "burbuja", 0.55 + n * 0.1)
        if (fr := congelado(s, golpes)) is not None:
            pon(fr / FPS, "rayon")
    for g in golpes:
        pon(g / FPS, "bombo", 0.8)
    return sorted(ev, key=lambda e: e["t"])


def intensidad(shots: list[dict], golpes: list[int]) -> list[dict]:
    """Cuánta música lleva cada tramo (0 a 3): arranca fuerte, respira a la mitad y cierra arriba."""
    n, out = len(shots), []
    for i, s in enumerate(shots):
        nivel = 2 if i == 0 else 3 if i >= n - 2 or i == n // 2 else 1 if i % 3 == 1 else 2
        if s.get("effect") == "foco" or s.get("action") in ("llorar", "desmayo"):
            nivel = 0
        fr = congelado(s, golpes)
        if fr is not None:
            out += [{"a": s["a"], "b": fr, "n": nivel}, {"a": fr, "b": s["b"], "n": -1}]  # -1 = silencio total
        else:
            out.append({"a": s["a"], "b": s["b"], "n": nivel})
    return out


# ------------------------------------------------------------------ subtítulos

_COLGANTES = set("el la los las un una unos unas de del a al en con por para y o que se te me le su tu mi sus tus mis es lo si no".split())


def _mostrar(captions: list[dict]) -> list[dict]:
    """Texto como lo escribe el canal: minúscula al empezar la frase, salvo nombres propios y siglas."""
    crudas = [re.sub(r"[{}\\\\]", "", c["text"]).strip() for c in captions]
    propias = {_plana(w) for prev, w in zip(crudas, crudas[1:]) if w[:1].isupper() and not re.search(r"[.!?…:]$", prev)}
    out = []
    for c, w in zip(captions, crudas):
        if w and _plana(w) not in propias and not (w.isupper() and len(_plana(w)) > 1):
            w = re.sub(r"^([¿¡«\"]*)(\w)", lambda m: m[1] + m[2].lower(), w)
        if w:
            out.append({"t": w, "a": c["startMs"], "b": c["endMs"]})
    return out


def grupos(captions: list[dict], golpes: list[int] = ()) -> list[dict]:
    """Subtítulos de 1 a 3 palabras, sin dejar colgado un artículo. Las palabras de `golpes` salen solas y grandes."""
    words = [{**w, "x": _cuadro(w["a"]) in golpes} for w in _mostrar(captions)]
    gs: list[list[dict]] = [[]]
    for w in words:
        g = gs[-1]
        junto = " ".join(x["t"] for x in g)
        if g and (len(g) >= 3 or len(junto) + len(w["t"]) > 15 or w["x"] or g[-1]["x"] or re.search(r"[.,:;?!…]$", g[-1]["t"])):
            gs.append([])
        gs[-1].append(w)
    for g, sig in zip(gs, gs[1:]):  # "20 de escudo", no "te dan 20 / de escudo"
        while (len(g) > 1 and _plana(g[-1]["t"]) in _COLGANTES and not re.search(r"[.,:;?!…]$", g[-1]["t"]) and not sig[0]["x"]
               and len(sig) < 4 and len(" ".join(x["t"] for x in sig)) + len(g[-1]["t"]) < 16):
            sig.insert(0, g.pop())
    out = []
    for i, g in enumerate(gs):
        if not g:
            continue
        fin = min(gs[i + 1][0]["a"], g[-1]["b"] + 400) if i + 1 < len(gs) else g[-1]["b"] + 300
        g[-1]["t"] = re.sub(r"[.,;:]+$", "", g[-1]["t"]) or g[-1]["t"]  # sin punto final
        out.append({"a": g[0]["a"], "b": max(fin, g[0]["a"] + 40), "w": g})
    return out


def subs_vista(gs: list[dict]) -> list[dict]:
    """Los mismos subtítulos, en cuadros, para la vista previa."""
    k = FPS / 1000
    return [{"a": g["a"] * k, "b": g["b"] * k, "w": [{"t": w["t"], "a": w["a"] * k, "b": w["b"] * k, "x": w["x"]} for w in g["w"]]} for g in gs]


def plan(spec: dict, captions: list[dict], voz: Path | list[float], carrera: bool = False) -> dict:
    """Todo lo que necesitan el motor 3D, la música y los subtítulos. `voz`: el WAV, o el volumen por cuadro ya medido."""
    ultimo = captions[-1]["endMs"] if captions else 6000
    total = max(120, _cuadro(ultimo) + 16)
    crudas = spec.get("shots") or [{}]
    ini = shot_starts(captions, crudas, total)
    shots = []
    for i, s in enumerate(crudas):
        shots.append({**s, "n": i, "a": ini[i], "b": ini[i + 1] if i + 1 < len(ini) else total})
    shots = partir(shots, captions)
    for i, s in enumerate(shots):
        s["entrada"] = ENTRADAS[(i * 3 + len(s.get("marca_text") or "")) % 5]
    nivel = niveles(voz, total) if isinstance(voz, Path) else (voz + [0.0] * total)[:total]
    boca, letra = labios(captions, nivel)
    golpes = enfasis(captions, shots, nivel)
    return {"total": total, "shots": shots, "boca": boca, "letra": letra, "golpes": golpes, "grupos": grupos(captions, golpes),
            "sonidos": sonidos(shots, golpes, carrera), "musica": intensidad(shots, golpes)}
