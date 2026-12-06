"""SQLite connection, schema and seed data."""
import sqlite3
import threading

from core import config

ROOT = config.ROOT
# One writer at a time: API requests and the daily scheduler job share this lock.
write_lock = threading.Lock()

CATEGORIES = [
    "Trgovina / Vsakdan", "Hrana zunaj", "Dostava", "Šport / Dodatki", "Najem športa", "Prevoz",
    "Naročnine", "Oblačila", "Elektronika", "Osebni nakupi / Oprema", "Druženje / Zabava", "Stave", "Gotovina", "Bančni stroški", "P2P / Flik",
    "Prihodki", "Ostalo",
]
P2P = "P2P / Flik"
OTHER = "Ostalo"

DEFAULT_SETTINGS = {
    "monthly_variable_target": "450.0",
    "monthly_savings_target": "200.0",
    "new_merchant_anomaly_threshold": "50.0",
    "category_drift_min_eur": "25.0",
}

SEED_RULES = [
    ("SPAR", "Spar", "Trgovina / Vsakdan"),
    ("MERCATOR", "Mercator", "Trgovina / Vsakdan"),
    ("HOFER", "Hofer", "Trgovina / Vsakdan"),
    ("LIDL", "Lidl", "Trgovina / Vsakdan"),
    ("DM DROGERIE", "dm", "Trgovina / Vsakdan"),
    ("WOLT", "Wolt", "Dostava"),
    ("GLOVO", "Glovo", "Dostava"),
    ("PETROL", "Petrol", "Prevoz"),
    ("OMV", "OMV", "Prevoz"),
    ("MOL ", "MOL", "Prevoz"),
    ("LPP", "LPP", "Prevoz"),
    ("PROTEINI.SI", "Proteini.si", "Šport / Dodatki"),
    ("GYMBEAM", "GymBeam", "Šport / Dodatki"),
    ("POLLEO", "Polleo Sport", "Šport / Dodatki"),
    ("SPOTIFY", "Spotify", "Naročnine"),
    ("NETFLIX", "Netflix", "Naročnine"),
    ("APPLE.COM/BILL", "Apple", "Naročnine"),
    ("OPENAI", "OpenAI", "Naročnine"),
]

