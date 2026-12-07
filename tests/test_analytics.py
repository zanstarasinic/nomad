import itertools
import json
from datetime import date, timedelta

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from core import adjustments, analytics, cleaner, database
from core.records import parse_number
from ingestion import enable_banking as eb
from ingestion.csv_importer import import_csv

TODAY = date(2026, 12, 3)
_n = itertools.count(1)


@pytest.fixture
def conn():
    c = database.connect(":memory:")
    yield c
    c.close()


@pytest.fixture(autouse=True)
def no_real_env(monkeypatch):
    """Never read the user's real credentials or bank accounts."""
    monkeypatch.setattr(eb, "load_dotenv", lambda *a, **k: None)
    for name in ("EB_APP_ID", "NLB_ACCOUNT_UID", "REVOLUT_ACCOUNT_UID", "EB_REDIRECT_URL"):
        monkeypatch.delenv(name, raising=False)


def add(conn, when, amount, merchant="Trgovec", category="Ostalo", source="nlb", exact=0, fixed=None):
    n = next(_n)
    stamp = f"{when}T00:00:00" if len(str(when)) == 10 else str(when)
    raw = conn.execute("INSERT INTO raw_transactions (source, external_id, raw_payload, imported_at)"
                       " VALUES (?, ?, '{}', '')", (source, f"t{n}")).lastrowid
    return conn.execute(
        "INSERT INTO transactions (raw_id, tx_code, timestamp, has_exact_time, source, amount,"
        " effective_amount, raw_description, merchant_clean, category, is_fixed_override)"
        " VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        (raw, f"TXN-{n}", stamp, exact, source, amount, amount, merchant, merchant, category, fixed)).lastrowid


def tx(conn, tx_id):
    return conn.execute("SELECT * FROM transactions WHERE id = ?", (tx_id,)).fetchone()


def all_tx(conn):
    return conn.execute("SELECT * FROM transactions ORDER BY timestamp, id").fetchall()


def api_tx(amount="10.00", day="2026-12-01", direction="DBIT", status="BOOKED", ref=None, text="POS NAKUP SPAR", **extra):
    return {"entry_reference": ref, "status": status, "booking_date": day,
            "transaction_amount": {"amount": amount, "currency": "EUR"},
            "credit_debit_indicator": direction, "remittance_information": [text], **extra}


class FakeClient:
    def __init__(self, transactions, balances=()):
        self.tx, self.bal, self.dates = transactions, list(balances), []

    def balances(self, uid):
        return self.bal

    def transactions(self, uid, date_from):
        self.dates.append(date_from)
        return iter(self.tx)


REVOLUT = "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n"
NLB = "Datum;Namen;Prejemnik / Plačnik;Breme;Dobro\n"


def revolut(*rows):
    return (REVOLUT + "\n".join(rows)).encode()


# ---------- database ----------

def test_seeds_and_foreign_keys(conn):
    assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1
    assert conn.execute("SELECT COUNT(*) FROM merchant_rules").fetchone()[0] == 18
    assert database.get_setting(conn, "monthly_variable_target") == 450.0
    assert len(database.CATEGORIES) == 17


def test_deleted_seed_rule_stays_deleted(tmp_path):
    path = tmp_path / "x.db"
    c = database.connect(path)
    with c:
        c.execute("DELETE FROM merchant_rules WHERE pattern = 'SPAR'")
    c.close()
    c = database.connect(path)
    assert c.execute("SELECT COUNT(*) FROM merchant_rules").fetchone()[0] == 17
    c.close()


# ---------- CSV ingestion ----------

def test_revolut_csv(conn):
    data = revolut(
        "CARD_PAYMENT,Current,2026-11-14 10:00:00,2026-11-14 18:42:11,Wolt,-20.00,0.50,EUR,COMPLETED,79.50",
        "CARD_PAYMENT,Current,2026-11-14 10:00:00,,Pending,-5.00,0.00,EUR,PENDING,",
        "CARD_PAYMENT,Current,2026-11-14 10:00:00,2026-11-15 10:00:00,Dollar,-5.00,0.00,USD,COMPLETED,1.00")
    first = import_csv(data, "revolut", conn)
    assert (first["imported"], first["ignored"], first["errors"]) == (1, 2, [])
    again = import_csv(data, "revolut", conn)
    assert (again["imported"], again["duplicates"], again["transactions"]) == (0, 1, 1)
    row = all_tx(conn)[0]
    assert row["amount"] == -20.5 and row["has_exact_time"] == 1
    assert row["timestamp"] == "2026-11-14T18:42:11" and row["merchant_clean"] == "Wolt"


@pytest.mark.parametrize("encoding", ["utf-8-sig", "cp1250"])
def test_nlb_csv_debit_credit(conn, encoding):
    text = ("Izpisek za račun\nIBAN;SI56\n\n" + NLB
            + "14.11.2026;POS NAKUP SPAR LJUBLJANA;Špar d.o.o.;1.234,56;\n"
            + "15.11.2026;Plača;Podjetje;;2.000,00\n")
    for expected in (2, 0):
        assert import_csv(text.encode(encoding), "nlb", conn)["imported"] == expected
    spar, pay = all_tx(conn)
    assert (spar["amount"], spar["timestamp"], spar["has_exact_time"]) == (-1234.56, "2026-11-14T00:00:00", 0)
    assert spar["raw_description"] == "POS NAKUP SPAR LJUBLJANA Špar d.o.o."
    assert pay["amount"] == 2000


def test_nlb_csv_signed_column_with_commas(conn):
    text = 'Datum,Namen,Prejemnik / Plačnik,Znesek\n01.12.2026,Nakup,Lidl,"-12,30"\n'
    import_csv(text.encode(), "nlb", conn)
    assert all_tx(conn)[0]["amount"] == -12.30


def test_identical_same_day_purchases_both_survive(conn):
    data = (NLB + "01.12.2026;Kava;Bar;1,50;\n" * 2).encode()
    assert import_csv(data, "nlb", conn)["imported"] == 2
    assert import_csv(data, "nlb", conn)["imported"] == 0
    assert len(all_tx(conn)) == 2


def test_bad_row_reported_and_rest_imported(conn):
    r = import_csv((NLB + "xx;Kava;Bar;1,50;\n01.12.2026;Kava;Bar;1,50;\n").encode(), "nlb", conn)
    assert r["imported"] == 1 and len(r["errors"]) == 1


def test_wrong_file_is_rejected(conn):
    with pytest.raises(ValueError):
        import_csv(b"a,b\n1,2\n", "revolut", conn)


@pytest.mark.parametrize("text,value", [("1.234,56", 1234.56), ("-12,00", -12), ("1234.56", 1234.56),
                                        ("1.234", 1234), ("−5,5", -5.5)])
def test_numbers(text, value):
    assert parse_number(text) == value


# ---------- API ingestion ----------

def test_api_sync_booked_only_and_idempotent(conn):
    database.upsert_account(conn, "nlb_eur", account_uid="u")
    client = FakeClient(
        [api_tx(ref="A"), api_tx(ref="B", status="BOOK", direction="CRDT", amount="50", debtor={"name": "Ana"}),
         api_tx(ref="C", status="PENDING"), api_tx(ref="D", status="PDNG"), api_tx(amount="3.00", text="Brez ref")],
        [{"balance_type": "ITAV", "balance_amount": {"amount": "1", "currency": "EUR"}},
         {"balance_type": "CLAV", "balance_amount": {"amount": "321.5", "currency": "EUR"}}])
    r = eb.sync_all(conn, client, TODAY)
    assert (r["nlb_eur"]["imported"], r["nlb_eur"]["ignored"]) == (3, 2)
    assert r["revolut_eur"]["status"] == "not_configured"
    assert sorted(t["amount"] for t in all_tx(conn)) == [-10, -3, 50]
    assert "Ana" in [t for t in all_tx(conn) if t["amount"] == 50][0]["raw_description"]
    assert conn.execute("SELECT current_balance FROM accounts").fetchone()[0] == 321.5
    assert eb.sync_all(conn, client, TODAY)["nlb_eur"]["imported"] == 0
    assert client.dates == [TODAY - timedelta(days=90), date(2026, 11, 26)]


def test_one_bank_failing_does_not_stop_other(conn):
    for a in ("nlb_eur", "revolut_eur"):
        database.upsert_account(conn, a, account_uid=a)

    class Half(FakeClient):
        def balances(self, uid):
            if uid == "nlb_eur":
                raise eb.EnableBankingError("consent expired")
            return []

    r = eb.sync_all(conn, Half([api_tx(ref="A")]), TODAY)
    assert r["nlb_eur"]["status"] == "error" and r["revolut_eur"]["imported"] == 1


def test_csv_and_api_copies_counted_once(conn):
    csv_data = (NLB + "01.12.2026;Kava;Bar;1,50;\n").encode()
    import_csv(csv_data, "nlb", conn)
    database.upsert_account(conn, "nlb_eur", account_uid="u")
    # one copy of the CSV purchase + one real second purchase of the same price
    client = FakeClient([api_tx("1.50", ref="A"), api_tx("1.50", ref="B")])
    r = eb.sync_all(conn, client, TODAY)["nlb_eur"]
    assert (r["imported"], r["duplicates"]) == (1, 1)
    eb.sync_all(conn, client, TODAY)
    import_csv(csv_data, "nlb", conn)
    assert len(all_tx(conn)) == 2


def test_revolut_csv_gives_exact_time_to_api_copy(conn):
    database.upsert_account(conn, "revolut_eur", account_uid="u")
    client = FakeClient([api_tx("20.00", "2026-11-14", ref="A", text="Wolt")])
    eb.sync_all(conn, client, TODAY)
    before = all_tx(conn)[0]
    assert before["has_exact_time"] == 0
    import_csv(revolut("CARD_PAYMENT,Current,2026-11-14 10:00:00,2026-11-14 18:42:11,Wolt,-20.00,0.00,EUR,COMPLETED,80"),
               "revolut", conn)
    eb.sync_all(conn, client, TODAY)
    rows = all_tx(conn)
    assert len(rows) == 1 and rows[0]["id"] == before["id"]
    assert rows[0]["has_exact_time"] == 1 and rows[0]["timestamp"].endswith("18:42:11")


class FakeHttp:
    def __init__(self, *answers):
        self.answers, self.calls = list(answers), []

    def request(self, method, url, **kw):
        self.calls.append((method, url, kw))
        status, body = self.answers.pop(0)
        return type("R", (), {"status_code": status, "text": json.dumps(body), "json": lambda self: body})()


@pytest.fixture(scope="module")
def key():
    k = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                          serialization.NoEncryption())
    return pem, k.public_key()


