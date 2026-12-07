"""Fill a separate database with four months of made-up spending, to try NOMAD without a bank.

    .venv/bin/python scripts/seed_demo.py                 # writes ./demo/finance.db
    DATA_DIR=./demo AUTO_SYNC_ENABLED=false PORT=8010 .venv/bin/python -m api   # → http://localhost:8010

Every merchant, amount and balance here is invented. The rows go through the real pipeline
(CSV-style payloads → rules → transfer pairing), so the demo behaves like real data.
It never touches ./data and refuses to overwrite an existing file unless --force is given.
"""
import argparse
import random
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from core import cleaner, config, database, records  # noqa: E402

# Extra merchant rules a real user would have added over time (the app ships with a smaller seed set).
RULES = [
    ("MCDONALDS", "McDonald's", "Hrana zunaj"), ("PIZZERIJA", "Pizzerija Foculus", "Hrana zunaj"),
    ("KAVARNA", "Kavarna Rog", "Hrana zunaj"), ("EHRANA", "eHrana", "Dostava"),
    ("UBER", "Uber", "Prevoz"), ("PADEL", "Padel Arena", "Najem športa"), ("DECATHLON", "Decathlon", "Šport / Dodatki"),
    ("FITNES", "Fitnes Studio", "Naročnine"), ("TELEMACH", "Telemach", "Naročnine"), ("ICLOUD", "iCloud", "Naročnine"),
    ("H&M", "H&M", "Oblačila"), ("ZARA", "Zara", "Oblačila"), ("MIMOVRSTE", "Mimovrste", "Elektronika"),
    ("KINO", "Kinodvor", "Druženje / Zabava"), ("KLUB", "Klub K4", "Druženje / Zabava"),
    ("LOTERIJA", "Loterija Slovenije", "Stave"), ("BANKOMAT", "Bankomat", "Gotovina"),
    ("NADOMESTILO", "NLB nadomestila", "Bančni stroški"), ("FLIK", "Flik", "P2P / Flik"),
    ("PLACA", "Plača", "Prihodki"),
]


