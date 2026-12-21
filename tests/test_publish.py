from pathlib import Path

from viral_video_analyzer.config import load_settings
from viral_video_analyzer.generators.publish import build_publish_kit, rank_hashtags
from viral_video_analyzer.models import VideoMeta

ROOT = Path(__file__).resolve().parents[1]


def vid(i, title, vpd, channel, query="#sabiasque"):
    return VideoMeta(video_id=str(i), url="u", title=title, views_per_day=vpd, channel=channel, query=query)


VIDEOS = [
    vid(1, "A #Curiosidades #shorts #marcaX", 90_000, "c1"), vid(2, "B #curiosidades #marcaX", 110_000, "c1"),
    vid(3, "C #curiosidades #gaming", 100_000, "c2"), vid(4, "D #gaming #shorts #어몽", 5_000, "c3"),
    vid(5, "E #어몽", 5_000, "c4"),
]


class LLM:
    def __init__(self, out):
        self.out = out

    def complete_json(self, prompt, **_):
        assert "{{" not in prompt
        if isinstance(self.out, Exception):
            raise self.out
        return self.out


def kit(llm, title="Curiosidades del espacio"):
    return build_publish_kit(load_settings(ROOT), VIDEOS, {"rules": {}}, "justfilii", title, "guion", llm)


def test_rank_uses_views_and_ignores_single_channel_and_other_alphabets():
    r = {x["tag"].lower(): x for x in rank_hashtags(VIDEOS)}
    assert "marcax" not in r and "어몽" not in r
    assert r["curiosidades"]["videos"] == 3 and r["curiosidades"]["median_vpd"] == 100_000
    assert r["curiosidades"]["score"] > r["gaming"]["score"]
    assert r["shorts"]["generic"]


def test_kit_marks_measured_tags_and_drops_generic_and_duplicates():
    k = kit(LLM({"title": "¿Y si vivieras en Marte? #fyp", "alternatives": ["Otro"], "description": "d",
                 "hashtags": ["#Espacio", "curiosidades", "Curiosidades", "viral", "marte rojo"]}))
    assert [t["tag"] for t in k["hashtags"]] == ["curiosidades", "espacio", "marterojo", "shorts"]
    assert [t["measured"] for t in k["hashtags"]][:2] == [True, False]
    assert k["title"] == "¿Y si vivieras en Marte?"
    assert k["title_with_tags"].startswith(k["title"] + " #curiosidades") and len(k["title_with_tags"]) <= 100


def test_kit_survives_llm_failure_and_missing_llm():
    for llm in (None, LLM(RuntimeError("sin red"))):
        k = kit(llm)
        assert k["source"] == "datos" and k["hashtags"][0]["tag"] == "curiosidades"
        assert bool(k["warning"]) == (llm is not None)
