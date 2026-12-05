> **Historical document.** This is the original build brief (2026-12-03). The app has since changed in many places by the owner's decisions; `CLAUDE.md` describes the current state and wins wherever they differ.

# CLAUDE.md — NOMAD (Personal Finance Analytics & Pattern Detection Engine)

## 1. Project Overview & Engineering Philosophy
**NOMAD** is a local-first, single-user personal finance analytics and data mining application tailored for **NLB** (Nova Ljubljanska banka, Slovenia) and **Revolut** accounts.
- **Core Goal:** Replace passive expense tracking and opaque LLM wrappers with an automated data pipeline (`NLB + Revolut -> SQLite -> Deterministic Cleaning -> Mathematical Pattern & Anomaly Engine -> NOMAD Dashboard`).
- **Determinism & Explainability:** Every metric, recurring cycle, anomaly flag, and cashflow projection must be computed deterministically using transparent statistical formulas (median, IQR, interval clustering, linear pacing). Zero external AI/LLM API calls at runtime.
- **Privacy & Local Execution:** Runs 100% locally on SQLite (`finance.db`). Sensitive credentials (`private.pem`, `.env`) and `finance.db` must never be committed to Git.

---

## 2. Tech Stack & Dependencies
- **Backend & Analytics (Python 3.11+):**
  - `fastapi`, `uvicorn[standard]`, `pydantic>=2.0`
  - `pandas` or `polars` (time-series and aggregation helpers)
  - `PyJWT`, `cryptography`, `requests`, `python-dotenv` (Enable Banking PSD2 integration)
  - `pytest`, `httpx` (comprehensive unit and API testing)
- **Frontend (`frontend/`):**
  - `react` (18+), `vite`, `typescript`, `tailwindcss`
  - `lucide-react` (thin `1.5px` stroke iconography)
  - `recharts` (or custom responsive SVG charts styled strictly to NOMAD tokens)

---

## 3. Repository Structure & Module Responsibilities

```text
nomad/
├── CLAUDE.md                   # This specification
├── .gitignore                  # Must ignore .env, private.pem, finance.db, __pycache__, node_modules
├── .env                        # User credentials (already created by user)
├── private.pem                 # User RSA private key for Enable Banking (already created by user)
├── finance.db                  # Local SQLite database (auto-initialized on startup)
├── requirements.txt            # Python dependencies
├── ingestion/
│   ├── __init__.py
│   ├── enable_banking.py       # JWT RS256 auth, local callback server, /balances & /transactions sync
│   └── csv_importer.py         # Idempotent historical CSV importers for NLB Klik & Revolut
├── core/
│   ├── __init__.py
│   ├── database.py             # SQLite connection, DDL schema creation, default seed rules & settings
│   ├── cleaner.py              # Regex noise stripping, merchant_rules matching, NLB<->Revolut transfer pairing
│   ├── adjustments.py          # Receipt splits (transaction_splits) & Flik/P2P linking (transaction_links)
│   └── analytics.py            # The 5 deterministic analytical modules + edge-case handling
├── tests/
│   ├── __init__.py
│   └── test_analytics.py       # Full pytest suite verifying ingestion, pairing, splits, Flik & all 5 modules
├── api/
│   ├── __init__.py
│   └── main.py                 # FastAPI REST endpoints + CORS + error handling
└── frontend/
    ├── package.json
    ├── tailwind.config.js      # NOMAD Deep Space color tokens & tabular-nums font config
    └── src/
        ├── components/         # NomadLogo, Sidebar, KpiCard, BurnRateChart, TransactionDrawer, etc.
        ├── pages/              # Overview, Transactions, Patterns, Subscriptions, Anomalies, Simulator, SyncRules
        └── lib/api.ts          # Typed API client
```

---

## 4. Environment Configuration (`.env`)
The user has already registered an Enable Banking application (`Restricted` mode) and saved `private.pem`. Support these exact environment variables:

```env
EB_APP_ID=...
EB_PRIVATE_KEY_PATH=./private.pem
EB_REDIRECT_URL=http://localhost:8080/callback
NLB_SESSION_ID=...
NLB_ACCOUNT_UID=...
REVOLUT_SESSION_ID=...
REVOLUT_ACCOUNT_UID=...
```

---

## 5. Complete SQLite Schema (`core/database.py`)

