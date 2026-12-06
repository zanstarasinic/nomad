import os
import sqlite3
import time
from datetime import date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from api import main
from core import config, database, scheduler
from tests.test_analytics import add


# --- config and data folder ------------------------------------------------------------

def make_db(path, rows=3):
    c = sqlite3.connect(path)
    c.execute("CREATE TABLE t (x)")
    c.executemany("INSERT INTO t VALUES (?)", [(i,) for i in range(rows)])
    c.commit()
    c.close()


def test_legacy_files_are_copied_into_data_once(tmp_path):
    legacy_db, legacy_key = tmp_path / "finance.db", tmp_path / "private.pem"
    make_db(legacy_db)
    legacy_key.write_text("KEY")
    data = tmp_path / "data"
    done = config.migrate_legacy(data / "finance.db", data, legacy_db, legacy_key)
    assert len(done) == 2
    assert sqlite3.connect(data / "finance.db").execute("SELECT COUNT(*) FROM t").fetchone()[0] == 3
    assert (data / "private.pem").read_text() == "KEY" and oct((data / "private.pem").stat().st_mode)[-3:] == "600"
    assert legacy_db.exists() and legacy_key.exists()            # originals are kept
    make_db(legacy_db.with_name("other.db"), rows=9)
    assert config.migrate_legacy(data / "finance.db", data, legacy_db, legacy_key) == []   # never overwrites


def test_nothing_to_migrate(tmp_path):
    assert config.migrate_legacy(tmp_path / "d" / "finance.db", tmp_path / "d", tmp_path / "no.db", tmp_path / "no.pem") == []
    assert (tmp_path / "d").is_dir()


def test_default_connect_uses_data_dir_with_wal():
    conn = database.connect()
    assert config.DB_PATH.exists()
    assert conn.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
    assert conn.execute("PRAGMA busy_timeout").fetchone()[0] == 5000
    assert conn.execute("PRAGMA synchronous").fetchone()[0] == 1   # NORMAL
    conn.close()


def test_private_key_falls_back_to_data_dir(monkeypatch):
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv("EB_PRIVATE_KEY_PATH", "./definitely-missing.pem")
    assert config.private_key_path().name == "definitely-missing.pem"      # nothing better exists
    (config.DATA_DIR / "private.pem").write_text("k")
    assert config.private_key_path() == config.DATA_DIR / "private.pem"


def test_hosts_and_origins_follow_bind_host(monkeypatch):
    monkeypatch.setattr(config, "BIND_HOST", "100.64.1.2")
    monkeypatch.setattr(config, "ALLOWED_HOSTS", ["nomad.tail1234.ts.net"])
    assert {"localhost", "127.0.0.1", "100.64.1.2", "nomad.tail1234.ts.net"} <= set(config.hosts())
    assert "http://100.64.1.2:8000" in config.origins() and "http://localhost:5173" in config.origins()
    monkeypatch.setattr(config, "BIND_HOST", "0.0.0.0")
    assert "0.0.0.0" not in config.hosts()


# --- backups ---------------------------------------------------------------------------

def test_backup_is_a_consistent_copy_and_old_ones_are_pruned():
    conn = database.connect()
    add(conn, "2026-12-01", -12.5)
    conn.commit()
    path = scheduler.create_backup(conn)
    assert path.name == f"finance_{date.today().isoformat()}.db"
    assert sqlite3.connect(path).execute("SELECT COUNT(*) FROM transactions").fetchone()[0] == 1
    old = config.BACKUP_DIR / "finance_2026-01-01.db"
    older = config.BACKUP_DIR / "finance_2025-12-01.db"
    for p, age in ((old, 20), (older, 40)):
        p.write_bytes(b"x")
        t = time.time() - age * 86400
        os.utime(p, (t, t))
    assert sorted(scheduler.prune_backups(14)) == [older.name, old.name]
    assert [b["name"] for b in scheduler.list_backups()] == [path.name]


def test_prune_always_keeps_newest():
    config.BACKUP_DIR.mkdir(parents=True)
    p = config.BACKUP_DIR / "finance_2020-01-01.db"
    p.write_bytes(b"x")
    os.utime(p, (0, 0))
    assert scheduler.prune_backups(14) == [] and p.exists()


# --- summary and the daily job ---------------------------------------------------------

def test_summary_lists_new_things_once():
    conn = database.connect()
    for i in range(6):
        add(conn, f"2026-11-{2 + i:02d}", -10, merchant="Spar", category="Trgovina / Vsakdan")
    add(conn, "2026-12-02", -90, merchant="Spar", category="Trgovina / Vsakdan")
    conn.execute("INSERT INTO accounts (id, name, source, consent_valid_until) VALUES ('nlb_eur', 'NLB', 'nlb', '2026-12-10')")
    conn.commit()
    title, body = scheduler.build_summary(conn, {"revolut_eur": {"status": "error", "error": "x"}}, today=date(2026, 12, 3))
    assert title == "NOMAD 3. 12."
    assert body.startswith("Varno za porabo danes: ")
    assert "novi odstopanji: Spar €90,00" in body
    assert "Dostop do banke NLB poteče čez 7 dni" in body
    assert "Sinhronizacija Revolut ni uspela." in body
    _, again = scheduler.build_summary(conn, today=date(2026, 12, 3))
    assert "0 novih odstopanj" in again and "Spar" not in again


