"""Clientes LLM (OpenAI y Gemini) que devuelven JSON estricto, vía httpx."""

from __future__ import annotations

import json
import re
import time
from pathlib import Path
from typing import Protocol

import httpx

from ..config import Settings

SYSTEM_JSON = (
    "Eres un analista de contenido de video corto. Respondes exclusivamente con un objeto JSON "
    "válido, en español, sin bloques de código ni texto adicional."
)


class LLMError(RuntimeError):
    pass


class LLMClient(Protocol):
    provider: str
    model: str

    def complete_json(self, prompt: str, system: str = SYSTEM_JSON) -> dict: ...


def parse_json_strict(text: str) -> dict:
    """Extrae un objeto JSON aunque el modelo lo envuelva en ```json ... ```."""
    if not text or not text.strip():
        raise LLMError("Respuesta vacía del LLM")
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.I)
    try:
        data = json.loads(cleaned)
    except json.JSONDecodeError:
        start, end = cleaned.find("{"), cleaned.rfind("}")
        if start == -1 or end <= start:
            raise LLMError(f"La respuesta no contiene JSON: {text[:200]!r}") from None
        try:
            data = json.loads(cleaned[start : end + 1])
        except json.JSONDecodeError as exc:
            raise LLMError(f"JSON inválido del LLM: {exc}") from exc
    if not isinstance(data, dict):
        raise LLMError("Se esperaba un objeto JSON en la raíz")
    return data


def render_prompt(path: Path, **variables: str) -> str:
    """Sustituye {{variable}} (no usa str.format para no chocar con las llaves del JSON)."""
    template = path.read_text(encoding="utf-8")
    for key, value in variables.items():
        template = template.replace("{{" + key + "}}", str(value))
    return template


def _post_with_retry(client: httpx.Client, url: str, retries: int = 3, **kwargs) -> dict:
    last: Exception | None = None
    for attempt in range(retries):
        try:
            r = client.post(url, **kwargs)
            if r.status_code in (429, 500, 502, 503, 504):
                raise httpx.HTTPStatusError(f"HTTP {r.status_code}", request=r.request, response=r)
            if r.status_code >= 400:
                raise LLMError(f"HTTP {r.status_code}: {r.text[:300]}")
            return r.json()
        except (httpx.TransportError, httpx.HTTPStatusError) as exc:
            last = exc
            time.sleep(2 ** attempt * 2)
    raise LLMError(f"Fallo tras {retries} intentos: {last}")


class OpenAIClient:
    provider = "openai"

    def __init__(self, api_key: str, model: str, base_url: str, timeout: float = 120):
        self.model = model
        self.base_url = base_url.rstrip("/")
        self.client = httpx.Client(timeout=timeout, headers={"Authorization": f"Bearer {api_key}"})

    def complete_json(self, prompt: str, system: str = SYSTEM_JSON) -> dict:
        data = _post_with_retry(
            self.client,
            f"{self.base_url}/chat/completions",
            json={
                "model": self.model,
                "messages": [{"role": "system", "content": system},
                             {"role": "user", "content": prompt}],
                "response_format": {"type": "json_object"},
                "temperature": 0.4,
            },
        )
        try:
            text = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError) as exc:
            raise LLMError(f"Respuesta inesperada de OpenAI: {str(data)[:300]}") from exc
        return parse_json_strict(text)


class GeminiClient:
    provider = "gemini"
    BASE = "https://generativelanguage.googleapis.com/v1beta/models"

    # {modelo: instante hasta el que no tiene cuota}; compartido porque el Studio crea un cliente por petición
    _sin_cuota: dict[str, float] = {}

    def __init__(self, api_key: str, model: str, timeout: float = 120, respaldo: list[str] | None = None):
        self.model = model  # tras cada respuesta, el modelo que de verdad contestó
        self.modelos = list(dict.fromkeys([model, *(respaldo or [])]))
        self.client = httpx.Client(timeout=timeout, headers={"x-goog-api-key": api_key})

    def complete_json(self, prompt: str, system: str = SYSTEM_JSON) -> dict:
        """Prueba los modelos en orden: en el plan gratuito cada uno tiene su propia cuota diaria."""
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.4},
        }
        fallos: dict[str, str] = {}
        for modelo in self.modelos:
            if self._sin_cuota.get(modelo, 0) > time.time():
                fallos[modelo] = "cuota"
                continue
            try:
                data = self._pedir(modelo, body, fallos)
                if data is not None:
                    self.model = modelo
                    return data
            except httpx.TransportError as exc:
                raise LLMError("No hay conexión con Gemini. Revisa tu internet e intenta de nuevo.") from exc
        raise LLMError(self._explicar(fallos))

    def _pedir(self, modelo: str, body: dict, fallos: dict[str, str]) -> dict | None:
        for intento in range(2):
            r = self.client.post(f"{self.BASE}/{modelo}:generateContent", json=body)
            if r.status_code == 429:
                self._sin_cuota[modelo] = time.time() + _espera(r)
                fallos[modelo] = "cuota"
                return None
            if r.status_code >= 500:
                fallos[modelo] = "saturado"
                if intento == 0:
                    time.sleep(2)
                continue
            if r.status_code == 404:  # Google retira modelos con frecuencia
                fallos[modelo] = "no disponible"
                return None
            if r.status_code >= 400:
                raise LLMError(f"HTTP {r.status_code}: {r.text[:300]}")
            try:
                parts = r.json()["candidates"][0]["content"]["parts"]
                return parse_json_strict("".join(p.get("text", "") for p in parts))
            except (KeyError, IndexError, LLMError):
                fallos[modelo] = "respuesta inválida"
        return None

    def _explicar(self, fallos: dict[str, str]) -> str:
        if set(fallos.values()) == {"cuota"}:
            seg = max(0, min(self._sin_cuota.get(m, 0) for m in fallos) - time.time())
            espera = f"{round(seg / 3600)} h" if seg > 5400 else f"{max(1, round(seg / 60))} min"
            return f"Se agotó la cuota gratuita de Gemini. Vuelve a estar disponible en unos {espera}."
        if "saturado" in fallos.values():
            return "Gemini está saturado en este momento. Espera un minuto e intenta de nuevo."
        return "Gemini no respondió bien: " + ", ".join(f"{m} ({f})" for m, f in fallos.items())


def _espera(r: httpx.Response) -> float:
    """Segundos que Google pide esperar tras un 429 (minutos u horas, según qué cuota se agotó)."""
    try:
        for d in r.json()["error"].get("details", []):
            if "retryDelay" in d:
                return float(d["retryDelay"].rstrip("s"))
    except (ValueError, KeyError, TypeError, AttributeError):
        pass
    return 60


def build_llm(settings: Settings) -> LLMClient | None:
    """Devuelve el cliente configurado, o None si LLM_PROVIDER=none."""
    if settings.llm_provider == "openai":
        if not settings.openai_api_key:
            raise LLMError("LLM_PROVIDER=openai pero falta OPENAI_API_KEY en .env")
        return OpenAIClient(settings.openai_api_key, settings.openai_model, settings.openai_base_url)
    if settings.llm_provider == "gemini":
        if not settings.gemini_api_key:
            raise LLMError("LLM_PROVIDER=gemini pero falta GEMINI_API_KEY en .env")
        return GeminiClient(settings.gemini_api_key, settings.gemini_model,
                            respaldo=settings.gemini_fallback_models)
    return None