def test_jwt(key):
    token = eb.make_jwt("app", key[0])
    assert jwt.get_unverified_header(token) == {"alg": "RS256", "typ": "JWT", "kid": "app"}
    claims = jwt.decode(token, key[1], algorithms=["RS256"], audience="api.enablebanking.com")
    assert claims["iss"] == "enablebanking.com" and claims["exp"] - claims["iat"] == 3600


def test_pagination_and_http_error(key):
    http = FakeHttp((200, {"transactions": [api_tx(ref="1")], "continuation_key": "k"}),
                    (200, {"transactions": [api_tx(ref="2")]}),
                    (401, {"error": "expired"}))
    client = eb.Client("app", key[0], http)
    assert [t["entry_reference"] for t in client.transactions("u", date(2026, 11, 1), TODAY)] == ["1", "2"]
    assert http.calls[1][2]["params"]["continuation_key"] == "k"
    with pytest.raises(eb.EnableBankingError, match="401"):
        client.balances("u")


def test_connect_saves_session(conn, key):
    http = FakeHttp(
        (200, {"aspsps": [{"name": "NLB", "maximum_consent_validity": 7776000}]}),
        (200, {"url": "https://bank"}),
        (200, {"session_id": "S", "accounts": [{"uid": "U", "currency": "EUR"}],
               "access": {"valid_until": "2027-03-01T00:00:00+00:00"}}))
    eb.connect_bank("nlb", conn, eb.Client("app", key[0], http), wait=lambda s, r: "CODE")
    row = conn.execute("SELECT * FROM accounts").fetchone()
    assert (row["session_id"], row["account_uid"], row["consent_valid_until"][:4]) == ("S", "U", "2027")
    assert http.calls[1][2]["json"]["psu_type"] == "personal"
    assert http.calls[2][2]["json"] == {"code": "CODE"}


