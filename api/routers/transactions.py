import re
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from api.deps import DB, MONTH, UNREVIEWED, write_lock
from api.models import Category
from core import adjustments, cleaner

router = APIRouter()


def find_tx(conn, tx_id):
    row = conn.execute("SELECT * FROM transactions WHERE id = ?", (tx_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "transaction not found")
    return row


def transaction_json(conn, rows):
    out = []
    for r in rows:
        item = dict(r)
        item["splits"] = [dict(s) for s in conn.execute(
            "SELECT * FROM transaction_splits WHERE parent_transaction_id = ? ORDER BY id", (r["id"],))]
        item["links"] = [dict(x) for x in conn.execute("""
            SELECT l.id, l.linked_amount, o.id AS other_id, o.tx_code, o.merchant_clean, o.timestamp
            FROM transaction_links l JOIN transactions o ON o.id =
                CASE WHEN l.expense_transaction_id = :id THEN l.reimbursement_transaction_id
                     ELSE l.expense_transaction_id END
            WHERE :id IN (l.expense_transaction_id, l.reimbursement_transaction_id)""", {"id": r["id"]})]
        out.append(item)
    return out


@router.get("/api/transactions")
def transactions(month: str | None = Query(None, pattern=MONTH), category: str | None = None,
                 source: Literal["nlb", "revolut"] | None = None, search: str | None = None,
                 unreviewed_only: bool = False, conn=DB):
    where, args = ["1 = 1"], []
    if month:
        where.append("substr(t.timestamp, 1, 7) = ?"); args.append(month)
    if category:
        where.append("(t.category = ? OR t.id IN (SELECT parent_transaction_id FROM transaction_splits WHERE category = ?))")
        args += [category, category]
    if source:
        where.append("t.source = ?"); args.append(source)
    if search:
        like = "%" + re.sub(r"([\\%_])", r"\\\1", search) + "%"
        where.append(r"(t.merchant_clean LIKE ? ESCAPE '\' OR t.raw_description LIKE ? ESCAPE '\' OR t.tx_code LIKE ? ESCAPE '\')")
        args += [like] * 3
    if unreviewed_only:
        where.append(UNREVIEWED)
    rows = conn.execute(f"SELECT t.*, {UNREVIEWED} AS needs_review FROM transactions t"
                        f" WHERE {' AND '.join(where)} ORDER BY t.timestamp DESC, t.id DESC", args).fetchall()
    return transaction_json(conn, rows)


class TxPatch(BaseModel):
    category: Category | None = None
    is_fixed_override: Literal[0, 1] | None = None
    is_reviewed: bool | None = None
    create_rule: bool = False


@router.patch("/api/transactions/{tx_id}")
def patch_transaction(tx_id: int, body: TxPatch, conn=DB):
    sent = body.model_fields_set
    with write_lock:
        tx = find_tx(conn, tx_id)
        category = body.category or tx["category"]
        fixed = body.is_fixed_override if "is_fixed_override" in sent else tx["is_fixed_override"]
        # A manual edit marks the row reviewed, or the next rebuild would undo it.
        edited = body.category is not None or "is_fixed_override" in sent
        reviewed = body.is_reviewed if body.is_reviewed is not None else (edited or tx["is_reviewed"])
        with conn:
            conn.execute("UPDATE transactions SET category=?, is_fixed_override=?, is_reviewed=? WHERE id=?",
                         (category, fixed, int(reviewed), tx_id))
            if body.create_rule:
                name = tx["merchant_clean"]
                conn.execute("""INSERT INTO merchant_rules (pattern, merchant_clean, category, is_fixed_default, priority)
                    VALUES (?, ?, ?, ?, 200) ON CONFLICT(pattern) DO UPDATE SET merchant_clean=excluded.merchant_clean,
                    category=excluded.category, is_fixed_default=excluded.is_fixed_default, is_regex=0, priority=200""",
                             (cleaner.rule_pattern(tx["raw_description"], name), name, category, int(fixed == 1)))
        if body.create_rule:
            cleaner.rebuild_transactions(conn)
        return transaction_json(conn, [find_tx(conn, tx_id)])[0]


@router.get("/api/transactions/{tx_id}/rule-preview")
def rule_preview(tx_id: int, category: Category, conn=DB):
    """What 'always categorise this merchant as <category>' would do, before it is done."""
    tx = find_tx(conn, tx_id)
    target, fields, after = cleaner.plan_merchant_rule(conn, tx, category)
    now = cleaner.classify(tx["raw_description"], tx["amount"], cleaner.load_rules(conn))[1]
    return {"merchant": tx["merchant_clean"], "pattern": fields["pattern"], "category": category,
            "rule_category": now, "affected": cleaner.recategorised(conn, after, tx_id),
            # Only worth offering when rules would sort it differently and a rule can change that.
            "offer": now != category and not tx["is_internal_transfer"]
                     and not cleaner.is_flik_in(tx["raw_description"], tx["amount"]),
            "existing_rule": dict(target) if target and target["category"] != category else None}


class MerchantRule(BaseModel):
    category: Category


@router.post("/api/transactions/{tx_id}/rule")
def merchant_rule(tx_id: int, body: MerchantRule, conn=DB):
    """Save or update this merchant's rule and re-apply it to unreviewed rows; returns `undo` for POST /api/rules/undo."""
    with write_lock:
        return cleaner.save_merchant_rule(conn, find_tx(conn, tx_id), body.category)


class Split(BaseModel):
    amount: float = Field(allow_inf_nan=False)
    category: Category
    note: str | None = None


@router.post("/api/transactions/{tx_id}/splits")
def post_splits(tx_id: int, splits: list[Split], conn=DB):
    with write_lock:
        find_tx(conn, tx_id)
        adjustments.set_splits(conn, tx_id, [s.model_dump() for s in splits])
        return transaction_json(conn, [find_tx(conn, tx_id)])[0]


class FlikLink(BaseModel):
    reimbursement_transaction_id: int
    linked_amount: float = Field(gt=0, allow_inf_nan=False)


@router.post("/api/transactions/{tx_id}/link-flik")
def link_flik(tx_id: int, body: FlikLink, conn=DB):
    with write_lock:
        find_tx(conn, tx_id)
        adjustments.link_reimbursement(conn, tx_id, body.reimbursement_transaction_id, body.linked_amount)
        return transaction_json(conn, [find_tx(conn, tx_id)])[0]


@router.delete("/api/links/{link_id}")
def delete_link(link_id: int, conn=DB):
    with write_lock:
        adjustments.unlink_reimbursement(conn, link_id)
    return {"ok": True}
