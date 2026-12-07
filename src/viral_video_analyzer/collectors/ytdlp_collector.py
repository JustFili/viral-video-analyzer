"""Recolector de YouTube Shorts con yt-dlp (no requiere API key)."""

from __future__ import annotations

import logging
from datetime import datetime
from typing import Any, Callable

from ..config import ChannelRef, Settings
from ..models import VideoMeta
from .subtitles import fetch_subtitles

log = logging.getLogger(__name__)


def parse_upload_date(value: str | None):
    if not value:
        return None
    try:
        return datetime.strptime(value, "%Y%m%d").date()
    except ValueError:
        return None


def info_to_video(
    info: dict[str, Any],
    source: str,
    query: str | None = None,
    channel_handle: str | None = None,
) -> VideoMeta:
    handle = channel_handle or (info.get("uploader_id") or "").lstrip("@") or None
    return VideoMeta(
        video_id=info["id"],
        url=f"https://www.youtube.com/shorts/{info['id']}",
        title=info.get("title") or "",
        channel=info.get("channel") or info.get("uploader") or "",
        channel_handle=handle,
        source=source,  # type: ignore[arg-type]
        query=query,
        views=int(info.get("view_count") or 0),
        likes=info.get("like_count"),
        comments=info.get("comment_count"),
        duration=info.get("duration"),
        upload_date=parse_upload_date(info.get("upload_date")),
        description=(info.get("description") or "")[:2000],
        tags=list(info.get("tags") or [])[:30],
    )


class YtDlpCollector:
    def __init__(self, settings: Settings, ydl_factory: Callable[[dict], Any] | None = None):
        self.settings = settings
        self._ydl_factory = ydl_factory

    # ---------- yt-dlp ----------
    def _ydl(self, **extra: Any):
        opts: dict[str, Any] = {
            "quiet": True,
            "no_warnings": True,
            "skip_download": True,
            "ignoreerrors": True,
            "noprogress": True,
            **extra,
        }
        if self.settings.ytdlp_cookies_file:
            opts["cookiefile"] = self.settings.ytdlp_cookies_file
        if self._ydl_factory:
            return self._ydl_factory(opts)
        from yt_dlp import YoutubeDL

        return YoutubeDL(opts)

    def _flat_ids(self, url: str, limit: int) -> list[str]:
        with self._ydl(extract_flat="in_playlist", playlistend=limit) as ydl:
            info = ydl.extract_info(url, download=False) or {}
        ids = []
        for entry in info.get("entries") or []:
            if entry and entry.get("id"):
                ids.append(entry["id"])
        return ids[:limit]

    def extract_full(self, video_id: str) -> dict[str, Any] | None:
        url = f"https://www.youtube.com/shorts/{video_id}"
        with self._ydl() as ydl:
            return ydl.extract_info(url, download=False)

    # ---------- API pública ----------
    def search_ids(self, keyword: str, limit: int) -> list[str]:
        return self._flat_ids(f"ytsearch{limit}:{keyword} #shorts", limit)

    def channel_short_ids(self, ref: ChannelRef) -> list[str]:
        return self._flat_ids(ref.shorts_url, ref.max_videos)

    def subtitles_for(self, info: dict[str, Any]):
        with self._ydl() as ydl:
            def fetch(url: str) -> str:
                return ydl.urlopen(url).read().decode("utf-8", errors="replace")

            return fetch_subtitles(info, self.settings.channels.subtitle_languages, fetch=fetch)

    def fetch_video(
        self,
        video_id: str,
        source: str,
        query: str | None = None,
        channel_handle: str | None = None,
        with_subtitles: bool = True,
    ) -> VideoMeta | None:
        try:
            info = self.extract_full(video_id)
        except Exception as exc:  # noqa: BLE001
            log.warning("No se pudo extraer %s: %s", video_id, exc)
            return None
        if not info:
            return None
        video = info_to_video(info, source, query, channel_handle)
        if with_subtitles:
            sub = self.subtitles_for(info)
            video.transcript = sub.text
            video.transcript_lang = sub.lang
            video.transcript_status = sub.status
        return video

    def collect_niche(self, skip_ids: set[str] | None = None) -> list[VideoMeta]:
        niche = self.settings.channels.niche
        skip_ids = skip_ids or set()
        seen: set[str] = set()
        videos: list[VideoMeta] = []
        for kw in niche.keywords:
            for vid in self.search_ids(kw, niche.results_per_keyword):
                if vid in seen or vid in skip_ids:
                    continue
                seen.add(vid)
                v = self.fetch_video(vid, "niche", query=kw)
                if v and (v.duration is None or v.duration <= niche.max_duration_seconds):
                    videos.append(v)
        return videos

    def collect_references(self) -> list[VideoMeta]:
        videos: list[VideoMeta] = []
        for ref in self.settings.channels.reference_channels:
            for vid in self.channel_short_ids(ref):
                v = self.fetch_video(vid, "reference", channel_handle=ref.clean_handle)
                if v:
                    videos.append(v)
        return videos