SCHEMA = """
CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
-- Default seed keys:
-- 'monthly_variable_target': '450.0'
-- 'monthly_savings_target': '200.0'
-- 'new_merchant_anomaly_threshold': '50.0'

CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,                    -- 'nlb_eur' | 'revolut_eur'
    name TEXT NOT NULL,                     -- 'NLB Osebni račun' | 'Revolut EUR'
    source TEXT NOT NULL,                   -- 'nlb' | 'revolut'
    account_uid TEXT,
    session_id TEXT,
    consent_valid_until TEXT,               -- ISO8601 UTC timestamp
    current_balance REAL DEFAULT 0.0,
    currency TEXT DEFAULT 'EUR',
    balance_updated_at TEXT
);

CREATE TABLE IF NOT EXISTS raw_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL CHECK(source IN ('nlb', 'revolut')),
    external_id TEXT NOT NULL UNIQUE,       -- Enable Banking entry_reference OR SHA-256 hash for CSV
    booking_status TEXT NOT NULL DEFAULT 'BOOKED',
    raw_payload TEXT NOT NULL,              -- Full JSON string of API object or CSV row dict
    imported_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    raw_id INTEGER NOT NULL UNIQUE REFERENCES raw_transactions(id) ON DELETE CASCADE,
    tx_code TEXT NOT NULL,                  -- Display code e.g. 'TXN-9F3A72C8' (first 8 hex chars of external_id hash)
    timestamp TEXT NOT NULL,                -- ISO8601 ('YYYY-MM-DDTHH:MM:SS' or 'YYYY-MM-DDT00:00:00')
    has_exact_time INTEGER NOT NULL DEFAULT 0, -- 1 for Revolut exact timestamps, 0 for NLB date-only bookings
    source TEXT NOT NULL CHECK(source IN ('nlb', 'revolut')),
    amount REAL NOT NULL,                   -- Signed EUR amount: negative = outflow, positive = inflow
    effective_amount REAL NOT NULL,         -- Signed EUR amount after linked Flik/P2P reimbursements
    currency TEXT NOT NULL DEFAULT 'EUR',
    raw_description TEXT NOT NULL,
    merchant_clean TEXT NOT NULL,
    category TEXT NOT NULL,
    is_internal_transfer INTEGER NOT NULL DEFAULT 0,
    paired_transaction_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
    is_fixed_override INTEGER,              -- NULL = auto-detect, 1 = force Fixed, 0 = force Variable
    is_reviewed INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_tx_timestamp ON transactions(timestamp);
CREATE INDEX IF NOT EXISTS idx_tx_merchant ON transactions(merchant_clean);
CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category);

CREATE TABLE IF NOT EXISTS merchant_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pattern TEXT NOT NULL UNIQUE,           -- Case-insensitive substring/regex matched against normalized description
    is_regex INTEGER NOT NULL DEFAULT 0,
    merchant_clean TEXT NOT NULL,
    category TEXT NOT NULL,
    is_fixed_default INTEGER NOT NULL DEFAULT 0,
    priority INTEGER NOT NULL DEFAULT 100   -- Higher priority evaluated first
);

CREATE TABLE IF NOT EXISTS transaction_splits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    amount REAL NOT NULL,                   -- Must share sign with parent transaction; sum(splits) == parent.effective_amount
    category TEXT NOT NULL,
    note TEXT
);

CREATE TABLE IF NOT EXISTS transaction_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    expense_transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    reimbursement_transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    linked_amount REAL NOT NULL,            -- Positive EUR amount reducing expense outflow
    UNIQUE(expense_transaction_id, reimbursement_transaction_id)
);
"""


def connect(path=None) -> sqlite3.Connection:
    """Open the database, creating tables and seeds on first use."""
    if path is None:
        config.DB_PATH.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        if config.DATA_DIR.resolve() == (config.ROOT / "data").resolve():   # only the standard layout inherits the old ./finance.db and ./private.pem
            config.migrate_legacy()
        path = config.DB_PATH
    conn = sqlite3.connect(str(path), check_same_thread=False, timeout=5)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    # WAL: readers never wait for the background sync or a backup; writers wait up to 5 s instead of failing.
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA synchronous = NORMAL")
    conn.execute("PRAGMA busy_timeout = 5000")
    init_db(conn)
    return conn


def init_db(conn: sqlite3.Connection) -> None:
    first_run = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE name = 'merchant_rules'").fetchone() is None
    conn.executescript(SCHEMA)
    with conn:
        conn.executemany("INSERT OR IGNORE INTO app_settings VALUES (?, ?)",
                         DEFAULT_SETTINGS.items())
        if first_run:  # a seed rule the user deletes must stay deleted
            conn.executemany(
                "INSERT INTO merchant_rules (pattern, merchant_clean, category) VALUES (?, ?, ?)",
                SEED_RULES)


def get_setting(conn, key: str) -> float:
    row = conn.execute("SELECT value FROM app_settings WHERE key = ?", (key,)).fetchone()
    return float(row["value"] if row else DEFAULT_SETTINGS[key])


def upsert_account(conn, account_id: str, **fields) -> None:
    """Create the account if needed, then set the given columns. Keys come from code only."""
    source = account_id.split("_")[0]
    name = {"nlb": "NLB Osebni račun", "revolut": "Revolut EUR"}[source]
    with conn:
        conn.execute("INSERT OR IGNORE INTO accounts (id, name, source) VALUES (?, ?, ?)",
                     (account_id, name, source))
        for column, value in fields.items():
            conn.execute(f"UPDATE accounts SET {column} = ? WHERE id = ?", (value, account_id))
