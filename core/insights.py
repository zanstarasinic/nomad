"""Explain each anomaly from the owner's own data, in plain Slovenian.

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

SHOP = {"Trgovina / Vsakdan", "Osebni nakupi / Oprema", "Elektronika", "Oblačila"}
MONTHS = ["januarju", "februarju", "marcu", "aprilu", "maju", "juniju", "juliju", "avgustu", "septembru", "oktobru", "novembru", "decembru"]


def eur(v: float, decimals: int = 2) -> str:
    """€1.234,56, as the app shows money."""
    s = f"{abs(v):,.{decimals}f}".replace(",", " ").replace(".", ",").replace(" ", ".")
    return f"{'−' if v < 0 else ''}€{s}"


def times(x: float) -> str:
    return f"{x:.1f}".replace(".", ",") + "×"


def day(d: date) -> str:
    return f"{d.day}. {d.month}."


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
    t = dict(row)
    t["date"] = date.fromisoformat(t["timestamp"][:10])
    t["spend"] = -t["effective_amount"]
    return t


def _impact(conn, when: date, amount: float, extra: float, today: date, single: bool) -> list[str]:
    target = get_setting(conn, "monthly_variable_target")
    out = []
    if extra >= 0.5:
        out.append(f"{eur(extra, 0)} več kot običajno.")
    if target > 0:
        share = amount / target * 100
        where = "v enem nakupu" if single else "v enem tednu"
        if when.year == today.year and when.month == today.month:
            out.append(f"{share:.0f} % mesečne meje {where}.")
            last = date(today.year, today.month, calendar.monthrange(today.year, today.month)[1])
            left = max((last - today).days + 1, 1)
            if extra >= 0.5 and left > 1:
                out.append(f"Brez presežka bi bil znesek »varno za porabo« višji za {eur(extra / left)} na dan do konca meseca.")
        else:
            out.append(f"V {MONTHS[when.month - 1]} je to bilo {share:.0f} % mesečne meje.")
    return out


def _flik_hint(conn, t) -> dict | None:
    """An incoming payment a few days around a big expense, not linked yet: maybe a shared bill paid back."""
    linked = {r[0] for r in conn.execute("SELECT reimbursement_transaction_id FROM transaction_links WHERE expense_transaction_id = ?", (t["id"],))}
    rows = conn.execute("""SELECT * FROM transactions WHERE is_internal_transfer = 0 AND effective_amount > 0
                           AND substr(timestamp, 1, 10) BETWEEN ? AND ? ORDER BY timestamp""",
                        ((t["date"] - timedelta(days=1)).isoformat(), (t["date"] + timedelta(days=4)).isoformat())).fetchall()
    best, best_gap = None, 99
    for r in rows:
        if r["id"] in linked or not (0.15 * t["spend"] <= r["effective_amount"] <= t["spend"] + 0.01):
            continue
        if r["category"] != P2P and "flik" not in r["raw_description"].lower():
            continue
        gap = abs((date.fromisoformat(r["timestamp"][:10]) - t["date"]).days)
        if best is None or gap < best_gap:
            best_gap = gap
            best = r
    if not best:
        return None
    when = date.fromisoformat(best["timestamp"][:10])
    return {"kind": "flik", "text": f"{day(when)}: priliv {eur(best['effective_amount'])} od {best['merchant_clean'].rstrip('.')}. Je bil to deljen račun? Poveži ga in štel se bo le tvoj del.",
            "action": {"type": "link_flik", "label": "Poveži Flik", "transaction_id": t["id"], "other_id": best["id"], "amount": round(best["effective_amount"], 2)}}


def _duplicate_hint(conn, t) -> dict | None:
    row = conn.execute("""SELECT * FROM transactions WHERE id != ? AND merchant_clean = ? AND is_internal_transfer = 0
                          AND abs(effective_amount - ?) < 0.01 AND substr(timestamp, 1, 10) BETWEEN ? AND ?""",
                       (t["id"], t["merchant_clean"], t["effective_amount"], (t["date"] - timedelta(days=2)).isoformat(),
                        (t["date"] + timedelta(days=2)).isoformat())).fetchone()
    if not row:
        return None
    when = date.fromisoformat(row["timestamp"][:10])
    return {"kind": "duplicate", "text": f"Enak znesek pri {t['merchant_clean']} tudi {day(when)}. Mogoče je bil nakup obračunan dvakrat; preveri pri banki.",
            "action": {"type": "open", "label": "Odpri drugo plačilo", "transaction_id": row["id"]}}


def explain(conn, a: dict, today: date | None = None) -> dict:
    today = today or date.today()
    kind = a["anomaly_type"]
    reasons, items = [], []

    if kind == "frequency_spike":
        cat = a["category"]
        txs = [t for t in (_tx(conn, i) for i in a["transaction_ids"]) if t]
        start = min(t["date"] for t in txs) if txs else date.fromisoformat(a["timestamp"][:10])
        monday = start - timedelta(days=start.weekday())
        weeks = [monday - timedelta(weeks=11 - i) for i in range(12)]
        counts = {w: [0, 0.0] for w in weeks}
        for t, c, spend in _parts(conn, _variable(conn, weeks[0], weeks[-1] + timedelta(days=6))):
            w = t["date"] - timedelta(days=t["date"].weekday())
            if c == cat and w in counts:
                counts[w][0] += 1
                counts[w][1] += spend
        week_total = counts[monday][1]
        usual_count = median([counts[w][0] for w in weeks[:-1]] or [0])
        usual_total = median([counts[w][1] for w in weeks[:-1]] or [0])
        by_merchant = {}
        for t in txs:
            by_merchant[t["merchant_clean"]] = by_merchant.get(t["merchant_clean"], 0) + 1
        top, top_n = max(by_merchant.items(), key=lambda x: x[1]) if by_merchant else ("", 0)
        why = [f"V tednu {day(monday)}–{day(monday + timedelta(days=6))} je bilo {len(txs)} nakupov v kategoriji {cat}.",
               f"Običajno jih je {usual_count:.0f} na teden in skupaj {eur(usual_total, 0)}; ta teden {eur(week_total, 0)}."]
        if top_n >= 2:
            why.append(f"Največ pri {top} ({top_n}×).")
        chart = {"type": "weeks", "weeks": [{"start": w.isoformat(), "count": counts[w][0], "total": round(counts[w][1], 2)} for w in weeks],
                 "current": monday.isoformat()}
        items = [{"id": t["id"], "date": t["date"].isoformat(), "merchant": t["merchant_clean"], "amount": round(t["spend"], 2)} for t in sorted(txs, key=lambda t: t["date"])]
        extra = max(week_total - usual_total, 0)
        impact = _impact(conn, monday, week_total, extra, today, single=False)
        reasons.append({"kind": "habit", "text": "Pogosti manjši nakupi se hitro seštejejo. Če je bil teden izjemen (obisk, potovanje), je v redu.",
                        "action": {"type": "week", "label": "Odpri nakupe tega tedna", "category": cat, "month": monday.isoformat()[:7]}})
        headline = f"Več nakupov kot običajno: {cat}"
    else:
        t = _tx(conn, a["transaction_id"])
        if not t:
            return {"headline": a["reason"], "why": [a["reason"]], "chart": None, "impact": [], "reasons": [], "items": [], "extra": 0}
        past = [x for x in _variable(conn, end=t["date"]) if x["merchant_clean"] == t["merchant_clean"] and x["id"] != t["id"]]
        if kind == "merchant_outlier":
            amounts = [x["spend"] for x in past]
            mid, q1, q3 = a["merchant_median"], a["merchant_q1"], a["merchant_q3"]
            ratio = t["spend"] / mid if mid else 0
            first = min((x["date"] for x in past), default=t["date"])
            why = [f"To je {times(ratio)} več kot tvoj običajen nakup pri {t['merchant_clean']}.",
                   f"Običajno zapraviš {eur(q1)}–{eur(q3)} (srednja vrednost {eur(mid)}), {len(amounts)} nakupov od {day(first)}{first.year}.",
                   f"Opozorim, ko nakup preseže {eur(a['iqr_upper_bound'])}."]
            chart = {"type": "strip", "points": [{"date": x["date"].isoformat(), "amount": round(x["spend"], 2)} for x in past[-40:]],
                     "q1": q1, "q3": q3, "median": mid, "upper": a["iqr_upper_bound"], "value": round(t["spend"], 2)}
            extra = max(t["spend"] - mid, 0)
            headline = f"Nenavadno velik nakup pri {t['merchant_clean']}"
            if t["category"] in SHOP and not conn.execute("SELECT 1 FROM transaction_splits WHERE parent_transaction_id = ?", (t["id"],)).fetchone():
                reasons.append({"kind": "split", "text": "Velik nakup v trgovini lahko vsebuje več stvari (npr. hrano in opremo). Razdeli ga po kategorijah, da bo statistika točnejša.",
                                "action": {"type": "split", "label": "Razdeli račun", "transaction_id": t["id"]}})
        else:
            cat_amounts = [x["spend"] for x in _variable(conn, end=t["date"]) if x["category"] == t["category"] and x["id"] != t["id"]]
            threshold = get_setting(conn, "new_merchant_anomaly_threshold")
            if len(cat_amounts) >= 3:
                cmid = median(cat_amounts)
                why = [f"Prvič plačuješ pri {t['merchant_clean']}.",
                       f"Tvoj običajen nakup v kategoriji {t['category']} je {eur(cmid)}; ta je {times(t['spend'] / cmid)} večji." if cmid else f"Kategorija: {t['category']}.",
                       f"Opozorim pri prvem nakupu nad {eur(threshold, 0)}."]
                chart = {"type": "compare", "usual": round(cmid, 2), "usual_label": f"običajen nakup ({t['category']})", "value": round(t["spend"], 2)}
                extra = max(t["spend"] - cmid, 0)
            else:
                why = [f"Prvič plačuješ pri {t['merchant_clean']}.", f"Nakup je nad tvojo mejo opozorila za nove trgovce ({eur(threshold, 0)})."]
                chart = {"type": "compare", "usual": threshold, "usual_label": "meja opozorila", "value": round(t["spend"], 2)}
                extra = 0
            headline = f"Prvi nakup pri {t['merchant_clean']}"
            if t["category"] == "Ostalo":
                reasons.append({"kind": "categorize", "text": "Trgovec še nima kategorije. Določi jo in shrani pravilo, da se bodo naslednji nakupi razvrstili sami.",
                                "action": {"type": "open", "label": "Določi kategorijo", "transaction_id": t["id"]}})
            reasons.append({"kind": "one_off", "text": "Če je bil to enkraten nakup (darilo, oprema, popravilo), je v redu."})
        for hint in (_flik_hint(conn, t), _duplicate_hint(conn, t)):
            if hint:
                reasons.insert(0, hint)
        impact = _impact(conn, t["date"], t["spend"], extra, today, single=True)

    return {"headline": headline, "why": why, "chart": chart, "impact": impact, "reasons": reasons, "items": items, "extra": round(extra, 2)}
