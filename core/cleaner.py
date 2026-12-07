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


def compile_rules(rows):
    """[(matcher, row)] in evaluation order: priority, then longer pattern, then id. A broken regex is skipped."""
    rules = []
    for r in sorted(rows, key=lambda r: (-r["priority"], -len(r["pattern"]), r["id"])):
        try:
            rules.append((re.compile(r["pattern"] if r["is_regex"] else re.escape(r["pattern"]), re.I), r))
        except re.error:
            continue
    return rules


def load_rules(conn):
    return compile_rules(conn.execute("SELECT * FROM merchant_rules").fetchall())


def rule_pattern(raw: str, merchant: str) -> str:
    """Pattern of a rule saved from a transaction: the merchant name if the text holds it, else the cleaned text."""
    text = normalize(raw)
    return merchant if merchant.lower() in text.lower() else text


def matching_rule(raw: str, rules):
    """The rule that sorts this text, or None."""
    text = normalize(raw) + " "   # trailing space lets 'MOL ' match at the end
    return next((rule for matcher, rule in rules if matcher.search(text)), None)


def is_flik_in(raw: str, amount: float) -> bool:
    return amount > 0 and "FLIK" in raw.upper()


def classify(raw: str, amount: float, rules) -> tuple[str, str, int | None]:
    """(merchant, category, fixed_override)."""
    merchant, category, fixed = string.capwords(normalize(raw)), OTHER, None
    if rule := matching_rule(raw, rules):
        merchant, category = rule["merchant_clean"], rule["category"]
        fixed = 1 if rule["is_fixed_default"] else None
    if is_flik_in(raw, amount):
        category = P2P
    return merchant, category, fixed


RULE_FIELDS = ("pattern", "is_regex", "merchant_clean", "category", "is_fixed_default", "priority")


def plan_merchant_rule(conn, tx, category: str):
    """'Always categorise this merchant': (rule replaced or None, fields to write, rules after the change).

    The merchant's own plain rule that sorts this payment now is edited in place; otherwise a rule is saved the way
    PATCH create_rule does (same pattern, priority 200, raised above whatever rule sorts it now)."""
    rules = load_rules(conn)
    current, name = matching_rule(tx["raw_description"], rules), tx["merchant_clean"]
    if current and not current["is_regex"] and current["merchant_clean"] == name:
        target, fields = current, {**{k: current[k] for k in RULE_FIELDS}, "category": category}
    else:
        pattern = rule_pattern(tx["raw_description"], name)
        target = conn.execute("SELECT * FROM merchant_rules WHERE pattern = ?", (pattern,)).fetchone()
        fields = {"pattern": pattern, "is_regex": 0, "merchant_clean": name, "category": category,
                  "is_fixed_default": int(tx["is_fixed_override"] == 1),
                  "priority": max(200, current["priority"] + 1 if current else 0)}
    new = {**fields, "id": target["id"] if target else 1 << 62}
    after = compile_rules([r for _, r in rules if not target or r["id"] != target["id"]] + [new])
    return target, fields, after


def recategorised(conn, rules, skip_id: int) -> int:
    """How many rows a rebuild with these rules would move to another category (reviewed rows never move)."""
    rows = conn.execute("""SELECT t.id, t.raw_description, t.amount, t.category FROM transactions t
        JOIN raw_transactions r ON r.id = t.raw_id AND r.booking_status = 'BOOKED'
        WHERE t.is_reviewed = 0 AND t.id != ?""", (skip_id,))
    return sum(classify(r["raw_description"], r["amount"], rules)[1] != r["category"] for r in rows)


def save_merchant_rule(conn, tx, category: str) -> dict:
    """Write the planned rule, rebuild, and return the rule, the rows that moved and how to undo it."""
    target, fields, _ = plan_merchant_rule(conn, tx, category)
    before = dict(conn.execute("SELECT id, category FROM transactions").fetchall())
    with conn:
        if target:
            conn.execute(f"UPDATE merchant_rules SET {', '.join(k + ' = ?' for k in RULE_FIELDS)} WHERE id = ?",
                         (*fields.values(), target["id"]))
            rule_id = target["id"]
        else:
            rule_id = conn.execute(f"INSERT INTO merchant_rules ({', '.join(RULE_FIELDS)}) VALUES (?,?,?,?,?,?)",
                                   tuple(fields.values())).lastrowid
    rebuild_transactions(conn)
    after = conn.execute("SELECT id, category FROM transactions").fetchall()
    return {"rule": dict(conn.execute("SELECT * FROM merchant_rules WHERE id = ?", (rule_id,)).fetchone()),
            "affected": sum(r["id"] != tx["id"] and before.get(r["id"]) != r["category"] for r in after),
            "undo": {"rule_id": rule_id, "previous": {k: target[k] for k in RULE_FIELDS} if target else None}}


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
