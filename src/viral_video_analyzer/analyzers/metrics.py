"""Cálculo de métricas de rendimiento de un video."""

from __future__ import annotations

from datetime import date

from ..config import NicheConfig
from ..models import VideoMeta


def engagement_rate(views: int | None, likes: int | None, comments: int | None) -> float | None:
    """(likes + comentarios) / vistas. None si no hay vistas."""
    if not views or views <= 0:
        return None
    return round(((likes or 0) + (comments or 0)) / views, 6)


def age_days(upload_date: date | None, today: date | None = None) -> int | None:
    if upload_date is None:
        return None
    today = today or date.today()
    return max((today - upload_date).days, 0)


def views_per_day(views: int | None, upload_date: date | None, today: date | None = None) -> float | None:
    """Vistas promedio por día desde la publicación (mínimo 1 día para evitar división por 0)."""
    days = age_days(upload_date, today)
    if days is None or views is None:
        return None
    return round(views / max(days, 1), 2)


def enrich(video: VideoMeta, today: date | None = None) -> VideoMeta:
    video.engagement_rate = engagement_rate(video.views, video.likes, video.comments)
    video.views_per_day = views_per_day(video.views, video.upload_date, today)
    return video


def is_viral(video: VideoMeta, niche: NicheConfig, today: date | None = None) -> bool:
    """Un Short es viral si supera las vistas mínimas, el ritmo mínimo y no es demasiado viejo."""
    if video.views < niche.min_views:
        return False
    vpd = video.views_per_day
    if vpd is None:
        vpd = views_per_day(video.views, video.upload_date, today)
    if vpd is not None and vpd < niche.min_views_per_day:
        return False
    days = age_days(video.upload_date, today)
    if days is not None and days > niche.max_age_days:
        return False
    return True


def virality_score(video: VideoMeta) -> float:
    """Puntaje para ordenar: ritmo de vistas ponderado por engagement."""
    vpd = video.views_per_day or 0.0
    er = video.engagement_rate or 0.0
    return round(vpd * (1 + 10 * er), 2)