def test_callback_server_checks_state():
    import socket
    import threading
    import urllib.error
    import urllib.request
    import time
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    url, got = f"http://127.0.0.1:{port}/callback", []
    t = threading.Thread(target=lambda: got.append(eb.wait_for_code("good", url, 10)))
    t.start()

    def visit(query):
        for _ in range(50):
            try:
                return urllib.request.urlopen(url + query, timeout=5).status
            except urllib.error.HTTPError as e:
                return e.code
            except urllib.error.URLError:
                time.sleep(0.05)

    assert visit("?code=evil&state=bad") == 400
    assert visit("?code=C&state=good") == 200
    t.join(10)
    assert got == ["C"]


# ---------- cleaning ----------

@pytest.mark.parametrize("raw,merchant,category", [
    ("POS NAKUP 12.11.2026 SPAR 123456 LJUBLJANA SI", "Spar", "Trgovina / Vsakdan"),
    ("PLAČILO KARTICO MOL", "MOL", "Prevoz"),
    ("PAYPAL *SPOTIFY", "Spotify", "Naročnine"),
    ("POS NAKUP PROTEINI.SI", "Proteini.si", "Šport / Dodatki"),
    ("POS NAKUP NEZNANA TRGOVINA 99999 SI", "Neznana Trgovina", "Ostalo"),
])
def test_classify(conn, raw, merchant, category):
    assert cleaner.classify(raw, -5, cleaner.load_rules(conn))[:2] == (merchant, category)


def test_rule_priority_fixed_default_and_flik(conn):
    conn.execute("INSERT INTO merchant_rules (pattern, merchant_clean, category, is_fixed_default, priority)"
                 " VALUES ('SPAR', 'x', 'Ostalo', 0, 1) ON CONFLICT DO NOTHING")
    conn.execute("INSERT INTO merchant_rules (pattern, is_regex, merchant_clean, category, is_fixed_default, priority)"
                 " VALUES ('^spar caf', 1, 'Spar Cafe', 'Hrana zunaj', 1, 200), ('(', 1, 'bad', 'Ostalo', 0, 999)")
    rules = cleaner.load_rules(conn)
    assert cleaner.classify("SPAR CAFE", -5, rules) == ("Spar Cafe", "Hrana zunaj", 1)
    assert cleaner.classify("Flik Ana", 5, rules)[1] == "P2P / Flik"
    assert cleaner.classify("Flik Ana", -5, rules)[1] == "Ostalo"


