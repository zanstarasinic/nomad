import re
import sqlite3

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from api.deps import DB, write_lock
from api.models import Category, Merchant
from core import cleaner

router = APIRouter()


@router.get("/api/rules/unreviewed-groups")
def unreviewed_groups(conn=DB):
    """Transactions still to review, grouped by merchant, most frequent first."""
    groups = {}
    for t in conn.execute("""SELECT * FROM transactions WHERE is_reviewed = 0 AND is_internal_transfer = 0
                             AND category = 'Ostalo' ORDER BY timestamp DESC"""):
        g = groups.setdefault(t["merchant_clean"], {"merchant_clean": t["merchant_clean"], "tx_count": 0, "total_amount": 0.0,
                                                    "latest_date": t["timestamp"][:10], "sample_descriptions": []})
        g["tx_count"] += 1
        g["total_amount"] += t["effective_amount"]
        if len(g["sample_descriptions"]) < 3 and t["raw_description"] not in g["sample_descriptions"]:
            g["sample_descriptions"].append(t["raw_description"])
    out = sorted(groups.values(), key=lambda g: (-g["tx_count"], g["total_amount"]))
    for g in out:
        g["total_amount"] = round(g["total_amount"], 2)
    return out


class BulkAssign(Merchant):
    category: Category
    is_fixed_default: bool = False
    save_rule: bool = True


@router.post("/api/rules/bulk-assign")
def bulk_assign(body: BulkAssign, conn=DB):
    """Give every unreviewed transaction of one merchant a category; optionally save a rule for future ones."""
    with write_lock:
        rows = conn.execute("""SELECT * FROM transactions WHERE merchant_clean = ? AND is_reviewed = 0
                               AND is_internal_transfer = 0 ORDER BY timestamp DESC""", (body.merchant_clean,)).fetchall()
        if not rows:
            raise HTTPException(404, "Ni nepregledanih transakcij tega trgovca")
        name = body.merchant_clean
        with conn:
            if body.save_rule:
                conn.execute("""INSERT INTO merchant_rules (pattern, merchant_clean, category, is_fixed_default, priority)
                    VALUES (?, ?, ?, ?, 200) ON CONFLICT(pattern) DO UPDATE SET merchant_clean=excluded.merchant_clean,
                    category=excluded.category, is_fixed_default=excluded.is_fixed_default, is_regex=0, priority=200""",
                             (cleaner.rule_pattern(rows[0]["raw_description"], name), name, body.category, int(body.is_fixed_default)))
            conn.execute(f"""UPDATE transactions SET category = ?, is_reviewed = 1
                             {", is_fixed_override = 1" if body.is_fixed_default else ""}
                             WHERE merchant_clean = ? AND is_reviewed = 0 AND is_internal_transfer = 0""", (body.category, name))
        cleaner.rebuild_transactions(conn)
        return {"updated": len(rows), "rule_saved": body.save_rule}


class Rule(BaseModel):
    pattern: str = Field(min_length=2, max_length=200)
    is_regex: bool = False
    merchant_clean: str = Field(min_length=1, max_length=100)
    category: Category
    is_fixed_default: bool = False
    priority: int = 100


@router.get("/api/rules")
def rules(conn=DB):
    return [dict(r) for r in conn.execute("SELECT * FROM merchant_rules ORDER BY priority DESC, merchant_clean")]


@router.post("/api/rules", status_code=201)
def add_rule(body: Rule, conn=DB):
    if body.is_regex:
        try:
            re.compile(body.pattern)
        except re.error as e:
            raise HTTPException(400, f"invalid pattern: {e}")
    with write_lock:
        try:
            with conn:
                rule_id = conn.execute(
                    "INSERT INTO merchant_rules (pattern, is_regex, merchant_clean, category, is_fixed_default, priority)"
                    " VALUES (?,?,?,?,?,?)", tuple(int(v) if isinstance(v, bool) else v for v in body.model_dump().values())).lastrowid
        except sqlite3.IntegrityError:
            raise HTTPException(409, "a rule with this pattern already exists")
        cleaner.rebuild_transactions(conn)
    return dict(conn.execute("SELECT * FROM merchant_rules WHERE id = ?", (rule_id,)).fetchone())


@router.delete("/api/rules/{rule_id}")
def delete_rule(rule_id: int, conn=DB):
    with write_lock:
        with conn:
            if not conn.execute("DELETE FROM merchant_rules WHERE id = ?", (rule_id,)).rowcount:
                raise HTTPException(404, "rule not found")
        cleaner.rebuild_transactions(conn)
    return {"ok": True}


class RuleState(BaseModel):
    pattern: str = Field(min_length=1, max_length=200)
    is_regex: bool = False
    merchant_clean: str = Field(min_length=1, max_length=100)
    category: Category
    is_fixed_default: bool = False
    priority: int = Field(100, ge=-2**63, le=2**63 - 1)   # SQLite INTEGER range


class RuleUndo(BaseModel):
    rule_id: int
    previous: RuleState | None = None


@router.post("/api/rules/undo")
def undo_rule(body: RuleUndo, conn=DB):
    """Undo POST /api/transactions/{id}/rule: delete the new rule or put the replaced one back, then rebuild."""
    with write_lock:
        try:
            with conn:
                if body.previous is None:
                    n = conn.execute("DELETE FROM merchant_rules WHERE id = ?", (body.rule_id,)).rowcount
                else:
                    if body.previous.is_regex:
                        try:
                            re.compile(body.previous.pattern)
                        except re.error as e:
                            raise HTTPException(400, f"invalid pattern: {e}")
                    prev = body.previous.model_dump()
                    state = tuple(int(prev[k]) if isinstance(prev[k], bool) else prev[k] for k in cleaner.RULE_FIELDS)
                    n = conn.execute(f"UPDATE merchant_rules SET {', '.join(k + ' = ?' for k in cleaner.RULE_FIELDS)}"
                                     " WHERE id = ?", (*state, body.rule_id)).rowcount
                if not n:
                    raise HTTPException(404, "rule not found")
        except sqlite3.IntegrityError:
            raise HTTPException(409, "a rule with this pattern already exists")
        cleaner.rebuild_transactions(conn)
    return {"ok": True}
