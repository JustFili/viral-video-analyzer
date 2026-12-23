"""Clientes LLM (OpenAI y Gemini) que devuelven JSON estricto, vía httpx."""

from __future__ import annotations

import json
import queue
import re
import threading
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
    temperatura = 0.4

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
                "temperature": self.temperatura,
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

    # Los cambia el Studio, donde alguien está esperando la respuesta:
    temperatura = 0.4
    prisa: float | None = None  # segundos de paciencia antes de preguntarle también al siguiente modelo
    pensar: str | None = None  # cuánto razona antes de contestar («low» en textos cortos)

    def __init__(self, api_key: str, model: str, timeout: float = 120, respaldo: list[str] | None = None):
        self.model = model  # tras cada respuesta, el modelo que de verdad contestó
        self.modelos = list(dict.fromkeys([model, *(respaldo or [])]))
        self.client = httpx.Client(timeout=timeout, headers={"x-goog-api-key": api_key})

    def complete_json(self, prompt: str, system: str = SYSTEM_JSON) -> dict:
        """Prueba los modelos en orden: en el plan gratuito cada uno tiene su propia cuota diaria.

        Con `prisa`, si uno tarda se le pregunta también al siguiente y gana el primero que conteste bien.
        """
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": self.temperatura},
        }
        fallos: dict[str, str] = {}
        fila = [m for m in self.modelos if self._sin_cuota.get(m, 0) <= time.time()]
        fallos.update({m: "cuota" for m in self.modelos if m not in fila})
        llegan: queue.Queue = queue.Queue()
        en_curso = 0
        while fila or en_curso:
            if fila:
                threading.Thread(target=self._intentar, args=(fila.pop(0), body, fallos, llegan), daemon=True).start()
                en_curso += 1
            try:
                modelo, data = llegan.get(timeout=self.prisa if fila else None)
            except queue.Empty:
                continue
            en_curso -= 1
            if isinstance(data, LLMError):
                raise data
            if data is not None:
                self.model = modelo
                return data
        raise LLMError(self._explicar(fallos))

    def _intentar(self, modelo: str, body: dict, fallos: dict[str, str], llegan: queue.Queue) -> None:
        data: dict | LLMError | None = None
        try:
            data = self._pedir(modelo, body, fallos)
        except LLMError as exc:
            data = exc
        except httpx.ConnectError:
            data = LLMError("No hay conexión con Gemini. Revisa tu internet e intenta de nuevo.")
        except httpx.HTTPError:  # no contestó a tiempo o cortó a la mitad
            fallos[modelo] = "saturado"
        llegan.put((modelo, data))

    def _pedir(self, modelo: str, body: dict, fallos: dict[str, str]) -> dict | None:
        cfg = body["generationConfig"]
        extra = {"thinkingConfig": {"thinkingLevel": self.pensar}} if self.pensar and modelo.startswith("gemini-3") else {}
        for intento in range(2):
            r = self.client.post(f"{self.BASE}/{modelo}:generateContent", json={**body, "generationConfig": {**cfg, **extra}})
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
            if r.status_code == 400 and extra and "thinking" in r.text.lower():  # este modelo no deja elegir cuánto razona
                extra = {}
                continue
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
