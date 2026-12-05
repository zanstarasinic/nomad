from datetime import date, timedelta

import pytest

from core import database, datamining as dm
from tests.test_analytics import add

TODAY = date(2026, 12, 5)   # Saturday


@pytest.fixture
def conn():
    c = database.connect(":memory:")
    yield c
    c.close()


def days(start, end):
    return [start + timedelta(days=i) for i in range((end - start).days + 1)]


# --- alignment -------------------------------------------------------------------------

def test_common_start_is_latest_first_date_across_accounts(conn):
    assert dm.common_start_date(conn) is None
    add(conn, "2026-06-02", -10, source="revolut")
    assert dm.common_start_date(conn) == date(2026, 6, 2)
    add(conn, "2026-09-07", -10, source="nlb")
    add(conn, "2026-10-01", -10, source="nlb")
    assert dm.common_start_date(conn) == date(2026, 9, 7)


# --- A: Monte Carlo --------------------------------------------------------------------

def seed_daily(conn, start, end, amount=lambda d: 10.0, **kw):
    for d in days(start, end):
        a = amount(d)
        if a:
            add(conn, d.isoformat(), -a, merchant=f"M{d.weekday()}", category="Hrana zunaj", **kw)


def test_monte_carlo_quantiles_ordered_and_probability_bounded(conn):
    seed_daily(conn, date(2026, 9, 7), TODAY, amount=lambda d: 5.0 + d.weekday() * 4 + (d.day % 3) * 6, source="nlb")
    add(conn, "2026-09-07", -1, source="revolut")
    mc = dm.run_monte_carlo_burn_rate(conn, "2026-12", today=TODAY)
    assert 0 <= mc["prob_within_target"] <= 100
    assert mc["today_day"] == 5 and mc["days_in_month"] == 31
    first, *rest = mc["forecast_series"]
    assert first["day"] == 5 and first["p10"] == first["p90"] == mc["actual_mtd"]
    assert [p["day"] for p in rest] == list(range(6, 32))
    for p in rest:
        assert p["p10"] <= p["p25"] <= p["p50"] <= p["p75"] <= p["p90"]
    assert all(b["p50"] >= a["p50"] for a, b in zip(mc["forecast_series"], rest))   # cumulative
    assert mc["projected_median_end"] == rest[-1]["p50"] and mc["projected_p90_end"] == rest[-1]["p90"]
    assert mc == dm.run_monte_carlo_burn_rate(conn, "2026-12", today=TODAY)          # seeded
    ex = mc["explain"]
    assert ex["sims"] == 2000 and 0 <= ex["within"] <= 2000
    assert ex["within"] / 20 == pytest.approx(mc["prob_within_target"], abs=0.05)
    assert sum(b["count"] for b in ex["histogram"]) == 2000
    assert [w["weekday"] for w in ex["weekdays"]] == list(range(7)) and sum(w["days"] for w in ex["weekdays"]) == mc["history_days"]
    assert [e["date"][-2:] for e in ex["example"]] == [f"{d:02d}" for d in range(6, 32)]
    for e in ex["example"]:   # each future day is filled from a past day with the same weekday
        assert date.fromisoformat(e["from"]).weekday() == date.fromisoformat(e["date"]).weekday() < 7
        assert date.fromisoformat(e["from"]) < TODAY
    assert ex["example_end"] == pytest.approx(mc["actual_mtd"] + sum(e["amount"] for e in ex["example"]), abs=0.05)


def test_monte_carlo_keeps_zero_days_and_ignores_pre_alignment_history(conn):
    # Revolut: big spending long before NLB existed must not enter the sample
    seed_daily(conn, date(2026, 6, 2), date(2026, 9, 6), amount=lambda d: 500.0, source="revolut")
    # aligned history: €30 only on Mondays, every other day €0
    seed_daily(conn, date(2026, 9, 7), date(2026, 12, 4), amount=lambda d: 30.0 if d.weekday() == 0 else 0, source="nlb")
    mc = dm.run_monte_carlo_burn_rate(conn, "2026-12", today=TODAY)
    mondays = sum(1 for d in days(TODAY + timedelta(days=1), date(2026, 12, 31)) if d.weekday() == 0)
    assert mc["actual_mtd"] == 0
    assert mc["projected_median_end"] == mc["projected_p90_end"] == 30.0 * mondays
    assert mc["prob_within_target"] == 100.0


def test_monte_carlo_without_enough_history_returns_no_forecast(conn):
    add(conn, "2026-12-01", -20, source="nlb")
    mc = dm.run_monte_carlo_burn_rate(conn, "2026-12", today=TODAY)
    assert mc["prob_within_target"] is None and mc["forecast_series"] == []


def test_monte_carlo_past_month_is_settled(conn):
    add(conn, "2026-11-10", -500, category="Hrana zunaj")
    mc = dm.run_monte_carlo_burn_rate(conn, "2026-11", today=TODAY)
    assert mc["prob_within_target"] == 0.0 and mc["projected_median_end"] == 500


# --- B: drift --------------------------------------------------------------------------

def test_mann_whitney_exact_and_ties():
    u, p = dm.mann_whitney_greater([10, 11, 12, 13], [1, 2, 3, 4, 5, 6, 7, 8])
    assert u == 32 and p == pytest.approx(1 / 495)
    _, p = dm.mann_whitney_greater([0, 0, 0, 0], [0, 0, 0, 0])
    assert p == 1.0
    _, p = dm.mann_whitney_greater([1, 2, 3, 4], [10, 11, 12, 13, 14])
    assert p > 0.95


