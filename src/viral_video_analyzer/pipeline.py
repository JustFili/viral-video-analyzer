"""Orquestación de las etapas del flujo."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field

from rich.console import Console

from .analyzers.comparative import analyze_video
from .analyzers.llm import LLMError
from .analyzers.metrics import enrich, is_viral, virality_score
from .collectors.factory import build_collector
from .config import Settings
from .memory.db import Database
from .models import VideoAnalysis, VideoMeta

log = logging.getLogger(__name__)
console = Console()


@dataclass
class CollectStats:
    niche_collected: int = 0
    niche_viral: int = 0
    reference_collected: int = 0
    transcripts_ok: int = 0
    transcripts_missing: int = 0
    viral_ids: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        return self.__dict__.copy()


def collect(settings: Settings, db: Database, niche: bool = True, references: bool = True,
            collector=None) -> CollectStats:
    """Recolecta Shorts del nicho y de los canales de referencia, calcula métricas y guarda."""
    collector = collector or build_collector(settings)
    stats = CollectStats()
    batches: list[tuple[str, list[VideoMeta]]] = []

    if references:
        with console.status("Recolectando Shorts de los canales de referencia..."):
            batches.append(("reference", collector.collect_references()))
    if niche:
        with console.status("Buscando Shorts virales del nicho..."):
            batches.append(("niche", collector.collect_niche()))

    for source, videos in batches:
        for v in videos:
            enrich(v)
            db.upsert_video(v)
            if v.transcript_status == "ok":
                stats.transcripts_ok += 1
            else:
                stats.transcripts_missing += 1
            if source == "reference":
                stats.reference_collected += 1
            else:
                stats.niche_collected += 1
                if is_viral(v, settings.channels.niche):
                    stats.niche_viral += 1
                    stats.viral_ids.append(v.video_id)
    return stats


def pending_viral(settings: Settings, db: Database, limit: int | None = None) -> list[VideoMeta]:
    """Videos virales del nicho que aún no han sido analizados, ordenados por virality_score."""
    done = db.analyzed_ids()
    candidates = [
        v for v in db.list_videos("niche")
        if v.video_id not in done and is_viral(v, settings.channels.niche)
    ]
    candidates.sort(key=virality_score, reverse=True)
    return candidates[: limit or settings.max_analyses_per_run]


def reference_sample(settings: Settings, db: Database) -> list[VideoMeta]:
    """Muestra balanceada de videos de referencia (mejores y peores de cada canal)."""
    refs = db.list_videos("reference")
    by_channel: dict[str, list[VideoMeta]] = {}
    for v in refs:
        by_channel.setdefault(v.channel_handle or v.channel, []).append(v)
    n = max(settings.reference_sample, 1)
    per_channel = max(n // max(len(by_channel), 1), 1)
    sample: list[VideoMeta] = []
    for videos in by_channel.values():
        videos.sort(key=lambda x: x.views_per_day or 0, reverse=True)
        with_tx = [v for v in videos if v.has_transcript] or videos
        top = with_tx[: (per_channel + 1) // 2]
        bottom = [v for v in reversed(with_tx) if v not in top][: per_channel // 2]
        sample += top + bottom
    return sample[:n]


def analyze(settings: Settings, db: Database, llm, limit: int | None = None,
            on_analysis=None) -> list[VideoAnalysis]:
    """Analiza con el LLM los videos virales pendientes y guarda cada resultado en SQLite.

    `on_analysis(analysis)` se llama tras cada análisis guardado (p. ej. para el playbook).
    """
    targets = pending_viral(settings, db, limit)
    if not targets:
        console.print("[yellow]No hay videos virales pendientes de analizar.[/]")
        return []
    references = reference_sample(settings, db)
    ref_ids = [r.video_id for r in references]
    channels = [c.clean_handle for c in settings.channels.reference_channels]
    template = settings.prompts_dir / "analyze_video.md"

    results: list[VideoAnalysis] = []
    for i, video in enumerate(targets, 1):
        console.print(f"[cyan]({i}/{len(targets)})[/] Analizando [bold]{video.title[:70]}[/] ...")
        try:
            analysis = analyze_video(llm, template, video, references, channels)
        except LLMError as exc:
            console.print(f"  [red]Error de análisis:[/] {exc}")
            continue
        db.save_analysis(analysis, llm.provider, llm.model, ref_ids)
        if on_analysis:
            on_analysis(analysis)
        results.append(analysis)
        console.print(f"  [green]OK[/] gancho: {analysis.hook.technique} | {len(analysis.rules)} reglas")
    return results