Enable `PRAGMA foreign_keys = ON;` on every connection. Implement a strict two-layer pipeline (`raw_transactions` -> `transactions`) so `transactions` can be rebuilt deterministically whenever rules change without re-fetching bank APIs.

```sql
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
```

### Default Categories & Seed Rules
> User change, 2026-12-03: `Hrana zunaj / Dostava` is replaced by `Hrana zunaj` and `Dostava`; added `Oblačila`, `Elektronika`, `Najem športa`, `Stave`, `Gotovina`, and (2026-12-05) `Bančni stroški` for bank fees. `core/database.py` holds the current list.
- **Categories (Slovenian, exact strings):**
  1. `Trgovina / Vsakdan`
  2. `Hrana zunaj / Dostava`
  3. `Šport / Dodatki`
  4. `Prevoz`
  5. `Naročnine`
  6. `Osebni nakupi / Oprema`
  7. `Druženje / Zabava`
  8. `P2P / Flik`
  9. `Prihodki`
  10. `Ostalo`
  *(Explicitly exclude Housing/Rent/Utilities from default categories.)*
- **Initial Seed `merchant_rules`:** Pre-populate common Slovenian & digital merchants (`SPAR` -> `Spar` / `Trgovina / Vsakdan`, `MERCATOR` -> `Mercator` / `Trgovina / Vsakdan`, `HOFER` -> `Hofer` / `Trgovina / Vsakdan`, `LIDL` -> `Lidl` / `Trgovina / Vsakdan`, `DM DROGERIE` -> `dm` / `Trgovina / Vsakdan`, `WOLT` -> `Wolt` / `Hrana zunaj / Dostava`, `GLOVO` -> `Glovo` / `Hrana zunaj / Dostava`, `PETROL` -> `Petrol` / `Prevoz`, `OMV` -> `OMV` / `Prevoz`, `MOL ` -> `MOL` / `Prevoz`, `LPP` -> `LPP` / `Prevoz`, `PROTEINI.SI` -> `Proteini.si` / `Šport / Dodatki`, `GYMBEAM` -> `GymBeam` / `Šport / Dodatki`, `POLLEO` -> `Polleo Sport` / `Šport / Dodatki`, `SPOTIFY` -> `Spotify` / `Naročnine`, `NETFLIX` -> `Netflix` / `Naročnine`, `APPLE.COM/BILL` -> `Apple` / `Naročnine`, `OPENAI` -> `OpenAI` / `Naročnine`).

---

## 6. Ingestion Specifications (`ingestion/`)

### A. Enable Banking PSD2 Client (`ingestion/enable_banking.py`)
1. **JWT Generation (`RS256`):**
   - Header: `{"alg": "RS256", "typ": "JWT", "kid": EB_APP_ID}`
   - Payload: `{"iss": "enablebanking.com", "aud": "api.enablebanking.com", "iat": now, "exp": now + 3600}`
   - Signed with `private.pem`.
2. **Interactive Auth Helper (`connect` CLI mode):**
   - Query `GET /aspsps?country=SI` (for NLB) and `GET /aspsps?country=LT` (for Revolut).
   - Call `POST /auth` with `redirect_url=http://localhost:8080/callback`, `psu_type="personal"`, and `valid_until` set to `maximum_consent_validity - 300s`.
   - Start temporary `http.server` on `127.0.0.1:8080`, capture `?code=...&state=...`, exchange via `POST /sessions`, and save `session_id`, `account_uid`, and `consent_valid_until` into both `.env` (printed) and `accounts` table.
3. **Sync Routine (`sync_all()`):**
   - For each configured account (`nlb_eur`, `revolut_eur`):
     - Fetch `GET /accounts/{account_uid}/balances` -> pick `CLAV` (Closing Available) or `ITAV` / first EUR balance -> update `accounts.current_balance` and `balance_updated_at`.
     - Fetch `GET /accounts/{account_uid}/transactions` with `date_from` (last imported booking date minus 5 days overlap buffer, or 90 days ago on first run) and handle `continuation_key` pagination until exhausted.
     - **Strict Filter:** Only process transactions where `status == "BOOKED"`. Ignore `PENDING`.
     - **Amount Sign Convention:** Enable Banking returns positive `transaction_amount.amount` paired with `credit_debit_indicator` (`"DBIT"` -> negative float, `"CRDT"` -> positive float). Convert strictly to signed EUR (`-` for DBIT, `+` for CRDT).
     - **Description Extraction:** Concatenate `remittance_information` list items, `creditor.name` (for DBIT), and `debtor.name` (for CRDT) into a clean `raw_description`.
     - **External ID:** Use `entry_reference` if present; otherwise SHA-256 of `f"{source}|{booking_date}|{signed_amount:.2f}|{raw_description}"`.

