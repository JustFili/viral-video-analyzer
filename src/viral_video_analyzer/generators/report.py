"""Reporte en Markdown de una corrida."""

from __future__ import annotations

from pathlib import Path

from ..analyzers.metrics import is_viral, virality_score
from ..config import Settings
from ..memory.db import Database
from ..memory.playbook import top_rules
from ..models import VideoAnalysis, utcnow


def _pct(x: float | None) -> str:
    return f"{x * 100:.2f}%" if x is not None else "n/d"


def _num(x: float | int | None) -> str:
    return f"{x:,.0f}" if x is not None else "n/d"


def build_report(settings: Settings, db: Database, playbook: dict,
                 analyses: list[VideoAnalysis] | None = None,
                 stats: dict | None = None, next_video_path: Path | list[Path] | None = None) -> str:
    now = utcnow()
    niche = [v for v in db.list_videos("niche") if is_viral(v, settings.channels.niche)]
    niche.sort(key=virality_score, reverse=True)
    refs = db.list_videos("reference")
    if analyses is None:
        analyses = [a for a, _ in db.recent_analyses(10)]

    out = [f"# Reporte de Shorts virales — {now:%Y-%m-%d %H:%M} UTC", ""]

    if stats:
        out += ["## Resumen de la corrida", "",
                f"- Shorts del nicho recolectados: **{stats.get('niche_collected', 0)}** "
                f"(virales: **{stats.get('niche_viral', 0)}**)",
                f"- Shorts de referencia actualizados: **{stats.get('reference_collected', 0)}**",
                f"- Transcripciones OK / faltantes: {stats.get('transcripts_ok', 0)} / "
                f"{stats.get('transcripts_missing', 0)}",
                f"- Videos analizados con LLM: **{len(analyses)}**", ""]

    out += ["## Top virales del nicho", "",
            "| # | Video | Canal | Vistas | Vistas/día | ER | Subs |", "|---|---|---|---|---|---|---|"]
    for i, v in enumerate(niche[:15], 1):
        title = v.title.replace("|", "/")[:60]
        out.append(f"| {i} | [{title}]({v.url}) | {v.channel} | {_num(v.views)} | "
                   f"{_num(v.views_per_day)} | {_pct(v.engagement_rate)} | {v.transcript_status} |")
    if not niche:
        out.append("| – | Aún no hay virales que cumplan los filtros | | | | | |")
    out.append("")

    out += ["## Tus canales de referencia", ""]
    by_ch: dict[str, list] = {}
    for v in refs:
        by_ch.setdefault(v.channel_handle or v.channel, []).append(v)
    for ch, vids in by_ch.items():
        vpd = [v.views_per_day for v in vids if v.views_per_day is not None]
        ers = [v.engagement_rate for v in vids if v.engagement_rate is not None]
        out.append(f"- **@{ch}**: {len(vids)} Shorts · vistas/día promedio "
                   f"{_num(sum(vpd) / len(vpd) if vpd else None)} · ER promedio "
                   f"{_pct(sum(ers) / len(ers) if ers else None)}")
    if not by_ch:
        out.append("- Sin datos de referencia todavía.")
    out.append("")

    if analyses:
        out += ["## Análisis de esta corrida", ""]
        for a in analyses:
            v = db.get_video(a.video_id)
            title = v.title if v else a.video_id
            out += [f"### [{title}]({v.url if v else ''})", "",
                    f"_{a.summary}_", "",
                    f"- **Gancho:** “{a.hook.text}” — {a.hook.technique} ({a.hook.score}/10)",
                    f"- **Ritmo:** {a.structure.pacing}"]
            if a.gaps:
                out.append("- **Brechas vs. tus videos:**")
                out += [f"  - ({g.impact}) {g.aspect}: {g.viral_does}" for g in a.gaps]
            if a.rules:
                out.append("- **Reglas:**")
                out += [f"  - [{r.category}·P{r.priority}] {r.rule}" for r in a.rules]
            out.append("")

    out += [f"## Playbook acumulado (top 10 de {len(playbook.get('rules', {}))} reglas, "
            f"{playbook.get('total_videos_analyzed', 0)} videos)", "",
            "| # | Regla | Categoría | Frecuencia | Score |", "|---|---|---|---|---|"]
    for i, r in enumerate(top_rules(playbook, 10), 1):
        out.append(f"| {i} | {r['rule']} | {r['category']} | {r['frequency']} | {r['score']} |")
    out.append("")

    if next_video_path:
        paths = next_video_path if isinstance(next_video_path, list) else [next_video_path]
        out += ["## Próximos guiones", ""]
        for p in paths:
            out.append(f"- Generados en `{p.relative_to(settings.root).as_posix()}`.")
        out.append("")
    return "\n".join(out)


def write_report(settings: Settings, content: str) -> Path:
    settings.reports_dir.mkdir(parents=True, exist_ok=True)
    path = settings.reports_dir / f"report_{utcnow():%Y-%m-%d_%H%M}.md"
    path.write_text(content, encoding="utf-8")
    (settings.reports_dir / "latest.md").write_text(content, encoding="utf-8")
    return path
