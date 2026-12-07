import pytest
from fastapi.testclient import TestClient

from api import main
from core import database
from ingestion import enable_banking

NLB = ("Datum;Namen;Prejemnik / Plačnik;Breme;Dobro\n01.12.2026;Gostilna Pri Lipi;;60,00;\n"
       "01.12.2026;Flik Ana;;;40,00\n02.12.2026;POS NAKUP SPAR;;54,20;\n03.11.2026;Gostilna Pri Lipi;;12,00;\n")


@pytest.fixture
def client(tmp_path, monkeypatch):
    """Own temporary database; the real one and the banks are never touched."""
    path = tmp_path / "t.db"
    monkeypatch.setattr(enable_banking, "sync_all", lambda conn: {"fake": True})

    def db():
        c = database.connect(path)
        yield c
        c.close()

    main.app.dependency_overrides[main.get_db] = db
    with TestClient(main.app) as c:
        yield c
    main.app.dependency_overrides.clear()


@pytest.fixture
def data(client):
    r = client.post("/api/import-csv", files={"file": ("n.csv", NLB.encode())}, data={"source": "nlb"})
    assert r.json()["imported"] == 4
    return {t["raw_description"] + t["timestamp"][5:7]: t for t in client.get("/api/transactions").json()}


@pytest.mark.parametrize("path", ["overview", "overview?month=2026-11", "transactions", "patterns", "patterns?days=1",
                                  "subscriptions", "anomalies", "rules", "settings", "datamining/insights"])
def test_reads_work_empty_and_filled(client, path):
    assert client.get("/api/" + path).status_code == 200
    client.post("/api/import-csv", files={"file": ("n.csv", NLB.encode())}, data={"source": "nlb"})
    assert client.get("/api/" + path).status_code == 200


def test_overview(client, data):
    r = client.get("/api/overview?month=2026-12").json()
    assert r["unreviewed_count"] == 2          # two unknown restaurants; Flik and Spar are known
    assert r["fixed_vs_variable"]["total_outflow"] == 114.2 and len(r["recent"]) == 3
    assert client.get("/api/overview?month=2026-13").status_code == 422


def test_filters(client, data):
    n = lambda q: len(client.get("/api/transactions?" + q).json())
    assert (n("month=2026-12"), n("search=spar"), n("search=%25"), n("unreviewed_only=true"), n("source=revolut")) == (3, 1, 0, 2, 0)
    assert n("category=P2P / Flik") == 1


def test_edit_survives_rebuild_and_rule_applies_to_others(client, data):
    a, b = data["Gostilna Pri Lipi12"]["id"], data["Gostilna Pri Lipi11"]["id"]
    r = client.patch(f"/api/transactions/{a}", json={"category": "Druženje / Zabava"}).json()
    assert r["is_reviewed"] == 1
    client.post("/api/rules", json={"pattern": "LIPI", "merchant_clean": "Lipa", "category": "Ostalo"})
    tx = {t["id"]: t for t in client.get("/api/transactions").json()}
    assert tx[a]["category"] == "Druženje / Zabava" and tx[b]["merchant_clean"] == "Lipa"
    client.patch(f"/api/transactions/{a}", json={"category": "Hrana zunaj", "create_rule": True})
    tx = {t["id"]: t for t in client.get("/api/transactions").json()}
    assert tx[b]["category"] == "Hrana zunaj"
    assert client.patch("/api/transactions/999", json={}).status_code == 404
    assert client.patch(f"/api/transactions/{a}", json={"category": "Najemnina"}).status_code == 422


def test_splits_and_flik(client, data):
    spar, dinner, flik = (data[k]["id"] for k in ("POS NAKUP SPAR12", "Gostilna Pri Lipi12", "Flik Ana12"))
    good = [{"amount": -38, "category": "Trgovina / Vsakdan"}, {"amount": -16.2, "category": "Osebni nakupi / Oprema"}]
    assert len(client.post(f"/api/transactions/{spar}/splits", json=good).json()["splits"]) == 2
    assert client.post(f"/api/transactions/{spar}/splits", json=good[:1]).status_code == 400
    r = client.post(f"/api/transactions/{dinner}/link-flik",
                    json={"reimbursement_transaction_id": flik, "linked_amount": 40}).json()
    assert r["effective_amount"] == -20 and r["links"][0]["other_id"] == flik
    assert client.delete(f"/api/links/{r['links'][0]['id']}").status_code == 200


def test_rules(client):
    body = {"pattern": "ABC", "merchant_clean": "Abc", "category": "Prevoz"}
    rule = client.post("/api/rules", json=body)
    assert rule.status_code == 201
    assert client.post("/api/rules", json=body).status_code == 409
    assert client.post("/api/rules", json={**body, "pattern": "((", "is_regex": True}).status_code == 400
    assert client.delete(f"/api/rules/{rule.json()['id']}").status_code == 200
    assert client.delete("/api/rules/9999").status_code == 404


