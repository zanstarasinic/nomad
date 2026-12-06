"""Explain each anomaly from the owner's own data, in plain Slovenian or English (core.i18n).

For every flagged item: why it is unusual (with the numbers behind it and data for a small chart),
what it means for the month, possible reasons found in nearby transactions, and what to do.
Everything is deterministic; nothing is guessed beyond what the data shows.
"""
import calendar
import json
from datetime import date, timedelta
from statistics import median

from core.analytics import _parts, _variable
from core.database import P2P, get_setting
from core.i18n import MONTHS_EN_FULL, cat, day, eur, num, t

SHOP = {"Trgovina / Vsakdan", "Osebni nakupi / Oprema", "Elektronika", "Oblačila"}
MONTHS = ["januarju", "februarju", "marcu", "aprilu", "maju", "juniju", "juliju", "avgustu", "septembru", "oktobru", "novembru", "decembru"]


def times(x: float) -> str:
    return num(x) + "×"


def in_month(m: int) -> str:
    return t(f"V {MONTHS[m - 1]}", f"In {MONTHS_EN_FULL[m - 1]}")


# --- acknowledged ("to je v redu") ----------------------------------------------------

def acknowledged(conn) -> set[str]:
    row = conn.execute("SELECT value FROM app_settings WHERE key = 'acknowledged_anomalies'").fetchone()
    return set(json.loads(row["value"])) if row else set()


def set_acknowledged(conn, anomaly_id: str, ok: bool) -> None:
    ids = acknowledged(conn)
    ids = ids | {anomaly_id} if ok else ids - {anomaly_id}
    with conn:
        conn.execute("""INSERT INTO app_settings (key, value) VALUES ('acknowledged_anomalies', ?)
                        ON CONFLICT(key) DO UPDATE SET value = excluded.value""", (json.dumps(sorted(ids)),))


# --- explanation ----------------------------------------------------------------------

def _tx(conn, tx_id):
    row = conn.execute("SELECT * FROM transactions WHERE id = ?", (tx_id,)).fetchone()
    if not row:
        return None
    tx = dict(row)
    tx["date"] = date.fromisoformat(tx["timestamp"][:10])
    tx["spend"] = -tx["effective_amount"]
    return tx


def _impact(conn, when: date, amount: float, extra: float, today: date, single: bool) -> list[str]:
    target = get_setting(conn, "monthly_variable_target")
    out = []
    if extra >= 0.5:
        out.append(t(f"{eur(extra, 0)} več kot običajno.", f"{eur(extra, 0)} more than usual."))
    if target > 0:
        share = amount / target * 100
        if when.year == today.year and when.month == today.month:
            out.append(t(f"{share:.0f} % mesečne meje {'v enem nakupu' if single else 'v enem tednu'}.",
                         f"{share:.0f}% of the monthly limit {'in one purchase' if single else 'in one week'}."))
            last = date(today.year, today.month, calendar.monthrange(today.year, today.month)[1])
            left = max((last - today).days + 1, 1)
            if extra >= 0.5 and left > 1:
                out.append(t(f"Brez presežka bi bil znesek »varno za porabo« višji za {eur(extra / left)} na dan do konca meseca.",
                             f"Without the extra, \"safe to spend\" would be {eur(extra / left)} a day higher until the end of the month."))
        else:
            out.append(t(f"{in_month(when.month)} je to bilo {share:.0f} % mesečne meje.", f"{in_month(when.month)} this was {share:.0f}% of the monthly limit."))
    return out


def _flik_hint(conn, tx) -> dict | None:
    """An incoming payment a few days around a big expense, not linked yet: maybe a shared bill paid back."""
    linked = {r[0] for r in conn.execute("SELECT reimbursement_transaction_id FROM transaction_links WHERE expense_transaction_id = ?", (tx["id"],))}
    rows = conn.execute("""SELECT * FROM transactions WHERE is_internal_transfer = 0 AND effective_amount > 0
                           AND substr(timestamp, 1, 10) BETWEEN ? AND ? ORDER BY timestamp""",
                        ((tx["date"] - timedelta(days=1)).isoformat(), (tx["date"] + timedelta(days=4)).isoformat())).fetchall()
    best, best_gap = None, 99
    for r in rows:
        if r["id"] in linked or not (0.15 * tx["spend"] <= r["effective_amount"] <= tx["spend"] + 0.01):
            continue
        if r["category"] != P2P and "flik" not in r["raw_description"].lower():
            continue
        gap = abs((date.fromisoformat(r["timestamp"][:10]) - tx["date"]).days)
        if best is None or gap < best_gap:
            best_gap = gap
            best = r
    if not best:
        return None
    when = date.fromisoformat(best["timestamp"][:10])
    who = best["merchant_clean"].rstrip(".")
    return {"kind": "flik", "text": t(f"{day(when)}: priliv {eur(best['effective_amount'])} od {who}. Je bil to deljen račun? Poveži ga in štel se bo le tvoj del.",
                                      f"{day(when)}: {eur(best['effective_amount'])} came in from {who}. Was this a shared bill? Link it and only your share will count."),
            "action": {"type": "link_flik", "label": t("Poveži Flik", "Link Flik"), "transaction_id": tx["id"], "other_id": best["id"], "amount": round(best["effective_amount"], 2)}}


