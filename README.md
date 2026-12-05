# NOMAD

A private, local-only personal finance app for **NLB** and **Revolut** accounts. It syncs both banks through [Enable Banking](https://enablebanking.com) (PSD2), sorts payments with merchant rules, finds subscriptions, price rises and unusual spending, and tells you how much you can safely spend today.

Everything runs on your own computer, or on your own small server reachable only over Tailscale: a FastAPI + SQLite backend and a React frontend served by one process. There is no cloud and no AI at runtime; every number comes from plain, explainable math. The interface is in Slovenian. NOMAD can be added to an iPhone home screen as an app.

**Quick start:** `./scripts/run_local.sh` or `docker compose up -d --build`, then open http://localhost:8000. Server setup (Hetzner + Tailscale + iPhone): [deploy/DEPLOYMENT.md](deploy/DEPLOYMENT.md).

## What it does

- **Pregled (Overview):** safe to spend today, how much of the monthly limit is left, the last 30 days, upcoming bills and top categories.
- **Koledar:** the month as a calendar, with spending per day and bills ahead.
- **Transakcije:** a searchable ledger. Change categories, save rules, split receipts across categories, and link Flik reimbursements to the expenses they paid back.
- **Vzorci:** this month against your average month, plus spending by weekday.
- **Naročnine:** detected subscriptions and price rises. Hide a false one with confirm and undo, and bring it back any time.
- **Odstopanja:** unusual amounts, spending spikes and expensive first purchases.
- **Simulator:** how much you would save in a year by cutting weekly spending per category.
- **Sinhronizacija in pravila:** bank sync, CSV import, settings, sorting unreviewed payments by shop in one click, and merchant rules.

## Requirements

- Python 3.11+
- Node.js 20+
- An Enable Banking application (restricted production mode is enough for your own accounts) and its RSA private key

## Setup

```bash
git clone https://github.com/zanstarasinic/nomad.git
cd nomad

# Backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# Frontend
cd frontend && npm install && cd ..

# Configuration
cp .env.example .env        # then fill in EB_APP_ID and EB_REDIRECT_URL
# put the private key at ./data/private.pem (or point EB_PRIVATE_KEY_PATH at it)
```

`data/finance.db` (SQLite) is created automatically on first start. An older `./finance.db` and `./private.pem` are copied into `./data` the first time.

## Connect your banks

Run once per bank. Each prints a link to the bank's login page; open it and approve access:

```bash
.venv/bin/python -m ingestion.enable_banking connect nlb
.venv/bin/python -m ingestion.enable_banking connect revolut
```

After you log in, the bank redirects to `EB_REDIRECT_URL`. With an `http://localhost` redirect the command catches it by itself; with an `https` redirect (required in production) nothing is listening there, so copy the full URL from the browser's address bar and paste it into the terminal. The session is saved in `finance.db`. Bank access lasts up to 180 days; the sidebar counts down and you reconnect the same way.

Pull transactions:

```bash
.venv/bin/python -m ingestion.enable_banking sync   # or the Sinhroniziraj button in the app
```

Older history can be imported from CSV exports (Revolut statement CSV, NLB Klik CSV), either in the app under *Sinhronizacija in pravila → Uvoz CSV* or with:

```bash
.venv/bin/python -m ingestion.csv_importer path/to/export.csv revolut   # or nlb
```

## Run

Everyday use, one process (builds the app the first time):

```bash
./scripts/run_local.sh                              # http://localhost:8000
```

While it runs, it syncs the banks and makes a backup every morning at 07:00 (`AUTO_SYNC_*` in `.env`). Backups go to `data/backups` (kept 14 days). You can also make one any time under *Sinhronizacija in pravila*.

Development, with instant reload, in two terminals:

```bash
.venv/bin/uvicorn api.main:app --reload            # API on http://127.0.0.1:8000
cd frontend && npm run dev                          # app on http://localhost:5173
```

## Tests

```bash
.venv/bin/pytest -q                 # backend: ingestion, pairing, splits, Flik, analytics, API
cd frontend && npm run build        # type-check and production build
```

## Privacy

`.env`, `data/`, `*.pem`, `*.db` and `*.csv` are git-ignored and are never put into the Docker image. NOMAD has no login: it answers only on `127.0.0.1`, or on a server only on its Tailscale address (`BIND_HOST`), and accepts changes only from its own pages. The optional morning summary (`NTFY_URL`) sends your safe-to-spend amount and anomalies through that ntfy server. Keep copies of `data/backups` somewhere else too: banks only share a limited period of past transactions, so older history cannot be re-downloaded.

## Project layout

```
api/main.py                 FastAPI endpoints, serves frontend/dist in production
core/config.py              settings from .env, ./data folder, one-time move of old files
core/scheduler.py           daily sync, backups, morning summary
core/database.py            schema, categories, seed rules, settings
core/records.py             parse bank API / CSV rows, de-duplicate
core/cleaner.py             merchant names, rules, transfer pairing, rebuild
core/adjustments.py         receipt splits and Flik links
core/analytics.py           subscriptions, burn rate, anomalies, safe-to-spend, simulator
ingestion/enable_banking.py Enable Banking client: connect and sync
ingestion/csv_importer.py   Revolut and NLB CSV import
frontend/                   React + Vite + TypeScript + Tailwind app
scripts/                    run_local.sh, generate_icons.py
deploy/DEPLOYMENT.md        localhost and 24/7 server setup
Dockerfile, docker-compose.yml
tests/                      pytest suite
DESIGN.md                   current visual design
```
