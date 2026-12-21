"""Generador paramétrico de guiones y videos MP4 para Zacilingua (Hyperframes + Gemini Live)."""

from __future__ import annotations

import html
import json
import os
import re
import shutil
import subprocess
import unicodedata
from pathlib import Path
from typing import Callable

from ..analyzers.llm import LLMClient, render_prompt
from ..config import Settings
from ..generators.next_video import format_rules
from ..memory.playbook import top_rules
from .paths import SHORTS_STUDIO_ROOT, ZACILINGUA_ROOT

TEMPLATE_DIR = ZACILINGUA_ROOT / "video-cenote-amigos"
WHISPER_EXE = SHORTS_STUDIO_ROOT / "whisper" / "main.exe"
WHISPER_MODEL = SHORTS_STUDIO_ROOT / "whisper" / "ggml-small.bin"

# sin esto, un acento raro de Whisper tumba el proceso en Windows (consola cp1252)
UTF8_ENV = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1"}

BG_MAP = {
    "plaza": ("PLAZA", "plaza"),
    "cenote": ("CENOTE", "cenote"),
    "comedor": ("COMEDOR", "room"),
    "feria": ("FERIA", "feria"),
    "casa": ("CASA", "casa"),
}


def slugify(text: str, fallback: str = "video-maya") -> str:
    plain = "".join(c for c in unicodedata.normalize("NFD", text.lower()) if unicodedata.category(c) != "Mn")
    s = re.sub(r"[^a-z0-9]+", "-", plain).strip("-")
    return (s[:40] or fallback).strip("-")


def generate_zacilingua_spec(llm: LLMClient, settings: Settings, playbook: dict,
                             topic: str | None = None, n_rules: int = 12) -> dict:
    """Usa el LLM y las reglas top del playbook para crear un storyboard Zacilingua."""
    from .maya_builder import banco_para_prompt  # maya_builder importa este módulo

    rules = top_rules(playbook, n_rules)
    prompt = render_prompt(
        settings.prompts_dir / "zacilingua_video.md",
        rules=format_rules(rules),
        topic=topic or "(libre: elige una frase o error común en maya yucateco muy útil para TikTok)",
        bank=banco_para_prompt(["frase"]),
    )
    spec = llm.complete_json(prompt)
    spec["style"] = "elenco"
    spec["slug"] = slugify(spec.get("slug") or spec.get("hook_title") or "saludo-maya")
    if spec.get("scene_bg") not in BG_MAP:
        spec["scene_bg"] = "plaza"
    return spec


