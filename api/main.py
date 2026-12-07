"""NOMAD REST API, and the built frontend when frontend/dist exists.  python -m api"""
import json
import re
import sqlite3
from contextlib import asynccontextmanager
from datetime import date, datetime
from typing import Literal

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.gzip import GZipMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from core import adjustments, analytics, cleaner, config, database, datamining, i18n, insights, scheduler
from ingestion import csv_importer, enable_banking

ORIGINS = config.origins()
MONTH = r"^\d{4}-(0[1-9]|1[0-2])$"
MAX_UPLOAD = 20 * 1024 * 1024
write_lock = database.write_lock


@asynccontextmanager
async def lifespan(_app):
    scheduler.start()          # does nothing when AUTO_SYNC_ENABLED is false
    yield
    scheduler.stop()


app = FastAPI(title="NOMAD", lifespan=lifespan)


@app.middleware("http")
async def block_foreign_writes(request: Request, call_next):
    # Any website could otherwise make the browser post to this local server.
    origin = request.headers.get("origin")
    if request.method not in ("GET", "HEAD", "OPTIONS") and origin and origin not in ORIGINS:
        return JSONResponse({"detail": "origin not allowed"}, 403)
    return await call_next(request)


@app.middleware("http")
async def language(request: Request, call_next):
    # Text the server writes (explanations, summaries) follows the app's language: the page says which one it shows,
    # anything else (curl, an old page) gets the saved setting.
    wanted = request.headers.get("x-nomad-lang")
    if wanted not in i18n.LANGS and request.url.path.startswith("/api/"):
        conn = database.connect()
        try:
            wanted = scheduler.get_text(conn, "language", "sl")
        finally:
            conn.close()
    i18n.set_lang(wanted)
    return await call_next(request)


app.add_middleware(CORSMiddleware, allow_origins=sorted(ORIGINS), allow_methods=["*"], allow_headers=["*"])
# Rejects requests addressed to any other host name (DNS rebinding); a server adds its Tailscale IP via BIND_HOST/ALLOWED_HOSTS.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=[*config.hosts(), "testserver"])
app.add_middleware(GZipMiddleware, minimum_size=1024)   # the JS bundle and transaction lists shrink ~4x; matters over Tailscale


@app.exception_handler(ValueError)
async def bad_value(_, e):
    return JSONResponse({"detail": str(e)}, 400)


@app.exception_handler(enable_banking.EnableBankingError)
async def bank_error(_, e):
    return JSONResponse({"detail": str(e)}, 502)


def get_db():
    conn = database.connect()
    try:
        yield conn
    finally:
        conn.close()


DB = Depends(get_db)
Category = Literal[tuple(database.CATEGORIES)]

# Needs a look: no rule recognised it and the user has not checked it.
UNREVIEWED = """(t.is_reviewed = 0 AND t.category = 'Ostalo' AND t.is_internal_transfer = 0
    AND t.amount != 0 AND t.merchant_clean NOT IN (SELECT merchant_clean FROM merchant_rules))"""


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


def get_settings_dict(conn):
    return {**{k: database.get_setting(conn, k) for k in database.DEFAULT_SETTINGS},
            "language": scheduler.get_text(conn, "language", "sl")}


@app.get("/api/overview")
def overview(month: str | None = Query(None, pattern=MONTH), conn=DB):
    month = month or date.today().strftime("%Y-%m")
    recent = conn.execute("""SELECT * FROM transactions t WHERE is_internal_transfer = 0 AND amount != 0
        AND substr(timestamp, 1, 7) = ? ORDER BY timestamp DESC, id DESC LIMIT 8""", (month,)).fetchall()
    return {
        "month": month,
        "safe_to_spend": analytics.get_safe_to_spend(conn),
        "fixed_vs_variable": analytics.get_fixed_vs_variable(conn, month),
        "burn_rate": analytics.get_burn_rate_and_rhythm(conn, month),
        "monte_carlo": datamining.run_monte_carlo_burn_rate(conn, month),
        "anomalies": analytics.detect_anomalies(conn)[:5],
        "recent": [dict(r) for r in recent],
        "unreviewed_count": conn.execute(f"SELECT COUNT(*) FROM transactions t WHERE {UNREVIEWED}").fetchone()[0],
        "accounts": [dict(r) for r in conn.execute(
            "SELECT id, name, source, consent_valid_until, current_balance, balance_updated_at FROM accounts ORDER BY id")],
    }