### B. Historical CSV Importer (`ingestion/csv_importer.py`)
Support drag-and-drop or CLI import of historical bank exports (`import_csv(file_path_or_bytes, source)`):
1. **Revolut CSV Format:**
   - Standard columns: `Type`, `Product`, `Started Date`, `Completed Date`, `Description`, `Amount`, `Fee`, `Currency`, `State`, `Balance`.
   - Filter: `State.strip().upper() == "COMPLETED"` and `Currency.strip().upper() == "EUR"`.
   - Timestamp: Parse `Completed Date` (e.g., `2026-11-14 18:42:11`) -> ISO8601, set `has_exact_time = 1`.
   - Signed Amount: `float(Amount) - float(Fee)` (note: Revolut `Amount` is already signed negative for card payments and positive for top-ups; if `Fee > 0`, subtract fee from net amount).
   - External ID: SHA-256 of `f"revolut|{Completed Date}|{net_amount:.2f}|{Description}|{Balance}"`.
2. **NLB Klik CSV Format:**
   - Handle UTF-8 (with BOM `utf-8-sig`) and fallback `cp1250` encoding; auto-detect `;` or `,` delimiter.
   - Parse Slovenian number format (`1.234,56` -> `1234.56`) and dates (`DD.MM.YYYY` -> `YYYY-MM-DDT00:00:00`, `has_exact_time = 0`).
   - Support separate `Breme` (debit -> negative) / `Dobro` (credit -> positive) columns OR single signed `Znesek` column.
   - Combine `Namen` + `Prejemnik / Plačnik` into `raw_description`.
   - External ID: SHA-256 of `f"nlb|{date_iso}|{signed_amount:.2f}|{raw_description}"`.

---

## 7. Cleaning, Pairing & Adjustments Logic (`core/cleaner.py`, `core/adjustments.py`)

1. **Description Normalization:**
   - Strip NLB/card noise prefixes/suffixes: `POS NAKUP`, `PLAČILO KARTICO`, `SEPA DIREKTNA OBREMENITEV`, `SEPA NAKAZILO`, inline dates (`\d{2}\.\d{2}\.(\d{2,4})?`), terminal codes (`\b\d{4,}\b`), `LJUBLJANA`, `SI`, `PAYPAL \*`.
   - Title-case fallback if no `merchant_rules` pattern matches.
2. **Rule Matching Priority:**
   - Evaluate `merchant_rules` sorted by `priority DESC, LENGTH(pattern) DESC`.
   - First match sets `merchant_clean`, `category`, and `is_fixed_override` (if `is_fixed_default == 1`). Unmatched rows get `category = 'Ostalo'` and `is_reviewed = 0`.
3. **Internal Transfer Pairing (`pair_internal_transfers()`):**
   - Query all unpaired transactions where `is_internal_transfer == 0`.
   - Match `(tx_a, tx_b)` one-to-one (greedy closest timestamp) where:
     - `tx_a.source != tx_b.source` (one `nlb`, one `revolut`)
     - `abs(tx_a.amount + tx_b.amount) <= 0.05` (one outflow, one matching inflow)
     - `abs(datetime(tx_a.timestamp) - datetime(tx_b.timestamp)) <= timedelta(hours=48)`
   - Set `is_internal_transfer = 1` and cross-link `paired_transaction_id` on both rows.
4. **Flik & P2P Handling:**
   - If `amount > 0` and (`"FLIK"` in `raw_description.upper()` or matched by P2P rule), set `category = "P2P / Flik"`.