def build(today: date, rng: random.Random):
    """Revolut and NLB payloads in the shape of their CSV exports."""
    rev, nlb = [], []
    balance = {"rev": 140.0}

    def card(day: date, text: str, amount: float, hour: int | None = None):
        when = datetime.combine(day, datetime.min.time()) + timedelta(hours=hour if hour is not None else rng.randint(8, 21), minutes=rng.randint(0, 59))
        balance["rev"] = round(balance["rev"] + amount, 2)
        rev.append({"Type": "CARD_PAYMENT" if amount < 0 else "TOPUP", "Product": "Current", "Started Date": when.isoformat(sep=" "),
                    "Completed Date": when.isoformat(sep=" "), "Description": text, "Amount": f"{amount:.2f}", "Fee": "0.00",
                    "Currency": "EUR", "State": "COMPLETED", "Balance": f"{balance['rev']:.2f}"})

    def bank(day: date, text: str, amount: float):
        nlb.append({"Datum knjizenja": day.strftime("%d.%m.%Y"), "Namen": text, "Prejemnik": "",
                    "Breme": f"{-amount:.2f}".replace(".", ",") if amount < 0 else "", "Dobro": f"{amount:.2f}".replace(".", ",") if amount > 0 else "",
                    "Valuta": "EUR"})

    start = today - timedelta(days=120)
    d = start
    while d <= today:
        wd = d.weekday()
        if d.day == 2:  bank(d, "PLACA DEMO D.O.O.", 1890.00)
        if d.day == 3:  bank(d, "TELEMACH D.O.O. RACUN", -24.99)
        if d.day == 5:  bank(d, "FITNES STUDIO CLANARINA", -45.00 if (today - d).days < 25 else -42.00)
        if d.day == 8:  card(d, "Netflix.com", -10.99, 9)
        if d.day == 12: card(d, "Spotify", -6.99, 9)
        if d.day == 19: card(d, "Apple iCloud", -2.99, 9)
        if d.day == 6:  bank(d, "TRADING 212 UK LTD PRENOS", -150.00)   # savings: an internal transfer, never spending
        if d.day == 28: bank(d, "NADOMESTILO ZA VODENJE RACUNA", -3.50)
        if d.day in (4, 18):
            bank(d, "PRENOS NA REVOLUT", -200.00)
            card(d + timedelta(days=1), "Top-up by *1234", 200.00, 10)
        # groceries
        if wd in (0, 3, 5) or rng.random() < 0.15:
            card(d, rng.choice(["SPAR Ljubljana", "MERCATOR Center", "LIDL Rudnik", "HOFER Vič"]), -round(rng.uniform(6, 48), 2))
        if wd == 5 and rng.random() < 0.5:
            bank(d, "DM DROGERIE MARKT", -round(rng.uniform(8, 25), 2))
        # food and coffee
        if rng.random() < 0.35:
            card(d, rng.choice(["MCDONALDS 104", "KAVARNA ROG", "PIZZERIJA FOCULUS"]), -round(rng.uniform(3.2, 19), 2), rng.choice([8, 12, 13, 19]))
        if wd in (4, 6) and rng.random() < 0.6:
            card(d, rng.choice(["Wolt", "EHRANA.SI"]), -round(rng.uniform(14, 29), 2), 20)
        # getting around
        if wd < 5 and rng.random() < 0.7:
            card(d, "LPP URBANA", -1.30, 7)
        if d.day in (6, 20):
            bank(d, "PETROL D.D. BS", -round(rng.uniform(42, 61), 2))
        if rng.random() < 0.05:
            card(d, "Uber *trip", -round(rng.uniform(6, 14), 2), 23)
        # sport and fun
        if wd == 2:
            card(d, "PADEL ARENA LJUBLJANA", -12.00, 19)
        if rng.random() < 0.04:
            card(d, rng.choice(["DECATHLON BTC", "GYMBEAM.SI"]), -round(rng.uniform(15, 55), 2))
        if wd == 5 and rng.random() < 0.4:
            card(d, rng.choice(["KINO KINODVOR", "KLUB K4"]), -round(rng.uniform(8, 32), 2), 22)
        if wd == 6 and rng.random() < 0.3:
            card(d, "LOTERIJA SLOVENIJE", -5.00, 18)
        if rng.random() < 0.03:
            card(d, rng.choice(["H&M Citypark", "ZARA BTC"]), -round(rng.uniform(19, 70), 2))
        if rng.random() < 0.035:                       # cash now and then, not on a schedule
            bank(d, "BANKOMAT NLB DVIG", -float(rng.choice([20, 40, 50, 100])))
        if rng.random() < 0.04:
            card(d, "Flik placilo Ana K.", round(rng.choice([-1, 1]) * rng.uniform(5, 25), 2), 20)
        d += timedelta(days=1)

    # a few things worth noticing: a pricey first purchase, a spike, one payment left to sort
    card(today - timedelta(days=9), "MIMOVRSTE.COM", -189.00, 21)
    for k in range(4):
        card(today - timedelta(days=4 + k % 2), "Wolt", -round(rng.uniform(17, 26), 2), 20)
    card(today - timedelta(days=1), "Trgovina Pod Gradom", -23.40, 11)
    return rev, nlb


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("path", nargs="?", default="demo/finance.db", help="database file to create (default: demo/finance.db)")
    ap.add_argument("--force", action="store_true", help="replace the file if it exists")
    args = ap.parse_args()
    path = config._path(args.path)
    if path.resolve() == config.DB_PATH.resolve() or config.DATA_DIR.resolve() in path.resolve().parents:
        sys.exit(f"Refusing to write demo data into your real data folder ({config.DATA_DIR}). Pick another path.")
    if path.exists():
        if not args.force:
            sys.exit(f"{path} exists. Use --force to replace it.")
        for p in (path, path.with_name(path.name + "-wal"), path.with_name(path.name + "-shm")):
            p.unlink(missing_ok=True)
    path.parent.mkdir(parents=True, exist_ok=True)

    conn = database.connect(path)
    today = date.today()
    rev, nlb = build(today, random.Random(4))
    with conn:
        conn.executemany("INSERT OR IGNORE INTO merchant_rules (pattern, merchant_clean, category, priority) VALUES (?, ?, ?, 120)", RULES)
        conn.execute("UPDATE app_settings SET value = '650.0' WHERE key = 'monthly_variable_target'")
        now = datetime.now(timezone.utc)
        until = (now + timedelta(days=152)).isoformat(timespec="seconds")
        conn.executemany("INSERT OR REPLACE INTO accounts (id, name, source, consent_valid_until, current_balance, balance_updated_at) VALUES (?, ?, ?, ?, ?, ?)",
                         [("nlb_eur", "NLB Osebni račun", "nlb", until, 1312.40, now.isoformat(timespec="seconds")),
                          ("revolut_eur", "Revolut EUR", "revolut", until, 186.25, now.isoformat(timespec="seconds"))])
    records.store_payloads(conn, "revolut", rev)
    records.store_payloads(conn, "nlb", nlb)
    result = cleaner.rebuild_transactions(conn)
    conn.close()
    print(f"Demo database: {path} ({result['transactions']} transactions, {result['paired']} own transfers paired)")
    print(f"Run it:  DATA_DIR={path.parent} AUTO_SYNC_ENABLED=false PORT=8010 .venv/bin/python -m api   → http://localhost:8010")


if __name__ == "__main__":
    main()