def test_rebuild_applies_rules_but_keeps_reviewed_rows_and_adjustments(conn):
    import_csv((NLB + "01.12.2026;Trgovina A;;10,00;\n02.12.2026;Trgovina B;;20,00;\n").encode(), "nlb", conn)
    a, b = [r["id"] for r in all_tx(conn)]
    adjustments.set_splits(conn, b, [{"amount": -20.0, "category": "Prevoz"}])
    conn.execute("UPDATE transactions SET is_reviewed = 1, category = 'Prevoz' WHERE id = ?", (a,))
    conn.execute("INSERT INTO merchant_rules (pattern, merchant_clean, category) VALUES ('TRGOVINA', 'T', 'Naročnine')")
    cleaner.rebuild_transactions(conn)
    assert tx(conn, a)["category"] == "Prevoz"
    assert tx(conn, b)["category"] == "Naročnine"
    assert conn.execute("SELECT COUNT(*) FROM transaction_splits").fetchone()[0] == 1


# ---------- pairing ----------

def test_pairing_window_and_rules(conn):
    out = add(conn, "2026-12-01", -100, source="nlb")
    far = add(conn, "2026-12-02T20:00:00", 100, source="revolut", exact=1)
    near = add(conn, "2026-12-01T09:00:00", 100.04, source="revolut", exact=1)
    late = add(conn, "2026-11-10", -70, source="nlb"), add(conn, "2026-11-12T00:00:01", 70, source="revolut")
    same_bank = add(conn, "2026-12-01", -30), add(conn, "2026-12-01", 30)
    same_sign = add(conn, "2026-12-01", 0.02), add(conn, "2026-12-01", 0.02, source="revolut")
    assert cleaner.pair_internal_transfers(conn) == 1
    assert tx(conn, out)["paired_transaction_id"] == near and tx(conn, near)["paired_transaction_id"] == out
    for i in (far, *late, *same_bank, *same_sign):
        assert tx(conn, i)["is_internal_transfer"] == 0


def test_pairing_exactly_48h(conn):
    add(conn, "2026-11-10", -70)
    add(conn, "2026-11-12T00:00:00", 70, source="revolut")
    assert cleaner.pair_internal_transfers(conn) == 1


def test_paired_transfers_ignored_everywhere(conn):
    add(conn, "2026-12-01", -500, "Prenos")
    add(conn, "2026-12-01", 500, "Prenos", source="revolut")
    cleaner.pair_internal_transfers(conn)
    assert analytics.get_fixed_vs_variable(conn, "2026-12")["total_outflow"] == 0
    assert analytics.detect_anomalies(conn, today=TODAY) == []


# ---------- adjustments ----------

def test_spar_split(conn):
    i = add(conn, "2026-12-01", -54.20, "Spar", "Trgovina / Vsakdan")
    good = [{"amount": -38.0, "category": "Trgovina / Vsakdan"}, {"amount": -16.2, "category": "Osebni nakupi / Oprema"}]
    adjustments.set_splits(conn, i, good)
    base = analytics.simulate_what_if(conn, {}, TODAY)["baseline_weekly"]
    assert base == {"Osebni nakupi / Oprema": round(16.2 * 7 / 90, 2), "Trgovina / Vsakdan": round(38 * 7 / 90, 2)}
    for bad in ([{"amount": -54.0, "category": "Prevoz"}],
                [{"amount": -60.0, "category": "Prevoz"}, {"amount": 5.8, "category": "Prevoz"}],
                [{"amount": -54.2, "category": "Najemnina"}]):
        with pytest.raises(ValueError):
            adjustments.set_splits(conn, i, bad)
    assert conn.execute("SELECT COUNT(*) FROM transaction_splits").fetchone()[0] == 2


def test_flik_link(conn):
    dinner = add(conn, "2026-12-01", -60, "Gostilna")
    flik = add(conn, "2026-12-01", 40, "Flik Ana", "P2P / Flik")
    adjustments.link_reimbursement(conn, dinner, flik, 40)
    assert tx(conn, dinner)["effective_amount"] == -20 and tx(conn, flik)["effective_amount"] == 0
    assert analytics.get_fixed_vs_variable(conn, "2026-12")["variable_total"] == 20
    link = conn.execute("SELECT id FROM transaction_links").fetchone()[0]
    adjustments.unlink_reimbursement(conn, link)
    assert tx(conn, dinner)["effective_amount"] == -60 and tx(conn, flik)["effective_amount"] == 40


def test_link_validation(conn):
    e, f = add(conn, "2026-12-01", -10), add(conn, "2026-12-01", 40)
    for args in ((e, f, 0), (e, f, 11), (f, e, 5), (e, 999, 5)):
        with pytest.raises(ValueError):
            adjustments.link_reimbursement(conn, *args)
    adjustments.link_reimbursement(conn, e, f, 5)
    with pytest.raises(ValueError):
        adjustments.link_reimbursement(conn, e, f, 5)
    adjustments.set_splits(conn, e, [{"amount": -5.0, "category": "Prevoz"}])
    other = add(conn, "2026-12-01", 40)
    with pytest.raises(ValueError):
        adjustments.link_reimbursement(conn, e, other, 1)