@pytest.mark.parametrize("n, word", [(1, "novo odstopanje"), (2, "novi odstopanji"), (3, "nova odstopanja"), (5, "novih odstopanj"), (11, "novih odstopanj")])
def test_slovenian_plural(n, word):
    assert scheduler._plural(n, "novo odstopanje", "novi odstopanji", "nova odstopanja", "novih odstopanj") == word


def test_daily_job_survives_a_bank_failure_and_notifies(monkeypatch):
    from ingestion import enable_banking

    def broken(conn):
        raise RuntimeError("bank down")
    sent = []
    monkeypatch.setattr(enable_banking, "sync_all", broken)
    monkeypatch.setattr(config, "NTFY_URL", "https://ntfy.example/topic")
    monkeypatch.setattr(scheduler.requests, "post", lambda url, data, headers, timeout: sent.append((url, data.decode(), headers)) or type("R", (), {"raise_for_status": lambda self: None})())
    report = scheduler.daily_job()
    assert report["sync"] == {"error": "bank down"}
    assert report["backup"].startswith("finance_") and report["notified"] is True
    url, body, headers = sent[0]
    assert url == "https://ntfy.example/topic" and "Varno za porabo danes" in body and headers["Title"].startswith("NOMAD")


def test_no_notification_without_url(monkeypatch):
    from ingestion import enable_banking
    monkeypatch.setattr(enable_banking, "sync_all", lambda conn: {})
    monkeypatch.setattr(scheduler.requests, "post", lambda *a, **k: pytest.fail("must not send"))
    report = scheduler.daily_job()
    assert "notified" not in report and report["backup"]


def test_scheduler_only_starts_when_enabled(monkeypatch):
    assert scheduler.start() is None and scheduler.next_run() is None
    monkeypatch.setattr(config, "AUTO_SYNC_ENABLED", True)
    try:
        assert scheduler.start() is not None
        nxt = datetime.fromisoformat(scheduler.next_run())
        assert (nxt.hour, nxt.minute) == (config.AUTO_SYNC_HOUR, config.AUTO_SYNC_MINUTE)
        assert nxt - datetime.now(nxt.tzinfo) <= timedelta(days=1)
    finally:
        scheduler.stop()


# --- API: health, backup, SPA ----------------------------------------------------------

@pytest.fixture
def client():
    with TestClient(main.app) as c:
        yield c


def test_health_and_manual_backup(client):
    h = client.get("/api/health").json()
    assert h["status"] == "ok" and h["backup_count"] == 0 and h["last_sync_at"] is None and h["next_scheduled_sync"] is None
    r = client.post("/api/backup").json()
    assert r["name"].startswith("finance_") and len(r["backups"]) == 1
    assert client.get("/api/health").json()["backup_count"] == 1


def test_unknown_api_path_is_json_404(client):
    for method in ("get", "post", "delete"):
        r = getattr(client, method)("/api/does-not-exist")
        assert r.status_code == 404 and r.json() == {"detail": "not found"}


def test_spa_serves_built_frontend(client, tmp_path, monkeypatch):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><title>NOMAD</title>")
    (dist / "manifest.json").write_text('{"name": "NOMAD"}')
    (tmp_path / "secret.txt").write_text("nope")
    monkeypatch.setattr(config, "DIST", dist)
    assert "NOMAD" in client.get("/").text
    assert client.get("/Transactions").headers["cache-control"] == "no-cache"
    assert client.get("/manifest.json").json() == {"name": "NOMAD"}
    assert main.spa("../secret.txt").path == dist / "index.html"      # no way out of dist
    assert client.get("/api/overview").status_code == 200        # the API still wins


def test_spa_without_build_is_json_404(client, tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DIST", tmp_path / "none")
    r = client.get("/Overview")
    assert r.status_code == 404 and "npm run build" in r.json()["detail"]


def test_responses_are_gzipped(client):
    r = client.get("/openapi.json", headers={"Accept-Encoding": "gzip"})
    assert r.headers["content-encoding"] == "gzip"


def test_hashed_assets_are_cached_forever(tmp_path):
    (tmp_path / "index-abc123.js").write_text("console.log(1)")
    app = main.FastAPI()
    app.mount("/assets", main.ImmutableAssets(directory=tmp_path))
    with TestClient(app) as c:
        assert c.get("/assets/index-abc123.js").headers["cache-control"] == "public, max-age=31536000, immutable"
        assert c.get("/assets/missing.js").status_code == 404


def test_other_data_dirs_never_inherit_the_legacy_key():
    """A demo or test DATA_DIR must not pick up the real ./private.pem."""
    config.LEGACY_KEY.write_text("REAL KEY")
    database.connect().close()
    assert config.DB_PATH.exists() and not (config.DATA_DIR / "private.pem").exists()


def test_summary_in_english():
    from core import i18n
    conn = database.connect()
    for i in range(6):
        add(conn, f"2026-11-{2 + i:02d}", -10, merchant="Spar", category="Trgovina / Vsakdan")
    add(conn, "2026-12-02", -90, merchant="Spar", category="Trgovina / Vsakdan")
    conn.commit()
    i18n.set_lang("en")
    try:
        title, body = scheduler.build_summary(conn, {"nlb_eur": {"status": "error"}}, today=date(2026, 12, 3), remember=False)
    finally:
        i18n.set_lang("sl")
    assert title == "NOMAD 3 Dec" and body.startswith("Safe to spend today: ")
    assert "new anomal" in body and "Spar €90.00" in body and "NLB sync failed." in body