5. **Effective Amount & Splits (`core/adjustments.py`):**
   - When a user links a Flik/Revolut reimbursement (`reimbursement_transaction_id`) to an expense (`expense_transaction_id`) with `linked_amount > 0`:
     - `expense.effective_amount = expense.amount + sum(linked_amount)` (e.g., `-60.00 + 40.00 = -20.00`).
     - `reimbursement.effective_amount = reimbursement.amount - sum(linked_amount)` (e.g., `+20.00 - 20.00 = 0.00`, effectively neutralized from income/spending).
   - When a user splits a transaction (`transaction_splits`, e.g., Spar `-54.20` split into `-38.00 Trgovina / Vsakdan` and `-16.20 Osebni nakupi / Oprema`):
     - Validate `abs(sum(split.amount) - parent.effective_amount) < 0.01`.
     - Analytical category aggregations expand split rows in place of the parent row; non-split rows contribute `(parent.category, parent.effective_amount)`.

---

## 8. The 5 Deterministic Analytical Modules (`core/analytics.py`)

Every analytical function must ignore `is_internal_transfer == 1` and operate on `effective_amount` (and expanded `transaction_splits` where category-level granularity applies).

### Module 1: Fixed vs. Variable Ratio (`get_fixed_vs_variable(month_str)`)
- **Classification Rule for Outflows (`effective_amount < 0`):**
  1. If `is_fixed_override == 1` -> **Fixed**.
  2. Else if `is_fixed_override == 0` -> **Variable**.
  3. Else if `merchant_clean` is identified as an active recurring subscription by Module 2 -> **Fixed**.
  4. Else -> **Variable**.
- **Output:** `{ month, fixed_total, variable_total, total_outflow, fixed_pct, variable_pct, prev_month_fixed_pct, prev_month_variable_pct }`.

### Module 2: Subscription & Quiet Price-Hike Detector (`detect_subscriptions()`)
- **Algorithm:**
  1. Filter outflows (`effective_amount < -0.50`, `is_internal_transfer == 0`, `category != 'P2P / Flik'`).
  2. Group by `merchant_clean`, sort chronologically by `timestamp`.
  3. Compute consecutive day intervals $\Delta t_i = (\text{date}_i - \text{date}_{i-1}).\text{days}$.
  4. Classify into cycle buckets:
     - `monthly`: $26 \le \Delta t \le 35$ (multiplier = `12`)
     - `quarterly`: $85 \le \Delta t \le 95$ (multiplier = `4`)
     - `annual`: $360 \le \Delta t \le 370$ (multiplier = `1`)
  5. A merchant qualifies as a recurring subscription if it has $\ge 3$ charges ($\ge 2$ intervals) with $\ge 60\%$ of intervals falling into the same bucket (or $\ge 2$ charges for `annual`).
  6. **Metrics per subscription:**
     - `latest_amount`: `abs(charges[-1].effective_amount)`
     - `previous_amount`: `abs(charges[-2].effective_amount)`
     - `annualized_cost`: `latest_amount * multiplier`
     - `monthly_equivalent`: `annualized_cost / 12.0`
     - `median_interval_days`: median of matching $\Delta t_i$
     - `next_expected_date`: `last_charge_date + timedelta(days=round(median_interval_days))`
     - `price_hike`: `True` if `(latest_amount - previous_amount) / previous_amount > 0.01` (with `hike_delta_eur` and `hike_delta_pct`).

### Module 3: Monthly Burn Rate & Behavioral Rhythm (`get_burn_rate_and_rhythm(month_str)`)
- **Part A — Cumulative Burn Rate (Current/Selected Month):**
  - Filter to **Variable** outflows in `month_str`.
  - For each day $d \in [1, D_{\text{month}}]$:
    - `actual_cumulative[d]`: cumulative variable spend up to day $d$ (`null` for future days in current month).
    - `ideal_cumulative[d]`: `monthly_variable_target * (d / D_month)`.
  - Compute `pace_delta_eur` and `pace_delta_pct` as of `today` (or end of month for past months). Status: `'over_pace'` if `actual > ideal * 1.05`, `'under_pace'` if `actual < ideal * 0.95`, else `'on_pace'`.
- **Part B — Weekly & Hourly Behavioral Rhythm (Trailing 90 Days):**
  - `by_weekday`: Average variable spend per weekday (`Mon`..`Sun`, normalized by number of Mondays, Tuesdays, etc. in the 90-day window so weekdays with 13 occurrences vs. 12 are compared fairly).
  - `by_hour`: Filter strictly to **`has_exact_time == 1`** (Revolut) so NLB `00:00:00` bookings never distort midnight stats. Aggregate total spend and transaction count per hour (`0`..`23`), plus return `exact_time_sample_count`.