@app.get("/api/transactions")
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


@app.patch("/api/transactions/{tx_id}")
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
                text = cleaner.normalize(tx["raw_description"])
                name = tx["merchant_clean"]
                conn.execute("""INSERT INTO merchant_rules (pattern, merchant_clean, category, is_fixed_default, priority)
                    VALUES (?, ?, ?, ?, 200) ON CONFLICT(pattern) DO UPDATE SET merchant_clean=excluded.merchant_clean,
                    category=excluded.category, is_fixed_default=excluded.is_fixed_default, is_regex=0, priority=200""",
                             (name if name.lower() in text.lower() else text, name, category, int(fixed == 1)))
        if body.create_rule:
            cleaner.rebuild_transactions(conn)
        return transaction_json(conn, [find_tx(conn, tx_id)])[0]


class Split(BaseModel):
    amount: float = Field(allow_inf_nan=False)
    category: Category
    note: str | None = None


@app.post("/api/transactions/{tx_id}/splits")
def post_splits(tx_id: int, splits: list[Split], conn=DB):
    with write_lock:
        find_tx(conn, tx_id)
        adjustments.set_splits(conn, tx_id, [s.model_dump() for s in splits])
        return transaction_json(conn, [find_tx(conn, tx_id)])[0]


class FlikLink(BaseModel):
    reimbursement_transaction_id: int
    linked_amount: float = Field(gt=0, allow_inf_nan=False)


@app.post("/api/transactions/{tx_id}/link-flik")
def link_flik(tx_id: int, body: FlikLink, conn=DB):
    with write_lock:
        find_tx(conn, tx_id)
        adjustments.link_reimbursement(conn, tx_id, body.reimbursement_transaction_id, body.linked_amount)
        return transaction_json(conn, [find_tx(conn, tx_id)])[0]


@app.delete("/api/links/{link_id}")
def delete_link(link_id: int, conn=DB):
    with write_lock:
        adjustments.unlink_reimbursement(conn, link_id)
    return {"ok": True}


@app.get("/api/patterns")
def patterns(days: int = Query(90, ge=1, le=3650), conn=DB):
    rhythm = analytics.get_burn_rate_and_rhythm(conn, date.today().strftime("%Y-%m"), window=days)
    return {"days": days, "by_weekday": rhythm["by_weekday"], "by_hour": rhythm["by_hour"],
            "by_weekday_hour": rhythm["by_weekday_hour"],
            "exact_time_sample_count": rhythm["exact_time_sample_count"],
            "by_category": analytics.get_category_breakdown(conn, days),
            "category_comparison": analytics.get_category_comparison(conn)}


@app.get("/api/datamining/insights")
def datamining_insights(conn=DB):
    return datamining.insights(conn)