def test_linked_rows_never_become_transfers(conn):
    e, f = add(conn, "2026-12-01", -20), add(conn, "2026-12-01", 20, source="revolut")
    adjustments.link_reimbursement(conn, e, f, 20)
    assert cleaner.pair_internal_transfers(conn) == 0


# ---------- modules 1 and 2 ----------

def netflix(conn):
    for d, a in (("2026-09-10", -9.99), ("2026-10-10", -9.99), ("2026-11-09", -11.99)):
        add(conn, d, a, "Netflix", "Naročnine")


def test_monthly_subscription_and_hike(conn):
    netflix(conn)
    s, = analytics.detect_subscriptions(conn, TODAY)
    assert s["cycle"] == "monthly" and s["median_interval_days"] == 30
    assert s["next_expected_date"] == "2026-12-09"
    assert s["annualized_cost"] == 143.88 and s["monthly_equivalent"] == 11.99
    assert s["price_hike"] and s["hike_delta_eur"] == 2.0 and s["hike_delta_pct"] == 20.02


def test_annual_and_quarterly(conn):
    for d in ("2025-11-01", "2026-11-01"):
        add(conn, d, -50, "Domena")
    for d in ("2026-05-01", "2026-07-30", "2026-10-28"):
        add(conn, d, -30, "Revija")
    subs = {s["merchant_clean"]: s for s in analytics.detect_subscriptions(conn, TODAY)}
    assert subs["Domena"]["cycle"] == "annual" and subs["Domena"]["annualized_cost"] == 50
    assert subs["Revija"]["cycle"] == "quarterly" and subs["Revija"]["annualized_cost"] == 120
    assert not subs["Domena"]["price_hike"]


def test_not_subscriptions(conn):
    for d in ("2026-10-01", "2026-10-31"):
        add(conn, d, -10, "Le dvakrat")
    for d in ("2026-11-01", "2026-11-05", "2026-11-09", "2026-11-20"):
        add(conn, d, -10, "Spar")
    for d in ("2026-09-10", "2026-10-10", "2026-11-09"):
        add(conn, d, -10, "Ana", "P2P / Flik")
        add(conn, d, -0.40, "Drobiž")
    assert analytics.detect_subscriptions(conn, TODAY) == []


def test_tiny_price_change_is_not_a_hike(conn):
    for d, a in (("2026-09-10", -100), ("2026-10-10", -100), ("2026-11-09", -101)):
        add(conn, d, a, "X")
    assert analytics.detect_subscriptions(conn, TODAY)[0]["price_hike"] is False


def test_cancelled_subscription_leaves_list_but_history_stays_fixed(conn):
    netflix(conn)
    later = date(2027, 6, 1)
    assert analytics.detect_subscriptions(conn, later) == []
    assert analytics.get_fixed_vs_variable(conn, "2026-10")["fixed_total"] == 9.99


def test_fixed_vs_variable(conn):
    netflix(conn)
    add(conn, "2026-11-02", -88.01, "Spar")
    add(conn, "2026-11-03", -100, "Zavarovanje", fixed=1)
    r = analytics.get_fixed_vs_variable(conn, "2026-11")
    assert (r["fixed_total"], r["variable_total"], r["total_outflow"]) == (111.99, 88.01, 200)
    assert (r["fixed_pct"], r["variable_pct"], r["prev_month_fixed_pct"]) == (56.0, 44.0, 100.0)
    conn.execute("UPDATE transactions SET is_fixed_override = 0 WHERE merchant_clean = 'Netflix'")
    assert analytics.get_fixed_vs_variable(conn, "2026-11")["fixed_total"] == 100
    empty = analytics.get_fixed_vs_variable(conn, "2020-01")
    assert empty["fixed_pct"] == empty["variable_pct"] == 0


# ---------- module 3 ----------

def test_burn_rate(conn):
    add(conn, "2026-12-01", -20)
    add(conn, "2026-12-03", -30)
    add(conn, "2026-12-03", -500, "Najem", fixed=1)
    r = analytics.get_burn_rate_and_rhythm(conn, "2026-12", TODAY)
    assert [p["actual_cumulative"] for p in r["series"][:4]] == [20, 20, 50, None]
    assert r["series"][30]["ideal_cumulative"] == 450 and len(r["series"]) == 31
    assert r["ideal_total"] == 43.55 and r["pace_delta_eur"] == 6.45 and r["status"] == "over_pace"


def test_burn_rate_other_months(conn):
    add(conn, "2026-11-05", -450)
    past = analytics.get_burn_rate_and_rhythm(conn, "2026-11", TODAY)
    assert past["status"] == "on_pace" and past["as_of_day"] == 30
    assert past["series"][-1]["actual_cumulative"] == 450
    future = analytics.get_burn_rate_and_rhythm(conn, "2027-02", TODAY)
    assert all(p["actual_cumulative"] is None for p in future["series"])
    assert analytics.get_burn_rate_and_rhythm(conn, "2026-10", TODAY)["status"] == "under_pace"