### Module 4: Contextual Anomaly Detection (`detect_anomalies(lookback_days=60)`)
Zero black-box ML — every anomaly returns `{ id, timestamp, tx_code, merchant_clean, category, amount, anomaly_type, reason, severity }`:
1. **`merchant_outlier` (IQR Method):**
   - For each `merchant_clean` with $N \ge 4$ historical variable outflows:
     - Compute $Q_1$ (25th percentile), $\text{median}$ (50th), $Q_3$ (75th), and $\text{IQR} = Q_3 - Q_1$.
     - Threshold $\tau = \text{median} + \max(2.0 \times \text{IQR}, 15.0)$ (the `€15.0` floor prevents false alarms when $\text{IQR} = 0$, e.g. identical small purchases, while catching real spikes).
     - Flag recent transactions where `abs(effective_amount) > tau`.
     - Reason string (Slovenian): `f"{ratio:.1f}× nad tvojo mediano pri {merchant_clean} (mediana €{median:.2f})"`
2. **`frequency_spike` (Weekly Category Habit Spike):**
   - Group variable outflows by `(category, iso_year, iso_week)` over trailing 12 weeks.
   - Compute median weekly transaction count $M_w$ per category.
   - Flag weeks in the lookback window where `weekly_count > M_w + 2` and `weekly_count >= 3`.
   - Reason string: `f"{weekly_count} nakupov v kategoriji {category} ta teden (običajno {M_w:.0f}/teden)"`
3. **`new_merchant_high`:**
   - Flag the first-ever transaction at a `merchant_clean` (excluding `P2P / Flik` and `is_internal_transfer == 1`) where `abs(effective_amount) > new_merchant_anomaly_threshold` (default `€50.0`).
   - Reason string: `f"Prvi nakup pri trgovcu {merchant_clean} nad €{threshold:.0f}"`

### Module 5: Forward-Looking Safe-to-Spend & What-If Simulator (`get_safe_to_spend()`, `simulate_what_if(adjustments)`)
- **Daily Safe-to-Spend:**
  - `total_liquid = sum(current_balance for all accounts)` (if `accounts` is empty/uninitialized, fallback to sum of all `transactions.amount`).
  - `unpaid_fixed_bills`: Sum of `latest_amount` for all Module 2 subscriptions whose `next_expected_date` falls strictly between `tomorrow` and `last_day_of_current_month` (inclusive).
  - `remaining_days = (last_day_of_month - today).days + 1` (minimum `1`).
  - `free_pool = total_liquid - unpaid_fixed_bills - monthly_savings_target`
  - `daily_safe_to_spend = free_pool / remaining_days`
  - Return `{ daily_safe_to_spend, free_pool, total_liquid, unpaid_fixed_bills, unpaid_bills_list, monthly_savings_target, remaining_days }`.
- **What-If Simulator:**
  - Input: `{ category_weekly_reductions: dict[str, float] }` (e.g., `{"Hrana zunaj / Dostava": 20.0}`).
  - Baseline: Compute trailing 90-day weekly average spend per category.
  - Project `weekly_saved`, `monthly_saved` (`weekly_saved * 4.333`), `six_month_saved` (`weekly_saved * 26`), and `twelve_month_saved` (`weekly_saved * 52`).

---