@app.get("/api/patterns/sankey")
def sankey(month: str | None = Query(None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$"), conn=DB):
    return analytics.get_cash_flow(conn, month or date.today().strftime("%Y-%m"))


@app.get("/api/subscriptions")
def subscriptions(conn=DB):
    subs = analytics.detect_subscriptions(conn)
    shown = {s["merchant_clean"] for s in subs}
    hidden = [s for s in analytics.detect_subscriptions(conn, include_hidden=True)
              if s["merchant_clean"] in analytics.hidden_subscriptions(conn) and s["merchant_clean"] not in shown]
    return {"subscriptions": subs, "annualized_total": round(sum(s["annualized_cost"] for s in subs), 2),
            "monthly_total": round(sum(s["monthly_equivalent"] for s in subs), 2),
            "price_hikes": [s for s in subs if s["price_hike"]], "hidden": hidden}


class Merchant(BaseModel):
    merchant_clean: str = Field(min_length=1)


@app.post("/api/subscriptions/hide")
def hide_subscription(body: Merchant, conn=DB):
    """Not a subscription: no longer counted as a bill. Undo with /api/subscriptions/restore."""
    with write_lock:
        if not conn.execute("SELECT 1 FROM transactions WHERE merchant_clean = ?", (body.merchant_clean,)).fetchone():
            raise HTTPException(404, "Merchant not found")
        analytics.set_hidden_subscription(conn, body.merchant_clean, True)
    return {"hidden": sorted(analytics.hidden_subscriptions(conn))}


@app.post("/api/subscriptions/restore")
def restore_subscription(body: Merchant, conn=DB):
    with write_lock:
        analytics.set_hidden_subscription(conn, body.merchant_clean, False)
    return {"hidden": sorted(analytics.hidden_subscriptions(conn))}


@app.get("/api/rules/unreviewed-groups")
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


@app.post("/api/rules/bulk-assign")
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
                text = cleaner.normalize(rows[0]["raw_description"])
                conn.execute("""INSERT INTO merchant_rules (pattern, merchant_clean, category, is_fixed_default, priority)
                    VALUES (?, ?, ?, ?, 200) ON CONFLICT(pattern) DO UPDATE SET merchant_clean=excluded.merchant_clean,
                    category=excluded.category, is_fixed_default=excluded.is_fixed_default, is_regex=0, priority=200""",
                             (name if name.lower() in text.lower() else text, name, body.category, int(body.is_fixed_default)))
            conn.execute(f"""UPDATE transactions SET category = ?, is_reviewed = 1
                             {", is_fixed_override = 1" if body.is_fixed_default else ""}
                             WHERE merchant_clean = ? AND is_reviewed = 0 AND is_internal_transfer = 0""", (body.category, name))
        cleaner.rebuild_transactions(conn)
        return {"updated": len(rows), "rule_saved": body.save_rule}


@app.get("/api/anomalies")
def anomalies(days: int = Query(60, ge=1, le=3650), conn=DB):
    """Each anomaly with a plain-language explanation and whether the owner marked it as fine."""
    ok = insights.acknowledged(conn)
    return [{**a, "acknowledged": a["id"] in ok, "explain": insights.explain(conn, a)} for a in analytics.detect_anomalies(conn, days)]


class Ack(BaseModel):
    id: str = Field(min_length=3, max_length=200)
    ok: bool = True


@app.post("/api/anomalies/ack")
def ack_anomaly(body: Ack, conn=DB):
    """'To je v redu': mark an anomaly as expected, or undo that (ok=false). Stored apart from transactions."""
    with write_lock:
        insights.set_acknowledged(conn, body.id, body.ok)
    return {"acknowledged": sorted(insights.acknowledged(conn))}


@app.get("/api/anomalies/bands")
def anomaly_bands(days: int = Query(60, ge=1, le=3650), conn=DB):
    return analytics.get_merchant_bands(conn, days)


class Simulation(BaseModel):
    category_weekly_reductions: dict[Category, float] = {}


@app.post("/api/simulator")
def simulator(body: Simulation, conn=DB):
    return analytics.simulate_what_if(conn, body.model_dump())


class Rule(BaseModel):
    pattern: str = Field(min_length=2, max_length=200)
    is_regex: bool = False
    merchant_clean: str = Field(min_length=1, max_length=100)
    category: Category
    is_fixed_default: bool = False
    priority: int = 100


@app.get("/api/rules")
def rules(conn=DB):
    return [dict(r) for r in conn.execute("SELECT * FROM merchant_rules ORDER BY priority DESC, merchant_clean")]


@app.post("/api/rules", status_code=201)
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


@app.delete("/api/rules/{rule_id}")
def delete_rule(rule_id: int, conn=DB):
    with write_lock:
        with conn:
            if not conn.execute("DELETE FROM merchant_rules WHERE id = ?", (rule_id,)).rowcount:
                raise HTTPException(404, "rule not found")
        cleaner.rebuild_transactions(conn)
    return {"ok": True}


class Settings(BaseModel):
    monthly_variable_target: float | None = Field(None, ge=0, allow_inf_nan=False)
    monthly_savings_target: float | None = Field(None, ge=0, allow_inf_nan=False)
    new_merchant_anomaly_threshold: float | None = Field(None, ge=0, allow_inf_nan=False)
    category_drift_min_eur: float | None = Field(None, ge=0, allow_inf_nan=False)
    language: Literal["sl", "en"] | None = None


@app.get("/api/settings")
def settings(conn=DB):
    return get_settings_dict(conn)


@app.put("/api/settings")
def put_settings(body: Settings, conn=DB):
    with write_lock, conn:
        conn.executemany("INSERT OR REPLACE INTO app_settings VALUES (?, ?)",
                         [(k, str(v)) for k, v in body.model_dump(exclude_none=True).items()])
    return get_settings_dict(conn)


@app.post("/api/sync")
def sync(conn=DB):
    if not write_lock.acquire(blocking=False):
        raise HTTPException(409, "another update is running")
    try:
        result = enable_banking.sync_all(conn)
        scheduler.mark_synced(conn)
        return result
    finally:
        write_lock.release()


@app.post("/api/import-csv")
def import_csv(file: UploadFile = File(...), source: Literal["nlb", "revolut"] = Form(...), conn=DB):
    data = file.file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "file is larger than 20 MB")
    with write_lock:
        return csv_importer.import_csv(data, source, conn)


@app.get("/api/health")
def health(conn=DB):
    backups = scheduler.list_backups()
    return {"status": "ok", "mode": "production" if (config.DIST / "index.html").exists() else "dev",
            "last_sync_at": scheduler.get_text(conn, "last_sync_at"), "next_scheduled_sync": scheduler.next_run(),
            "auto_sync": config.AUTO_SYNC_ENABLED, "backup_count": len(backups),
            "last_backup_at": backups[0]["created_at"] if backups else None, "notifications": bool(config.NTFY_URL),
            "banks": last_sync_result(conn)}


def last_sync_result(conn) -> dict:
    banks = json.loads(scheduler.get_text(conn, "last_sync_result", "{}") or "{}")
    for b in banks.values():   # the reason is worded on each read, so it follows the current language
        if b.get("status") == "error":
            b["reason"] = enable_banking.reason(b.get("error", ""))
    return banks


@app.post("/api/backup")
def backup(conn=DB):
    path = scheduler.create_backup(conn, f"finance_{datetime.now():%Y-%m-%d_%H%M%S}.db")
    return {"name": path.name, "pruned": scheduler.prune_backups(), "backups": scheduler.list_backups()}


@app.api_route("/api/{rest:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
def api_not_found(rest: str):
    raise HTTPException(404, "not found")


# --- built frontend (production mode): one process serves the API and the app ------------

class ImmutableAssets(StaticFiles):
    """Vite puts a content hash in every asset name, so the browser can keep them forever and never ask again."""
    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


if (config.DIST / "assets").is_dir():
    app.mount("/assets", ImmutableAssets(directory=config.DIST / "assets"), name="assets")


@app.get("/{full_path:path}", include_in_schema=False)
def spa(full_path: str):
    index = config.DIST / "index.html"
    if not index.exists():
        raise HTTPException(404, "frontend is not built: cd frontend && npm run build")
    file = (config.DIST / full_path).resolve()
    if full_path and file.is_file() and file.is_relative_to(config.DIST.resolve()):
        # fonts and icons keep their names between versions: cache a week, then revalidate
        return FileResponse(file, headers={"Cache-Control": "public, max-age=604800"})
    # every other path is a page of the app; no-cache so a home-screen app picks up new versions
    return FileResponse(index, headers={"Cache-Control": "no-cache"})
