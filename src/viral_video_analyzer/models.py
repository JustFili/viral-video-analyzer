"""Modelos de datos compartidos (videos y resultados de análisis)."""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field, field_validator


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


class VideoMeta(BaseModel):
    video_id: str
    url: str
    platform: Literal["youtube", "tiktok"] = "youtube"
    title: str = ""
    channel: str = ""
    channel_handle: str | None = None
    source: Literal["niche", "reference"] = "niche"
    query: str | None = None

    views: int = 0
    likes: int | None = None
    comments: int | None = None
    duration: float | None = None
    upload_date: date | None = None
    description: str = ""
    tags: list[str] = Field(default_factory=list)

    transcript: str | None = None
    transcript_lang: str | None = None
    # ok | missing | error | pending
    transcript_status: str = "pending"

    engagement_rate: float | None = None
    views_per_day: float | None = None
    collected_at: datetime = Field(default_factory=utcnow)

    @property
    def has_transcript(self) -> bool:
        return bool(self.transcript and self.transcript.strip())


# ---------- Resultado del análisis comparativo (JSON estricto del LLM) ----------


class HookAnalysis(BaseModel):
    text: str = ""
    technique: str = ""
    why_it_works: str = ""
    score: int = 0

    @field_validator("score", mode="before")
    @classmethod
    def _clamp_score(cls, v: object) -> int:
        try:
            return max(0, min(10, int(float(v))))  # type: ignore[arg-type]
        except (TypeError, ValueError):
            return 0


class Block(BaseModel):
    name: str
    start_sec: float | None = None
    end_sec: float | None = None
    purpose: str = ""


class Structure(BaseModel):
    blocks: list[Block] = Field(default_factory=list)
    pacing: str = ""
    estimated_cuts_per_10s: float | None = None


class Gap(BaseModel):
    aspect: str
    viral_does: str = ""
    reference_does: str = ""
    impact: Literal["alto", "medio", "bajo"] = "medio"

    @field_validator("impact", mode="before")
    @classmethod
    def _norm_impact(cls, v: object) -> str:
        s = str(v or "").strip().lower()
        mapping = {"high": "alto", "medium": "medio", "low": "bajo"}
        s = mapping.get(s, s)
        return s if s in {"alto", "medio", "bajo"} else "medio"


class Rule(BaseModel):
    rule: str
    category: str = "general"
    priority: int = 3
    example: str = ""

    @field_validator("priority", mode="before")
    @classmethod
    def _clamp_priority(cls, v: object) -> int:
        try:
            return max(1, min(5, int(float(v))))  # type: ignore[arg-type]
        except (TypeError, ValueError):
            return 3

    @field_validator("category", mode="before")
    @classmethod
    def _norm_category(cls, v: object) -> str:
        return (str(v or "general").strip().lower()) or "general"


class VideoAnalysis(BaseModel):
    video_id: str
    summary: str = ""
    hook: HookAnalysis = Field(default_factory=HookAnalysis)
    structure: Structure = Field(default_factory=Structure)
    key_points: list[str] = Field(default_factory=list)
    gaps: list[Gap] = Field(default_factory=list)
    rules: list[Rule] = Field(default_factory=list)