## 9. FastAPI Endpoints (`api/main.py`)
Enable CORS for `http://localhost:5173`. Expose clean JSON endpoints:
- `GET /api/overview?month=YYYY-MM` -> Combined payload for Overview page (Safe-to-Spend, Fixed vs. Variable, Burn Rate series, Weekly Rhythm, top 5 recent anomalies, unreviewed count, account sync status).
- `GET /api/transactions?month=&category=&source=&search=&unreviewed_only=` -> Filtered transactions with splits and linked Flik reimbursements attached.
- `PATCH /api/transactions/{id}` -> Update `category`, `is_fixed_override`, `is_reviewed`; optionally `create_rule: bool` to insert into `merchant_rules` and re-run cleaner on unreviewed rows.
- `POST /api/transactions/{id}/splits` -> Replace `transaction_splits` for a parent transaction (validates sum matches `effective_amount`).
- `POST /api/transactions/{id}/link-flik` -> Create `transaction_links` record and recalculate `effective_amount` on both transactions.
- `GET /api/patterns?days=90` -> Weekday breakdown, Revolut exact-time hourly breakdown, and category breakdown.
- `GET /api/subscriptions` -> Active recurring cycles, annualized totals, next dates, and price hike alerts.
- `GET /api/anomalies?days=60` -> Full contextual anomaly feed.
- `POST /api/simulator` -> Run What-If projection given weekly category reductions.
- `GET /api/rules` & `POST /api/rules` & `DELETE /api/rules/{id}` -> Manage `merchant_rules` and trigger deterministic re-classification.
- `GET /api/settings` & `PUT /api/settings` -> Get/update `monthly_variable_target`, `monthly_savings_target`, `new_merchant_anomaly_threshold`.
- `POST /api/sync` -> Trigger Enable Banking `/balances` and `/transactions` sync + pairing.
- `POST /api/import-csv` -> Multipart file upload (`file`, `source: 'nlb' | 'revolut'`) -> run `csv_importer.py` + pairing.

---

## 10. Frontend Design System — NOMAD Brand Identity (`frontend/`)