def _write_tools(proj: Path, spec: dict, env_path: Path) -> None:
    lines = spec["lines"]
    gen_voces = f'''"""Genera voces con Gemini Live y valida tomas con whisper.cpp local."""
import asyncio, difflib, json, os, re, shutil, subprocess, sys, unicodedata, wave
from google import genai
from google.genai import types

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "assets", "voice", "raw")
TAKES = os.path.join(RAW, "takes_live")
OUT = os.path.join(ROOT, "assets", "voice")
os.makedirs(TAKES, exist_ok=True); os.makedirs(OUT, exist_ok=True)
WHISPER_EXE = {json.dumps(str(WHISPER_EXE))}
WHISPER_MODEL = {json.dumps(str(WHISPER_MODEL))}
ENV_PATH = {json.dumps(str(env_path))}
LIVE_MODEL = "gemini-2.5-flash-native-audio-preview-12-2025"

def load_key():
    for line in open(ENV_PATH, encoding="utf-8"):
        if line.startswith("GEMINI_API_KEY="):
            return line.split("=", 1)[1].strip()
    raise RuntimeError("Falta GEMINI_API_KEY en .env")

YUC_ES = "Native Spanish speaker from Merida, Yucatan, energetic viral TikTok narrator, crisp fast delivery, zero hesitation. "
MAYA = "Native peninsular Yucatec Maya speaker. Clear articulation, sing-song melody, x = [sh], j = soft [h], apostrophe = crisp glottal catch. "
BRAND = "Pronounce Zacilingua as sah-see-LEEN-gwah. "
MX = "Young Mexican man from Merida, Yucatan, fast energetic comedy delivery, natural Spanish. "

SPEC_LINES = {json.dumps(lines, ensure_ascii=False, indent=2)}
VOICES = {{
    "n1": ("Charon", YUC_ES + "Urgent viral hook, punchy."),
    "al1": ("Sadachbia", MX + "Cheerful, curious."),
    "cr1": ("Fenrir", MX + "Sudden stop, confident correction."),
    "ge1": ("Orus", MX + "Know-it-all fun fact, brisk."),
    "a1": ("Kore", MAYA + "Clear didactic language-app voice."),
    "fi1": ("Achird", MX + "Curious quick question."),
    "a2": ("Kore", MAYA + "Clear didactic language-app voice."),
    "n2": ("Charon", YUC_ES + "Brisk punchline."),
    "n3": ("Charon", YUC_ES + "Brisk product demo narrator. " + BRAND),
    "a3": ("Kore", MAYA + "Clear didactic language-app voice."),
    "al2": ("Sadachbia", MAYA + "Young learner speaking Maya proudly."),
    "jo1": ("Umbriel", MAYA + "Relaxed buddy replying cheerfully."),
    "n4": ("Charon", YUC_ES + "Warm energetic CTA closing. " + BRAND),
}}
LINES = {{k: (VOICES[k][0], VOICES[k][1], SPEC_LINES[k]["text"]) for k in VOICES}}
LIVE_TEXT = {{k: SPEC_LINES[k].get("tts_text") or SPEC_LINES[k]["text"] for k in VOICES}}
HEAR_REF = {{k: SPEC_LINES[k].get("hear_ref") or SPEC_LINES[k]["text"] for k in VOICES}}
MAYA_IDS = {{"a1", "a2", "a3", "al2", "jo1"}}
EQ = "highpass=f=400,lowpass=f=3600,acompressor=threshold=-18dB:ratio=3"
FX = {{"a1": EQ, "a2": EQ, "a3": EQ}}

def norm(s):
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9 ]", " ", s).split()

def whisper_text(wav_path):
    tmp16, out_prefix = wav_path + ".16k.wav", wav_path + ".w"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", wav_path, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", tmp16], check=True)
    subprocess.run([WHISPER_EXE, "-m", WHISPER_MODEL, "-l", "es", "-f", tmp16, "-oj", "-of", out_prefix, "-nt"], capture_output=True, check=True)
    data = json.load(open(out_prefix + ".json", encoding="utf-8"))
    txt = " ".join(seg.get("text", "").strip() for seg in data.get("transcription", []))
    for f in (tmp16, out_prefix + ".json"):
        if os.path.exists(f): os.unlink(f)
    return txt.strip()

async def gen_live_once(client, voice, style, text, out_wav):
    cfg = types.LiveConnectConfig(
        response_modalities=["AUDIO"],
        speech_config=types.SpeechConfig(voice_config=types.VoiceConfig(prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice))),
        system_instruction="You are a voice actor. Read the user's line aloud EXACTLY as written, word for word, nothing before or after. Delivery: " + style,
    )
    pcm = b""
    async with client.aio.live.connect(model=LIVE_MODEL, config=cfg) as session:
        await session.send_client_content(turns=types.Content(role="user", parts=[types.Part(text="Line: " + text)]), turn_complete=True)
        async for resp in session.receive():
            sc = resp.server_content
            if sc and sc.model_turn:
                for p in sc.model_turn.parts:
                    if p.inline_data and p.inline_data.data: pcm += p.inline_data.data
            if sc and sc.turn_complete: break
    with wave.open(out_wav, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(pcm)
    return len(pcm) / 48000.0

def postprocess(raw_wav, out_wav, line_id):
    af = ["silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB", "areverse",
          "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB", "areverse"]
    if line_id in FX: af.append(FX[line_id])
    af.append("loudnorm=I=-16:TP=-1.5:LRA=7")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", raw_wav, "-af", ",".join(af), "-ar", "44100", "-ac", "1", out_wav], check=True)

async def main():
    client = genai.Client(api_key=load_key(), http_options={{"api_version": "v1beta"}})
    for k in VOICES:
        raw_dst, out_dst = os.path.join(RAW, f"{{k}}.wav"), os.path.join(OUT, f"{{k}}.wav")
        if os.path.exists(out_dst) and os.path.getsize(out_dst) > 10000:
            continue
        tts_text, ref = LIVE_TEXT[k], HEAR_REF[k]
        n_takes = 3 if k in MAYA_IDS else 1
        best = None
        for i in range(n_takes):
            take_path = os.path.join(TAKES, f"{{k}}_{{i}}.wav")
            dur = 0.0
            for _ in range(4):
                try:
                    dur = await gen_live_once(client, VOICES[k][0], VOICES[k][1], tts_text, take_path)
                except Exception:
                    await asyncio.sleep(1.5); continue
                if 0.35 <= dur <= (4.5 if k in MAYA_IDS else 9.0):
                    break
            if not (0.35 <= dur <= (5.5 if k in MAYA_IDS else 10.0)):
                continue
            got = whisper_text(take_path)
            score = difflib.SequenceMatcher(None, norm(ref), norm(got)).ratio()
            print(f"  {{k}} take {{i}}: {{dur:.2f}}s | score={{score:.2f}} | {{got!r}}", flush=True)
            if best is None or (score, -dur) > (best[0], best[1]):
                best = (score, -dur, take_path)
        if not best:
            raise RuntimeError(f"Sin audio valido para {{k}}")
        shutil.copy(best[2], raw_dst)
        postprocess(raw_dst, out_dst, k)
        print(f"OK {{k}}", flush=True)

if __name__ == "__main__":
    asyncio.run(main())
'''
    (proj / "tools" / "gen_voces_live.py").write_text(gen_voces, encoding="utf-8")

    # Copy proven timing/bgm/captions/index scripts from video-saludo-maya if present, or write cleanly
    ref_tools = ZACILINGUA_ROOT / "video-saludo-maya" / "tools"
    for name in ("plan.py", "timing.py", "gen_bgm.py", "build_captions.py", "build_index.py"):
        src_tool = ref_tools / name
        content = src_tool.read_text(encoding="utf-8")
        if name == "gen_bgm.py":
            content = re.sub(r"DUR\s*=\s*[\d.]+", "DUR = 55.0", content)
        if name == "build_captions.py":
            tr_map = {
                "a1": spec.get("maya_meaning", ""),
                "a2": spec.get("maya_reply_meaning", ""),
                "a3": spec.get("maya_meaning", ""),
                "al2": spec.get("maya_meaning", ""),
                "jo1": spec.get("maya_reply_meaning", ""),
            }
            content = re.sub(r"TR = \{.*?\}", f"TR = {json.dumps(tr_map, ensure_ascii=False)}", content, flags=re.S)
        (proj / "tools" / name).write_text(content, encoding="utf-8")


