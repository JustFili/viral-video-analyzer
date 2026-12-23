"""Catálogo de estilos de video de JustFilii y validación de guiones.

Los nombres de escenas, acciones, etc. deben coincidir con studio/remotion/mundos/*.ts
(tests/test_styles.py lo comprueba).
"""

from __future__ import annotations

import re

CARICATURA = "caricatura"

ESCENAS = {
    "craft": {
        "pradera": "Pradera", "aldea": "Aldea", "cueva": "Cueva con minerales", "infierno": "Mundo de lava",
        "nieve": "Montaña nevada", "desierto": "Desierto", "noche": "Noche con antorchas",
        "casa": "Casa de madera", "cielo": "Islas flotantes", "piramide": "Pirámide maya", "cenote": "Cenote",
    },
    "blocks": {
        "parque": "Parque", "ciudad": "Ciudad", "cuarto": "Cuarto gamer", "escuela": "Escuela",
        "laboratorio": "Laboratorio", "sala": "Sala de la casa", "espacio": "Espacio", "volcan": "Volcán", "playa": "Playa",
        "plaza": "Plaza de Yucatán", "cenote": "Cenote",
    },
}
ESCENAS[CARICATURA] = ESCENAS["blocks"]  # los mismos lugares, entintados

STYLES: list[dict] = [
    {"id": "craft", "name": "Mundo de cubos", "family": "craft", "ref": "Tipo Minecraft",
     "desc": "Historia con personaje pixelado en un mundo de bloques. Ideal para «¿qué pasaría si...?»."},
    {"id": "blocks", "name": "Bloques de juguete", "family": "blocks", "ref": "Tipo Roblox",
     "desc": "Muñecos de plástico con cara de tinta en sets de colores. Ideal para humor e historias."},
    {"id": "craft_parkour", "name": "Parkour de cubos", "family": "craft", "ref": "Tipo Minecraft",
     "desc": "Tu personaje salta sin parar mientras cuentas la historia. Ideal para relatos y retención."},
    {"id": "blocks_obby", "name": "Obby de colores", "family": "blocks", "ref": "Tipo Roblox",
     "desc": "Carrera de obstáculos sobre lava mientras narras. Ideal para tops, retos y confesiones."},
    {"id": CARICATURA, "name": "Caricatura 3D", "family": CARICATURA, "ref": "Clásico del canal",
     "desc": "Tu personaje dibujado a mano en un mundo con línea de plumón. Ideal para curiosidades y datos."},
]
STYLE_BY_ID = {s["id"]: s for s in STYLES}

