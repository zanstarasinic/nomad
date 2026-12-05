"""Runtime settings from the environment (.env), with safe defaults for localhost use.

The same code runs on a Mac (defaults: 127.0.0.1:8000, data in ./data) and on a server
(BIND_HOST set to a Tailscale IP, usually inside Docker). Relative paths are resolved
against the project root, not the current directory.
"""
import os
import shutil
import sqlite3
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")


def _path(value: str) -> Path:
    p = Path(value).expanduser()
    return p if p.is_absolute() else ROOT / p


def _flag(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in ("1", "true", "yes", "on")


def _list(name: str) -> list[str]:
    return [x.strip() for x in os.getenv(name, "").split(",") if x.strip()]


DATA_DIR = _path(os.getenv("DATA_DIR", "./data"))
DB_PATH = _path(os.getenv("DB_PATH", str(DATA_DIR / "finance.db")))
BACKUP_DIR = DATA_DIR / "backups"
BIND_HOST = os.getenv("BIND_HOST", "127.0.0.1")
LISTEN_HOST = os.getenv("LISTEN_HOST", BIND_HOST)      # Docker listens on 0.0.0.0; the host port is bound to BIND_HOST
PORT = int(os.getenv("PORT", "8000"))
ALLOWED_HOSTS = _list("ALLOWED_HOSTS")                 # extra names the app may be opened as, e.g. a Tailscale MagicDNS name
AUTO_SYNC_ENABLED = _flag("AUTO_SYNC_ENABLED", True)
AUTO_SYNC_HOUR = int(os.getenv("AUTO_SYNC_HOUR", "7"))
AUTO_SYNC_MINUTE = int(os.getenv("AUTO_SYNC_MINUTE", "0"))
TZ = os.getenv("TZ", "Europe/Ljubljana")
BACKUP_RETENTION_DAYS = int(os.getenv("BACKUP_RETENTION_DAYS", "14"))
NTFY_URL = os.getenv("NTFY_URL", "").strip()
DIST = ROOT / "frontend" / "dist"

LEGACY_DB = ROOT / "finance.db"
LEGACY_KEY = ROOT / "private.pem"


def private_key_path() -> Path:
    """EB_PRIVATE_KEY_PATH if it exists, else the key in DATA_DIR (an old .env may still point at ./private.pem)."""
    configured = _path(os.getenv("EB_PRIVATE_KEY_PATH", str(DATA_DIR / "private.pem")))
    fallback = DATA_DIR / "private.pem"
    return configured if configured.exists() or not fallback.exists() else fallback


def hosts() -> list[str]:
    """Host names the app answers to."""
    names = ["localhost", "127.0.0.1", *ALLOWED_HOSTS]
    if BIND_HOST not in ("0.0.0.0", "::", ""):
        names.append(BIND_HOST)
    return list(dict.fromkeys(names))


def origins() -> set[str]:
    """Pages allowed to change data: the Vite dev server and the app itself on every host it answers to."""
    out = {"http://localhost:5173", "http://127.0.0.1:5173"}
    for h in hosts():
        out |= {f"http://{h}:{PORT}", f"https://{h}:{PORT}", f"http://{h}", f"https://{h}"}
    return out


def migrate_legacy(db_path: Path | None = None, data_dir: Path | None = None,
                   legacy_db: Path | None = None, legacy_key: Path | None = None) -> list[str]:
    """First run after the move to ./data: copy ./finance.db and ./private.pem there.

    Copies, never moves: the originals stay where they were until the owner deletes them.
    The database is copied with SQLite's backup API, so a running writer cannot leave a torn copy.
    """
    db_path, data_dir = db_path or DB_PATH, data_dir or DATA_DIR
    legacy_db, legacy_key = legacy_db or LEGACY_DB, legacy_key or LEGACY_KEY
    done = []
    data_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    if not db_path.exists() and legacy_db.exists() and legacy_db.resolve() != db_path.resolve():
        db_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = db_path.with_suffix(".db.tmp")
        src, dst = sqlite3.connect(legacy_db), sqlite3.connect(tmp)
        try:
            src.backup(dst)
        finally:
            src.close()
            dst.close()
        tmp.chmod(0o600)
        tmp.replace(db_path)
        done.append(f"{legacy_db.name} -> {db_path}")
    key = data_dir / "private.pem"
    if not key.exists() and legacy_key.exists():
        shutil.copy2(legacy_key, key)
        key.chmod(0o600)
        done.append(f"{legacy_key.name} -> {key}")
    return done
