"""Carga de configuración desde .env y config/channels.yaml."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Literal

import yaml
from dotenv import load_dotenv
from pydantic import BaseModel, Field


class ChannelRef(BaseModel):
    handle: str
    name: str | None = None
    platform: Literal["youtube", "tiktok"] = "youtube"
    # Opcional: URL/entrada de yt-dlp que reemplaza a la generada (p. ej. "tiktokuser:<id>")
    url: str | None = None
    max_videos: int = 15

    @property
    def clean_handle(self) -> str:
        return self.handle.lstrip("@")

    @property
    def shorts_url(self) -> str:
        if self.url:
            return self.url
        if self.platform == "tiktok":
            return f"https://www.tiktok.com/@{self.clean_handle}"
        return f"https://www.youtube.com/@{self.clean_handle}/shorts"

    def video_url(self, video_id: str) -> str:
        if self.platform == "tiktok":
            return f"https://www.tiktok.com/@{self.clean_handle}/video/{video_id}"
        return f"https://www.youtube.com/shorts/{video_id}"


class NicheConfig(BaseModel):
    keywords: list[str] = Field(default_factory=list)
    results_per_keyword: int = 15
    # Feeds youtube.com/hashtag/<tag>/shorts: vienen ordenados por popularidad
    hashtags: list[str] = Field(default_factory=list)
    results_per_hashtag: int = 15
    min_views: int = 100_000
    min_views_per_day: float = 5_000
    max_age_days: int = 120
    max_duration_seconds: int = 180


class ChannelsConfig(BaseModel):
    reference_channels: list[ChannelRef] = Field(default_factory=list)
    niche: NicheConfig = Field(default_factory=NicheConfig)
    subtitle_languages: list[str] = Field(default_factory=lambda: ["es", "en"])


GEMINI_RESPALDO = ["gemini-3-flash-preview", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]


class Settings(BaseModel):
    root: Path
    channels: ChannelsConfig

    llm_provider: Literal["openai", "gemini", "none"] = "none"
    openai_api_key: str | None = None
    openai_model: str = "gpt-4.1-mini"
    openai_base_url: str = "https://api.openai.com/v1"
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.5-flash"
    # si el modelo principal agota su cuota o está saturado, se prueban estos en orden
    gemini_fallback_models: list[str] = GEMINI_RESPALDO

    collector: Literal["ytdlp", "api"] = "ytdlp"
    youtube_api_key: str | None = None
    ytdlp_cookies_file: str | None = None

    max_analyses_per_run: int = 10
    reference_sample: int = 6

    # --- rutas derivadas ---
    @property
    def data_dir(self) -> Path:
        return self.root / "data"

    @property
    def raw_dir(self) -> Path:
        return self.data_dir / "raw"

    @property
    def db_path(self) -> Path:
        return self.data_dir / "db.sqlite"

    @property
    def playbook_path(self) -> Path:
        return self.data_dir / "playbook.json"

    @property
    def outputs_dir(self) -> Path:
        return self.data_dir / "outputs"

    @property
    def prompts_dir(self) -> Path:
        return self.root / "prompts"

    @property
    def reports_dir(self) -> Path:
        return self.root / "reports"

    def ensure_dirs(self) -> None:
        for d in (self.data_dir, self.raw_dir, self.outputs_dir, self.reports_dir):
            d.mkdir(parents=True, exist_ok=True)


def _env(name: str, default: str | None = None) -> str | None:
    value = os.getenv(name)
    if value is None or value.strip() == "":
        return default
    return value.strip()


def load_channels(path: Path) -> ChannelsConfig:
    if not path.exists():
        raise FileNotFoundError(f"No existe el archivo de configuración: {path}")
    with path.open(encoding="utf-8") as fh:
        raw = yaml.safe_load(fh) or {}
    return ChannelsConfig.model_validate(raw)


def load_settings(root: Path | None = None) -> Settings:
    """Lee .env (si existe) y config/channels.yaml desde la raíz del proyecto."""
    root = Path(root or _env("VVA_HOME") or Path.cwd()).resolve()
    load_dotenv(root / ".env", override=False)

    channels = load_channels(root / "config" / "channels.yaml")
    provider = (_env("LLM_PROVIDER", "none") or "none").lower()
    collector = (_env("VVA_COLLECTOR", "ytdlp") or "ytdlp").lower()

    return Settings(
        root=root,
        channels=channels,
        llm_provider=provider,  # type: ignore[arg-type]
        openai_api_key=_env("OPENAI_API_KEY"),
        openai_model=_env("OPENAI_MODEL", "gpt-4.1-mini"),  # type: ignore[arg-type]
        openai_base_url=_env("OPENAI_BASE_URL", "https://api.openai.com/v1"),  # type: ignore[arg-type]
        gemini_api_key=_env("GEMINI_API_KEY"),
        gemini_model=_env("GEMINI_MODEL", "gemini-3.5-flash"),  # type: ignore[arg-type]
        gemini_fallback_models=[m.strip() for m in (_env("GEMINI_FALLBACK_MODELS") or ",".join(GEMINI_RESPALDO)).split(",")
                                if m.strip()],
        collector=collector,  # type: ignore[arg-type]
        youtube_api_key=_env("YOUTUBE_API_KEY"),
        ytdlp_cookies_file=_env("YTDLP_COOKIES_FILE"),
        max_analyses_per_run=int(_env("VVA_MAX_ANALYSES", "10") or 10),
        reference_sample=int(_env("VVA_REFERENCE_SAMPLE", "6") or 6),
    )
