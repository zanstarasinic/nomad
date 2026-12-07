import csv
import io
import re
from datetime import date

import pytest
from fastapi.testclient import TestClient

from api import main
from core import adjustments, analytics, budgets, database, export, i18n
from tests.test_analytics import add

TODAY = date(2026, 12, 15)


def seed(conn):
    add(conn, "2026-10-31T23:59:00", -7, merchant="Before", category="Hrana zunaj", source="revolut", exact=1)
    add(conn, "2026-11-01", -12.5, merchant="Spar", category="Trgovina / Vsakdan")
    dinner = add(conn, "2026-11-05T19:30:00", -80, merchant="Gostilna", category="Hrana zunaj", source="revolut", exact=1)
    flik = add(conn, "2026-11-05", 30, merchant="Flik Ana", category="P2P / Flik")
    adjustments.link_reimbursement(conn, dinner, flik, 30)   # counts €50
    shop = add(conn, "2026-11-10", -100, merchant="Mercator", category="Trgovina / Vsakdan")
    adjustments.set_splits(conn, shop, [{"amount": -60.0, "category": "Trgovina / Vsakdan"}, {"amount": -40.0, "category": "Elektronika", "note": "=cmd|' /C calc'!A0"}])
    add(conn, "2026-11-12", -9.99, merchant="=HYPERLINK(\"x\")", category="Ostalo")
    add(conn, "2026-11-20", -15, merchant="<script>alert(1)</script>", category="Ostalo")
    add(conn, "2026-11-25", 1500, merchant="Plača", category="Prihodki")
    out = add(conn, "2026-11-28", -200, merchant="TRADING 212", category="Ostalo")
    conn.execute("UPDATE transactions SET is_internal_transfer = 1, raw_description = 'TRADING 212 top up' WHERE id = ?", (out,))
    add(conn, "2026-11-30T23:59:00", -3, merchant="Last", category="Hrana zunaj", source="revolut", exact=1)
    add(conn, "2026-12-01", -4, merchant="After", category="Hrana zunaj")
    conn.commit()


@pytest.fixture(autouse=True)
def slovenian():
    yield
    i18n.set_lang("sl")


@pytest.fixture
def conn():
    c = database.connect(":memory:")
    seed(c)
    yield c
    c.close()


def parse(text, delim):
    assert text.startswith("﻿")
    return list(csv.reader(io.StringIO(text[1:]), delimiter=delim))


def test_csv_sl_dialect_columns_boundaries_and_splits(conn):
    i18n.set_lang("sl")
    rows = parse(export.csv_text(conn, *analytics.month_bounds("2026-11")), ";")
    head, body = rows[0], rows[1:]
    assert head[:9] == ["datum", "čas", "račun", "trgovec", "opis", "kategorija", "category_key", "znesek", "efektivni znesek"]
    merchants = [r[3] for r in body]
    assert "Before" not in merchants and "After" not in merchants and merchants[0] == "Spar" and merchants[-1] == "Last"
    first = body[0]
    assert first[0] == "2026-11-01" and first[1] == "" and first[2] == "NLB" and first[7] == "-12,50" and first[10:13] == ["ne", "ne", "ne"]
    dinner = next(r for r in body if r[3] == "Gostilna")
    assert dinner[1] == "19:30" and dinner[2] == "Revolut" and dinner[7] == "-80,00" and dinner[8] == "-50,00"
    parts = [r for r in body if r[3] == "Mercator"]
    assert [p[13] for p in parts] == ["1/2", "2/2"] and [p[6] for p in parts] == ["Trgovina / Vsakdan", "Elektronika"]
    assert [p[8] for p in parts] == ["-60,00", "-40,00"] and parts[0][15] == parts[1][15]
    assert parts[1][14].startswith("'=")                           # note escaped
    transfer = next(r for r in body if r[3] == "TRADING 212")
    assert transfer[11] == "da"
    # the effective column adds up to the analytics' spending (outflows, no transfers)
    spend = -sum(float(r[8].replace(",", ".")) for r in body if r[11] == "ne" and float(r[8].replace(",", ".")) < 0)
    assert round(spend, 2) == round(sum(analytics.category_totals(conn, *analytics.month_bounds("2026-11")).values()), 2)


def test_csv_en_dialect_and_formula_injection(conn):
    i18n.set_lang("en")
    text = export.csv_text(conn, *analytics.month_bounds("2026-11"))
    rows = parse(text, ",")
    assert rows[0][:3] == ["date", "time", "account"] and rows[0][5:7] == ["category", "category_key"]
    elec = next(r for r in rows if r[6] == "Elektronika")
    assert elec[5] == "Electronics" and elec[8] == "-40.00"
    evil = next(r for r in rows if "HYPERLINK" in r[3])
    assert evil[3].startswith("'=") and evil[4].startswith("'=") and evil[7] == "-9.99"   # amounts stay numbers


