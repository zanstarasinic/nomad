<p align="center">
  <img src="frontend/public/icon-512.png" width="96" alt="NOMAD logo">
</p>

<h1 align="center">NOMAD</h1>

<p align="center"><b>English</b> · <a href="README.sl.md">Slovenščina</a></p>

<h3 align="center">Explore. Discover. Understand.</h3>
<p align="center"><i>The journey through your data.</i></p>

<p align="center">
  NOMAD explores the unknown, navigates through data and discovers patterns hidden beneath the surface.
</p>

<p align="center">
  <b>A private personal finance app for NLB and Revolut that tells you, every morning, how much you can safely spend today.</b><br>
  Runs on your own computer or your own server. No cloud, no ads, no AI guessing: every number comes from plain math you can check.
</p>

<p align="center">
  <img alt="Python 3.11+" src="https://img.shields.io/badge/python-3.11%2B-3776AB?logo=python&logoColor=white">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white">
  <img alt="React 18" src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black">
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white">
  <img alt="Self-hosted" src="https://img.shields.io/badge/self--hosted-local%20only-FF8A1F">
  <img alt="Slovenian and English" src="https://img.shields.io/badge/UI-Slovenian%20%7C%20English-2CE8F5">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-3DFF7A"></a>
</p>

<p align="center">
  <img src="docs/screenshots/en/overview.png" alt="NOMAD overview: safe to spend today, this month's budget, the last 30 days and the month-end forecast" width="100%">
</p>

> All screenshots use the made-up demo data from `scripts/seed_demo.py`, shown in English. No real accounts are shown.

---

## Contents