def test_rhythm(conn):
    add(conn, "2026-12-01T18:30:00", -13, source="revolut", exact=1)   # Tuesday
    add(conn, "2026-12-01", -26)                                       # no time known
    add(conn, "2026-09-04", -99)                                       # day 91, outside
    r = analytics.get_burn_rate_and_rhythm(conn, "2026-12", TODAY)
    assert r["exact_time_sample_count"] == 1
    assert r["by_hour"][18] == {"hour": 18, "total_spend": 13, "count": 1}
    assert r["by_hour"][0]["count"] == 0
    tue = r["by_weekday"][1]
    assert tue["weekday"] == "Tue" and tue["average_spend"] == round(39 / tue["occurrences"], 2)
    assert sum(d["occurrences"] for d in r["by_weekday"]) == 90
    assert {d["occurrences"] for d in r["by_weekday"]} == {12, 13}


# ---------- module 4 ----------

def kinds(conn, kind, **kw):
    return [a for a in analytics.detect_anomalies(conn, today=TODAY, **kw) if a["anomaly_type"] == kind]


def test_merchant_outlier(conn):
    for d in range(1, 5):
        add(conn, f"2026-11-{d:02d}", -10, "Bar")
    add(conn, "2026-11-20", -25, "Bar")      # exactly at the 10 + 15 threshold
    assert kinds(conn, "merchant_outlier") == []
    add(conn, "2026-11-25", -60, "Bar")
    a, = kinds(conn, "merchant_outlier")
    assert a["reason"] == "6,0× nad tvojo mediano pri Bar (mediana €10,00)" and a["amount"] == -60


def test_outlier_needs_four_earlier_purchases(conn):
    for d in (1, 2, 3):
        add(conn, f"2026-11-{d:02d}", -10, "Bar")
    add(conn, "2026-11-25", -45, "Bar")
    assert kinds(conn, "merchant_outlier") == []


def test_frequency_spike(conn):
    cat = "Hrana zunaj"
    for w in range(1, 11):
        add(conn, TODAY - timedelta(weeks=w), -10, f"R{w}", cat)
    for d in (30, 1, 2):
        add(conn, f"2026-{11 if d == 30 else 12}-{d:02d}", -10, f"S{d}", cat)
    assert kinds(conn, "frequency_spike") == []       # 3 is not above 1 + 2
    add(conn, "2026-12-03", -10, "S3", cat)
    a, = kinds(conn, "frequency_spike")
    assert a["reason"] == f"4 nakupov v kategoriji {cat} ta teden (običajno 1/teden)"
    assert a["id"].endswith("2026-W49") and a["amount"] == -40


def test_new_merchant(conn):
    add(conn, "2026-11-20", -80, "Nov")
    add(conn, "2026-11-21", -90, "Nov")
    add(conn, "2026-11-20", -50, "Na meji")
    add(conn, "2026-11-20", -80, "Ana", "P2P / Flik")
    add(conn, "2026-11-20", 2000, "Plača", "Prihodki")
    add(conn, "2026-01-20", -80, "Star")
    a, = kinds(conn, "new_merchant_high")
    assert a["reason"] == "Prvi nakup pri trgovcu Nov nad €50" and a["amount"] == -80


# ---------- module 5 ----------

def test_safe_to_spend(conn):
    netflix(conn)
    database.upsert_account(conn, "nlb_eur", current_balance=700, balance_updated_at="x")
    database.upsert_account(conn, "revolut_eur", current_balance=91.99, balance_updated_at="x")
    r = analytics.get_safe_to_spend(conn, TODAY)
    assert (r["total_liquid"], r["unpaid_fixed_bills"], r["remaining_days"]) == (791.99, 11.99, 29)
    assert r["free_pool"] == 580 and r["daily_safe_to_spend"] == 20
    assert r["unpaid_bills_list"][0]["merchant_clean"] == "Netflix"
    due_today = analytics.get_safe_to_spend(conn, date(2026, 12, 9))
    assert due_today["unpaid_fixed_bills"] == 0
    assert analytics.get_safe_to_spend(conn, date(2026, 12, 31))["remaining_days"] == 1


def test_safe_to_spend_without_balances(conn):
    add(conn, "2026-12-01", 1000)
    add(conn, "2026-12-01", -220)
    database.upsert_account(conn, "nlb_eur", account_uid="never synced")
    assert analytics.get_safe_to_spend(conn, TODAY)["total_liquid"] == 780


def test_what_if(conn):
    cat = "Hrana zunaj"
    add(conn, "2026-11-20", -450, "Wolt", cat)       # 35 EUR per week
    r = analytics.simulate_what_if(conn, {"category_weekly_reductions": {cat: 20.0}}, TODAY)
    assert r["baseline_weekly"][cat] == 35
    assert (r["weekly_saved"], r["monthly_saved"], r["six_month_saved"], r["twelve_month_saved"]) == (20, 86.66, 520, 1040)
    capped = analytics.simulate_what_if(conn, {"category_weekly_reductions": {cat: 99.0}}, TODAY)
    assert capped["weekly_saved"] == 35
    with pytest.raises(ValueError):
        analytics.simulate_what_if(conn, {"category_weekly_reductions": {cat: -1}}, TODAY)


