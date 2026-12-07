from datetime import date

import pytest
from fastapi.testclient import TestClient

from api import main
from core import adjustments, analytics, budgets, database, scheduler
from tests.test_analytics import add

TODAY = date(2026, 12, 15)   # half of December (15/31) has passed


@pytest.fixture
def conn():
    c = database.connect(":memory:")
    yield c
    c.close()


def filled(conn):
    add(conn, "2026-08-20", -1, source="revolut")              # Revolut history starts earlier ...
    add(conn, "2026-09-01", -1, source="nlb")                  # ... NLB on 1 Sep: Sep, Oct, Nov are complete
    for month, food in (("09", 101), ("10", 140), ("11", 125)):
        add(conn, f"2026-{month}-05", -food, merchant="Spar", category="Trgovina / Vsakdan")
    add(conn, "2026-11-08", -33, merchant="Bar", category="Hrana zunaj")
    dinner = add(conn, "2026-12-02", -80, merchant="Gostilna", category="Hrana zunaj")
    flik = add(conn, "2026-12-02", 30, merchant="Flik Ana", category="P2P / Flik")
    adjustments.link_reimbursement(conn, dinner, flik, 30)   # counts €50
    shop = add(conn, "2026-12-03", -100, merchant="Spar", category="Trgovina / Vsakdan")
    adjustments.set_splits(conn, shop, [{"amount": -60.0, "category": "Trgovina / Vsakdan"}, {"amount": -40.0, "category": "Hrana zunaj"}])
    out = add(conn, "2026-12-04", -200, merchant="Revolut", category="Ostalo")
    conn.execute("UPDATE transactions SET is_internal_transfer = 1 WHERE id = ?", (out,))
    conn.commit()


def test_spent_matches_category_totals_and_status(conn):
    filled(conn)
    budgets.set_budget(conn, "Hrana zunaj", 100)
    budgets.set_budget(conn, "Trgovina / Vsakdan", 200)
    budgets.set_budget(conn, "Ostalo", 50)
    r = budgets.get_budgets(conn, "2026-12", TODAY)
    rows = {b["category"]: b for b in r["budgets"]}
    totals = analytics.category_totals(conn, *analytics.month_bounds("2026-12"))
    assert {c: b["spent"] for c, b in rows.items()} == {"Hrana zunaj": 90.0, "Trgovina / Vsakdan": 60.0, "Ostalo": 0.0}
    assert all(round(totals[c], 2) == b["spent"] for c, b in rows.items())
    food = rows["Hrana zunaj"]
    assert food["expected_by_today"] == round(100 * 15 / 31, 2) and food["status"] == "ahead" and food["left"] == 10.0
    assert rows["Trgovina / Vsakdan"]["status"] == "ok" and rows["Ostalo"]["status"] == "ok"
    past = {b["category"]: b for b in budgets.get_budgets(conn, "2026-11", TODAY)["budgets"]}
    assert past["Hrana zunaj"]["expected_by_today"] == 100 and past["Hrana zunaj"]["status"] == "ok"
    budgets.set_budget(conn, "Hrana zunaj", 80)
    assert budgets.get_budgets(conn, "2026-12", TODAY)["budgets"][0] == {
        "category": "Hrana zunaj", "limit": 80, "spent": 90.0, "expected_by_today": round(80 * 15 / 31, 2), "left": -10.0, "status": "over"}


@pytest.mark.parametrize("spent, expected, want", [(10, 10, "ok"), (10.5, 10, "ok"), (10.6, 10, "ahead"), (100.01, 100, "over"), (0, 0, "ok")])
def test_status_rule(spent, expected, want):
    assert budgets.status(spent, 100, expected) == want


def test_suggestions_round_up_median_and_skip_partial_months(conn):
    filled(conn)
    hints = {s["category"]: s["limit"] for s in budgets.get_budgets(conn, "2026-12", TODAY)["suggestions"]}
    assert hints == {"Trgovina / Vsakdan": 130}   # median(101, 140, 125) → 130; Bar and Ostalo only once → median 0
    budgets.set_budget(conn, "Trgovina / Vsakdan", 150)
    assert "Trgovina / Vsakdan" not in {s["category"] for s in budgets.get_budgets(conn, "2026-12", TODAY)["suggestions"]}
    assert budgets.suggest(conn, date(2026, 10, 1)) == {"Trgovina / Vsakdan": 110, "Ostalo": 10}   # only September counts (August is before NLB data)
    assert budgets.suggest(database.connect(":memory:"), TODAY) == {}


@pytest.fixture
def client(tmp_path):
    path = tmp_path / "t.db"

    def db():
        c = database.connect(path)
        yield c
        c.close()

    main.app.dependency_overrides[main.get_db] = db
    with TestClient(main.app) as c:
        yield c
    main.app.dependency_overrides.clear()


def test_put_set_remove_and_validate(client):
    assert client.get("/api/budgets").json()["budgets"] == []
    assert client.put("/api/budgets", json={"category": "Dostava", "limit": 60}).json() == {"category_budgets": {"Dostava": 60}}
    r = client.get("/api/budgets?month=2026-11").json()
    assert r["month"] == "2026-11" and r["budgets"][0]["category"] == "Dostava" and r["budgets"][0]["limit"] == 60
    assert "Prihodki" not in r["categories"] and "P2P / Flik" not in r["categories"]
    assert client.put("/api/budgets", json={"category": "Dostava", "limit": 0}).json() == {"category_budgets": {}}
    client.put("/api/budgets", json={"category": "Stave", "limit": 20})
    assert client.put("/api/budgets", json={"category": "Stave", "limit": None}).json() == {"category_budgets": {}}
    assert client.put("/api/budgets", json={"category": "Nekaj", "limit": 5}).status_code == 422
    assert client.put("/api/budgets", json={"category": "Dostava", "limit": -1}).status_code == 422
    assert client.put("/api/budgets", json={"category": "Prihodki", "limit": 5}).status_code == 400
    assert client.get("/api/budgets?month=2026-13").status_code == 422


def test_summary_says_over_budget_once():
    conn = database.connect()
    add(conn, "2026-12-02", -90, merchant="Wolt", category="Dostava")
    conn.commit()
    budgets.set_budget(conn, "Dostava", 50)
    _, body = scheduler.build_summary(conn, today=date(2026, 12, 3))
    assert "Proračun presežen: Dostava €90,00 / €50,00" in body
    _, again = scheduler.build_summary(conn, today=date(2026, 12, 4))
    assert "Proračun presežen" not in again


def test_lumpy_categories_are_never_ahead_only_over():
    from core.budgets import status
    assert status(70, 90, 20, "Naročnine") == "ok"
    assert status(95, 90, 20, "Naročnine") == "over"
    assert status(70, 90, 20, "Dostava") == "ahead"