# globos anclados por abajo: crecen hacia arriba en dos renglones, sin salirse del cuadro ni tapar caras
GLOBOS = ".bub .b.sm { white-space: normal; width: max-content; max-width: 660px; font-size: 48px; }"


def _write_scenes(proj: Path, spec: dict) -> None:
    part_key, svg_id = BG_MAP.get(spec.get("scene_bg", "plaza"), ("PLAZA", "plaza"))
    bg_tag = "{{" + part_key + "}}"
    l = spec["lines"]

    def esc(s: str) -> str:
        return html.escape(s)

    gancho = f'''<template>
  {{{{COMMON}}}}
  <style>
    #root {{ background: #16203f; }}
    #g-{svg_id} {{ width: 1080px; height: 1920px; }}
    #g-gerson {{ left: 790px; }} #g-cristo {{ left: 170px; }} #g-alex {{ left: 390px; }}
    #g-fili {{ left: 600px; }} #g-josue {{ left: -20px; }}
    #g-fili svg, #g-gerson svg {{ transform: scaleX(-1); }}
    #g-title {{ position: absolute; left: 50px; right: 50px; top: 200px; text-align: center; opacity: 0; height: 320px; }}
    .gt {{ position: absolute; left: 0; right: 0; top: 0; font-size: 126px; font-weight: 1000; line-height: 0.98; letter-spacing: -0.02em; color: #fffaf0; -webkit-text-stroke: 12px #2e2622; paint-order: stroke fill; }}
    .gt span {{ display: block; font-size: 58px; color: #ffd23f; -webkit-text-stroke: 8px #2e2622; margin-top: 10px; }}
    #g-t-c, #g-t-m {{ -webkit-text-stroke: 0; mix-blend-mode: multiply; opacity: 0; }}
    #g-t-c, #g-t-c span {{ color: #33c6d8; -webkit-text-stroke: 0; }}
    #g-t-m, #g-t-m span {{ color: #ff4f8b; -webkit-text-stroke: 0; }}
    #g-stamp {{ top: 270px; left: 80px; right: 80px; }}
    {GLOBOS} #g-bub1 {{ left: 330px; bottom: 960px; }} #g-bub2 {{ left: 60px; bottom: 960px; }}
  </style>
  <div id="root" data-composition-id="gancho" data-width="1080" data-height="1920">
    <div id="g-cam">{bg_tag}{{{{GERSON}}}}{{{{CRISTO}}}}{{{{ALEX}}}}{{{{FILI}}}}{{{{JOSUE}}}}</div>
    <div id="g-title" data-layout-allow-overlap>
      <div id="g-t-c" class="gt">{esc(spec.get("hook_title", "¡APRENDE MAYA!"))}<span>{esc(spec.get("hook_subtitle", "así se dice de verdad"))}</span></div>
      <div id="g-t-m" class="gt">{esc(spec.get("hook_title", "¡APRENDE MAYA!"))}<span>{esc(spec.get("hook_subtitle", "así se dice de verdad"))}</span></div>
      <div id="g-t" class="gt">{esc(spec.get("hook_title", "¡APRENDE MAYA!"))}<span>{esc(spec.get("hook_subtitle", "así se dice de verdad"))}</span></div>
    </div>
    <div id="g-stamp" class="stamp" data-layout-allow-overlap><b>{esc(spec.get("stamp_text", "❌ NO LITERAL"))}</b></div>
    <div id="g-bub1" class="bub al"><div class="b sm">{esc(_corto(l["al1"]["text"]))}</div></div>
    <div id="g-bub2" class="bub cr"><div class="b sm">{esc(_corto(l["cr1"]["text"]))}</div></div>
  </div>
  <script>
    {{{{HELPERS}}}}
    smileAll();
    tl.fromTo("#g-cam", {{ scale: 1.12, y: -30 }}, {{ scale: 1, y: 0, transformOrigin: "50% 60%", duration: 1.0, ease: "power2.out" }}, 0);
    [["#g-gerson", 500, 0.05], ["#g-cristo", -450, 0.12], ["#g-alex", -520, 0.2], ["#g-fili", 500, 0.08], ["#g-josue", -460, 0.16]].forEach(([s, x, t]) => {{
      tl.fromTo(s, {{ x: x }}, {{ x: 0, duration: 0.6, ease: "power2.out" }}, t); hop(s, t, 22, 2);
    }});
    const N1 = at("n1");
    tl.fromTo("#g-title", {{ opacity: 0, scale: 1.35 }}, {{ opacity: 1, scale: 1, duration: 0.25, ease: "back.out(1.8)" }}, Math.max(0.02, N1 - 0.05));
    [0.05, 0.85].forEach((o) => {{
      tl.set("#g-t-c, #g-t-m", {{ opacity: 0.9 }}, N1 + o);
      tl.fromTo("#g-t-c", {{ x: -14, y: 4 }}, {{ x: 8, y: -2, duration: 0.16, ease: "steps(3)" }}, N1 + o);
      tl.fromTo("#g-t-m", {{ x: 14, y: -4 }}, {{ x: -8, y: 2, duration: 0.16, ease: "steps(3)" }}, N1 + o);
      tl.set("#g-t-c, #g-t-m", {{ opacity: 0 }}, N1 + o + 0.18);
    }});
    const A1 = at("al1");
    tl.to("#g-title", {{ opacity: 0, y: -40, duration: 0.2 }}, A1 - 0.18);
    arm("al", -155, A1 - 0.05, 0.28); head("al", -10, A1); talk("#g-al-m-open", A1, T.al1[1]);
    pop("#g-bub1", A1, at("cr1") - 0.05);
    const C1 = at("cr1");
    arm("cr", -125, C1 - 0.05, 0.22); head("cr", 8, C1); brow("cr", -10, C1);
    mouth("al", "sad", C1 + 0.1); arm("al", 0, C1 + 0.15, 0.25);
    talk("#g-cr-m-open", C1, T.cr1[1]); pop("#g-bub2", C1, end("cr1", 0.35));
    tl.fromTo("#g-stamp", {{ opacity: 0, scale: 1.7 }}, {{ opacity: 1, scale: 1, duration: 0.22, ease: "back.out(2.2)" }}, C1 + 0.05);
    tl.to("#g-cam", {{ keyframes: [{{ x: -10 }}, {{ x: 10 }}, {{ x: -4 }}, {{ x: 0 }}], duration: 0.24 }}, C1 + 0.05);
    blinkAll([["ge", [0.9, 3.2]], ["cr", [1.4]], ["al", [1.8]], ["fi", [1.1]], ["jo", [2.1]]]);
    window.__timelines["gancho"] = tl;
  </script>
</template>'''

    saludo = f'''<template>
  {{{{COMMON}}}}
  <style>
    #root {{ background: #16203f; }}
    #s-{svg_id} {{ width: 1080px; height: 1920px; }}
    #s-gerson {{ left: 790px; }} #s-cristo {{ left: 170px; }} #s-alex {{ left: 390px; }}
    #s-fili {{ left: 600px; }} #s-josue {{ left: -20px; }}
    #s-fili svg, #s-gerson svg {{ transform: scaleX(-1); }}
    #s-cards {{ position: absolute; left: 46px; right: 46px; top: 210px; display: flex; flex-direction: column; gap: 22px; }}
    .card {{ background: #fffaf0; border: 8px solid #2e2622; border-radius: 38px; padding: 20px 28px 24px; box-shadow: 0 14px 0 rgba(0,0,0,0.3); opacity: 0; }}
    .card .lbl {{ display: inline-block; border-radius: 18px; padding: 5px 18px 8px; font-size: 28px; font-weight: 1000; letter-spacing: 0.1em; color: #fffaf0; }}
    #s-c1 .lbl {{ background: #126e82; }} #s-c2 .lbl {{ background: #3f8f33; }}
    .card .w {{ font-size: 80px; font-weight: 1000; line-height: 1.06; margin: 10px 0 4px; color: #126e82; }}
    #s-c2 .w {{ color: #2e6f24; }}
    .card .ph {{ font-size: 34px; font-weight: 900; color: #7c7067; }}
    .card .m {{ font-size: 42px; font-weight: 1000; margin-top: 6px; }}
    .card .m b {{ background: #ffd23f; padding: 2px 14px; border-radius: 12px; }}
    {GLOBOS} #s-bub-ge {{ right: 60px; bottom: 960px; }} #s-bub-a1 {{ right: 60px; bottom: 960px; }}
    #s-bub-fi {{ right: 170px; bottom: 960px; }} #s-bub-a2 {{ right: 60px; bottom: 960px; }}
  </style>
  <div id="root" data-composition-id="saludo" data-width="1080" data-height="1920">
    <div id="s-cam">{bg_tag}{{{{GERSON}}}}{{{{CRISTO}}}}{{{{ALEX}}}}{{{{FILI}}}}{{{{JOSUE}}}}</div>
    <div id="s-cards" data-layout-allow-overlap>
      <div id="s-c1" class="card">
        <div class="lbl">EN MAYA YUCATECO</div>
        <div class="w">{esc(spec["maya_phrase"])}</div>
        <div class="ph">{esc(spec["maya_phonetic"])}</div>
        <div class="m">= <b>{esc(spec["maya_meaning"])}</b></div>
      </div>
      <div id="s-c2" class="card">
        <div class="lbl">RESPUESTA / USO</div>
        <div class="w">{esc(spec["maya_reply"])}</div>
        <div class="ph">{esc(spec["maya_reply_phonetic"])}</div>
        <div class="m">= <b>{esc(spec["maya_reply_meaning"])}</b></div>
      </div>
    </div>
    <div id="s-bub-ge" class="bub ge r"><div class="b sm">{esc(_corto(l["ge1"]["text"]))}</div></div>
    <div id="s-bub-a1" class="bub g r"><div class="b sm">🔊 {esc(spec["maya_phrase"])}</div></div>
    <div id="s-bub-fi" class="bub fi r"><div class="b sm">{esc(_corto(l["fi1"]["text"]))}</div></div>
    <div id="s-bub-a2" class="bub g r"><div class="b sm">🔊 {esc(spec["maya_reply"])}</div></div>
  </div>
  <script>
    {{{{HELPERS}}}}
    smileAll();
    gsap.set("#s-ge-phone", {{ opacity: 1 }});
    gsap.set("#s-ge-arm", {{ rotation: -95, svgOrigin: "214 268" }});
    tl.fromTo("#s-cam", {{ scale: 1.06 }}, {{ scale: 1, transformOrigin: "50% 65%", duration: {{{{D}}}}, ease: "none" }}, 0);
    const G1 = at("ge1");
    head("ge", -8, G1); talk("#s-ge-m-open", G1, T.ge1[1]); pop("#s-bub-ge", G1, at("a1") - 0.05, "85% 110%");
    tl.fromTo("#s-c1", {{ opacity: 0, y: 50, scale: 0.88 }}, {{ opacity: 1, y: 0, scale: 1, duration: 0.3, ease: "back.out(2)" }}, G1 + 0.1);
    const A1 = at("a1");
    pop("#s-bub-a1", A1 - 0.05, end("a1", 0.2), "85% 110%");
    tl.fromTo("#s-c1", {{ scale: 1 }}, {{ scale: 1.04, duration: 0.18, yoyo: true, repeat: 1 }}, A1);
    const F1 = at("fi1");
    head("fi", -10, F1); talk("#s-fi-m-open", F1, T.fi1[1]); pop("#s-bub-fi", F1, at("a2") - 0.05, "85% 110%");
    const A2 = at("a2");
    tl.fromTo("#s-c2", {{ opacity: 0, y: 50, scale: 0.88 }}, {{ opacity: 1, y: 0, scale: 1, duration: 0.3, ease: "back.out(2)" }}, A2 - 0.15);
    pop("#s-bub-a2", A2 - 0.05, end("a2", 0.2), "85% 110%");
    tl.fromTo("#s-c2", {{ scale: 1 }}, {{ scale: 1.04, duration: 0.18, yoyo: true, repeat: 1 }}, A2);
    const N2 = at("n2");
    ["ge", "cr", "al", "fi", "jo"].forEach((k) => mouth(k, "smile", N2));
    hop("#s-alex", N2 + 0.1, 20, 2);
    blinkAll([["ge", [0.8, 3.2]], ["cr", [1.4]], ["al", [2.1]], ["fi", [1.9]], ["jo", [2.6]]]);
    window.__timelines["saludo"] = tl;
  </script>
</template>'''

    sp_chars = "".join(
        '<span class="ch">&nbsp;</span>' if ch == " " else f'<span class="ch">{esc(ch)}</span>'
        for ch in spec.get("spanish_input", "¿Qué dices?")
    )
    n_ch = max(len(spec.get("spanish_input", "¿Qué dices?")), 1)
    app_tpl = f'''<template>
  {{{{COMMON}}}}
  <style>
    #root {{ background: #121a3a; color: #231813; }}
    #a-bg, #a-{svg_id} {{ position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; }}
    #a-dim {{ position: absolute; inset: 0; background: #0b0f1f; opacity: 0.65; }}
    #a-flash {{ position: absolute; inset: 0; background: #ffffeb; }}
    #a-phone {{ position: absolute; left: 90px; top: 90px; width: 900px; height: 1740px; border-radius: 96px; background: #1a1a1a; border: 6px solid #000; box-shadow: 0 30px 80px rgba(0,0,0,0.5); }}
    #a-screen {{ position: absolute; left: 24px; top: 24px; right: 24px; bottom: 24px; border-radius: 74px; background: #ffffeb; overflow: hidden; }}
    #a-status {{ position: absolute; left: 70px; right: 70px; top: 30px; display: flex; justify-content: space-between; font-size: 30px; font-weight: 700; }}
    #a-nav {{ position: absolute; left: 46px; right: 46px; top: 94px; height: 96px; border: 4px solid #231813; border-radius: 48px; display: flex; align-items: center; padding: 0 20px; gap: 14px; background: #fff; }}
    #a-nav img {{ height: 60px; }} #a-nav b {{ font-size: 38px; font-weight: 900; }}
    #a-mode {{ position: absolute; left: 46px; right: 46px; top: 236px; display: flex; align-items: center; gap: 18px; }}
    #a-mode .lg {{ border: 4px solid #231813; border-radius: 28px; padding: 10px 26px; font-size: 38px; font-weight: 1000; background: #fff; }}
    #a-mode .lg.my {{ background: #7fe3d0; }} #a-mode .ar {{ font-size: 46px; font-weight: 1000; }}
    #a-in {{ position: absolute; left: 46px; right: 46px; top: 350px; height: 310px; border: 5px solid #231813; border-radius: 36px; background: #fff; padding: 26px 32px; }}
    .lb {{ font-size: 29px; font-weight: 900; letter-spacing: 0.12em; text-transform: uppercase; color: #5c5349; }}
    #a-txt {{ font-size: 62px; font-weight: 1000; line-height: 1.12; margin-top: 18px; color: #14100c; }}
    #a-txt .ch {{ opacity: 0; }}
    #a-caret {{ display: inline-block; width: 6px; height: 60px; background: #126e82; vertical-align: -8px; margin-left: 4px; }}
    #a-btn {{ position: absolute; left: 46px; right: 46px; top: 696px; height: 110px; border: 5px solid #231813; border-radius: 55px; background: #126e82; color: #fffaf0; font-size: 46px; font-weight: 1000; display: flex; align-items: center; justify-content: center; }}
    #a-out {{ position: absolute; left: 46px; right: 46px; top: 840px; height: 410px; border: 5px solid #231813; border-radius: 36px; background: #f0b43c; padding: 26px 32px; opacity: 0; }}
    #a-tr {{ font-size: 68px; font-weight: 1000; line-height: 1.1; margin-top: 14px; color: #14100c; }}
    #a-speak {{ position: absolute; left: 32px; bottom: 26px; display: flex; align-items: center; gap: 16px; background: #1a1a1a; color: #fff; border-radius: 26px; padding: 12px 24px; font-size: 34px; font-weight: 900; }}
    #a-wave {{ display: flex; gap: 7px; align-items: center; height: 40px; }}
    #a-wave i {{ display: block; width: 8px; height: 14px; background: #7fe3d0; border-radius: 4px; }}
    #a-head {{ position: absolute; left: 40px; right: 40px; top: 1320px; text-align: center; font-size: 56px; font-weight: 1000; line-height: 1.18; opacity: 0; }}
    #a-head em {{ font-style: normal; background: #7fe3d0; padding: 2px 14px; border-radius: 14px; }}
  </style>
  <div id="root" data-composition-id="app" data-width="1080" data-height="1920">
    <div id="a-bg">{bg_tag}</div><div id="a-dim"></div>
    <div id="a-phone"><div id="a-screen">
      <div id="a-status"><span>12:45</span><span>● 5G</span></div>
      <div id="a-nav"><img src="assets/img/logo-venado.png" alt="" /><b>Zacilingua</b></div>
      <div id="a-mode"><span class="lg">Español</span><span class="ar">→</span><span class="lg my">Maya</span></div>
      <div id="a-in"><div class="lb">Escribe en español</div><div id="a-txt">{sp_chars}<span id="a-caret"></span></div></div>
      <div id="a-btn">Traducir</div>
      <div id="a-out"><div class="lb" style="color:#231813">Maya</div><div id="a-tr">{esc(spec["maya_phrase"])}</div>
        <div id="a-speak">🔊 Escuchar <span id="a-wave"><i></i><i></i><i></i><i></i><i></i><i></i></span></div>
      </div>
      <div id="a-head">Lo escribes en español…<br /><em>y escuchas cómo suena.</em></div>
    </div></div><div id="a-flash"></div>
  </div>
  <script>
    {{{{HELPERS}}}}
    tl.fromTo("#a-flash", {{ opacity: 1 }}, {{ opacity: 0, duration: 0.25 }}, 0.02);
    tl.fromTo("#a-phone", {{ scale: 1.08, y: 36 }}, {{ scale: 1, y: 0, duration: 0.35, ease: "power3.out" }}, 0);
    tl.fromTo("#a-caret", {{ opacity: 1 }}, {{ opacity: 0, duration: 0.3, ease: "steps(1)", yoyo: true, repeat: Math.max(1, Math.floor({{{{D}}}} / 0.3) - 1) }}, 0);
    const N3 = at("n3"); const TY = Math.max(0.35, N3 - 0.25);
    tl.to("#a-txt .ch", {{ opacity: 1, duration: 0.01, stagger: 0.055 }}, TY);
    const DONE = TY + {n_ch} * 0.055;
    tl.to("#a-btn", {{ keyframes: [{{ scale: 0.94 }}, {{ scale: 1 }}], transformOrigin: "50% 50%", duration: 0.2 }}, DONE + 0.08);
    tl.fromTo("#a-out", {{ opacity: 0, scale: 0.9 }}, {{ opacity: 1, scale: 1, duration: 0.28, ease: "back.out(2)" }}, DONE + 0.22);
    tl.fromTo("#a-head", {{ opacity: 0, y: 20 }}, {{ opacity: 1, y: 0, duration: 0.28, ease: "back.out(2)" }}, wt("n3", "escuch", -0.35));
    const A3 = at("a3");
    tl.fromTo("#a-speak", {{ scale: 1 }}, {{ scale: 1.1, transformOrigin: "0% 50%", duration: 0.2, yoyo: true, repeat: 1 }}, A3 - 0.08);
    gsap.utils.toArray("#a-wave i").forEach((el, i) => {{
      tl.fromTo(el, {{ height: 14 }}, {{ height: 40, duration: 0.14 + (i % 3) * 0.03, yoyo: true, repeat: Math.max(1, Math.round(T.a3[1] / 0.16)), ease: "sine.inOut" }}, A3 + i * 0.03);
    }});
    tl.to("#a-phone", {{ scale: 1.018, transformOrigin: "50% 50%", duration: Math.max(0.4, {{{{D}}}} - 0.6), ease: "none" }}, 0.38);
    tl.to("#a-phone", {{ scale: 0.94, opacity: 0, duration: 0.2, ease: "power2.in" }}, {{{{D}}}} - 0.22);
    window.__timelines["app"] = tl;
  </script>
</template>'''

    final = f'''<template>
  {{{{COMMON}}}}
  <style>
    #root {{ background: #16203f; }}
    #f-{svg_id} {{ width: 1080px; height: 1920px; }}
    #f-gerson {{ left: 790px; }} #f-cristo {{ left: 170px; }} #f-alex {{ left: 390px; }}
    #f-fili {{ left: 600px; }} #f-josue {{ left: -20px; }}
    #f-fili svg, #f-gerson svg {{ transform: scaleX(-1); }}
    .spark {{ position: absolute; font-size: 64px; color: #ffd23f; -webkit-text-stroke: 4px #2e2622; paint-order: stroke fill; font-weight: 1000; opacity: 0; }}
    #f-end {{ position: absolute; left: 60px; right: 60px; top: 220px; background: #16203f; border: 8px solid #2e2622; border-radius: 50px; padding: 28px 32px 36px; color: #fffaf0; text-align: center; box-shadow: 0 18px 0 rgba(0,0,0,0.3); opacity: 0; }}
    #f-logo {{ display: flex; align-items: center; justify-content: center; gap: 20px; }}
    #f-logo img {{ width: 90px; height: 90px; border-radius: 26px; background: #fffaf0; padding: 8px; }}
    #f-logo b {{ font-size: 74px; font-weight: 1000; letter-spacing: -0.02em; }}
    #f-logo b i {{ font-style: normal; color: #7fe3d0; }}
    #f-q {{ font-size: 48px; font-weight: 1000; line-height: 1.15; margin-top: 16px; }}
    #f-chips {{ display: flex; flex-wrap: wrap; justify-content: center; gap: 14px; margin-top: 20px; }}
    #f-chips span {{ background: #fffaf0; color: #126e82; border: 5px solid #2e2622; border-radius: 22px; padding: 6px 20px 8px; font-size: 36px; font-weight: 1000; opacity: 0; }}
    #f-btn {{ display: inline-block; margin-top: 24px; background: #ffd23f; color: #2e2622; border: 6px solid #2e2622; border-radius: 30px; padding: 10px 36px 14px; font-size: 54px; font-weight: 1000; box-shadow: 0 10px 0 rgba(0,0,0,0.35); }}
    #f-btn small {{ display: block; font-size: 30px; font-weight: 800; letter-spacing: 0.08em; }}
    {GLOBOS} #f-bub1 {{ left: 330px; bottom: 960px; }} #f-bub2 {{ left: 40px; bottom: 960px; }}
  </style>
  <div id="root" data-composition-id="final" data-width="1080" data-height="1920">
    <div id="f-cam">{bg_tag}{{{{GERSON}}}}{{{{CRISTO}}}}{{{{ALEX}}}}{{{{FILI}}}}{{{{JOSUE}}}}</div>
    <div id="f-s1" class="spark" data-layout-ignore style="left: 300px; top: 330px">✦</div>
    <div id="f-s2" class="spark" data-layout-ignore style="left: 700px; top: 280px">✦</div>
    <div id="f-s3" class="spark" data-layout-ignore style="left: 520px; top: 200px">✦</div>
    <div id="f-bub1" class="bub al"><div class="b sm">{esc(l["al2"]["text"])}</div></div>
    <div id="f-bub2" class="bub jo"><div class="b sm">{esc(l["jo1"]["text"])}</div></div>
    <div id="f-end">
      <div id="f-logo"><img src="assets/img/logo-venado.png" alt="" /><b>zacilingua<i>.</i></b></div>
      <div id="f-q">{esc(spec.get("cta_question", "¿Ya conocías esta frase?"))}</div>
      <div id="f-chips"><span>🗣️ {esc(spec["maya_phrase"])}</span><span>🤙 {esc(spec["maya_reply"])}</span></div>
      <div id="f-btn"><small>PRUÉBALO EN</small>zacilingua.com</div>
    </div>
  </div>
  <script>
    {{{{HELPERS}}}}
    smileAll();
    tl.fromTo("#f-cam", {{ scale: 1.08, y: -24 }}, {{ scale: 1, y: 0, transformOrigin: "50% 60%", duration: 0.9, ease: "power2.out" }}, 0);
    const A = at("al2");
    head("al", -12, A - 0.1, 0.35); arm("al", -150, A - 0.05, 0.3);
    talk("#f-al-m-open", A, T.al2[1]); pop("#f-bub1", A - 0.05, end("al2", 0.25));
    ["#f-s1", "#f-s2", "#f-s3"].forEach((s, i) => {{
      tl.fromTo(s, {{ opacity: 0, scale: 0.3, rotation: 0 }}, {{ opacity: 1, scale: 1.1, rotation: 90, duration: 0.4 }}, A + 0.15 + i * 0.2);
      tl.to(s, {{ opacity: 0, duration: 0.25 }}, end("al2", 0.1 + i * 0.1));
    }});
    const J = at("jo1");
    arm("al", 0, J, 0.25); head("al", 0, J); arm("jo", -145, J - 0.05, 0.25);
    hop("#f-josue", J, 24, 2); talk("#f-jo-m-open", J, T.jo1[1]); pop("#f-bub2", J, end("jo1", 0.25));
    const E = at("n4", -0.2);
    tl.fromTo("#f-end", {{ opacity: 0, y: -60, scale: 0.9 }}, {{ opacity: 1, y: 0, scale: 1, duration: 0.35, ease: "back.out(1.8)" }}, E);
    tl.to("#f-chips span", {{ opacity: 1, duration: 0.2, stagger: 0.14 }}, E + 0.28);
    tl.fromTo("#f-btn", {{ scale: 1 }}, {{ scale: 1.08, duration: 0.24, yoyo: true, repeat: 3, ease: "sine.inOut" }}, wt("n4", "pru", -0.05));
    blinkAll([["ge", [0.8, 3.4]], ["cr", [1.5]], ["al", [2.4]], ["fi", [1.2]], ["jo", [0.6]]]);
    window.__timelines["final"] = tl;
  </script>
</template>'''

    (proj / "src" / "gancho.html").write_text(gancho, encoding="utf-8")
    (proj / "src" / "saludo.html").write_text(saludo, encoding="utf-8")
    (proj / "src" / "app.html").write_text(app_tpl, encoding="utf-8")
    (proj / "src" / "final.html").write_text(final, encoding="utf-8")


