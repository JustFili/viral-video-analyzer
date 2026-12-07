"""Análisis comparativo: video viral vs. videos de los canales de referencia."""

from __future__ import annotations

from pathlib import Path

from pydantic import ValidationError

from ..models import VideoAnalysis, VideoMeta
from .llm import LLMClient, LLMError, render_prompt

NO_TRANSCRIPT = "(Sin transcripción disponible: analiza a partir del título, descripción y métricas.)"


def _fmt_num(value: float | int | None, pct: bool = False) -> str:
    if value is None:
        return "n/d"
    if pct:
        return f"{value * 100:.2f}%"
    return f"{value:,.0f}"


def format_video(v: VideoMeta, max_transcript_chars: int = 3500) -> str:
    transcript = v.transcript if v.has_transcript else NO_TRANSCRIPT
    if len(transcript) > max_transcript_chars:
        transcript = transcript[:max_transcript_chars] + "\n[...transcripción recortada...]"
    return (
        f"- ID: {v.video_id}\n"
        f"- Título: {v.title}\n"
        f"- Canal: {v.channel} (@{v.channel_handle or 'n/d'})\n"
        f"- Duración: {v.duration or 'n/d'} s | Publicado: {v.upload_date or 'n/d'}\n"
        f"- Vistas: {_fmt_num(v.views)} | Likes: {_fmt_num(v.likes)} | "
        f"Comentarios: {_fmt_num(v.comments)}\n"
        f"- Engagement rate: {_fmt_num(v.engagement_rate, pct=True)} | "
        f"Vistas/día: {_fmt_num(v.views_per_day)}\n"
        f"- Descripción: {(v.description or '')[:400]}\n"
        f"- Transcripción ({v.transcript_lang or 'n/d'}):\n{transcript}\n"
    )


def build_prompt(template: Path, viral: VideoMeta, references: list[VideoMeta],
                 reference_channels: list[str]) -> str:
    refs = "\n".join(
        f"### Referencia {i}\n{format_video(r, max_transcript_chars=1500)}"
        for i, r in enumerate(references, 1)
    ) or "(Aún no hay videos de referencia recolectados.)"
    return render_prompt(
        template,
        video_id=viral.video_id,
        viral_video=format_video(viral),
        reference_videos=refs,
        reference_channels=", ".join(f"@{c}" for c in reference_channels) or "n/d",
    )


def analyze_video(llm: LLMClient, template: Path, viral: VideoMeta,
                  references: list[VideoMeta], reference_channels: list[str]) -> VideoAnalysis:
    prompt = build_prompt(template, viral, references, reference_channels)
    data = llm.complete_json(prompt)
    data["video_id"] = viral.video_id  # el ID manda, aunque el modelo lo cambie
    try:
        analysis = VideoAnalysis.model_validate(data)
    except ValidationError as exc:
        raise LLMError(f"El JSON del LLM no cumple el esquema: {exc}") from exc
    analysis.rules = [r for r in analysis.rules if r.rule.strip()]
    return analysis