ACCIONES = {
    "hablar": "Hablar", "caminar": "Caminar", "correr": "Correr", "saltar": "Saltar", "senalar": "Señalar",
    "picar": "Picar", "celebrar": "Celebrar", "asustado": "Asustarse", "pensar": "Pensar", "bailar": "Bailar",
    "caer": "Caer del cielo", "volar": "Volar", "mostrar": "Mostrar el objeto", "encoger": "Encogerse de hombros",
    "reir": "Morirse de risa", "llorar": "Llorar", "desmayo": "Desmayarse", "facepalm": "Mano en la cara",
    "explotar": "Le explota la cabeza", "atacar": "Atacar con espada", "jugar": "Jugar con el control",
}
EXPRESIONES = {
    "feliz": "Feliz", "risa": "Risa", "sorpresa": "Sorpresa", "miedo": "Miedo", "enojo": "Enojo",
    "triste": "Triste", "pensando": "Pensando", "neutral": "Neutral", "harto": "Harto", "llanto": "Llanto", "guino": "Guiño",
}
CAMARAS = {
    "frente": "Frente", "orbita": "Órbita", "baja": "Desde abajo", "cenital": "Desde arriba",
    "primer_plano": "Primer plano", "lejos": "Plano abierto", "vertigo": "Vértigo", "giro": "Giro rápido", "holandesa": "Inclinada",
}
TRANSICIONES = {
    "corte": "Corte directo", "barrido": "Barrido", "zoom": "Zoom", "bloques": "Bloques", "destello": "Destello", "glitch": "Interferencia",
}
EFECTOS = {
    "ninguno": "Sin efecto", "confeti": "Confeti", "explosion": "Explosión", "terremoto": "Terremoto", "congelar": "Congelar el momento",
    "lluvia": "Lluvia", "corazones": "Corazones", "dinero": "Lluvia de billetes", "velocidad": "Velocidad", "foco": "Reflector",
}
ANIMOS = {
    "travieso": "Travieso", "fiesta": "Fiesta", "suspenso": "Suspenso", "epico": "Épico", "phonk": "Phonk", "tierno": "Tierno", "retro": "Retro 8 bits",
}
ANIMO_DE = {"craft_parkour": "phonk", "blocks_obby": "retro"}  # música si el guion no la pide
COMPAS = {
    "ninguno": "Nadie", "amigo": "Amigo", "amiga": "Amiga", "zombi": "Zombi", "esqueleto": "Esqueleto",
    "robot": "Robot", "villano": "Villano", "gelatina": "Gelatina", "gato": "Gato", "perro": "Perro", "dragon": "Dragón",
}
OBJETOS = (
    "diamante corazon estrella moneda dinero trofeo espada pico cofre dinamita pocion fuego calavera llave "
    "libro pastel comida computadora teclado celular reloj cerebro cohete bomba pregunta alerta "
    "control corona camara microfono casa carro pizza refresco balon foco regalo fantasma escudo candado planeta "
    "luna sol avion huevo tele mapa hueso nube equis palomita microbio inodoro"
).split()
_CON_ACENTO = {"corazon": "corazón", "pocion": "poción", "camara": "cámara", "microfono": "micrófono", "balon": "balón", "avion": "avión"}
COLORES = ["#ffd23f", "#ff5e57", "#7cff6b", "#5ef2ff", "#ff8ad4"]
HEROE = {"shirt": "#6b38d8", "pants": "#2b3350", "hair": "#3a2418", "skin": "#f0b78e"}

_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def catalog() -> dict:
    """Lo que necesita la interfaz para pintar selectores."""
    return {"styles": STYLES, "scenes": ESCENAS, "actions": ACCIONES, "exprs": EXPRESIONES,
            "cameras": CAMARAS, "buddies": COMPAS, "props": {p: _CON_ACENTO.get(p, p).capitalize() for p in OBJETOS}, "hero": HEROE,
            "transitions": TRANSICIONES, "effects": EFECTOS, "moods": ANIMOS}


def es_carrera(style: str | None) -> bool:
    return style in ("craft_parkour", "blocks_obby")


# Guiones guardados cuando Caricatura usaba otro motor: se abren con lo más parecido de este
_ANTES = {
    "theme": ("scene", {"gamer": "cuarto", "espacio": "espacio", "ciencia": "laboratorio", "ciudad": "ciudad", "casa": "sala"}),
    "character_expr": ("expr", {"grin": "feliz", "laugh": "risa", "shock": "sorpresa", "nervous": "miedo", "shout": "enojo",
                                "pained": "triste", "relief": "guino", "neutral": "neutral"}),
}
_OBJETO_ANTES = {"pc": "computadora", "monstruo": "fantasma", "microbios": "microbio", "limpieza": "estrella"}


def _pick(value: object, options, default: str) -> str:
    v = str(value or "").strip().lower()
    return v if v in options else default


def _color(value: object, default: str) -> str:
    v = str(value or "").strip()
    return v if _HEX.match(v) else default


