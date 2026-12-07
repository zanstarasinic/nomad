from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from api import main
from core import analytics, database, i18n, review
from tests.test_analytics import add

TODAY = date(2026, 12, 7)


@pytest.fixture
def conn():
    c = database.connect(":memory:")
    yield c
    c.close()


def stats(r):
    return {s["key"]: s for s in r["stats"]}


def seed(conn):
    """Revolut from January, NLB only from 3 September: the year counts from 3 September."""
    add(conn, "2026-01-05", -500, "Early", "Elektronika", "revolut")      # before NLB history: left out
    add(conn, "2026-09-03", 1000, "Plača", "Prihodki")
    add(conn, "2026-10-02", 1000, "Plača", "Prihodki")
    t212 = add(conn, "2026-09-06", -150, "TRADING 212", "Ostalo")
    own = add(conn, "2026-09-07", -200, "PRENOS NA REVOLUT", "Ostalo")
    conn.execute("UPDATE transactions SET is_internal_transfer = 1, raw_description = 'TRADING 212 UK' WHERE id = ?", (t212,))
    conn.execute("UPDATE transactions SET is_internal_transfer = 1 WHERE id = ?", (own,))
    for i in range(40):   # 40 coffees, every other day from 10 Sep, at 8:xx (exact time)
        add(conn, f"{date(2026, 9, 10) + timedelta(days=2 * i)}T08:{i % 60:02d}:00", -3.0, "Kavarna Rog", "Hrana zunaj", "revolut", exact=1)
    add(conn, "2026-10-17", -120.0, "Mimovrste", "Elektronika")          # biggest purchase, priciest day (a Saturday)
    add(conn, "2026-10-17T14:00:00", -10.0, "Spar", "Trgovina / Vsakdan", "revolut", exact=1)
    add(conn, "2026-11-20", -25.0, "Ana", "P2P / Flik")                   # not a merchant
    conn.commit()


def test_totals_match_analytics(conn):
    seed(conn)
    r = review.year_review(conn, 2026, TODAY)
    start, end = date(2026, 9, 3), TODAY
    s = stats(r)
    assert s["spent"]["value"] == round(sum(analytics.category_totals(conn, start, end).values()), 2) == 40 * 3 + 130 + 25
    assert s["income"]["value"] == round(analytics.income_total(conn, start, end), 2) == 2000
    assert s["net"]["value"] == 2000 - 275 and s["net"]["savings_transfers"] == 150 and s["net"]["rate"] == round(1725 / 2000 * 100, 1)
    assert s["categories"]["items"][0] == {"category": "Elektronika", "total": 120.0, "pct": round(120 / 275 * 100, 1)}
    assert s["merchant_visits"]["name"] == "Kavarna Rog" and s["merchant_visits"]["value"] == 40
    assert s["merchant_money"]["name"] == "Kavarna Rog" and s["merchant_money"]["value"] == 120   # tie on €120, then by name
    assert s["biggest"]["value"] == 120 and s["biggest"]["name"] == "Mimovrste"
    assert r["summary"]["purchases"] == 42   # P2P is not a purchase
    assert "change" not in s   # no comparable earlier period with both accounts


def test_partial_year_and_years(conn):
    seed(conn)
    add(conn, "2025-06-01", -9, "Old", "Ostalo", "revolut"); conn.commit()
    r = review.year_review(conn, None, TODAY)
    assert r["year"] == 2026 and r["years"] == [2026]   # 2025 has Revolut only: not offered
    assert (r["from"], r["to"], r["partial"], r["days"]) == ("2026-09-03", "2026-12-07", True, 96)
    assert r["months"] == round(96 / 30.4375, 1) and "3. sept." in r["coverage"]
    i18n.set_lang("en")
    try:
        assert "3 Sep" in review.year_review(conn, 2026, TODAY)["coverage"]
    finally:
        i18n.set_lang("sl")
    old = review.year_review(conn, 2025, TODAY)
    assert old["stats"] == [] and old["rank"] is None and old["from"] is None


def test_day_streak_hour_weekday(conn):
    seed(conn)
    s = stats(review.year_review(conn, 2026, TODAY))
    assert s["day"]["date"] == "2026-10-17" and s["day"]["value"] == 130
    # coffees every other day until 27 Nov, P2P on 20 Nov doesn't count: longest gap 28 Nov … 7 Dec
    assert s["streak"]["value"] == 10 and "28. nov." in s["streak"]["caption"]
    assert s["hour"]["value"] == 8
    assert s["weekday"]["name"] == "Sobota"


def test_streak_helper():
    d = date(2026, 1, 1)
    daily = {d: 5, d + timedelta(days=4): 1}
    assert review._streak(daily, d, d + timedelta(days=9)) == (5, d + timedelta(days=5))
    assert review._streak({}, d, d + timedelta(days=2)) == (3, d)


