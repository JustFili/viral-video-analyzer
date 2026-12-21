"""Generador de ganchos y guiones para los próximos videos a partir del playbook."""

from __future__ import annotations

import json
from pathlib import Path

from ..analyzers.llm import LLMClient, render_prompt
from ..config import Settings
from ..memory.playbook import top_rules
from ..models import utcnow

CHANNEL_CONTEXT = {
    "zacilingua": (
        "Zacilingua (TikTok/Shorts): enfocado exclusivamente en el traductor de maya yucateco "
        "(palabras, frases, pronunciación y expresiones en maya de forma rápida y divertida)."
    ),
    "justfilii": (
        "JustFilii (YouTube/TikTok): contenido de entretenimiento en general "
        "(curiosidades, '¿qué pasaría si...?', retos, gaming y shorts dinámicos o animados; "
        "no es canal de idiomas ni de traductor en maya)."
    ),
}


def format_rules(rules: list[dict]) -> str:
    if not rules:
        return "(El playbook aún está vacío: usa buenas prácticas de Shorts y dilo en rules_applied.)"
    return "\n".join(
        f"{i}. [{r['category']}] {r['rule']} (visto en {r['frequency']} virales, "
        f"prioridad media {r['avg_priority']}, score {r['score']})"
        for i, r in enumerate(rules, 1)
    )


def build_prompt(template: Path, rules: list[dict], channel: str, topic: str | None,
                 n_ideas: int) -> str:
    return render_prompt(
        template,
        rules=format_rules(rules),
        channel=channel,
        channel_context=CHANNEL_CONTEXT.get(channel.lower().lstrip("@"), channel),
        topic=topic or "(libre)",
        n_ideas=str(n_ideas),
    )


def ideas_to_markdown(data: dict, channel: str, topic: str | None, rules: list[dict]) -> str:
    lines = [
        f"# Próximos videos — {channel}",
        "",
        f"_Generado: {utcnow().isoformat()} · Tema: {topic or 'libre'} · "
        f"Reglas usadas del playbook: {len(rules)}_",
        "",
    ]
    for i, idea in enumerate(data.get("ideas", []), 1):
        lines += [f"## {i}. {idea.get('title', 'Sin título')}", "", "**Opciones de gancho (0-3 s):**", ""]
        for h in idea.get("hook_options", []):
            lines.append(f"- {h.get('text', '')} _({h.get('technique', '')})_")
        lines += ["", "| Bloque | Seg. | Voz en off | Texto en pantalla | Visual |",
                  "|---|---|---|---|---|"]
        for b in idea.get("script", []):
            def cell(k: str) -> str:
                return str(b.get(k, "")).replace("|", "/").replace("\n", " ")
            lines.append(
                f"| {cell('block')} | {b.get('start_sec', '')}-{b.get('end_sec', '')} | "
                f"{cell('voiceover')} | {cell('on_screen_text')} | {cell('visual')} |"
            )
        lines += ["", f"**CTA:** {idea.get('cta', '')}", "", "**Reglas aplicadas:**", ""]
        lines += [f"- {r}" for r in idea.get("rules_applied", [])]
        lines += ["", f"**Caption:** {idea.get('caption', '')}",
                  "", " ".join(idea.get("hashtags", [])), ""]
    return "\n".join(lines)


def generate_next_video(llm: LLMClient, settings: Settings, playbook: dict,
                        channel: str = "zacilingua", topic: str | None = None,
                        n_ideas: int = 3, n_rules: int = 12) -> tuple[Path, dict]:
    rules = top_rules(playbook, n_rules)
    prompt = build_prompt(settings.prompts_dir / "apply_learnings.md", rules, channel, topic, n_ideas)
    data = llm.complete_json(prompt)

    settings.outputs_dir.mkdir(parents=True, exist_ok=True)
    stamp = utcnow().strftime("%Y%m%d_%H%M%S")
    base = settings.outputs_dir / f"next_video_{channel.lstrip('@')}_{stamp}"
    base.with_suffix(".json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    md_path = base.with_suffix(".md")
    md_path.write_text(ideas_to_markdown(data, channel, topic, rules), encoding="utf-8")
    return md_path, data