def test_settings_simulator_sync(client):
    assert client.put("/api/settings", json={"monthly_variable_target": 600}).json()["monthly_variable_target"] == 600
    assert client.put("/api/settings", json={"monthly_savings_target": -1}).status_code == 422
    assert client.post("/api/simulator", json={"category_weekly_reductions": {"Prevoz": 5}}).json()["weekly_saved"] == 0
    assert client.post("/api/simulator", json={"category_weekly_reductions": {"Prevoz": -5}}).status_code == 400
    assert client.post("/api/sync").json() == {"fake": True}


def test_other_websites_cannot_write(client):
    assert client.post("/api/sync", headers={"Origin": "https://evil.example"}).status_code == 403
    assert client.post("/api/sync", headers={"Origin": "http://localhost:5173"}).status_code == 200
    assert client.get("/api/settings", headers={"Host": "evil.example"}).status_code == 400


def test_bad_csv(client):
    r = client.post("/api/import-csv", files={"file": ("x.csv", b"a,b\n1,2")}, data={"source": "nlb"})
    assert r.status_code == 400


def test_dismiss_subscription_and_categorize_merchant(client, data):
    r = client.post("/api/subscriptions/hide", json={"merchant_clean": "Gostilna Pri Lipi"})
    assert r.status_code == 200 and r.json()["hidden"] == ["Gostilna Pri Lipi"]
    rows = [t for t in client.get("/api/transactions").json() if t["merchant_clean"] == "Gostilna Pri Lipi"]
    assert all(t["is_fixed_override"] is None and not t["is_reviewed"] for t in rows), "hiding must not touch transactions"
    assert client.post("/api/subscriptions/hide", json={"merchant_clean": "Nobody"}).status_code == 404
    assert client.post("/api/subscriptions/restore", json={"merchant_clean": "Gostilna Pri Lipi"}).json()["hidden"] == []
    assert client.get("/api/subscriptions").json()["hidden"] == []

    groups = {g["merchant_clean"]: g for g in client.get("/api/rules/unreviewed-groups").json()}
    assert groups["Gostilna Pri Lipi"]["tx_count"] == 2 and groups["Gostilna Pri Lipi"]["total_amount"] == -72.0
    r = client.post("/api/rules/bulk-assign", json={"merchant_clean": "Gostilna Pri Lipi", "category": "Hrana zunaj"})
    assert r.status_code == 200 and r.json()["updated"] == 2
    rows = [t for t in client.get("/api/transactions").json() if t["merchant_clean"] == "Gostilna Pri Lipi"]
    assert all(t["category"] == "Hrana zunaj" and t["is_reviewed"] for t in rows)
    assert any(r["merchant_clean"] == "Gostilna Pri Lipi" for r in client.get("/api/rules").json())
    assert "Gostilna Pri Lipi" not in {g["merchant_clean"] for g in client.get("/api/rules/unreviewed-groups").json()}
    assert client.post("/api/rules/bulk-assign", json={"merchant_clean": "Gostilna Pri Lipi", "category": "Hrana zunaj"}).status_code == 404
    assert client.post("/api/rules/bulk-assign", json={"merchant_clean": "X", "category": "Nope"}).status_code == 422


def test_sankey_and_patterns_payloads(client, data):
    flow = client.get("/api/patterns/sankey?month=2026-12").json()
    ids = {n["id"] for n in flow["nodes"]}
    assert flow["income"] == 40 and flow["spent"] == 114.2 and "savings_in" in ids
    assert round(sum(l["value"] for l in flow["links"]), 2) == 114.2
    assert client.get("/api/patterns/sankey?month=2026-13").status_code == 422
    p = client.get("/api/patterns").json()
    assert len(p["by_weekday_hour"]) == 7 * 24 and "category_comparison" in p


def test_anomalies_carry_explanations_and_ack(client, data):
    rows = client.get("/api/anomalies?days=3650").json()
    assert all("explain" in a and "acknowledged" in a for a in rows)
    r = client.post("/api/anomalies/ack", json={"id": "x:1", "ok": True})
    assert r.status_code == 200 and r.json()["acknowledged"] == ["x:1"]
    assert client.post("/api/anomalies/ack", json={"id": "x:1", "ok": False}).json()["acknowledged"] == []


def test_datamining_endpoints(client, data):
    mc = client.get("/api/overview?month=2026-12").json()["monte_carlo"]
    assert mc["month"] == "2026-12" and "prob_within_target" in mc and "forecast_series" in mc
    r = client.get("/api/datamining/insights").json()
    assert set(r) == {"common_start_date", "category_drift_min_eur", "category_drift", "sequential_patterns", "day_clusters"}
    assert r["common_start_date"] == "2026-11-03"
    assert client.put("/api/settings", json={"category_drift_min_eur": 40}).json()["category_drift_min_eur"] == 40
    assert client.put("/api/settings", json={"category_drift_min_eur": -5}).status_code == 422


