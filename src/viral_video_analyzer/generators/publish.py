"""Kit de publicación: título, descripción y hashtags apoyados en los videos analizados."""

from __future__ import annotations

import math
import re
import unicodedata
from collections import defaultdict
from pathlib import Path
from statistics import median

from ..analyzers.llm import LLMClient, render_prompt
from ..config import Settings
from ..memory.playbook import top_rules
from ..models import VideoMeta, utcnow
from .next_video import CHANNEL_CONTEXT, format_rules

# Etiquetas de alcance general: no describen el tema, así que se usa como mucho una.
GENERIC = {"shorts", "short", "viral", "fyp", "foryou", "foryoupage", "parati", "youtubeshorts",
           "shortvideo", "shortsvideo", "trending", "tiktok", "reels", "virales", "shortsfeed", "ytshorts", "viralshort", "viralshorts"}
DEFAULTS = {"zacilingua": ["maya", "yucatan", "lenguamaya"], "justfilii": ["curiosidades", "sabiasque", "gaming"]}
# Consultas del nicho que corresponden a cada canal
NICHE_HINTS = {"zacilingua": ("maya", "idioma", "yucat"), "justfilii": ("sabias", "videojuego", "animaci", "gaming")}


def fold(text: str) -> str:
    s = unicodedata.normalize("NFKD", text.lower())
    return "".join(c for c in s if not unicodedata.combining(c))


def clean_tag(tag: object) -> str:
    return re.sub(r"\W", "", str(tag).lower())


def video_hashtags(v: VideoMeta) -> set[str]:
    return {t.lower() for t in re.findall(r"#(\w{2,30})", f"{v.title} {v.description}") if not t.isdigit()}


def channel_videos(videos: list[VideoMeta], channel: str) -> list[VideoMeta]:
    hints = NICHE_HINTS.get(channel, ())
    out = [v for v in videos if (v.source == "niche" and any(h in fold(v.query or "") for h in hints))
           or (v.source == "reference" and fold(v.channel_handle or "") == channel)]
    return out or videos


def rank_hashtags(videos: list[VideoMeta], limit: int = 40) -> list[dict]:
    """Ordena hashtags por vistas/día. Acerca al promedio general los que tienen pocos videos."""
    seen: dict[str, dict] = {}
    names: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    logs = [math.log10(1 + (v.views_per_day or 0)) for v in videos]
    base = sum(logs) / len(logs) if logs else 0.0
    for v, lg in zip(videos, logs):
        keys = set()
        for t in video_hashtags(v):
            names[fold(t)][t] += 1
            keys.add(fold(t))
        for k in keys:
            row = seen.setdefault(k, {"logs": [], "vpd": [], "channels": set()})
            row["logs"].append(lg)
            row["vpd"].append(v.views_per_day or 0)
            row["channels"].add(v.channel_handle or v.channel)
    out = []
    for k, r in seen.items():
        n = len(r["logs"])
        # De un solo canal suele ser su marca, no una tendencia; en otro alfabeto no sirve a esta audiencia
        if len(r["channels"]) < 2 or not k.isascii():
            continue
        score = (sum(r["logs"]) + 3 * base) / (n + 3) * (1 + 0.12 * math.log2(n))
        out.append({"tag": max(names[k], key=lambda t: names[k][t]), "videos": n,
                    "median_vpd": round(median(r["vpd"])), "score": round(score, 3), "generic": k in GENERIC})
    out.sort(key=lambda d: (-d["score"], d["tag"]))
    return out[:limit]


def _fit_title(title: str, limit: int = 70) -> str:
    title = re.sub(r"\s+", " ", re.sub(r"#\w+", "", title)).strip()
    return title if len(title) <= limit else title[: limit - 1].rsplit(" ", 1)[0].rstrip(" ,;:") + "…"


def build_publish_kit(settings: Settings, videos: list[VideoMeta], playbook: dict, channel: str,
                      title: str, script: str, llm: LLMClient | None = None) -> dict:
    """Devuelve el kit. Si no hay LLM o falla, usa solo los datos medidos y lo indica en `source`."""
    pool = channel_videos(videos, channel)
    ranked = rank_hashtags(pool)
    stats = {fold(r["tag"]): r for r in ranked}
    data: dict = {}
    warning = None
    if llm is not None:
        best = sorted(pool, key=lambda v: v.views_per_day or 0, reverse=True)[:12]
        prompt = render_prompt(
            settings.prompts_dir / "publish_kit.md",
            channel_context=CHANNEL_CONTEXT.get(channel, channel),
            title=title, script=script or "(sin guion: guíate por el título)",
            top_titles="\n".join(f"- {v.title} ({v.views_per_day or 0:,.0f} vistas/día)" for v in best) or "(sin datos)",
            hashtags="\n".join(f"- {r['tag']}: {r['videos']} videos, mediana {r['median_vpd']:,} vistas/día"
                               for r in ranked if not r["generic"]) or "(sin datos)",
            rules=format_rules(top_rules(playbook, 8)),
        )
        try:
            data = llm.complete_json(prompt)
        except Exception as exc:  # el video ya existe: nunca perderlo por el texto
            busy = re.search(r"HTTP (429|5\d\d)|timed out", str(exc))
            why = "está saturada" if busy else "no respondió bien"
            warning = f"La IA {why}, así que este kit usa solo los datos medidos. Prueba «Otra opción» en unos minutos."

    chosen = data.get("hashtags") if isinstance(data.get("hashtags"), list) else []
    if not chosen:
        words = fold(f"{title} {script}")
        chosen = [r["tag"] for r in ranked if not r["generic"] and len(r["tag"]) > 3 and fold(r["tag"]) in words][:4]
        chosen += DEFAULTS.get(channel, [])
    tags, used = [], set()
    for raw in chosen:
        t = clean_tag(raw)
        k = fold(t)
        if len(t) < 2 or k in used or k in GENERIC:
            continue
        used.add(k)
        s = stats.get(k)
        tags.append({"tag": t, "measured": bool(s), "videos": s["videos"] if s else 0,
                     "median_vpd": s["median_vpd"] if s else 0})
    tags = tags[:7]
    # Primero los medidos con más vistas/día: YouTube muestra solo los 3 primeros junto al título
    tags.sort(key=lambda d: (not d["measured"], -d["median_vpd"]))
    g = stats.get("shorts")
    tags.append({"tag": "shorts", "measured": bool(g), "videos": g["videos"] if g else 0,
                 "median_vpd": g["median_vpd"] if g else 0})

    final = _fit_title(str(data.get("title") or title))
    with_tags = final
    for t in tags[:3]:
        if len(with_tags) + len(t["tag"]) + 2 <= 100:  # límite de YouTube
            with_tags += f" #{t['tag']}"
    alts = data.get("alternatives") if isinstance(data.get("alternatives"), list) else []
    return {
        "channel": channel, "title": final, "title_with_tags": with_tags,
        "alternatives": [_fit_title(str(a)) for a in alts if str(a).strip()][:3],
        "description": str(data.get("description") or "").strip(),
        "hashtags": tags, "why": str(data.get("why") or "").strip(),
        "analyzed_videos": len(pool), "source": "ia+datos" if data else "datos",
        "warning": warning, "created_at": utcnow().isoformat(),
    }


def kit_path(settings: Settings, video: Path) -> Path:
    name = re.sub(r"[^\w\- ]", "_", f"{video.parent.parent.name}_{video.stem}")
    return settings.data_dir / "publish_kits" / f"{name}.json"