- [What NOMAD does](#what-nomad-does)
- [On your phone](#on-your-phone)
- [How it works](#how-it-works)
- [Quick start: try it with demo data](#quick-start-try-it-with-demo-data)
- [Use it with your own banks](#use-it-with-your-own-banks)
- [Ways to run it](#ways-to-run-it)
- [Configuration](#configuration)
- [Privacy and security](#privacy-and-security)
- [The math behind the numbers](#the-math-behind-the-numbers)
- [Development](#development)
- [Troubleshooting](#troubleshooting)
- [License](#license)

---

## What NOMAD does

NOMAD reads the transactions from your **NLB** and **Revolut** accounts, cleans up the merchant names, sorts every payment into your own categories and answers the questions you actually have about your money.

| Screen | The question it answers |
|---|---|
| **Overview** | How much can I spend today without breaking my plan? How much of this month's limit is left? Where will the month end at this pace? |
| **Calendar** | What did I spend each day, and which bills are still coming this month? |
| **Transactions** | Where did the money go? Search, re-categorise, save a rule, split a receipt or link a Flik payback. |
| **Patterns** | Is this month heavier than usual? Which weekdays cost the most? What kind of days do I have? |
| **Subscriptions** | What am I paying every month, and which subscription just got more expensive? |
| **Budgets** | How much is left of my monthly limit for food, delivery or betting, and am I ahead of plan? |
| **Goals** | Am I on track for the Japan trip by June, and do all my goals fit what I save each month? |
| **Year in review** | How did my year go? Spent, earned and saved, top categories and merchants, the priciest day, months under the limit and an arcade rank. |
| **Anomalies** | Anything unusual? An odd amount, a burst of purchases, an expensive first visit to a new shop, or a category quietly creeping up. |
| **Simulator** | If I spent €10 a week less on food delivery, what would that save in a year? |
| **Sync & rules** | Bank sync, CSV import, export, backups, settings and the rules that sort your payments. |

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/en/transactions.png" alt="Transactions: a searchable list with categories"><br><sub><b>Transactions:</b> every payment from both banks in one list, with own transfers between them recognised and left out of spending.</sub></td>
    <td width="50%"><img src="docs/screenshots/en/anomalies.png" alt="An anomaly explained in plain language"><br><sub><b>Anomalies:</b> each anomaly says why it is unusual, what it means for your month, and what you can do about it.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/en/calendar.png" alt="Calendar with spending per day and upcoming bills"><br><sub><b>Calendar:</b> spending per day against your daily budget, with bills still to come.</sub></td>
    <td width="50%"><img src="docs/screenshots/en/patterns.png" alt="This month against an average month, and spending by weekday"><br><sub><b>Patterns:</b> this month against your average month, spending by weekday and your typical kinds of days.</sub></td>
  </tr>
</table>

**Things it handles for you**

- **Two languages.** Slovenian or English, switched with one tap; explanations, forecasts and the morning summary follow. Your categories and rules stay as they are.
- **Own transfers.** Moving €200 from NLB to Revolut is not spending. NOMAD pairs both sides and leaves them out.
- **Subscriptions and price rises.** Found automatically from regular payments. A false one (say, a monthly cash withdrawal) can be hidden, with undo, and brought back any time.
- **Budgets per category.** A monthly limit per category with an HP bar and a mark for where you should be today; suggestions from your last three months add one in one tap. Removing asks first and can be undone; the morning summary says once when a category goes over.
- **Savings goals.** A target with an optional deadline ("Japan trip, €1,500 by June"); you log deposits and withdrawals yourself. Each goal shows a block bar, what it needs a month until the deadline (or, without one, when you get there at your recent pace) and whether you are on track. The page compares this month's transfers to Trading 212 with your savings target and offers such a transfer as a deposit in one tap. Goals are archived, never silently deleted; removing a deposit or deleting an archived goal asks first and can be undone.
- **Year in review.** A recap like an arcade score screen: spent, income and saved (incl. transfers to Trading 212), top 5 categories, your top merchant by money and by visits, biggest purchase, most expensive day, longest no-spend streak, busiest weekday, typical hour, subscriptions and price rises, best and toughest month against the limit, budgets kept and goals reached, then a rank such as *THRIFTY NOMAD*. On a phone it is one stat per full-screen slide; on a computer a grid of score cards. A year counts only from the day both banks have history, and says so ("Data from 16 Aug"); a stat is left out when there is too little data for it.
- **Export.** Any month as a CSV for Excel or Numbers (Slovenian: `;` and decimal comma; English: `,` and decimal point) or as a printable report (summary, categories, budgets, subscriptions, top merchants and every transaction) that you save as a PDF from the print dialog. On *Sync & rules*, and for the shown month on *Transactions*. The numbers match Overview and Budgets.
- **Split receipts.** One supermarket receipt can be split across categories.
- **Flik paybacks.** When a friend pays you back, link it to the original expense and only your share counts.
- **Bank consent.** Bank access lasts 180 days. NOMAD counts down and warns you two weeks before it runs out.
- **Daily routine.** While it runs, NOMAD syncs both banks and makes a backup every morning at 07:00, and can send a short summary to your phone.

## On your phone

On a phone NOMAD becomes a proper app: a bottom tab bar, a day-by-day transaction feed, filter chips, bottom sheets and pull-to-refresh. Add it to the iPhone home screen and it opens full screen with its own icon. The desktop layout stays exactly as it is.

<p align="center">
  <img src="docs/screenshots/en/phone.png" alt="NOMAD on an iPhone: overview, transaction feed, transaction details and anomalies" width="100%">
</p>

## How it works

```mermaid
flowchart LR
    NLB[NLB] --> EB
    REV[Revolut] --> EB
    EB[Enable Banking<br/>PSD2 API] -->|daily sync| RAW[(raw_transactions<br/>exact bank data)]
    CSV[CSV exports<br/>older history] --> RAW
    RAW --> CLEAN[Clean names<br/>apply your rules<br/>pair own transfers]
    CLEAN --> TX[(transactions)]
    TX --> AN[Analytics<br/>safe to spend, subscriptions,<br/>anomalies, forecast]
    AN --> UI[NOMAD app<br/>desktop and phone]
```

1. **Collect.** Bank data arrives through [Enable Banking](https://enablebanking.com), a licensed PSD2 provider, or from CSV exports for older history. Every row is stored exactly as the bank sent it.
2. **Clean.** Merchant names are normalised and matched against your rules (`SPAR LJUBLJANA 123` becomes *Spar*, category *Groceries / Everyday*). Transfers between your own accounts are paired. When you change a rule, the whole history is rebuilt from the raw data, and anything you edited by hand is kept.
3. **Analyse.** Deterministic analytics compute what you see: safe to spend, subscriptions, anomalies and forecasts.
4. **Show.** One small server process serves both the API and the app.

**Built with:** Python, FastAPI, SQLite and NumPy on the backend; React, TypeScript, Vite and Tailwind on the frontend. Optional Docker image. The interface is in Slovenian and English: switch with **SL / EN** in the sidebar, the phone's *More* sheet or the settings.

## Quick start: try it with demo data

You can see NOMAD working in about two minutes, without a bank account. You need **Python 3.11+** and **Node.js 20+**.

```bash
git clone https://github.com/zanstarasinic/nomad.git
cd nomad
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
(cd frontend && npm install && npm run build)

.venv/bin/python scripts/seed_demo.py          # four months of invented spending → ./demo/finance.db
DATA_DIR=./demo AUTO_SYNC_ENABLED=false PORT=8010 .venv/bin/python -m api
```

Open **http://localhost:8010**. The demo lives in its own `./demo` folder and never touches your real data. Delete the folder when you are done.

## Use it with your own banks

### 1. Install

```bash
git clone https://github.com/zanstarasinic/nomad.git
cd nomad
cp .env.example .env
./scripts/run_local.sh            # creates .venv, installs everything, builds the app, starts on http://localhost:8000
```

Prefer Docker? `docker compose up -d --build` does the same. On the first start NOMAD creates `./data/finance.db`.

### 2. Get Enable Banking access

1. Create an account at [enablebanking.com](https://enablebanking.com) and create an application. *Restricted production* mode is enough for your own accounts.
2. Download the application's **private key** and save it as `./data/private.pem`.
3. In `.env`, set `EB_APP_ID` and `EB_REDIRECT_URL` (the redirect URL you registered; production applications require `https`).

### 3. Connect each bank

```bash
.venv/bin/python -m ingestion.enable_banking connect nlb
.venv/bin/python -m ingestion.enable_banking connect revolut
```

Each command prints a link to your bank's login page. Approve access there. The bank then redirects you to your redirect URL. With an `https` address nothing is listening there, which is fine: copy the full address from the browser bar and paste it into the terminal.

### 4. Load your transactions

```bash
.venv/bin/python -m ingestion.enable_banking sync
```

Or press **Sync** in the app (on the phone: pull the overview down). Banks share only about 90 days of history, so import older months from CSV exports: in the app under *Sync & rules → CSV import*, or

```bash
.venv/bin/python -m ingestion.csv_importer path/to/statement.csv revolut    # or: nlb
```

Importing the same period twice is safe: duplicates between CSV and bank data are recognised.

### 5. Make it yours

- Set your **monthly spending limit**, **savings target** and alert thresholds under *Sync & rules → Settings*.
- Sort anything that landed in *Other*: the pink badge on *Transactions* counts them. Change a payment's category and tap *Always categorise “shop” as …*: the rule is saved, past payments from that shop move too (it shows how many first; ones you sorted by hand stay), and *Undo* puts everything back.

## Ways to run it

| Mode | Command | Reachable from |
|---|---|---|
| **Everyday, on your computer** | `./scripts/run_local.sh` (add `--build` after pulling changes) | only that computer, http://localhost:8000 |
| **Docker, on your computer** | `docker compose up -d --build` | only that computer, http://localhost:8000 |
| **24/7 on a small server** | Docker on an EU VPS behind [Tailscale](https://tailscale.com) | only your own devices, including your iPhone |
| **Development** | `.venv/bin/uvicorn api.main:app --reload` and `cd frontend && npm run dev` | http://localhost:5173 with instant reload |

The server setup, step by step (Hetzner, Tailscale, firewall, iPhone home screen, morning notifications, backups and restore), is in **[deploy/DEPLOYMENT.md](deploy/DEPLOYMENT.md)**.

## Configuration

Everything is set in `.env` (copy `.env.example`). Every value has a safe default; most people only fill in the three `EB_*` lines.

| Variable | Default | What it does |
|---|---|---|
| `EB_APP_ID` | – | Your Enable Banking application id |
| `EB_PRIVATE_KEY_PATH` | `./data/private.pem` | The application's private key |
| `EB_REDIRECT_URL` | `https://localhost:8080/callback` | Must match a redirect URL registered on the application |
| `DATA_DIR` | `./data` | Database, key and backups |
| `BIND_HOST` | `127.0.0.1` | Address NOMAD listens on. On a server: its Tailscale IP |
| `PORT` | `8000` | Port |
| `ALLOWED_HOSTS` | – | Extra host names, e.g. a Tailscale MagicDNS name |
| `AUTO_SYNC_ENABLED` | `true` | Daily sync and backup while NOMAD runs |
| `AUTO_SYNC_HOUR` / `AUTO_SYNC_MINUTE` | `7` / `0` | When the daily job runs |
| `TZ` | `Europe/Ljubljana` | Time zone for the daily job |
| `BACKUP_RETENTION_DAYS` | `14` | How long daily backups are kept (the newest is always kept) |
| `NTFY_URL` | – | Optional [ntfy](https://ntfy.sh) topic for a morning summary on your phone |

Restart NOMAD after changing `.env`.

## Privacy and security

- **Your data stays with you.** Transactions, balances and the bank key live in `./data` on your machine or your server. The only outside connections are Enable Banking (to read your accounts) and, if you set `NTFY_URL`, the notification server.
- **Exports hold real money data.** CSV files and saved PDF reports stay wherever you download them; NOMAD never writes them anywhere itself.
- **Nothing private is committed.** `.env`, `data/`, `*.pem`, `*.db` and CSV files are git-ignored and never copied into the Docker image.
- **No login, so it must not be public.** NOMAD answers only on `127.0.0.1`, or on a server only on its Tailscale address. It also rejects unknown host names and only accepts changes from its own pages. Never bind it to `0.0.0.0` on a public server: Docker's published ports bypass `ufw`.
- **Back up somewhere else too.** Banks only share recent history, so old transactions cannot be downloaded again. NOMAD keeps daily backups in `data/backups`; copy them off the machine now and then.
- **Notifications are readable by the ntfy server.** The morning summary contains your safe-to-spend amount and new anomalies. Use a long random topic or your own ntfy server.

## The math behind the numbers

NOMAD never guesses. Each figure is a rule you can read:

| Figure | How it is calculated |
|---|---|
| **Safe to spend today** | (balances − bills still due this month − savings target) ÷ days left, including today |
| **Monthly limit** | Counts *variable* spending only. Subscriptions and fixed payments are planned for separately. |
| **Subscription** | At least 3 payments a month or a quarter apart (2 for yearly ones), and the last three differ by under 15 %. A price rise is a payment more than 1 % above the previous one. |
| **Unusual amount** | Above the merchant's usual median + max(2 × IQR, €15), compared only with your earlier purchases there |
| **Spending spike** | Many more purchases in a category this week than in a normal week |
| **Quiet creep** | Last 4 weeks against all earlier weeks for a category, a one-sided Mann-Whitney U test. Flagged only if p < 0.05 **and** at least +€25 a month. |
| **Month forecast** | 2,000 simulated rest-of-months, each day drawn from your own spending on the same weekday. Shows the likely range and the day you would pass the limit. *How is this calculated?* walks through it. |
| **Kinds of days** | K-Means clustering of your days by spend, number of purchases, weekend and evening shopping |

## Development

```bash
.venv/bin/pytest -q                      # backend tests: ingestion, pairing, splits, analytics, API, packaging
cd frontend && npm run build             # type check and production build
.venv/bin/python scripts/seed_demo.py    # fresh demo database for trying UI changes
```

<details>
<summary><b>Project layout</b></summary>

```
api/main.py                 app, middlewares, routers; serves the built app in production
api/routers/                /api endpoints grouped by area (overview, transactions, rules …)
core/config.py              settings from .env, the ./data folder, allowed hosts
core/database.py            schema, categories, seed rules, default settings
core/records.py             parse bank API and CSV rows, de-duplicate
core/cleaner.py             merchant names, rules, transfer pairing, rebuild
core/adjustments.py         receipt splits and Flik links
core/analytics.py           subscriptions, anomalies, safe to spend, simulator
core/budgets.py             monthly budgets per category, suggestions
core/goals.py               savings goals: deposits, pace, savings this month
core/review.py              year in review: yearly stats and the arcade rank
core/export.py              CSV export and the printable monthly report
core/datamining.py          month forecast, category drift, behaviour chains, kinds of days
core/insights.py            plain-language explanations for anomalies
core/i18n.py                Slovenian and English for text the server writes
core/scheduler.py           daily sync, backups, morning summary
ingestion/enable_banking.py Enable Banking client: connect and sync
ingestion/csv_importer.py   Revolut and NLB CSV import
frontend/                   React + TypeScript + Vite + Tailwind app (desktop and phone layouts)
scripts/                    run_local.sh, seed_demo.py, generate_icons.py
deploy/DEPLOYMENT.md        localhost and 24/7 server setup
docs/screenshots/           README images (demo data), en/ and sl/
tests/                      pytest suite
```
</details>

Design notes live in [DESIGN.md](DESIGN.md), product decisions in [PRODUCT.md](PRODUCT.md) and conventions for contributors in [CLAUDE.md](CLAUDE.md).

## Troubleshooting

<details>
<summary><b>"NOMAD is not reachable" in the browser</b></summary>

The server is not running. Start it with `./scripts/run_local.sh` (or `docker compose up -d`) and reload the page.
</details>

<details>
<summary><b>A bank sync fails</b></summary>

Usually the 180-day consent has expired. The sidebar (on the phone: *More*) shows the days left. Reconnect with `python -m ingestion.enable_banking connect nlb` or `revolut`, then sync again.
</details>

<details>
<summary><b>A subscription is detected that isn't one</b></summary>

In *Overview → Coming up*, press the eye icon next to it and confirm. It stops counting as a bill; past payments stay as they are. Hidden ones are listed under *Hidden subscriptions* (on *Coming up* and on *Subscriptions*), where *Count as a bill again* brings them back.
</details>

<details>
<summary><b>Changes don't show up after updating</b></summary>

Rebuild the app: `./scripts/run_local.sh --build`, or `docker compose up -d --build`. On the iPhone, close the home-screen app fully and open it again.
</details>

## License

[MIT](LICENSE): use it, change it and share it freely. NOMAD is provided as is, without warranty; it is not financial advice, and you are responsible for your own bank credentials and data.