def test_split_amount_shares_follow_flik_links(conn):
    shop = conn.execute("SELECT id FROM transactions WHERE merchant_clean = 'Mercator'").fetchone()[0]
    flik = add(conn, "2026-11-10", 10, merchant="Flik Bor", category="P2P / Flik")
    conn.execute("DELETE FROM transaction_splits WHERE parent_transaction_id = ?", (shop,))
    adjustments.link_reimbursement(conn, shop, flik, 10)          # effective −90
    adjustments.set_splits(conn, shop, [{"amount": -60.0, "category": "Trgovina / Vsakdan"}, {"amount": -30.0, "category": "Elektronika"}])
    i18n.set_lang("en")
    parts = [r for r in parse(export.csv_text(conn, date(2026, 11, 10), date(2026, 11, 10)), ",")[1:] if r[3] == "Mercator"]
    assert [p[7] for p in parts] == ["-66.67", "-33.33"] and [p[8] for p in parts] == ["-60.00", "-30.00"]


def test_period_rules():
    assert export.period("2026-02", None, None) == (date(2026, 2, 1), date(2026, 2, 28), "2026-02")
    assert export.period(None, "2026-01-05", "2026-02-03")[2] is None
    with pytest.raises(ValueError):
        export.period(None, "2026-03-01", "2026-02-01")
    with pytest.raises(ValueError):
        export.period(None, "2026-03-01", None)
    assert export.slug(date(2026, 1, 5), date(2026, 2, 3), None) == "nomad-2026-01-05_2026-02-03"


def test_report_totals_match_analytics_and_escape(conn):
    budgets.set_budget(conn, "Hrana zunaj", 40)
    first, last = analytics.month_bounds("2026-11")
    s = export.summary(conn, first, last, "2026-11", TODAY)
    totals = analytics.category_totals(conn, first, last)
    assert s["spent"] == round(sum(totals.values()), 2) == 12.5 + 50 + 100 + 9.99 + 15 + 3
    assert s["income"] == round(analytics.income_total(conn, first, last), 2) == 1500
    assert s["variable"] == analytics.get_burn_rate_and_rhythm(conn, "2026-11", TODAY)["actual_total"]
    assert s["savings"] == 200 and s["net"] == round(1500 - s["spent"], 2)
    assert s["budgets"] == budgets.get_budgets(conn, "2026-11", TODAY, hints=False)["budgets"]
    assert {c["category"]: c["total"] for c in s["categories"]} == {c: round(v, 2) for c, v in totals.items()}
    i18n.set_lang("en")
    html = export.report_html(conn, first, last, "2026-11", True, TODAY, "n0nce")
    assert "<script>alert" not in html and "&lt;script&gt;alert(1)&lt;/script&gt;" in html
    assert "November 2026" in html and "€190.49" in html and "print()" in html and "@page" in html
    assert len(re.findall(r"<script", html)) == 1 and '<script nonce="n0nce">' in html and "onclick" not in html


@pytest.fixture
def client(tmp_path):
    path = tmp_path / "t.db"
    c = database.connect(path); seed(c); c.close()

    def db():
        c = database.connect(path)
        yield c
        c.close()

    main.app.dependency_overrides[main.get_db] = db
    with TestClient(main.app) as cl:
        yield cl
    main.app.dependency_overrides.clear()


def test_api_csv_report_and_validation(client):
    r = client.get("/api/export.csv?month=2026-11&lang=en")
    assert r.status_code == 200 and r.headers["content-disposition"] == 'attachment; filename="nomad-2026-11.csv"'
    assert r.headers["content-type"].startswith("text/csv") and r.headers["cache-control"] == "no-store"
    assert r.content.startswith(b"\xef\xbb\xbf") and r.text.lstrip("﻿").startswith("date,time")
    sl = client.get("/api/export.csv?from=2026-11-01&to=2026-11-01", headers={"X-Nomad-Lang": "en"}).text
    assert sl.lstrip("﻿").startswith("date,") and sl.count("\r\n") == 2
    assert client.get("/api/export.csv?month=2026-11&lang=sl").text.lstrip("﻿").startswith("datum;čas")
    assert 'filename="nomad-2026-11-01_2026-11-01.csv"' in client.get("/api/export.csv?from=2026-11-01&to=2026-11-01").headers["content-disposition"]
    assert client.get("/api/export.csv?month=2026-13").status_code == 422
    assert client.get("/api/export.csv?from=2026-11-05&to=2026-11-01").status_code == 400
    rep = client.get("/api/export/report?month=2026-11&lang=sl")
    assert rep.status_code == 200 and "november 2026" in rep.text and "addEventListener('load'" not in rep.text
    csp = rep.headers["content-security-policy"]
    assert "default-src 'none'" in csp and "'unsafe-inline'" not in csp.split("script-src")[1].split(";")[0]
    nonce = re.search(r"'nonce-([^']+)'", csp).group(1)
    assert f'<script nonce="{nonce}">' in rep.text
    assert client.get("/api/export/report?from=9999-12-01&to=9999-12-31").status_code == 400
    assert client.get("/api/export/report?month=9999-12").status_code == 400
    assert export._safe(" =1+1") == "' =1+1" and export._safe("a=b") == "a=b"
    assert client.get("/api/export/months").json() == ["2026-12", "2026-11", "2026-10"]
    assert client.post("/api/export.csv").status_code in (404, 405)
    assert client.get("/api/export.csv", headers={"host": "evil.example"}).status_code == 400