def _duplicate_hint(conn, tx) -> dict | None:
    row = conn.execute("""SELECT * FROM transactions WHERE id != ? AND merchant_clean = ? AND is_internal_transfer = 0
                          AND abs(effective_amount - ?) < 0.01 AND substr(timestamp, 1, 10) BETWEEN ? AND ?""",
                       (tx["id"], tx["merchant_clean"], tx["effective_amount"], (tx["date"] - timedelta(days=2)).isoformat(),
                        (tx["date"] + timedelta(days=2)).isoformat())).fetchone()
    if not row:
        return None
    when = date.fromisoformat(row["timestamp"][:10])
    m = tx["merchant_clean"]
    return {"kind": "duplicate", "text": t(f"Enak znesek pri {m} tudi {day(when)}. Mogoče je bil nakup obračunan dvakrat; preveri pri banki.",
                                           f"The same amount at {m} also on {day(when)}. It may have been charged twice; check with your bank."),
            "action": {"type": "open", "label": t("Odpri drugo plačilo", "Open the other payment"), "transaction_id": row["id"]}}


def explain(conn, a: dict, today: date | None = None) -> dict:
    today = today or date.today()
    kind = a["anomaly_type"]
    reasons, items = [], []

    if kind == "frequency_spike":
        category = a["category"]
        label = cat(category)
        txs = [tx for tx in (_tx(conn, i) for i in a["transaction_ids"]) if tx]
        start = min(tx["date"] for tx in txs) if txs else date.fromisoformat(a["timestamp"][:10])
        monday = start - timedelta(days=start.weekday())
        weeks = [monday - timedelta(weeks=11 - i) for i in range(12)]
        counts = {w: [0, 0.0] for w in weeks}
        for tx, c, spend in _parts(conn, _variable(conn, weeks[0], weeks[-1] + timedelta(days=6))):
            w = tx["date"] - timedelta(days=tx["date"].weekday())
            if c == category and w in counts:
                counts[w][0] += 1
                counts[w][1] += spend
        week_total = counts[monday][1]
        usual_count = median([counts[w][0] for w in weeks[:-1]] or [0])
        usual_total = median([counts[w][1] for w in weeks[:-1]] or [0])
        by_merchant = {}
        for tx in txs:
            by_merchant[tx["merchant_clean"]] = by_merchant.get(tx["merchant_clean"], 0) + 1
        top, top_n = max(by_merchant.items(), key=lambda x: x[1]) if by_merchant else ("", 0)
        span = f"{day(monday)}–{day(monday + timedelta(days=6))}"
        why = [t(f"V tednu {span} je bilo {len(txs)} nakupov v kategoriji {label}.",
                 f"In the week of {span} there were {len(txs)} purchases in {label}."),
               t(f"Običajno jih je {usual_count:.0f} na teden in skupaj {eur(usual_total, 0)}; ta teden {eur(week_total, 0)}.",
                 f"Usually there are {usual_count:.0f} a week for {eur(usual_total, 0)} in total; this week {eur(week_total, 0)}.")]
        if top_n >= 2:
            why.append(t(f"Največ pri {top} ({top_n}×).", f"Mostly at {top} ({top_n}×)."))
        chart = {"type": "weeks", "weeks": [{"start": w.isoformat(), "count": counts[w][0], "total": round(counts[w][1], 2)} for w in weeks],
                 "current": monday.isoformat()}
        items = [{"id": tx["id"], "date": tx["date"].isoformat(), "merchant": tx["merchant_clean"], "amount": round(tx["spend"], 2)} for tx in sorted(txs, key=lambda tx: tx["date"])]
        extra = max(week_total - usual_total, 0)
        impact = _impact(conn, monday, week_total, extra, today, single=False)
        reasons.append({"kind": "habit", "text": t("Pogosti manjši nakupi se hitro seštejejo. Če je bil teden izjemen (obisk, potovanje), je v redu.",
                                                   "Frequent small purchases add up quickly. If it was an unusual week (visitors, a trip), that's fine."),
                        "action": {"type": "week", "label": t("Odpri nakupe tega tedna", "Open this week's purchases"), "category": category, "month": monday.isoformat()[:7]}})
        headline = t(f"Več nakupov kot običajno: {label}", f"More purchases than usual: {label}")
    else:
        tx = _tx(conn, a["transaction_id"])
        if not tx:
            return {"headline": a["reason"], "why": [a["reason"]], "chart": None, "impact": [], "reasons": [], "items": [], "extra": 0}
        m, label = tx["merchant_clean"], cat(tx["category"])
        past = [x for x in _variable(conn, end=tx["date"]) if x["merchant_clean"] == m and x["id"] != tx["id"]]
        if kind == "merchant_outlier":
            amounts = [x["spend"] for x in past]
            mid, q1, q3 = a["merchant_median"], a["merchant_q1"], a["merchant_q3"]
            ratio = tx["spend"] / mid if mid else 0
            first = min((x["date"] for x in past), default=tx["date"])
            since = t(f"{day(first)}{first.year}", f"{day(first)} {first.year}")
            why = [t(f"To je {times(ratio)} več kot tvoj običajen nakup pri {m}.", f"That's {times(ratio)} your usual purchase at {m}."),
                   t(f"Običajno zapraviš {eur(q1)}–{eur(q3)} (srednja vrednost {eur(mid)}), {len(amounts)} nakupov od {since}.",
                     f"You usually spend {eur(q1)}–{eur(q3)} (median {eur(mid)}), {len(amounts)} purchases since {since}."),
                   t(f"Opozorim, ko nakup preseže {eur(a['iqr_upper_bound'])}.", f"I flag purchases above {eur(a['iqr_upper_bound'])}.")]
            chart = {"type": "strip", "points": [{"date": x["date"].isoformat(), "amount": round(x["spend"], 2)} for x in past[-40:]],
                     "q1": q1, "q3": q3, "median": mid, "upper": a["iqr_upper_bound"], "value": round(tx["spend"], 2)}
            extra = max(tx["spend"] - mid, 0)
            headline = t(f"Nenavadno velik nakup pri {m}", f"Unusually large purchase at {m}")
            if tx["category"] in SHOP and not conn.execute("SELECT 1 FROM transaction_splits WHERE parent_transaction_id = ?", (tx["id"],)).fetchone():
                reasons.append({"kind": "split", "text": t("Velik nakup v trgovini lahko vsebuje več stvari (npr. hrano in opremo). Razdeli ga po kategorijah, da bo statistika točnejša.",
                                                           "A big shop purchase can hold several things (say, food and gear). Split it by category for more accurate numbers."),
                                "action": {"type": "split", "label": t("Razdeli račun", "Split receipt"), "transaction_id": tx["id"]}})
        else:
            cat_amounts = [x["spend"] for x in _variable(conn, end=tx["date"]) if x["category"] == tx["category"] and x["id"] != tx["id"]]
            threshold = get_setting(conn, "new_merchant_anomaly_threshold")
            if len(cat_amounts) >= 3:
                cmid = median(cat_amounts)
                why = [t(f"Prvič plačuješ pri {m}.", f"Your first payment at {m}."),
                       (t(f"Tvoj običajen nakup v kategoriji {label} je {eur(cmid)}; ta je {times(tx['spend'] / cmid)} večji.",
                          f"Your usual purchase in {label} is {eur(cmid)}; this one is {times(tx['spend'] / cmid)} that.") if cmid
                        else t(f"Kategorija: {label}.", f"Category: {label}.")),
                       t(f"Opozorim pri prvem nakupu nad {eur(threshold, 0)}.", f"I flag first purchases above {eur(threshold, 0)}.")]
                chart = {"type": "compare", "usual": round(cmid, 2), "usual_label": t(f"običajen nakup ({label})", f"usual purchase ({label})"), "value": round(tx["spend"], 2)}
                extra = max(tx["spend"] - cmid, 0)
            else:
                why = [t(f"Prvič plačuješ pri {m}.", f"Your first payment at {m}."),
                       t(f"Nakup je nad tvojo mejo opozorila za nove trgovce ({eur(threshold, 0)}).", f"It is above your alert line for new merchants ({eur(threshold, 0)}).")]
                chart = {"type": "compare", "usual": threshold, "usual_label": t("meja opozorila", "alert line"), "value": round(tx["spend"], 2)}
                extra = 0
            headline = t(f"Prvi nakup pri {m}", f"First purchase at {m}")
            if tx["category"] == "Ostalo":
                reasons.append({"kind": "categorize", "text": t("Trgovec še nima kategorije. Določi jo in shrani pravilo, da se bodo naslednji nakupi razvrstili sami.",
                                                                "This merchant has no category yet. Pick one and save a rule so future purchases sort themselves."),
                                "action": {"type": "open", "label": t("Določi kategorijo", "Choose a category"), "transaction_id": tx["id"]}})
            reasons.append({"kind": "one_off", "text": t("Če je bil to enkraten nakup (darilo, oprema, popravilo), je v redu.",
                                                         "If it was a one-off (a gift, gear, a repair), that's fine.")})
        for hint in (_flik_hint(conn, tx), _duplicate_hint(conn, tx)):
            if hint:
                reasons.insert(0, hint)
        impact = _impact(conn, tx["date"], tx["spend"], extra, today, single=True)

    return {"headline": headline, "why": why, "chart": chart, "impact": impact, "reasons": reasons, "items": items, "extra": round(extra, 2)}
