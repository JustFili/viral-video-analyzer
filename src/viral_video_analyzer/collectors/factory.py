"""Elige el recolector según VVA_COLLECTOR."""

from __future__ import annotations

from ..config import Settings


def build_collector(settings: Settings):
    if settings.collector == "api" and settings.youtube_api_key:
        from .youtube_api import YouTubeApiCollector

        return YouTubeApiCollector(settings)
    from .ytdlp_collector import YtDlpCollector

    return YtDlpCollector(settings)
