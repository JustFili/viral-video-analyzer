"""CLI de viral-video-analyzer.

Uso:  vva <comando> [opciones]      (o: python -m viral_video_analyzer <comando>)
"""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

from rich.console import Console
from rich.table import Table

from . import __version__
from .analyzers.llm import LLMError, build_llm
from .config import Settings, load_settings
from .memory.db import Database
from .memory.playbook import load_playbook, save_playbook, top_rules, update_playbook

console = Console()


# ---------------------------------------------------------------- helpers
def _settings(args) -> Settings:
    s = load_settings(Path(args.root) if args.root else None)
    s.ensure_dirs()
    return s


def _require_llm(settings: Settings):
    try:
        llm = build_llm(settings)
    except LLMError as exc:
        console.print(f"[red]{exc}[/]")
        sys.exit(2)
    if llm is None:
        console.print("[red]LLM_PROVIDER=none. Configura openai o gemini en .env para este comando.[/]")
        sys.exit(2)
    return llm


def _playbook_updater(settings: Settings):
    playbook = load_playbook(settings.playbook_path)

    def on_analysis(analysis):
        update_playbook(playbook, analysis)
        save_playbook(settings.playbook_path, playbook)

    return playbook, on_analysis


# ---------------------------------------------------------------- comandos
def cmd_collect(args) -> None:
    from .pipeline import collect

    s = _settings(args)
    with Database(s.db_path) as db:
        stats = collect(s, db, niche=not args.skip_niche, references=not args.skip_references)
    console.print(
        f"[green]Recolección lista:[/] {stats.niche_collected} del nicho "
        f"({stats.niche_viral} virales), {stats.reference_collected} de referencia, "
        f"transcripciones OK {stats.transcripts_ok} / sin transcripción {stats.transcripts_missing}"
    )


def cmd_videos(args) -> None:
    s = _settings(args)
    with Database(s.db_path) as db:
        videos = db.list_videos(args.source)[: args.limit]
    t = Table(title=f"Videos ({args.source or 'todos'})")
    for col in ("ID", "Canal", "Título", "Vistas", "Vistas/día", "ER", "Subs"):
        t.add_column(col)
    for v in videos:
        t.add_row(v.video_id, v.channel[:18], v.title[:45], f"{v.views:,}",
                  f"{v.views_per_day or 0:,.0f}",
                  f"{(v.engagement_rate or 0) * 100:.2f}%", v.transcript_status)
    console.print(t)


def cmd_analyze(args) -> None:
    from .pipeline import analyze

    s = _settings(args)
    llm = _require_llm(s)
    _, on_analysis = _playbook_updater(s)
    with Database(s.db_path) as db:
        results = analyze(s, db, llm, limit=args.limit, on_analysis=on_analysis)
    console.print(f"[green]{len(results)} análisis guardados y playbook actualizado.[/]")


def cmd_playbook(args) -> None:
    s = _settings(args)
    pb = load_playbook(s.playbook_path)
    rules = top_rules(pb, args.top, args.category)
    t = Table(title=f"Playbook — {pb['total_videos_analyzed']} videos analizados")
    for col in ("#", "Regla", "Categoría", "Frec.", "Prio.", "Score"):
        t.add_column(col)
    for i, r in enumerate(rules, 1):
        t.add_row(str(i), r["rule"], r["category"], str(r["frequency"]),
                  str(r["avg_priority"]), str(r["score"]))
    console.print(t)


def cmd_next_video(args) -> None:
    from .generators.next_video import generate_next_video

    s = _settings(args)
    llm = _require_llm(s)
    pb = load_playbook(s.playbook_path)
    with console.status("Generando ganchos y guiones..."):
        path, data = generate_next_video(llm, s, pb, channel=args.channel, topic=args.topic,
                                         n_ideas=args.ideas, n_rules=args.rules)
    for idea in data.get("ideas", []):
        console.print(f"• [bold]{idea.get('title')}[/]")
        for h in idea.get("hook_options", [])[:3]:
            console.print(f"    - {h.get('text')}")
    console.print(f"[green]Guiones guardados en[/] {path}")


