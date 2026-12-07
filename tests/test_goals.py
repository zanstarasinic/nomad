from datetime import date

import pytest
from fastapi.testclient import TestClient

from api import main
from core import database, goals
from tests.test_analytics import add

TODAY = date(2026, 12, 7)


@pytest.fixture
def conn():
    c = database.connect(":memory:")
    yield c
    c.close()


@pytest.mark.parametrize("today, deadline, want", [
    (date(2026, 12, 7), date(2026, 12, 31), 1),    # this month counts
    (date(2026, 12, 31), date(2027, 1, 1), 2),     # month boundary: December and January
    (date(2026, 12, 1), date(2027, 6, 30), 7),     # Dec … Jun
    (date(2027, 1, 31), date(2027, 2, 1), 2),
    (date(2026, 12, 7), date(2026, 12, 7), 1),     # deadline today: not past yet
    (date(2026, 12, 8), date(2026, 12, 7), 0),     # past
])
def test_months_left(today, deadline, want):
    assert goals.months_left(today, deadline) == want


def goal(**kw):
    return {"id": "a1", "name": "Japonska", "target": 1500, "deadline": "2027-06-30", "created": "2026-12-01", "deposits": [], **kw}


def test_derived_with_deadline():
    g = goals.derive(goal(deposits=[{"id": "d1", "date": "2026-12-02", "amount": 300}, {"id": "d2", "date": "2026-12-05", "amount": -50}]), TODAY)
    assert (g["saved"], g["left"], g["pct"], g["months_left"]) == (250, 1250, 16.7, 7)
    assert g["per_month_needed"] == round(1250 / 7, 2)
    span = (date(2027, 6, 30) - date(2026, 12, 1)).days
    assert g["expected"] == round(1500 * 6 / span, 2) and g["on_track"] and g["status"] == "ok"
    assert [d["id"] for d in g["deposits"]] == ["d2", "d1"]   # newest first
    late = goals.derive(goal(deposits=[{"id": "d1", "date": "2026-12-02", "amount": 10}]), date(2027, 3, 1))
    assert not late["on_track"] and late["status"] == "behind" and late["months_left"] == 4


def test_past_deadline_and_done():
    over = goals.derive(goal(deposits=[{"id": "d1", "date": "2026-12-02", "amount": 1000}]), date(2027, 7, 1))
    assert over["months_left"] == 0 and over["per_month_needed"] == 500 and over["status"] == "overdue" and over["expected"] == 1500
    done = goals.derive(goal(deposits=[{"id": "d1", "date": "2026-12-02", "amount": 1600}]), date(2027, 7, 1))
    assert done["done"] and done["left"] == 0 and done["pct"] == 106.7 and done["status"] == "done" and done["on_track"]


def test_no_deadline_eta():
    g = goal(deadline=None, created="2026-06-01", deposits=[
        {"id": "x", "date": "2026-07-01", "amount": 999},   # older than 3 months: ignored for the pace
        {"id": "a", "date": "2026-10-01", "amount": 100}, {"id": "b", "date": "2026-11-01", "amount": 100}, {"id": "c", "date": "2026-12-01", "amount": 100}])
    d = goals.derive(g, TODAY)
    assert d["months_left"] is None and d["per_month_needed"] is None and d["on_track"] is None and d["status"] == "open"
    avg = round(300 / 92 * 30.4375, 2)
    assert d["avg_monthly"] == avg and d["left"] == 201
    assert d["eta"] == "2027-03"   # ceil(201 / 99.25) = 3 months after December
    assert goals.derive(goal(deadline=None, deposits=[]), TODAY)["eta"] is None
    fresh = goals.derive(goal(deadline=None, created="2026-12-07", target=1000, deposits=[{"id": "a", "date": "2026-12-07", "amount": 100}]), TODAY)
    assert fresh["avg_monthly"] == round(100 / 30 * 30.4375, 2) and fresh["eta"] == "2027-09"   # a new goal counts as one month, not one day
    early = goals.derive(goal(deadline=None, created="2026-12-07", target=1000, deposits=[{"id": "a", "date": "2026-11-07", "amount": 100}]), TODAY)
    assert early["avg_monthly"] == round(100 / 31 * 30.4375, 2)   # a deposit dated before the goal was made still counts


def test_savings_this_month_and_suggestion(conn):
    database.get_setting(conn, "monthly_savings_target")
    t1 = add(conn, "2026-12-03", -150, merchant="TRADING 212 UK LTD")
    t2 = add(conn, "2026-12-05", 20, merchant="Trading 212 withdrawal")
    add(conn, "2026-11-20", -300, merchant="TRADING 212 UK LTD")        # last month
    add(conn, "2026-12-04", -200, merchant="PRENOS NA REVOLUT")         # own transfer, not savings
    conn.execute("UPDATE transactions SET is_internal_transfer = 1")
    add(conn, "2026-12-06", -40, merchant="TRADING 212 shop")           # not a transfer (a split or link made it spending)
    conn.commit()
    r = goals.get_goals(conn, TODAY)
    assert r["savings_this_month"] == 130 and r["savings_target"] == 200 and r["suggestion"] is None   # no goal yet
    g = goals.create(conn, "Japonska", 1500, "2027-06-30", today=TODAY)
    r = goals.get_goals(conn, TODAY)
    assert r["suggestion"] == {"transaction_id": t1, "date": "2026-12-03", "amount": 150}
    assert r["needed_per_month"] == round(1500 / 7, 2)
    goals.add_deposit(conn, g["id"], 150, "2026-12-03", tx=t1)
    r = goals.get_goals(conn, TODAY)
    assert r["suggestion"] is None and r["goals"][0]["saved"] == 150 and t2


