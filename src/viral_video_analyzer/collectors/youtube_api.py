"""Recolector opcional con YouTube Data API v3 (requiere YOUTUBE_API_KEY).

Las métricas vienen de la API (más estables que el scraping); los subtítulos se
siguen obteniendo con yt-dlp, porque la API exige OAuth del dueño para descargarlos.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

import httpx

from ..config import ChannelRef, Settings
from ..models import VideoMeta
from .ytdlp_collector import YtDlpCollector

API = "https://www.googleapis.com/youtube/v3"
_DUR_RE = re.compile(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?")


def parse_iso_duration(value: str | None) -> float | None:
    if not value:
        return None
    m = _DUR_RE.fullmatch(value)
    if not m:
        return None
    d, h, mi, s = (int(x or 0) for x in m.groups())
    return float(d * 86400 + h * 3600 + mi * 60 + s)


class YouTubeApiCollector:
    def __init__(self, settings: Settings, client: httpx.Client | None = None):
        if not settings.youtube_api_key:
            raise ValueError("VVA_COLLECTOR=api requiere YOUTUBE_API_KEY en .env")
        self.settings = settings
        self.client = client or httpx.Client(timeout=30)
        self.ytdlp = YtDlpCollector(settings)

    def _get(self, endpoint: str, **params) -> dict:
        params["key"] = self.settings.youtube_api_key
        r = self.client.get(f"{API}/{endpoint}", params=params)
        r.raise_for_status()
        return r.json()

    def _videos(self, ids: list[str], source: str, query: str | None = None,
                handle: str | None = None) -> list[VideoMeta]:
        out: list[VideoMeta] = []
        for i in range(0, len(ids), 50):
            data = self._get("videos", part="snippet,statistics,contentDetails",
                             id=",".join(ids[i:i + 50]))
            for item in data.get("items", []):
                sn, st = item.get("snippet", {}), item.get("statistics", {})
                published = sn.get("publishedAt")
                v = VideoMeta(
                    video_id=item["id"],
                    url=f"https://www.youtube.com/shorts/{item['id']}",
                    title=sn.get("title", ""),
                    channel=sn.get("channelTitle", ""),
                    channel_handle=handle,
                    source=source,  # type: ignore[arg-type]
                    query=query,
                    views=int(st.get("viewCount", 0)),
                    likes=int(st["likeCount"]) if "likeCount" in st else None,
                    comments=int(st["commentCount"]) if "commentCount" in st else None,
                    duration=parse_iso_duration(item.get("contentDetails", {}).get("duration")),
                    upload_date=datetime.fromisoformat(published.replace("Z", "+00:00")).date()
                    if published else None,
                    description=sn.get("description", "")[:2000],
                    tags=sn.get("tags", [])[:30],
                )
                self._attach_subtitles(v)
                out.append(v)
        return out

    def _attach_subtitles(self, video: VideoMeta) -> None:
        try:
            info = self.ytdlp.extract_full(video.video_id)
        except Exception:  # noqa: BLE001
            info = None
        if not info:
            video.transcript_status = "error"
            return
        sub = self.ytdlp.subtitles_for(info)
        video.transcript, video.transcript_lang, video.transcript_status = sub.text, sub.lang, sub.status

    def collect_niche(self, skip_ids: set[str] | None = None) -> list[VideoMeta]:
        niche = self.settings.channels.niche
        skip_ids = skip_ids or set()
        after = (datetime.now(timezone.utc) - timedelta(days=niche.max_age_days)).strftime(
            "%Y-%m-%dT%H:%M:%SZ")
        videos: list[VideoMeta] = []
        seen: set[str] = set()
        queries = [(kw, niche.results_per_keyword) for kw in niche.keywords]
        queries += [(f"#{t.lstrip('#')}", niche.results_per_hashtag) for t in niche.hashtags]
        for kw, limit in queries:
            data = self._get("search", part="id", q=kw, type="video", videoDuration="short",
                             order="viewCount", publishedAfter=after,
                             maxResults=min(50, limit))
            ids = [it["id"]["videoId"] for it in data.get("items", [])
                   if it["id"].get("videoId") not in seen | skip_ids]
            seen.update(ids)
            videos += [v for v in self._videos(ids, "niche", query=kw)
                       if v.duration is None or v.duration <= niche.max_duration_seconds]
        return videos

    def _uploads_playlist(self, ref: ChannelRef) -> str | None:
        data = self._get("channels", part="contentDetails", forHandle=f"@{ref.clean_handle}")
        items = data.get("items", [])
        if not items:
            return None
        return items[0]["contentDetails"]["relatedPlaylists"]["uploads"]

    def collect_references(self) -> list[VideoMeta]:
        videos: list[VideoMeta] = []
        # TikTok no está en la YouTube API: esos canales se recolectan con yt-dlp
        if any(r.platform == "tiktok" for r in self.settings.channels.reference_channels):
            tiktok_settings = self.settings.model_copy(deep=True)
            tiktok_settings.channels.reference_channels = [
                r for r in self.settings.channels.reference_channels if r.platform == "tiktok"]
            videos += YtDlpCollector(tiktok_settings).collect_references()
        for ref in self.settings.channels.reference_channels:
            if ref.platform != "youtube":
                continue
            playlist = self._uploads_playlist(ref)
            if not playlist:
                continue
            data = self._get("playlistItems", part="contentDetails", playlistId=playlist,
                             maxResults=min(50, ref.max_videos * 2))
            ids = [it["contentDetails"]["videoId"] for it in data.get("items", [])]
            vids = [v for v in self._videos(ids, "reference", handle=ref.clean_handle)
                    if v.duration is not None and v.duration <= 180]
            videos += vids[: ref.max_videos]
        return videos