def drift_data(conn, recent_weekly, base_weekly=10.0, category="Hrana zunaj"):
    add(conn, "2026-09-07", -1, source="revolut", category="Ostalo")
    weeks = [date(2026, 9, 7) + timedelta(weeks=i) for i in range(12)]   # last complete week ends Nov 29
    for i, w in enumerate(weeks):
        amount = recent_weekly if i >= 8 else base_weekly + (i % 3)
        add(conn, (w + timedelta(days=2)).isoformat(), -amount, merchant="Bistro", category=category)


def test_drift_flags_significant_creep_above_threshold(conn):
    drift_data(conn, recent_weekly=20.0)                     # ≈ +€39/month
    [r] = dm.detect_category_drift(conn, today=TODAY)
    assert r["category"] == "Hrana zunaj" and r["p_value"] < 0.05
    assert r["monthly_delta_eur"] == pytest.approx((20 - 11) * 4.333, abs=0.01)   # NLB starts Sep 9, so baseline weeks start Sep 14
    assert r["recent_monthly_avg"] > r["baseline_monthly_avg"]
    assert r["reason_sl"].startswith("Trend navzgor: +€")


def test_drift_ignores_creep_below_threshold(conn):
    drift_data(conn, recent_weekly=15.0)                     # significant but ≈ +€17/month
    assert dm.detect_category_drift(conn, today=TODAY) == []
    assert dm.detect_category_drift(conn, min_monthly_eur=10, today=TODAY)


def test_drift_threshold_comes_from_settings(conn):
    drift_data(conn, recent_weekly=15.0)
    conn.execute("INSERT OR REPLACE INTO app_settings VALUES ('category_drift_min_eur', '10')")
    assert dm.detect_category_drift(conn, today=TODAY)


def test_drift_needs_four_baseline_weeks(conn):
    add(conn, "2026-11-02", -1, source="revolut")
    add(conn, "2026-11-03", -50, category="Hrana zunaj")
    assert dm.detect_category_drift(conn, today=TODAY) == []


# --- C: sequences ----------------------------------------------------------------------

def test_sequential_pattern_support_confidence_lift(conn):
    start = date(2026, 9, 7)
    for i in range(6):   # a Friday dinner out, then clothes the next day (exact times)
        fri = start + timedelta(days=4 + 7 * i)
        add(conn, f"{fri}T19:30:00", -20, merchant="Bistro", category="Hrana zunaj", source="revolut", exact=1)
        add(conn, f"{fri + timedelta(days=1)}T11:00:00", -40, merchant="Butik", category="Oblačila", source="revolut", exact=1)
    for i in range(12):  # unrelated groceries on Mondays/Tuesdays, never followed by clothes
        add(conn, f"{start + timedelta(days=7 * (i % 6) + (i % 2))}T09:00:00", -15, merchant="Spar", category="Trgovina / Vsakdan",
            source="revolut", exact=1)
    rules = dm.mine_sequential_patterns(conn)
    rule = next(r for r in rules if r["antecedent"] == "CAT:Hrana zunaj" and r["consequent"] == "CAT:Oblačila")
    assert rule["support"] == 6 and rule["confidence"] == 1.0
    assert rule["lift"] == pytest.approx(24 / 6, abs=0.01)   # 6 of 24 events are followed by clothes
    assert "v 100 % primerov sledi Oblačila" in rule["summary_sl"]
    assert all(r["antecedent"] != r["consequent"] for r in rules)
    assert all(r["support"] >= 5 and r["confidence"] >= 0.5 and r["lift"] >= 1.8 for r in rules)
    assert len(rules) <= 5


def test_sequential_window_rules():
    ex = lambda h: {"exact": True, "when": __import__("datetime").datetime(2026, 9, 7) + timedelta(hours=h)}
    day = lambda d: {"exact": False, "when": __import__("datetime").datetime(2026, 9, 7) + timedelta(days=d)}
    assert not dm._follows(ex(0), ex(1)) and dm._follows(ex(0), ex(2)) and dm._follows(ex(0), ex(48)) and not dm._follows(ex(0), ex(49))
    assert not dm._follows(day(0), day(0)) and dm._follows(day(0), day(2)) and not dm._follows(day(0), day(3))


# --- D: clustering ---------------------------------------------------------------------

def test_day_clusters_are_deterministic_and_ordered_by_spend(conn):
    add(conn, "2026-09-07", -1, source="revolut", category="Ostalo")
    for d in days(date(2026, 9, 7), TODAY):
        if d.weekday() >= 5:     # weekends: many, big purchases
            for h in (12, 19, 21):
                add(conn, f"{d}T{h}:00:00", -40, merchant="Bar", category="Druženje / Zabava", source="revolut", exact=1)
        elif d.weekday() in (1, 3):
            add(conn, f"{d}T10:00:00", -25, merchant="Spar", category="Trgovina / Vsakdan", source="revolut", exact=1)
    out = dm.cluster_behavioral_days(conn, today=TODAY)
    labels = [a["label"] for a in out["archetypes"]]
    assert labels == ["Miren dan", "Rutinski nabavni dan", "Intenziven / vikend dan"]
    spends = [a["avg_spend"] for a in out["archetypes"]]
    assert spends == sorted(spends) and spends[0] < 1 and spends[-1] > 100
    assert sum(a["days"] for a in out["archetypes"]) == out["days_total"] == (TODAY - date(2026, 9, 7)).days + 1
    assert sum(a["current_month_days"] for a in out["archetypes"]) == out["current_month_days"] == 5
    assert out["archetypes"][2]["weekend_share"] == 1.0
    assert out == dm.cluster_behavioral_days(conn, today=TODAY)


def test_insights_shape(conn):
    out = dm.insights(conn, today=TODAY)
    assert set(out) == {"common_start_date", "category_drift_min_eur", "category_drift", "sequential_patterns", "day_clusters"}