Strictly implement the **NOMAD** visual identity and layout ergonomics:
- **Logo (`NomadLogo.tsx`):** Custom inline SVG featuring the broken white circle arc (`#FFFFFF`, stroke width `3.5`) with the vertical orange accent bar (`#FF7A00`) on the right opening, paired with crisp tracked uppercase `NOMAD` wordmark.
- **User change, 2026-12-04 (latest, current):** "Retro arcade" pixel theme: see `DESIGN.md`. "Money weather" is saved in `design-snapshots/money-weather/`. Older note: clean Apple light design (background #F5F5F7, white cards, accent #0071E3, SF Pro everywhere, no mono; Overview shows only safe-to-spend, month bar, next 3 bills, top 5 categories). The slate note below is superseded.
- **Superseded, 2026-12-04:** layered dark-slate redesign: canvas `#0B0F19`, surface `#111827`, elevated `#1E293B`; data colours blue `#38BDF8`, violet `#A78BFA` (obligations), mint `#4ADE80` (free/positive), amber/orange only for anomalies, hikes, over-pace. Numbers in SF Mono tabular. Overview is a bento grid (Reservoir, PaceChart, ObligationTimeline, WhereMoney, RecentTable); Patterns has Sankey, heatmap, month-vs-90d; product facts in `PRODUCT.md`. The notes below about black/orange and the budget bar are superseded.
- **User change, 2026-12-03:** the app is black `#0A0908`, orange `#FF7A00` and white, with other colors only in category bars. Overview uses one budget bar (`BudgetBar.tsx`): spent by category, bills still to come, free money, plus a plan-by-today marker. The month calendar (`MonthCalendar.tsx`) has its own Calendar page. User change, 2026-12-04: UI text is Slovenian; category bars are uniform `#7CA6FF`; monthly subscriptions need the last 3 charges to vary under 15%; "Not a subscription" is stored in `app_settings` key `hidden_subscriptions` (JSON list), never on transactions, so it can be undone; the UI asks first, offers undo, and lists hidden ones with "Vrni". `frontend/src/index.css` holds the colors; this overrides the palette and sharp corners below.
- **Color Palette (Deep Space Dark Mode — configure in `tailwind.config.js`):**
  - `canvas`: `#0B0D14` (app background)
  - `surface`: `#11141F` (cards, sidebar, slide-over drawer)
  - `surface-hover`: `#161B29` (table row hover, subtle active states)
  - `border`: `#1E2333` (`1px solid #1E2333` crisp structural borders)
  - `text-primary`: `#FFFFFF`
  - `text-secondary`: `#8A94A6`
  - `nomad-blue`: `#7CA6FF` (primary spending curve, active nav indicator, Safe-to-Spend hero figure)
  - `nomad-violet`: `#8B5CF6` (Fixed expenses bar segment, comparison series)
  - `nomad-orange`: `#FF7A00` (RESERVED strictly for Anomalies, Price Hikes, Over-Pace warnings, and Unreviewed count badges)
- **Typography & Geometry:**
  - Primary font: `-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif`.
  - **User change, 2026-12-03:** numerals use the Apple system font (SF Pro) with `tabular-nums`, not `font-mono`; this overrides the next line.
- **Mandatory Monospace Numerals:** Every currency amount (`€ 1,482.75`, `-€ 56.20`), percentage (`+6.2%`), date, and transaction ID (`TXN-9F3A72C8`) MUST use `font-mono tabular-nums`.
  - Sharp architectural corners (`rounded-md` / `6px`), clean bento grid spacing (`gap-4` / `gap-5`), horizontal segmented bars (instead of cluttered donut charts), zero glassmorphism (`backdrop-blur`), zero drop shadows, zero cream backgrounds.
- **Layout & 7 Views:**
  - **Collapsible Left Sidebar (`w-60`):** NOMAD logo at top; navigation items (`Overview`, `Transactions`, `Patterns`, `Subscriptions`, `Anomalies`, `Simulator`, `Sync & Rules`) with a `2px` `#7CA6FF` left active bar; consent expiry status & quick settings trigger at bottom.
  - **Overview Page:**
    - Header: `Overview`, subtitle with last sync timestamp, month selector (`< 2026-12 >`), orange badge if `unreviewed_count > 0`, and `Sync Now` button.
    - Row 1 (3 KPI Bento Cards): `Daily Safe-to-Spend` (hero `#7CA6FF` figure + remaining free pool subtitle), `Variable Spend (MTD)` (amount + pace delta badge), `Fixed vs. Variable` (horizontal segmented bar `#8B5CF6` vs `#7CA6FF` with exact amounts & %).
    - Row 2 (2/3 + 1/3 Split): `Cumulative Burn Rate` (solid `#7CA6FF` area/line vs dashed `#8A94A6` ideal pace line; turns `#FF7A00` if over pace) + `Weekly Rhythm` (`Mon`–`Sun` bar chart).
    - Row 3: `Anomalies & Recent Activity` crisp table (`Date`, `Transaction ID`, `Merchant`, `Category`, `Effective Amount`) with orange `Anomaly` pills and inline statistical reasons.
  - **Transactions Page + Slide-Over Drawer:** Search/filter bar + unified ledger. Clicking any row opens a right-hand `420px` drawer with 3 tabs: `Category & Rule` (assign category + checkbox *"Save rule for future transactions"*), `Split Receipt` (split mixed Spar/supermarket purchases across categories), and `Link Flik` (attach incoming `P2P / Flik` transfers to reduce effective expense).

---

## 11. Two-Stage Execution Instructions

Execute this build in two sequential, verified stages:

### Stage 1: Backend, Ingestion, Cleaning & Verified Math
1. Initialize Python project structure (`core/`, `ingestion/`, `api/`, `tests/`, `requirements.txt`).
2. Implement `core/database.py` with full DDL and seed rules.
3. Implement `ingestion/enable_banking.py` and `ingestion/csv_importer.py` (NLB Klik + Revolut).
4. Implement `core/cleaner.py`, `core/adjustments.py`, and all 5 modules in `core/analytics.py`.
5. Write `tests/test_analytics.py` covering:
   - Idempotent CSV + API ingestion (`BOOKED` only, `PENDING` ignored).
   - `NLB <-> Revolut` internal transfer pairing within 48h.
   - Mixed receipt splitting (`Spar` split into `Trgovina / Vsakdan` + `Osebni nakupi / Oprema`).
   - Flik reimbursement linking (`-60 €` dinner + `+40 €` Flik = `-20 €` effective spend).
   - Monthly & annual subscription detection + `>1%` price-hike detection.
   - Burn rate linear pacing + `has_exact_time == 1` filter on hourly rhythm.
   - IQR merchant outlier detection + weekly category frequency spike.
   - Daily `Safe-to-Spend` calculation + 6m/12m What-If simulator.
6. Run `pytest -v` and fix any issues until 100% of tests pass.

### Stage 2: FastAPI & NOMAD React Frontend
1. Implement `api/main.py` exposing all endpoints in Section 9.
2. Scaffold `frontend/` (`React + Vite + TypeScript + Tailwind`) configured with the exact NOMAD Deep Space color palette, custom SVG logo, and `tabular-nums` rules in Section 10.
3. Build all 7 views and the `TransactionDrawer` (Category/Rule, Split, Link Flik).
4. Verify `npm run build` succeeds with zero TypeScript errors and provide clear instructions to run both backend (`uvicorn api.main:app --reload`) and frontend (`npm run dev`).