"""Daily background job: bank sync, hot SQLite backup, optional morning push summary.

Runs inside the API process (FastAPI lifespan). Every step is guarded: a bank outage or an
unreachable notification server is logged and never stops the server or the other steps.
"""
import json
import logging
import sqlite3
from datetime import date, datetime, timedelta
from pathlib import Path

import requests
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from core import analytics, budgets, config, database, i18n
from core.i18n import MONTHS_EN, cat, eur, t

log = logging.getLogger("nomad.scheduler")
_scheduler: BackgroundScheduler | None = None
JOB_ID = "daily"


# --- small text settings ---------------------------------------------------------------

def get_text(conn, key: str, default: str | None = None) -> str | None:
    row = conn.execute("SELECT value FROM app_settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else default


def set_text(conn, key: str, value: str) -> None:
    with conn:
        conn.execute("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                     (key, value))


def mark_synced(conn) -> None:
    set_text(conn, "last_sync_at", datetime.now().astimezone().isoformat(timespec="seconds"))


# --- backups ---------------------------------------------------------------------------

def create_backup(conn=None, name: str | None = None, backup_dir: Path | None = None) -> Path:
    """Consistent copy of the live database (SQLite backup API), written atomically."""
    backup_dir = backup_dir or config.BACKUP_DIR
    backup_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    target = backup_dir / (name or f"finance_{date.today().isoformat()}.db")
    tmp = target.with_suffix(".db.tmp")
    own = conn is None
    src = conn or database.connect()
    dst = sqlite3.connect(tmp)
    try:
        src.backup(dst)
    finally:
        dst.close()
        if own:
            src.close()
    tmp.chmod(0o600)
    tmp.replace(target)
    return target


def list_backups(backup_dir: Path | None = None) -> list[dict]:
    backup_dir = backup_dir or config.BACKUP_DIR
    files = sorted(backup_dir.glob("finance_*.db"), key=lambda p: p.stat().st_mtime, reverse=True) if backup_dir.exists() else []
    return [{"name": p.name, "size": p.stat().st_size,
             "created_at": datetime.fromtimestamp(p.stat().st_mtime).astimezone().isoformat(timespec="seconds")} for p in files]


def prune_backups(days: int | None = None, backup_dir: Path | None = None, now: datetime | None = None) -> list[str]:
    """Delete backups older than the retention period. The newest backup is always kept."""
    days = config.BACKUP_RETENTION_DAYS if days is None else days
    backup_dir = backup_dir or config.BACKUP_DIR
    cutoff = (now or datetime.now()).timestamp() - days * 86400
    files = sorted(backup_dir.glob("finance_*.db"), key=lambda p: p.stat().st_mtime, reverse=True) if backup_dir.exists() else []
    removed = []
    for p in files[1:]:
        if p.stat().st_mtime < cutoff:
            p.unlink()
            removed.append(p.name)
    return removed


# --- morning summary -------------------------------------------------------------------

def _plural(n: int, one: str, two: str, few: str, many: str) -> str:
    return one if n % 100 == 1 else two if n % 100 == 2 else few if n % 100 in (3, 4) else many


def build_summary(conn, sync_result: dict | None = None, today: date | None = None, remember: bool = True) -> tuple[str, str]:
    """Title and body in the app's language. Only things that are new since the last summary are listed."""
    today = today or date.today()
    safe = eur(analytics.get_safe_to_spend(conn, today)['daily_safe_to_spend'])
    lines = [t(f"Varno za porabo danes: {safe}", f"Safe to spend today: {safe}")]

    seen = set(json.loads(get_text(conn, "notified_anomalies", "[]")))
    ack = set(json.loads(get_text(conn, "acknowledged_anomalies", "[]")))
    current = analytics.detect_anomalies(conn, today=today)
    new = [a for a in current if a["id"] not in seen and a["id"] not in ack]
    n = len(new)
    head = t(f"{n} {_plural(n, 'novo odstopanje', 'novi odstopanji', 'nova odstopanja', 'novih odstopanj')}",
             f"{n} new {'anomaly' if n == 1 else 'anomalies'}")
    lines.append(head + (": " + ", ".join(f"{a['merchant_clean']} {eur(abs(a['amount']))}" for a in new[:3]) + (" …" if n > 3 else "") if n else ""))

    hikes_seen = set(json.loads(get_text(conn, "notified_hikes", "[]")))
    hikes = [s for s in analytics.detect_subscriptions(conn, today) if s["price_hike"]]
    for s in hikes:
        if f"{s['merchant_clean']}|{s['latest_amount']}" not in hikes_seen:
            what = f"{s['merchant_clean']} {eur(s['latest_amount'])} (+{eur(s['hike_delta_eur'])})"
            lines.append(t(f"Dražja naročnina: {what}", f"Price rise: {what}"))

    over_seen = set(json.loads(get_text(conn, "notified_budgets", "[]")))
    month = today.strftime("%Y-%m")
    over = [b for b in budgets.get_budgets(conn, month, today, hints=False)["budgets"] if b["status"] == "over"]
    for b in over:
        if f"{month}|{b['category']}" not in over_seen:
            what = f"{cat(b['category'])} {eur(b['spent'])} / {eur(b['limit'])}"
            lines.append(t(f"Proračun presežen: {what}", f"Over budget: {what}"))

    for r in conn.execute("SELECT name, source, consent_valid_until FROM accounts WHERE consent_valid_until IS NOT NULL"):
        left = (date.fromisoformat(r["consent_valid_until"][:10]) - today).days
        if left < 14:
            bank = "NLB" if r["source"] == "nlb" else "Revolut"
            lines.append(t(f"Dostop do banke {bank} {'je potekel' if left < 0 else f'poteče čez {left} dni'}. Obnovi ga v NOMAD.",
                           f"{bank} access {'has expired' if left < 0 else f'expires in {left} days'}. Renew it in NOMAD."))

    for account, r in (sync_result or {}).items():
        if isinstance(r, dict) and r.get("status") == "error":
            bank = 'NLB' if account.startswith('nlb') else 'Revolut'
            why = f" {r['reason']}" if r.get("reason") else ""
            lines.append(t(f"Sinhronizacija {bank} ni uspela.", f"{bank} sync failed.") + why)

    if remember:
        set_text(conn, "notified_anomalies", json.dumps(sorted(seen | {a["id"] for a in current})))
        set_text(conn, "notified_budgets", json.dumps(sorted(over_seen | {f"{month}|{b['category']}" for b in over}), ensure_ascii=False))
        set_text(conn, "notified_hikes", json.dumps(sorted(hikes_seen | {f"{s['merchant_clean']}|{s['latest_amount']}" for s in hikes})))
    return t(f"NOMAD {today.day}. {today.month}.", f"NOMAD {today.day} {MONTHS_EN[today.month - 1]}"), "\n".join(lines)


def notify(title: str, body: str, url: str | None = None) -> bool:
    url = config.NTFY_URL if url is None else url
    if not url:
        return False
    r = requests.post(url, data=body.encode("utf-8"), headers={"Title": title, "Tags": "moneybag"}, timeout=10)
    r.raise_for_status()
    return True


# --- the job ---------------------------------------------------------------------------

def daily_job() -> dict:
    """Sync, back up, prune, notify. Each step runs even if an earlier one failed."""
    from ingestion import enable_banking   # imported here: the ingestion module imports core

    report: dict = {}
    conn = database.connect()
    i18n.set_lang(get_text(conn, "language", "sl"))   # the summary and any generated text follow the app's language
    try:
        with database.write_lock:
            try:
                report["sync"] = enable_banking.sync_all(conn)
                mark_synced(conn)
            except Exception as e:   # noqa: BLE001 - a bank hiccup must not stop backups
                log.exception("sync failed")
                report["sync"] = {"error": str(e)}
            try:
                report["backup"] = create_backup(conn).name
                report["pruned"] = prune_backups()
            except Exception as e:   # noqa: BLE001
                log.exception("backup failed")
                report["backup_error"] = str(e)
        if config.NTFY_URL:
            try:
                report["notified"] = notify(*build_summary(conn, report.get("sync")))
            except Exception as e:   # noqa: BLE001
                log.exception("notification failed")
                report["notify_error"] = str(e)
    finally:
        conn.close()
    log.info("daily job: %s", {k: v for k, v in report.items() if k != "sync"})
    return report


def start() -> BackgroundScheduler | None:
    global _scheduler
    if not config.AUTO_SYNC_ENABLED or _scheduler:
        return _scheduler
    _scheduler = BackgroundScheduler(timezone=config.TZ)
    _scheduler.add_job(daily_job, CronTrigger(hour=config.AUTO_SYNC_HOUR, minute=config.AUTO_SYNC_MINUTE, timezone=config.TZ),
                       id=JOB_ID, max_instances=1, coalesce=True, misfire_grace_time=3600)
    _scheduler.start()
    return _scheduler


def stop() -> None:
    global _scheduler
    if _scheduler:
        _scheduler.shutdown(wait=False)
        _scheduler = None


def next_run() -> str | None:
    job = _scheduler.get_job(JOB_ID) if _scheduler else None
    return job.next_run_time.isoformat(timespec="seconds") if job and job.next_run_time else None