def cmd_report(args) -> None:
    from .generators.report import build_report, write_report

    s = _settings(args)
    with Database(s.db_path) as db:
        content = build_report(s, db, load_playbook(s.playbook_path))
    console.print(f"[green]Reporte guardado en[/] {write_report(s, content)}")


def cmd_run_auto(args) -> None:
    from .pipeline import run_auto

    s = _settings(args)
    try:
        llm = build_llm(s)
    except LLMError as exc:
        console.print(f"[red]{exc}[/]")
        sys.exit(2)
    path = run_auto(s, llm, limit=args.limit, generate=not args.no_generate,
                    channel=args.channel, collect_niche=not args.skip_niche,
                    collect_references=not args.skip_references)
    console.print(f"[bold green]Flujo completo.[/] Reporte: {path}")


def cmd_studio(args) -> None:
    s = _settings(args)  # carga .env antes de que el studio lea sus rutas
    from .studio.server import run_studio_server

    run_studio_server(s, host=args.host, port=args.port, open_browser=not args.no_open)


# ---------------------------------------------------------------- parser
def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="vva", description="Analizador de YouTube Shorts virales")
    p.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    p.add_argument("--root", help="Raíz del proyecto (por defecto, el directorio actual)")
    p.add_argument("-v", "--verbose", action="store_true")
    sub = p.add_subparsers(dest="command", required=True)

    c = sub.add_parser("collect", help="Recolectar Shorts del nicho y de los canales de referencia")
    c.add_argument("--skip-niche", action="store_true")
    c.add_argument("--skip-references", action="store_true")
    c.set_defaults(func=cmd_collect)

    c = sub.add_parser("videos", help="Listar videos guardados")
    c.add_argument("--source", choices=["niche", "reference"])
    c.add_argument("--limit", type=int, default=25)
    c.set_defaults(func=cmd_videos)

    c = sub.add_parser("analyze", help="Analizar con LLM los virales pendientes")
    c.add_argument("--limit", type=int, help="Máximo de videos (por defecto VVA_MAX_ANALYSES)")
    c.set_defaults(func=cmd_analyze)

    c = sub.add_parser("playbook", help="Ver las reglas top del playbook")
    c.add_argument("--top", type=int, default=15)
    c.add_argument("--category")
    c.set_defaults(func=cmd_playbook)

    c = sub.add_parser("next-video", help="Generar ganchos y guiones con las reglas top")
    c.add_argument("--channel", default="zacilingua")
    c.add_argument("--topic")
    c.add_argument("--ideas", type=int, default=3)
    c.add_argument("--rules", type=int, default=12, help="Cuántas reglas top usar")
    c.set_defaults(func=cmd_next_video)

    c = sub.add_parser("report", help="Generar reporte Markdown con los datos actuales")
    c.set_defaults(func=cmd_report)

    c = sub.add_parser("run-auto", help="Flujo completo: recolectar, analizar, playbook, reporte")
    c.add_argument("--limit", type=int, help="Máximo de videos a analizar")
    c.add_argument("--channel", default="zacilingua,justfilii",
                   help="Canal(es) separados por coma para los guiones generados")
    c.add_argument("--no-generate", action="store_true", help="No generar guiones al final")
    c.add_argument("--skip-niche", action="store_true")
    c.add_argument("--skip-references", action="store_true")
    c.set_defaults(func=cmd_run_auto)

    c = sub.add_parser("studio", help="Abrir la interfaz web local para generar guiones y videos")
    c.add_argument("--host", default="127.0.0.1")
    c.add_argument("--port", type=int, default=8765)
    c.add_argument("--no-open", action="store_true", help="No abrir el navegador automáticamente")
    c.set_defaults(func=cmd_studio)

    return p


def main(argv: list[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    logging.basicConfig(level=logging.DEBUG if args.verbose else logging.WARNING,
                        format="%(levelname)s %(name)s: %(message)s")
    args.func(args)


if __name__ == "__main__":
    main()
