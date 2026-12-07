from datetime import date

import pytest

from viral_video_analyzer.analyzers.metrics import (
    age_days,
    engagement_rate,
    enrich,
    is_viral,
    views_per_day,
    virality_score,
)
from viral_video_analyzer.config import NicheConfig
from viral_video_analyzer.models import VideoMeta

TODAY = date(2026, 12, 6)


def make_video(**kw) -> VideoMeta:
    base = dict(video_id="abc", url="https://youtube.com/shorts/abc", views=100_000,
                likes=5_000, comments=500, upload_date=date(2026, 11, 26))
    base.update(kw)
    return VideoMeta(**base)


class TestEngagementRate:
    def test_basic(self):
        assert engagement_rate(1000, 90, 10) == pytest.approx(0.1)

    def test_none_counts_as_zero(self):
        assert engagement_rate(1000, None, 10) == pytest.approx(0.01)
        assert engagement_rate(1000, None, None) == 0.0

    @pytest.mark.parametrize("views", [0, None, -5])
    def test_no_views_returns_none(self, views):
        assert engagement_rate(views, 10, 10) is None

    def test_rounding(self):
        assert engagement_rate(3, 1, 0) == 0.333333


class TestViewsPerDay:
    def test_basic(self):
        assert views_per_day(100_000, date(2026, 11, 26), TODAY) == 10_000

    def test_same_day_uses_one_day_minimum(self):
        assert views_per_day(5_000, TODAY, TODAY) == 5_000

    def test_future_date_is_clamped(self):
        assert age_days(date(2026, 12, 10), TODAY) == 0
        assert views_per_day(5_000, date(2026, 12, 10), TODAY) == 5_000

    def test_missing_date(self):
        assert views_per_day(5_000, None, TODAY) is None


def test_enrich_sets_both_metrics():
    v = enrich(make_video(), today=TODAY)
    assert v.engagement_rate == pytest.approx(0.055)
    assert v.views_per_day == 10_000


class TestIsViral:
    niche = NicheConfig(min_views=50_000, min_views_per_day=5_000, max_age_days=30)

    def test_viral(self):
        assert is_viral(enrich(make_video(), TODAY), self.niche, TODAY)

    def test_too_few_views(self):
        assert not is_viral(enrich(make_video(views=10_000), TODAY), self.niche, TODAY)

    def test_too_slow(self):
        v = enrich(make_video(views=60_000, upload_date=date(2026, 11, 20)), TODAY)  # ~3.7k/día
        assert not is_viral(v, self.niche, TODAY)

    def test_too_old(self):
        v = enrich(make_video(views=10_000_000, upload_date=date(2026, 1, 1)), TODAY)
        assert not is_viral(v, self.niche, TODAY)

    def test_unknown_date_relies_on_views(self):
        assert is_viral(make_video(upload_date=None), self.niche, TODAY)


def test_virality_score_rewards_engagement():
    low = enrich(make_video(likes=100, comments=0), TODAY)
    high = enrich(make_video(likes=20_000, comments=2_000), TODAY)
    assert virality_score(high) > virality_score(low)
