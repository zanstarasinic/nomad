import json
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from api.deps import DB, write_lock
from core import config, scheduler
from ingestion import csv_importer, enable_banking

router = APIRouter()

MAX_UPLOAD = 20 * 1024 * 1024


@router.post("/api/sync")
def sync(conn=DB):
    if not write_lock.acquire(blocking=False):
        raise HTTPException(409, "another update is running")
    try:
        result = enable_banking.sync_all(conn)
        scheduler.mark_synced(conn)
        return result
    finally:
        write_lock.release()


@router.post("/api/import-csv")
def import_csv(file: UploadFile = File(...), source: Literal["nlb", "revolut"] = Form(...), conn=DB):
    data = file.file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "file is larger than 20 MB")
    with write_lock:
        return csv_importer.import_csv(data, source, conn)


@router.get("/api/health")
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


@router.post("/api/backup")
def backup(conn=DB):
    path = scheduler.create_backup(conn, f"finance_{datetime.now():%Y-%m-%d_%H%M%S}.db")
    return {"name": path.name, "pruned": scheduler.prune_backups(), "backups": scheduler.list_backups()}
