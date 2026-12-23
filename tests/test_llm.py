import threading

import httpx
import pytest

from viral_video_analyzer.analyzers import llm as L

OK = {"candidates": [{"content": {"parts": [{"text": '{"ok": 1}'}]}}]}


def cuota(seg):
    return httpx.Response(429, json={"error": {"details": [{"retryDelay": f"{seg}s"}]}})


@pytest.fixture
def gemini(monkeypatch):
    monkeypatch.setattr(L.GeminiClient, "_sin_cuota", {})
    monkeypatch.setattr(L.time, "sleep", lambda s: None)

    def crear(respuestas):
        pedidos = []

        def handler(req):
            modelo = req.url.path.split("/")[-1].split(":")[0]
            pedidos.append(modelo)
            return respuestas[modelo]

        c = L.GeminiClient("k", "a", respaldo=["b", "a", "c"])
        c.client = httpx.Client(transport=httpx.MockTransport(handler))
        return c, pedidos

    return crear


def test_quota_falls_back_and_is_remembered(gemini):
    c, pedidos = gemini({"a": cuota(27821), "b": httpx.Response(200, json=OK)})
    assert c.complete_json("x") == {"ok": 1} and c.model == "b"
    assert c.complete_json("x") == {"ok": 1}
    assert pedidos == ["a", "b", "b"]  # no vuelve a gastar tiempo en el modelo sin cuota


def test_overloaded_retired_and_bad_json_fall_back(gemini):
    malo = httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "hola"}]}}]})
    c, pedidos = gemini({"a": httpx.Response(503), "b": malo, "c": httpx.Response(200, json=OK)})
    assert c.complete_json("x") == {"ok": 1}
    assert pedidos == ["a", "a", "b", "b", "c"]
    c, pedidos = gemini({"a": httpx.Response(404), "b": httpx.Response(200, json=OK)})
    assert c.complete_json("x") == {"ok": 1} and pedidos == ["a", "b"]


def test_clear_messages_when_everything_fails(gemini):
    c, _ = gemini({m: cuota(7200) for m in "abc"})
    with pytest.raises(L.LLMError, match="cuota gratuita de Gemini.*2 h"):
        c.complete_json("x")
    L.GeminiClient._sin_cuota.clear()
    c, _ = gemini({"a": cuota(7200), "b": httpx.Response(503), "c": httpx.Response(503)})
    with pytest.raises(L.LLMError, match="saturado"):
        c.complete_json("x")


def test_un_modelo_lento_no_detiene_al_studio(gemini):
    c, pedidos = gemini({"b": httpx.Response(200, json=OK)})
    lento = threading.Event()

    def handler(req):
        modelo = req.url.path.split("/")[-1].split(":")[0]
        pedidos.append(modelo)
        if modelo == "a":
            lento.wait(5)
        return httpx.Response(200, json=OK)

    c.client = httpx.Client(transport=httpx.MockTransport(handler))
    c.prisa = 0.05
    assert c.complete_json("x") == {"ok": 1} and c.model == "b"
    assert pedidos == ["a", "b"]  # al tercero no hizo falta preguntarle
    lento.set()


def test_si_un_modelo_no_contesta_sigue_el_otro(gemini):
    c, _ = gemini({})

    def handler(req):
        if "/a:" in req.url.path:
            raise httpx.ReadTimeout("tarde")
        return httpx.Response(200, json=OK)

    c.client = httpx.Client(transport=httpx.MockTransport(handler))
    assert c.complete_json("x") == {"ok": 1} and c.model == "b"

    def sin_red(req):
        raise httpx.ConnectError("sin red")

    c.client = httpx.Client(transport=httpx.MockTransport(sin_red))
    with pytest.raises(L.LLMError, match="No hay conexión"):
        c.complete_json("x")


def test_bad_key_is_not_retried(gemini):
    c, pedidos = gemini({"a": httpx.Response(400, text="API key not valid")})
    with pytest.raises(L.LLMError, match="API key"):
        c.complete_json("x")
    assert pedidos == ["a"]