def test_paste_code():
    url = "https://localhost:8080/callback"
    assert eb.paste_code("good", url, lambda _: f" {url}?state=good&code=a%2Bb ") == "a+b"
    for bad in (f"{url}?state=bad&code=C", f"{url}?state=good&error=denied", "https://evil.si/?state=good&code=C"):
        with pytest.raises(eb.EnableBankingError):
            eb.paste_code("good", url, lambda _: bad)


def test_https_redirect_uses_paste(monkeypatch):
    monkeypatch.setattr(eb, "paste_code", lambda s, u: "pasted")
    monkeypatch.setattr(eb, "wait_for_code", lambda s, u: "server")
    assert eb.get_code("s", "https://localhost:8080/callback") == "pasted"
    assert eb.get_code("s", "http://localhost:8080/callback") == "server"


def test_bank_cutting_a_range_short_is_detected(key):
    def page(*items):
        return 200, {"transactions": [api_tx(day=d, ref=r) for d, r in items]}
    http = FakeHttp(page(("2026-09-07", "a"), ("2026-10-16", "b")),
                    page(("2026-10-16", "b"), ("2026-10-16", "c"), ("2026-12-02", "d")))
    client = eb.Client("app", key[0], http)
    got = [t["entry_reference"] for t in client.transactions("u", date(2026, 9, 4), TODAY)]
    assert got == ["a", "b", "c", "d"] and len(http.calls) == 2
    assert http.calls[1][2]["params"]["date_from"] == "2026-10-16"


def test_quiet_account_stops_asking(key):
    old = (200, {"transactions": [api_tx(day="2026-10-16", ref="a")]})
    http = FakeHttp(old, old)
    client = eb.Client("app", key[0], http)
    assert len(list(client.transactions("u", date(2026, 9, 4), TODAY))) == 1


def test_revolut_copy_matched_by_value_date(conn):
    database.upsert_account(conn, "revolut_eur", account_uid="u")
    client = FakeClient([api_tx("20.00", "2026-11-13", ref="A", text="Wolt", value_date="2026-11-14")])
    data = revolut("CARD_PAYMENT,Current,2026-11-13 10:00:00,2026-11-14 18:42:11,Wolt,-20.00,0.00,EUR,COMPLETED,80")
    eb.sync_all(conn, client, TODAY)
    for _ in range(2):
        import_csv(data, "revolut", conn)
        eb.sync_all(conn, client, TODAY)
        assert len(all_tx(conn)) == 1


def test_late_revolut_top_up(conn):
    def case(nlb_day, text, top_up):
        a = add(conn, nlb_day, -100, text)
        b = add(conn, "2026-09-10T15:00:00", 100, top_up, source="revolut")
        n = cleaner.pair_internal_transfers(conn)
        conn.execute("DELETE FROM transactions WHERE id IN (?, ?)", (a, b))
        return n
    assert case("2026-09-15", "NAKUP Revolut**1", "Top-Up by *7") == 1
    assert case("2026-09-16", "NAKUP Revolut**1", "Top-Up by *7") == 0
    assert case("2026-09-15", "Trgovina", "Top-Up by *7") == 0
    assert case("2026-09-15", "NAKUP Revolut**1", "Ana") == 0
    assert case("2026-09-07", "NAKUP Revolut**1", "Top-Up by *7") == 0


def test_trading_212_is_not_spending_or_income(conn):
    text = "Datum;Namen;Prejemnik / Plačnik;Breme;Dobro\n01.12.2026;NAKUP Trading 212 100,70 EUR;;100,70;\n02.12.2026;NAKUP Trading 212 300,00 EUR;;;300,00\n03.12.2026;NAKUP OZGUR TRADING;;5,00;\n"
    import_csv(text.encode(), "nlb", conn)
    cleaner.rebuild_transactions(conn)
    assert [t["is_internal_transfer"] for t in all_tx(conn)] == [1, 1, 0]
    assert analytics.get_fixed_vs_variable(conn, "2026-12")["total_outflow"] == 5


def test_hourly_chart_uses_time_of_payment(conn):
    import_csv(revolut("CARD_PAYMENT,Current,2026-11-30 21:15:00,2026-12-01 10:40:00,Bar,-8.00,0.00,EUR,COMPLETED,80"),
               "revolut", conn)
    r = analytics.get_burn_rate_and_rhythm(conn, "2026-12", TODAY)
    assert r["by_hour"][21]["count"] == 1 and r["by_hour"][10]["count"] == 0
    assert r["actual_total"] == 8      # still booked in December


def test_uneven_amounts_are_not_a_monthly_bill(conn):
    for d, a in (("2026-09-10", -20), ("2026-10-10", -95), ("2026-11-09", -40)):
        add(conn, d, a, "Stave")
    assert analytics.detect_subscriptions(conn, TODAY) == []


