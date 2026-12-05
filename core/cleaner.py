"""Build `transactions` from raw rows: clean text, apply rules, pair own transfers."""
import json
import re
import string
from datetime import datetime, timedelta

from core import adjustments
from core.database import OTHER, P2P
from core.records import parse_payload, squash, tx_code

# A dot before SI is protected so the shop PROTEINI.SI keeps its name.
NOISE = [re.compile(p, re.I) for p in (
    r"\bPOS NAKUP\b", r"\bPLAČILO KARTICO\b", r"\bSEPA DIREKTNA OBREMENITEV\b",
    r"\bSEPA NAKAZILO\b", r"PAYPAL\s*\*", r"(?<!\d)\d{2}\.\d{2}\.(\d{2,4})?(?!\d)",
    r"\b\d{4,}\b", r"\bLJUBLJANA\b", r"(?<![\w.])SI(?!\w)",
)]

# Money moved to or from savings: kept in history, never spending or income.
SAVINGS = re.compile(r"\bTRADING 212\b", re.I)
TOP_UP = re.compile(r"^TOP-?UP\b", re.I)


def normalize(raw: str) -> str:
    text = raw
    for pattern in NOISE:
        text = pattern.sub(" ", text)
    return squash(text).strip(" ,;*-") or squash(raw)


def load_rules(conn):
    """[(matcher, row)] in evaluation order. A broken regex is skipped, not fatal."""
    rules = []
    for r in conn.execute("SELECT * FROM merchant_rules ORDER BY priority DESC, LENGTH(pattern) DESC, id"):
        try:
            rules.append((re.compile(r["pattern"] if r["is_regex"] else re.escape(r["pattern"]), re.I), r))
        except re.error:
            continue
    return rules


def classify(raw: str, amount: float, rules) -> tuple[str, str, int | None]:
    """(merchant, category, fixed_override)."""
    text = normalize(raw)
    merchant, category, fixed = string.capwords(text), OTHER, None
    for matcher, rule in rules:
        if matcher.search(text + " "):   # trailing space lets 'MOL ' match at the end
            merchant, category = rule["merchant_clean"], rule["category"]
            fixed = 1 if rule["is_fixed_default"] else None
            break
    if amount > 0 and "FLIK" in raw.upper():
        category = P2P
    return merchant, category, fixed


def rebuild_transactions(conn) -> dict:
    """Re-derive every transaction. Row ids, splits, links and reviewed rows are kept."""
    rules = load_rules(conn)
    with conn:
        for raw in conn.execute("SELECT * FROM raw_transactions WHERE booking_status = 'BOOKED'").fetchall():
            rec = parse_payload(raw["source"], json.loads(raw["raw_payload"]))
            merchant, category, fixed = classify(rec.description, rec.amount, rules)
            conn.execute("""
                INSERT INTO transactions (raw_id, tx_code, timestamp, has_exact_time, source, amount,
                    effective_amount, raw_description, merchant_clean, category, is_fixed_override)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(raw_id) DO UPDATE SET
                    timestamp = excluded.timestamp, has_exact_time = excluded.has_exact_time,
                    tx_code = excluded.tx_code, amount = excluded.amount,
                    raw_description = excluded.raw_description,
                    merchant_clean = CASE is_reviewed WHEN 1 THEN merchant_clean ELSE excluded.merchant_clean END,
                    category = CASE is_reviewed WHEN 1 THEN category ELSE excluded.category END,
                    is_fixed_override = CASE is_reviewed WHEN 1 THEN is_fixed_override
                                        ELSE excluded.is_fixed_override END""",
                (raw["id"], tx_code(raw["external_id"]), rec.timestamp, rec.has_exact_time, rec.source,
                 rec.amount, rec.amount, rec.description, merchant, category, fixed))
        adjustments.recalculate_all(conn)
        # Pairing is fully automatic, so start clean: arrival order must not matter.
        conn.execute("UPDATE transactions SET is_internal_transfer = 0, paired_transaction_id = NULL")
        pairs = _pair(conn)
    total = conn.execute("SELECT COUNT(*) FROM transactions").fetchone()[0]
    return {"transactions": total, "paired": pairs}


def pair_internal_transfers(conn) -> int:
    """Pair NLB<->Revolut transfers among unpaired rows; returns number of pairs."""
    with conn:
        return _pair(conn)


def _pair(conn) -> int:
    # Rows the user linked or split are real spending by their own statement.
    rows = conn.execute("""
        SELECT id, source, amount, timestamp, raw_description FROM transactions WHERE is_internal_transfer = 0
          AND id NOT IN (SELECT parent_transaction_id FROM transaction_splits)
          AND id NOT IN (SELECT expense_transaction_id FROM transaction_links)
          AND id NOT IN (SELECT reimbursement_transaction_id FROM transaction_links)""").fetchall()
    savings = [(r["id"],) for r in rows if SAVINGS.search(r["raw_description"])]
    conn.executemany("UPDATE transactions SET is_internal_transfer = 1 WHERE id = ?", savings)
    rows = [r for r in rows if (r["id"],) not in savings]
    nlb = [(r, datetime.fromisoformat(r["timestamp"])) for r in rows if r["source"] == "nlb"]
    revolut = [(r, datetime.fromisoformat(r["timestamp"])) for r in rows if r["source"] == "revolut"]
    candidates = []
    for a, ta in nlb:
        for b, tb in revolut:
            # NLB can book a Revolut top-up late; user approved 5 days for clear cases.
            late_top_up = (a["amount"] < 0 and "REVOLUT" in a["raw_description"].upper()
                           and TOP_UP.search(b["raw_description"])
                           and 0 <= (ta.date() - tb.date()).days <= 5)
            if (a["amount"] * b["amount"] < 0
                    and round(abs(a["amount"] + b["amount"]), 2) <= 0.05
                    and (abs(ta - tb) <= timedelta(hours=48) or late_top_up)):
                candidates.append((abs(ta - tb), a["id"], b["id"]))
    used = set()
    for _, a, b in sorted(candidates):
        if a in used or b in used:
            continue
        used |= {a, b}
        conn.executemany(
            "UPDATE transactions SET is_internal_transfer = 1, paired_transaction_id = ? WHERE id = ?",
            [(b, a), (a, b)])
    return len(used) // 2