def test_language_setting_and_english_explanations(client):
    assert client.get("/api/settings").json()["language"] == "sl"
    assert client.put("/api/settings", json={"language": "en"}).json()["language"] == "en"
    assert client.put("/api/settings", json={"language": "de"}).status_code == 422
    assert client.get("/api/settings").json()["monthly_variable_target"] == 450.0   # numbers untouched


def test_text_follows_the_requested_language():
    from core import i18n
    i18n.set_lang("en")
    try:
        assert i18n.eur(-1234.5) == "−€1,234.50" and i18n.cat("Hrana zunaj") == "Eating out" and i18n.t("Pregled", "Overview") == "Overview"
    finally:
        i18n.set_lang("sl")
    assert i18n.eur(-1234.5) == "−€1.234,50" and i18n.cat("Hrana zunaj") == "Hrana zunaj"


CAFE = ("Datum;Namen;Prejemnik / Plačnik;Breme;Dobro\n01.12.2026;POS NAKUP KAVARNA ZVEZDA 1234;;3,20;\n"
        "05.12.2026;POS NAKUP KAVARNA ZVEZDA 5678;;2,80;\n10.11.2026;POS NAKUP KAVARNA ZVEZDA 9012;;4,10;\n"
        "12.11.2026;POS NAKUP SPAR 3456;;20,00;\n")


def _state(client):
    return client.get("/api/transactions").json(), client.get("/api/rules").json()


def test_always_categorise_merchant_skips_reviewed_and_undoes_exactly(client, data):
    client.post("/api/import-csv", files={"file": ("c.csv", CAFE.encode())}, data={"source": "nlb"})
    cafe = sorted((t for t in client.get("/api/transactions").json() if t["merchant_clean"] == "Kavarna Zvezda"),
                  key=lambda t: t["timestamp"])
    old, a, b = (t["id"] for t in cafe)          # Nov, 1 Dec, 5 Dec
    client.patch(f"/api/transactions/{old}", json={"category": "Druženje / Zabava"})   # owner reviewed it
    client.patch(f"/api/transactions/{a}", json={"category": "Hrana zunaj"})
    p = client.get(f"/api/transactions/{a}/rule-preview?category=Hrana zunaj").json()
    assert (p["merchant"], p["pattern"], p["affected"], p["offer"], p["existing_rule"], p["rule_category"]) == \
        ("Kavarna Zvezda", "Kavarna Zvezda", 1, True, None, "Ostalo")
    before = _state(client)
    r = client.post(f"/api/transactions/{a}/rule", json={"category": "Hrana zunaj"}).json()
    assert r["affected"] == 1 and r["undo"]["previous"] is None and r["rule"]["priority"] == 200
    tx = {t["id"]: t for t in client.get("/api/transactions").json()}
    assert (tx[a]["category"], tx[b]["category"], tx[old]["category"]) == ("Hrana zunaj", "Hrana zunaj", "Druženje / Zabava")
    assert not client.get(f"/api/transactions/{a}/rule-preview?category=Hrana zunaj").json()["offer"]
    assert client.post("/api/rules/undo", json=r["undo"]).json() == {"ok": True}
    assert _state(client) == before
    assert client.post("/api/rules/undo", json=r["undo"]).status_code == 404
    assert client.get(f"/api/transactions/{a}/rule-preview?category=Nope").status_code == 422
    assert client.post("/api/transactions/999/rule", json={"category": "Ostalo"}).status_code == 404


def test_always_categorise_replaces_merchant_rule_and_undo_restores_it(client, data):
    client.post("/api/import-csv", files={"file": ("c.csv", CAFE.encode())}, data={"source": "nlb"})
    spar = [t["id"] for t in client.get("/api/transactions?search=spar").json()]
    assert len(spar) == 2
    seed = next(r for r in client.get("/api/rules").json() if r["pattern"] == "SPAR")
    p = client.get(f"/api/transactions/{spar[0]}/rule-preview?category=Osebni nakupi / Oprema").json()
    assert p["existing_rule"]["id"] == seed["id"] and p["affected"] == 1 and p["offer"] and p["pattern"] == "SPAR"
    assert not client.get(f"/api/transactions/{spar[0]}/rule-preview?category=Trgovina / Vsakdan").json()["offer"]
    client.patch(f"/api/transactions/{spar[0]}", json={"category": "Osebni nakupi / Oprema"})
    before = _state(client)
    r = client.post(f"/api/transactions/{spar[0]}/rule", json={"category": "Osebni nakupi / Oprema"}).json()
    assert r["rule"]["id"] == seed["id"] and r["affected"] == 1
    assert r["undo"]["previous"] == {k: seed[k] for k in ("pattern", "is_regex", "merchant_clean", "category", "is_fixed_default", "priority")}
    assert len(client.get("/api/rules").json()) == len(before[1])
    assert {t["category"] for t in client.get("/api/transactions?search=spar").json()} == {"Osebni nakupi / Oprema"}
    client.post("/api/rules/undo", json=r["undo"])
    assert _state(client) == before