def _variar(shots: list[dict]) -> None:
    """Dos tomas seguidas no usan la misma cámara, y un cambio de lugar no entra con un corte seco."""
    giros = ("zoom", "bloques", "barrido")
    n = 0
    for i, (a, b) in enumerate(zip(shots, shots[1:])):
        if b["camera"] == a["camera"]:
            sig = shots[i + 2]["camera"] if i + 2 < len(shots) else ""
            b["camera"] = next(c for c in ("frente", "primer_plano", "orbita", "holandesa", "baja") if c not in (a["camera"], sig))
        if not b["transition"]:
            b["transition"] = giros[n % 3] if b["scene"] != a["scene"] else "corte"
            n += b["scene"] != a["scene"]
        if b["transition"] != "corte" and b["transition"] == a["transition"]:
            b["transition"] = giros[(giros.index(b["transition"]) + 1) % 3] if b["transition"] in giros else "corte"
    shots[0]["transition"] = "corte"


def _variar_colores(shots: list[dict]) -> None:
    """La IA suele repetir un solo color: acerca cada uno a la paleta del canal, sin repetirlo en tomas vecinas."""
    rgb = lambda c: [int(c[k:k + 2], 16) for k in (1, 3, 5)]  # noqa: E731
    usados: list[str] = []
    for s in shots:
        c = min(COLORES, key=lambda x: sum((a - b) ** 2 for a, b in zip(rgb(x), rgb(s["marca_color"]))))
        if c in usados[-2:]:
            c = min((x for x in COLORES if x not in usados[-2:]), key=usados.count)
        usados.append(c)
        s["marca_color"] = c


def normalize_spec(spec: dict, style: str) -> dict:
    """Corrige un guion (del LLM o editado a mano) para que el motor 3D siempre pueda dibujarlo."""
    if not str(spec.get("script_text") or "").strip():
        raise ValueError("El guion está vacío: escribe el texto narrado.")
    spec["style"] = style
    spec["animo"] = _pick(spec.get("animo"), ANIMOS, ANIMO_DE.get(style, "travieso"))
    scenes = ESCENAS[STYLE_BY_ID[style]["family"]]
    names = list(scenes)
    hero = spec.get("hero") if isinstance(spec.get("hero"), dict) else {}
    spec["hero"] = {k: _color(hero.get(k), d) for k, d in HEROE.items()}
    raw = [s for s in (spec.get("shots") or []) if isinstance(s, dict)][:10] or [{}]
    actions, cams = list(ACCIONES), list(CAMARAS)
    shots = []
    for i, s in enumerate(raw):
        for antes, (campo, tabla) in _ANTES.items():
            if antes in s and campo not in s:
                s[campo] = tabla.get(s.pop(antes))
        props = s.get("props")
        props = [_OBJETO_ANTES.get(p, p) for p in props if isinstance(p, str)] if isinstance(props, list) else []
        shots.append({
            "trigger_word": "" if i == 0 else str(s.get("trigger_word") or "").strip(),
            "n_palabra": s["n_palabra"] if i and type(s.get("n_palabra")) is int else None,
            "scene": _pick(s.get("scene"), scenes, shots[-1]["scene"] if shots else names[0]),
            "action": _pick(s.get("action"), ACCIONES, actions[i % 3]),
            "expr": _pick(s.get("expr"), EXPRESIONES, "feliz"),
            "camera": _pick(s.get("camera"), CAMARAS, cams[i % len(cams)]),
            "buddy": _pick(s.get("buddy"), COMPAS, "ninguno"),
            "props": list(dict.fromkeys(p for p in props if p in OBJETOS))[:3],
            "transition": _pick(s.get("transition"), TRANSICIONES, ""),
            "effect": _pick(s.get("effect"), EFECTOS, "ninguno"),
            "punch": str(s.get("punch") or "").strip()[:30],
            "marca_text": str(s.get("marca_text") or "").strip()[:24],
            "marca_sub": str(s.get("marca_sub") or "").strip()[:34],
            "marca_color": _color(s.get("marca_color"), COLORES[i % len(COLORES)]),
        })
    if not spec.get("revisado"):
        _variar(shots)
        _variar_colores(shots)
    for s in shots:
        s["transition"] = s["transition"] or "corte"
    spec["shots"], spec["revisado"] = shots, True
    return spec
