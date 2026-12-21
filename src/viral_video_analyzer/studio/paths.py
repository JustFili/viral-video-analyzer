"""Carpetas externas del Studio. Se pueden cambiar con variables de entorno (o en .env)."""

from __future__ import annotations

import os
from pathlib import Path


def _dir(env: str, default: Path) -> Path:
    value = (os.getenv(env) or "").strip()
    return Path(value) if value else default


SHORTS_STUDIO_ROOT = _dir("VVA_SHORTS_STUDIO_DIR", Path.home() / "Videos" / "ShortsStudio")
ZACILINGUA_ROOT = _dir("VVA_ZACILINGUA_DIR", Path.home() / "Downloads" / "ZACILINGUA")