def test_hidden_subscription_can_be_restored(conn):
    netflix(conn)
    analytics.set_hidden_subscription(conn, "Netflix", True)
    assert analytics.detect_subscriptions(conn, TODAY) == []
    assert len(analytics.detect_subscriptions(conn, TODAY, include_hidden=True)) == 1
    analytics.set_hidden_subscription(conn, "Netflix", False)
    assert len(analytics.detect_subscriptions(conn, TODAY)) == 1


def test_merchant_bands_match_outlier_rule(conn):
    for d, a in (("2026-09-01", -10), ("2026-09-10", -11), ("2026-09-20", -12), ("2026-10-01", -10), ("2026-11-20", -90)):
        add(conn, d, a, "Spar")
    band, = analytics.get_merchant_bands(conn, 60, today=TODAY)
    assert band["merchant_clean"] == "Spar" and band["upper"] > 20
    assert [r["outlier"] for r in band["recent"]] == [True]


def test_outlier_is_explained_with_numbers_hints_and_actions(conn):
    from core import insights
    for d in ("2026-09-01", "2026-09-10", "2026-09-20", "2026-10-01", "2026-10-15"):
        add(conn, d, -12, "Spar", "Trgovina / Vsakdan")
    big = add(conn, "2026-12-01", -60, "Spar", "Trgovina / Vsakdan")
    add(conn, "2026-12-01", -60, "Spar", "Trgovina / Vsakdan")            # same amount: possible double charge
    add(conn, "2026-12-02", 25, "Flik Ana", "P2P / Flik")                 # someone paid back part of it
    a = next(x for x in analytics.detect_anomalies(conn, 60, TODAY) if x["transaction_id"] == big)
    e = insights.explain(conn, a, TODAY)
    assert "5,0× več" in e["why"][0] and e["chart"]["type"] == "strip" and e["chart"]["value"] == 60
    assert e["extra"] == 48 and any("% mesečne meje" in i for i in e["impact"])
    kinds = [r["kind"] for r in e["reasons"]]
    assert {"flik", "duplicate", "split"} <= set(kinds)
    flik = next(r for r in e["reasons"] if r["kind"] == "flik")
    assert flik["action"] == {"type": "link_flik", "label": "Poveži Flik", "transaction_id": big, "other_id": flik["action"]["other_id"], "amount": 25.0}


def test_spike_explanation_lists_the_week_and_fees_are_not_spikes(conn):
    from core import insights
    for w in range(1, 9):                                   # quiet weeks before: one coffee, one fee
        d = (date(2026, 11, 30) - timedelta(weeks=w)).isoformat()
        add(conn, d, -3, "Kava", "Hrana zunaj")
        add(conn, d, -0.5, "NLB fees", "Bančni stroški")
    for d in ("2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"):   # this week: busy
        add(conn, d, -3, "Kava", "Hrana zunaj")
        add(conn, d, -3, "Burek", "Hrana zunaj")
        add(conn, d, -0.5, "NLB fees", "Bančni stroški")
    spikes = [x for x in analytics.detect_anomalies(conn, 60, TODAY) if x["anomaly_type"] == "frequency_spike"]
    assert [s["category"] for s in spikes] == ["Hrana zunaj"]
    e = insights.explain(conn, spikes[0], TODAY)
    assert e["chart"]["type"] == "weeks" and len(e["chart"]["weeks"]) == 12 and len(e["items"]) == len(spikes[0]["transaction_ids"])
    assert e["reasons"][0]["action"]["type"] == "week"


def test_acknowledge_is_reversible(conn):
    from core import insights
    insights.set_acknowledged(conn, "merchant_outlier:7", True)
    assert insights.acknowledged(conn) == {"merchant_outlier:7"}
    insights.set_acknowledged(conn, "merchant_outlier:7", False)
    assert insights.acknowledged(conn) == set()


def test_sync_failure_reason_is_kept_and_explained(conn, monkeypatch):
    import json as _json
    from ingestion import enable_banking as eb
    conn.execute("INSERT OR IGNORE INTO accounts (id, name, source, account_uid) VALUES ('nlb_eur', 'NLB', 'nlb', 'uid-1')")
    conn.execute("UPDATE accounts SET account_uid = 'uid-1' WHERE id = 'nlb_eur'")

    class Limited:
        def balances(self, uid):
            raise eb.EnableBankingError("GET /accounts/uid-1/balances: HTTP 429: ASPSP_RATE_LIMIT_EXCEEDED")
    r = eb.sync_all(conn, Limited(), TODAY)["nlb_eur"]
    assert r["status"] == "error" and "PSD2" in r["reason"]
    saved = _json.loads(conn.execute("SELECT value FROM app_settings WHERE key = 'last_sync_result'").fetchone()[0])
    assert saved["nlb_eur"]["status"] == "error" and "429" in saved["nlb_eur"]["error"]
    assert "Ponovno poveži" in eb.reason("HTTP 401: consent expired")