def _otro_guion(slug: str, spec: dict) -> bool:
    """True si la carpeta existe con otros diálogos (p. ej. un intento fallido editado después)."""
    f = ZACILINGUA_ROOT / f"video-{slug}" / "spec.json"
    try:
        return json.loads(f.read_text(encoding="utf-8")).get("lines") != spec.get("lines")
    except (OSError, ValueError, AttributeError):
        return f.parent.exists()


def _corto(text: str, limit: int = 58) -> str:
    """Recorta un globo de diálogo sin partir palabras."""
    return text if len(text) <= limit else text[:limit].rsplit(" ", 1)[0].rstrip(",;:. ") + "…"


def build_zacilingua_video(
    spec: dict,
    settings: Settings,
    py_exe: Path,
    log: Callable[[str], None] = print,
) -> Path:
    """Crea la carpeta del proyecto Hyperframes, genera voces Gemini Live, sincroniza y renderiza MP4."""
    slug = base = slugify(spec.get("slug") or "saludo-maya")
    n = 2
    # carpeta nueva si ya hay un video con ese nombre: si no, se pisaría y se reutilizarían sus voces
    while any((ZACILINGUA_ROOT / f"video-{slug}" / "renders").glob("*.mp4")) or _otro_guion(slug, spec):
        slug, n = f"{base}-{n}", n + 1
    proj = ZACILINGUA_ROOT / f"video-{slug}"
    for sub in ("src", "compositions", "parts", "tools", "assets/voice/raw/takes_live", "assets/bgm", "assets/fonts", "assets/img", "assets/sfx", "renders"):
        (proj / sub).mkdir(parents=True, exist_ok=True)

    for folder, pat in [("parts", "*"), ("assets/fonts", "*"), ("assets/img", "*"), ("assets/sfx", "*")]:
        for f in (TEMPLATE_DIR / folder).glob(pat):
            if f.is_file():
                shutil.copy2(f, proj / folder / f.name)
    for f in ("captions.tpl.html", "wipes.tpl.html", "build_scenes.py"):
        shutil.copy2(TEMPLATE_DIR / "tools" / f, proj / "tools" / f)
    cap = proj / "tools" / "captions.tpl.html"  # subtítulos más grandes: se leen sin acercar el teléfono
    cap.write_text(cap.read_text(encoding="utf-8").replace("font-size: 54px", "font-size: 66px"), encoding="utf-8")
    shutil.copy2(TEMPLATE_DIR / "hyperframes.json", proj / "hyperframes.json")
    (proj / "spec.json").write_text(json.dumps(spec, ensure_ascii=False, indent=2), encoding="utf-8")

    _write_tools(proj, spec, settings.root / ".env")
    _write_scenes(proj, spec)

    def run_step(cmd: list[str], desc: str) -> None:
        log(f"[Zacilingua] {desc}...")
        proc = subprocess.Popen(
            cmd,
            cwd=str(proj),
            env=UTF8_ENV, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        assert proc.stdout is not None
        for line in proc.stdout:
            s = line.rstrip()
            if s:
                log(s)
        code = proc.wait()
        if code != 0:
            raise RuntimeError(f"Falló '{desc}' (exit {code})")

    run_step([str(py_exe), "tools/gen_bgm.py"], "Sintetizando música de fondo")
    run_step([str(py_exe), "tools/gen_voces_live.py"], "Generando voces con Gemini Live")
    run_step([str(py_exe), "tools/timing.py"], "Calculando tiempos con Whisper local")
    run_step([str(py_exe), "tools/build_scenes.py"], "Compilando escenas HTML/GSAP")
    run_step([str(py_exe), "tools/build_captions.py"], "Generando subtítulos sincronizados")
    run_step([str(py_exe), "tools/build_index.py"], "Construyendo timeline principal")
    out_mp4 = proj / "renders" / f"zacilingua-{slug}-9x16.mp4"
    run_step(["npx.cmd", "--yes", "hyperframes", "render", "--output", str(out_mp4)], "Renderizando MP4 con Hyperframes")
    return out_mp4