def test_months_vs_limit_and_change(conn):
    # both accounts from 1 Jan 2025: 2026 compares with the same days of 2025
    add(conn, "2025-01-01", -1, "Spar", "Trgovina / Vsakdan", "revolut")
    add(conn, "2025-01-01", -1, "Spar", "Trgovina / Vsakdan", "nlb")
    add(conn, "2025-03-10", -40, "Wolt", "Dostava")
    for m, amount in ((1, 300), (2, 500), (3, 200)):
        add(conn, f"2026-{m:02d}-10", -amount, "Spar", "Trgovina / Vsakdan")
    add(conn, "2026-02-11", -100, "Wolt", "Dostava")
    conn.commit()
    s = stats(review.year_review(conn, 2026, date(2026, 4, 5)))   # Jan–Mar complete, April not
    assert s["best_month"]["value"] == 200 and s["best_month"]["name"] == "Marec"
    assert s["worst_month"]["value"] == 600 and s["within"]["value"] == 2 and s["within"]["of"] == 3   # limit 450
    assert s["change"]["name"] == "Trgovina / Vsakdan" and s["change"]["value"] == 1000 - 2 and s["change"]["before"] == 2


def test_rank_rules():
    base = {"save_rate": 5.0, "top_visits": "Spar", "months": 0, "within": 0, "streak": 0, "top_cat": "Prevoz"}
    assert review.rank(base)["key"] == "explorer"
    assert review.rank({**base, "save_rate": 20})["key"] == "saver"
    assert review.rank({**base, "top_visits": "Kavarna Rog"})["key"] == "coffee"
    assert review.rank({**base, "months": 4, "within": 3})["key"] == "limit"
    assert review.rank({**base, "streak": 7})["key"] == "pause"
    assert review.rank({**base, "top_cat": "Dostava"})["key"] == "gourmet"
    assert review.rank({**base, "top_cat": "Najem športa"})["key"] == "athlete"
    assert review.rank({**base, "save_rate": 30, "top_visits": "Caffe Bar"})["key"] == "saver"   # first match wins


def test_empty(conn):
    r = review.year_review(conn, None, TODAY)
    assert r["years"] == [] and r["stats"] == [] and r["rank"] is None and r["year"] == 2026
    add(conn, "2026-12-01", 500, "Plača", "Prihodki"); conn.commit()   # income only, nothing spent
    r = review.year_review(conn, 2026, TODAY)
    assert r["stats"] == [] and r["from"] == "2026-12-01"


def test_api(tmp_path):
    path = tmp_path / "t.db"

    def db():
        c = database.connect(path)
        yield c
        c.close()

    main.app.dependency_overrides[main.get_db] = db
    try:
        with TestClient(main.app) as client:
            assert client.get("/api/review").json()["stats"] == []
            assert client.get("/api/review?year=1999").status_code == 422
            c = database.connect(path); seed(c); c.close()
            r = client.get("/api/review?year=2026", headers={"X-Nomad-Lang": "en"}).json()
            assert r["years"] == [2026] and stats(r)["spent"]["label"] == "Spent"
    finally:
        main.app.dependency_overrides.clear()


def test_budgets_kept_matches_category_totals_per_month(conn):
    """Budgets kept = (complete month × budget) pairs within the limit, by the same totals as Proračuni (splits expanded)."""
    from core import adjustments, budgets
    seed(conn)
    split = add(conn, "2026-10-20", -100.0, "Spar", "Trgovina / Vsakdan"); conn.commit()
    adjustments.set_splits(conn, split, [{"amount": -70.0, "category": "Hrana zunaj"}, {"amount": -30.0, "category": "Trgovina / Vsakdan"}])
    budgets.set_budget(conn, "Hrana zunaj", 60); budgets.set_budget(conn, "Elektronika", 100); conn.commit()
    s = stats(review.year_review(conn, 2026, TODAY))
    full = ["2026-10", "2026-11"]   # September starts before the aligned start (3 Sep), December is not over
    want = sum(analytics.category_totals(conn, *analytics.month_bounds(m))[c] <= v for m in full for c, v in budgets.budgets(conn).items())
    assert s["budgets"]["of"] == 4 and s["budgets"]["value"] == want == 2   # October: Hrana zunaj 70+ and Elektronika 120 over



def test_default_year_waits_four_weeks_into_a_new_year():
    assert review.default_year([2027, 2026], date(2027, 1, 10), date(2026, 3, 1)) == 2026
    assert review.default_year([2027, 2026], date(2027, 2, 1), date(2026, 3, 1)) == 2027
    assert review.default_year([2027], date(2027, 1, 10), date(2027, 1, 2)) == 2027
    assert review.default_year([2026], date(2027, 1, 10), date(2026, 3, 1)) == 2026
    assert review.default_year([], date(2027, 1, 10), None) == 2027