def test_validation_in_core(conn):
    for bad in ("", "   ", "x" * 61):
        with pytest.raises(ValueError):
            goals.create(conn, bad, 100)
    for bad in (0, -5, float("inf"), float("nan"), 1e9):
        with pytest.raises(ValueError):
            goals.create(conn, "Ok", bad)
    with pytest.raises(ValueError):
        goals.create(conn, "Ok", 100, "2026-01-01", today=TODAY)   # deadline before start
    g = goals.create(conn, "  Kolo ", 100, today=TODAY)
    assert g["name"] == "Kolo" and g["deadline"] is None
    with pytest.raises(ValueError):
        goals.add_deposit(conn, g["id"], 0)
    with pytest.raises(ValueError):
        goals.remove(conn, g["id"])   # still active
    with pytest.raises(ValueError):   # a restore cannot carry two deposits with one id
        goals.create(conn, "Dup", 100, id="dup", deposits=[{"id": "a", "amount": 5}, {"id": "a", "amount": 6}])
    tiny = goals.derive(goal(deadline=None, created="2026-12-07", target=10_000_000, deposits=[{"id": "a", "date": "2026-12-07", "amount": 0.01}]), TODAY)
    assert tiny["avg_monthly"] == 0.01 and tiny["eta"] is None   # no ETA millions of years out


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


def test_api_flow(client):
    r = client.get("/api/goals").json()
    assert r["goals"] == [] and r["archived"] == [] and r["needed_per_month"] == 0 and r["suggestion"] is None
    g = client.post("/api/goals", json={"name": "Potovanje Japonska", "target": 1500, "deadline": "2099-06-30"}).json()
    gid = g["id"]
    dep = client.post(f"/api/goals/{gid}/deposits", json={"amount": 200, "note": "plača"}).json()
    assert dep["amount"] == 200 and dep["note"] == "plača" and dep["date"] == date.today().isoformat()
    client.post(f"/api/goals/{gid}/deposits", json={"amount": -50, "date": "2026-12-01"})
    got = client.get("/api/goals").json()["goals"][0]
    assert got["saved"] == 150 and got["left"] == 1350 and len(got["deposits"]) == 2
    # remove a deposit, then undo by re-adding the same object
    assert client.delete(f"/api/goals/{gid}/deposits/{dep['id']}").json() == dep
    assert client.get("/api/goals").json()["goals"][0]["saved"] == -50
    assert client.post(f"/api/goals/{gid}/deposits", json=dep).json() == dep
    assert client.post(f"/api/goals/{gid}/deposits", json=dep).status_code == 400   # same id twice
    assert client.delete(f"/api/goals/{gid}/deposits/nope").status_code == 404
    # edit
    p = client.patch(f"/api/goals/{gid}", json={"name": "Japonska", "target": 2000, "deadline": None}).json()
    assert (p["name"], p["target"], p["deadline"]) == ("Japonska", 2000, None)
    assert client.patch("/api/goals/zzz", json={"name": "x"}).status_code == 404
    # delete needs archive first; archive → restore → delete → restore the same object
    assert client.delete(f"/api/goals/{gid}").status_code == 400
    client.patch(f"/api/goals/{gid}", json={"archived": True})
    r = client.get("/api/goals").json()
    assert r["goals"] == [] and r["archived"][0]["id"] == gid and r["archived"][0]["archived"] is True
    client.patch(f"/api/goals/{gid}", json={"archived": False})
    assert client.get("/api/goals").json()["goals"][0]["id"] == gid
    client.patch(f"/api/goals/{gid}", json={"archived": True})
    before = client.get("/api/goals").json()["archived"][0]
    gone = client.delete(f"/api/goals/{gid}").json()
    assert client.get("/api/goals").json()["archived"] == []
    assert client.post("/api/goals", json=before).json()["id"] == gid
    assert client.post("/api/goals", json=before).status_code == 409
    again = client.get("/api/goals").json()["archived"][0]
    assert again == before and gone["deposits"]
    assert client.delete("/api/goals/zzz").status_code == 404


@pytest.mark.parametrize("body", [
    {"name": "", "target": 100}, {"name": "x" * 61, "target": 100}, {"name": "   ", "target": 100}, {"name": "Ok", "target": 0},
    {"name": "Ok", "target": -1}, {"name": "Ok", "target": "inf"}, {"name": "Ok", "target": 100, "deadline": "2026-02-30"},
    {"name": "Ok", "target": 100, "deadline": "1999-01-01"}, {"name": "Ok", "target": 100, "id": "BAD ID"},
])
def test_api_validation(client, body):
    assert client.post("/api/goals", json=body).status_code in (400, 422)


def test_api_deposit_validation(client):
    gid = client.post("/api/goals", json={"name": "Kolo", "target": 500}).json()["id"]
    for body in ({"amount": 0}, {"amount": "nan"}, {"amount": 50, "date": "2026-13-01"}, {"amount": 50, "note": "x" * 121}, {}):
        assert client.post(f"/api/goals/{gid}/deposits", json=body).status_code in (400, 422)
    assert client.post("/api/goals/nope/deposits", json={"amount": 5}).status_code == 404
