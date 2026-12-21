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
        "espacio": "Espacio", "volcan": "Volcán", "playa": "Playa", "plaza": "Plaza de Yucatán", "cenote": "Cenote",
    },
}

STYLES: list[dict] = [
    {"id": CARICATURA, "name": "Caricatura 3D", "family": CARICATURA, "ref": "Clásico del canal",
     "desc": "Personaje de tinta en un mundo 3D. Ideal para curiosidades y datos."},
    {"id": "craft", "name": "Mundo de cubos", "family": "craft", "ref": "Tipo Minecraft",
     "desc": "Historia con personaje pixelado en un mundo de bloques. Ideal para «¿qué pasaría si...?»."},
    {"id": "blocks", "name": "Bloques de juguete", "family": "blocks", "ref": "Tipo Roblox",
     "desc": "Muñecos de plástico con cara de tinta en sets de colores. Ideal para humor e historias."},
    {"id": "craft_parkour", "name": "Parkour de cubos", "family": "craft", "ref": "Tipo Minecraft",
     "desc": "Tu personaje salta sin parar mientras cuentas la historia. Ideal para relatos y retención."},
    {"id": "blocks_obby", "name": "Obby de colores", "family": "blocks", "ref": "Tipo Roblox",
     "desc": "Carrera de obstáculos sobre lava mientras narras. Ideal para tops, retos y confesiones."},
]
STYLE_BY_ID = {s["id"]: s for s in STYLES}

ACCIONES = {
    "hablar": "Hablar", "caminar": "Caminar", "correr": "Correr", "saltar": "Saltar", "senalar": "Señalar",
    "picar": "Picar", "celebrar": "Celebrar", "asustado": "Asustarse", "pensar": "Pensar", "bailar": "Bailar",
    "caer": "Caer del cielo", "volar": "Volar",
}
EXPRESIONES = {
    "feliz": "Feliz", "risa": "Risa", "sorpresa": "Sorpresa", "miedo": "Miedo", "enojo": "Enojo",
    "triste": "Triste", "pensando": "Pensando", "neutral": "Neutral",
}
CAMARAS = {
    "frente": "Frente", "orbita": "Órbita", "baja": "Desde abajo", "cenital": "Desde arriba",
    "primer_plano": "Primer plano", "lejos": "Plano abierto",
}
COMPAS = {
    "ninguno": "Nadie", "amigo": "Amigo", "amiga": "Amiga", "zombi": "Zombi", "esqueleto": "Esqueleto",
    "robot": "Robot", "villano": "Villano", "gelatina": "Gelatina", "gato": "Gato", "perro": "Perro", "dragon": "Dragón",
}
OBJETOS = (
    "diamante corazon estrella moneda dinero trofeo espada pico cofre dinamita pocion fuego calavera llave "
    "libro pastel comida computadora celular reloj cerebro cohete bomba pregunta alerta"
).split()
COLORES = ["#ffd23f", "#ff5e57", "#7cff6b", "#5ef2ff", "#ff8ad4"]
HEROE = {"shirt": "#6b38d8", "pants": "#2b3350", "hair": "#3a2418", "skin": "#f0b78e"}

_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def catalog() -> dict:
    """Lo que necesita la interfaz para pintar selectores."""
    return {"styles": STYLES, "scenes": ESCENAS, "actions": ACCIONES, "exprs": EXPRESIONES,
            "cameras": CAMARAS, "buddies": COMPAS, "props": OBJETOS, "hero": HEROE}


def is_mundo(style: str | None) -> bool:
    return STYLE_BY_ID.get(style or "", {}).get("family") in ESCENAS


def _pick(value: object, options, default: str) -> str:
    v = str(value or "").strip().lower()
    return v if v in options else default


def _color(value: object, default: str) -> str:
    v = str(value or "").strip()
    return v if _HEX.match(v) else default


def normalize_spec(spec: dict, style: str) -> dict:
    """Corrige un guion (del LLM o editado a mano) para que el motor 3D siempre pueda dibujarlo."""
    if not str(spec.get("script_text") or "").strip():
        raise ValueError("El guion está vacío: escribe el texto narrado.")
    spec["style"] = style
    if not is_mundo(style):
        return spec
    scenes = ESCENAS[STYLE_BY_ID[style]["family"]]
    names = list(scenes)
    hero = spec.get("hero") if isinstance(spec.get("hero"), dict) else {}
    spec["hero"] = {k: _color(hero.get(k), d) for k, d in HEROE.items()}
    raw = [s for s in (spec.get("shots") or []) if isinstance(s, dict)][:10] or [{}]
    actions, cams = list(ACCIONES), list(CAMARAS)
    shots = []
    for i, s in enumerate(raw):
        props = s.get("props")
        props = props if isinstance(props, list) else []
        shots.append({
            "trigger_word": "" if i == 0 else str(s.get("trigger_word") or "").strip(),
            "scene": _pick(s.get("scene"), scenes, shots[-1]["scene"] if shots else names[0]),
            "action": _pick(s.get("action"), ACCIONES, actions[i % 3]),
            "expr": _pick(s.get("expr"), EXPRESIONES, "feliz"),
            "camera": _pick(s.get("camera"), CAMARAS, cams[i % len(cams)]),
            "buddy": _pick(s.get("buddy"), COMPAS, "ninguno"),
            "props": list(dict.fromkeys(p for p in props if p in OBJETOS))[:3],
            "marca_text": str(s.get("marca_text") or "").strip()[:24],
            "marca_sub": str(s.get("marca_sub") or "").strip()[:34],
            "marca_color": _color(s.get("marca_color"), COLORES[i % len(COLORES)]),
        })
    spec["shots"] = shots
    return spec
