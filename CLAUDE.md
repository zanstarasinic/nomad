# CLAUDE.md — NOMAD

Local-only personal finance app for one person's **NLB** and **Revolut** accounts. Setup and usage for humans: `README.md`. Visual design: `DESIGN.md`. Product facts: `PRODUCT.md`. The original build brief is kept for history in `docs/BRIEF.md`; where it disagrees with this file, this file wins.

## Ground rules

- **Owner decisions override the original brief.** When in doubt, ask (one question at a time, with a visual preview where useful).
- **Never commit or share** `.env`, `data/` (database, key, backups), `*.pem`, `*.db` or CSV exports; all are git-ignored and excluded from the Docker image. `.impeccable/review/` screenshots show real money data and are ignored too. The GitHub repo is public.
- **Screenshots for the repo come only from demo data:** `scripts/seed_demo.py`, then a second server with `DATA_DIR=./demo` on another port. Only the default `./data` layout inherits the old `./finance.db` and `./private.pem`, so a demo or test data dir never gets the real key.
- **Test against a copy** of `data/finance.db`, never the real one. Before any write to real data, back it up: `sqlite3 data/finance.db ".backup finance-backup-before-<what>.db"`. Tests are isolated by `tests/conftest.py` (temp data dir, no scheduler, no notifications).
- **Anything that hides or deletes** must ask first, state the effect, keep the item visible with undo, and offer a way back. Store such flags reversibly, apart from source data.
- **The UI is Slovenian and English** (switch: sidebar footer, phone *Več* sheet, *Nastavitve*; saved as setting `language`). Every user-facing string carries both versions where it is used: `t('Pregled', 'Overview')` from `frontend/src/lib/i18n.ts`; server-written text uses `core/i18n.py` `t(sl, en)`. Never call `t()` in module-level constants (evaluated once). Categories are stored in Slovenian; show them through `catLabel()` / `cat()`. Money via `eur()`: `€1.234,56` in SL, `€1,234.56` in EN (minus sign `−`).
- **Deterministic math only**; no AI or external calls at runtime besides Enable Banking and, only if `NTFY_URL` is set, the morning ntfy summary.
- **No login**: safety comes from binding to `127.0.0.1` or a Tailscale IP (`BIND_HOST`), `TrustedHostMiddleware` and the write-origin check. Never suggest `0.0.0.0` on a server.

## Stack and commands

- Backend: Python 3.11+, FastAPI, SQLite (`finance.db`, created on start), NumPy (data mining only). `requirements.txt`.
- Frontend: React 18, Vite, TypeScript, Tailwind 3, `@tanstack/react-table`, `pixelarticons`.

```bash
./scripts/run_local.sh                       # one process: API + built app, localhost:8000 (--build to rebuild)
.venv/bin/python -m api                      # same, honours BIND_HOST/PORT
docker compose up -d --build                 # same in Docker (server mode: see deploy/DEPLOYMENT.md)
.venv/bin/uvicorn api.main:app --reload     # API only, 127.0.0.1:8000
cd frontend && npm run dev                   # app, localhost:5173 (proxies /api)
.venv/bin/pytest -q                          # backend tests (173)
cd frontend && npm run build                 # tsc + vite build
.venv/bin/python -m ingestion.enable_banking connect nlb|revolut   # bank consent (prints a link)
.venv/bin/python -m ingestion.enable_banking sync
.venv/bin/python -m ingestion.csv_importer <file.csv> revolut|nlb
```

Gotchas: `core/config.py` reads `.env` at import, so restart after changing it. Vite caches `tailwind.config.js` and `vite.config.ts`; restart `npm run dev` after editing them. Restart uvicorn after backend edits when it runs without `--reload` (the `Category` literal is built at import).

## Layout

| Path | Role |
|---|---|
| `core/config.py` | `.env` settings with safe defaults, `DATA_DIR`/`DB_PATH`, allowed hosts/origins, one-time copy of `./finance.db` + `./private.pem` into `./data` |
| `core/scheduler.py` | APScheduler daily job (FastAPI lifespan): sync → hot backup (`sqlite backup()`, atomic) → prune → optional ntfy summary; backup/list/prune helpers |
| `core/database.py` | Schema, `CATEGORIES`, seed rules, `DEFAULT_SETTINGS` (limit 450, savings 200, new-merchant alert 50), `connect()` (WAL, busy_timeout 5000), shared `write_lock` |
| `core/records.py` | Parse API/CSV rows into records, de-duplicate on store |
| `core/cleaner.py` | Normalise merchant text, apply `merchant_rules`, pair own transfers, `rebuild_transactions()` |
| `core/adjustments.py` | Receipt splits and Flik reimbursement links, effective amounts |
| `core/insights.py` | Plain-language anomaly explanations, hints and actions; acknowledged anomalies |
| `core/analytics.py` | Subscriptions, fixed vs variable, burn rate and rhythm, anomalies, merchant bands, safe-to-spend, simulator, cash flow, category comparison |
| `core/budgets.py` | Budgets per category (`app_settings` `category_budgets`), status, suggestions |
| `core/goals.py` | Savings goals (`app_settings` `savings_goals`): deposits, derived pace/status, savings this month, deposit suggestion |
| `core/review.py` | Year in review: yearly stats from the existing analytics helpers, partial-year coverage, arcade rank |
| `core/datamining.py` | Monte Carlo month-end forecast, category drift (Mann-Whitney U), 48 h behaviour chains, day archetypes (K-Means); `common_start_date` alignment |
| `ingestion/enable_banking.py` | JWT client, connect (consent), sync with pagination |
| `ingestion/csv_importer.py` | Revolut and NLB Klik CSV import |
| `api/main.py` | App, lifespan, middlewares (host, gzip, CORS, write-origin check; language from `X-Nomad-Lang` sent by the app, else the `language` setting), error handlers, `include_router`, then the `/api/*` JSON 404 and the built frontend (must stay after the routers) |
| `api/deps.py`, `api/models.py` | `get_db`/`DB`, `write_lock`, `MONTH`, `UNREVIEWED` SQL; shared request models (`Category`, `Merchant`) |
| `api/routers/` | Endpoints by domain: `overview` (overview, patterns, sankey, data mining), `transactions` (+ splits, Flik links), `subscriptions`, `budgets`, `goals`, `review`, `rules`, `anomalies`, `simulator`, `settings`, `system` (sync, CSV import, health, backup) |
| `core/i18n.py` | Slovenian/English for server-written text: `t()`, `eur()`, `day()`, `cat()` (category labels), language in a context variable |
| `frontend/src/pages/` | Overview, Calendar, Transactions, Patterns, Subscriptions, Budgets, Goals, Review, Anomalies, Simulator, SyncRules |
| `frontend/src/components/` | Sidebar (≥768 px), TabBar + Sheet (phones), BillList, DailyBars, MonthCalendar, MerchantTriage, PxSelect, TransactionDrawer, WidgetErrorBoundary, ui |
| `frontend/src/lib/` | `api.ts` (types, calls, `eur`, `CATEGORIES`), `weather.ts` (month status), `categoryLook.ts` (icon + colour per category), `icons.tsx` (pixel icons), `useData`, `useWidth`, `colors` |
| `scripts/` | `run_local.sh`, `seed_demo.py` (invented demo data → `./demo`, git-ignored), `generate_icons.py` (Pillow, home-screen icons from the logo grid) |
| `docs/screenshots/en/`, `sl/` | README images per language, captured from the demo database only (never from real data) |
| `README.md`, `README.sl.md` | English and Slovenian READMEs; change both together |
| `deploy/DEPLOYMENT.md` | Localhost and Hetzner + Tailscale + iPhone setup |
| `design-snapshots/money-weather/` | Previous design, restorable (see its `RESTORE.md`) |

## Data model and pipeline

Two layers: `raw_transactions` (exact bank/CSV payloads) → `transactions`, rebuilt deterministically by `cleaner.rebuild_transactions()` whenever rules change. Rebuild keeps row ids and never overwrites rows the owner reviewed (`is_reviewed = 1`), nor splits and links.

- **Bank sync:** Enable Banking, JWT RS256 (`kid` = app id). Accepts status `BOOK`/`BOOKED`, ignores pending. NLB truncates long ranges, so the client re-requests from the last returned day. Consent lasts up to 180 days; production needs an `https` redirect, so `connect` asks you to paste the final URL.
- **De-duplication:** CSV and API copies match one-to-one on (date, amount); Revolut matches API `value_date` against the CSV *Completed Date*. The CSV row wins and keeps the transaction id; the twin is stored as booking status `DUPLICATE`. Identical same-day NLB purchases get stable ids (`sha(ext|#n)`).
- **Own transfers:** NLB ↔ Revolut pairs within 48 h, or up to 5 days when the NLB side mentions REVOLUT and the Revolut side is a top-up. `TRADING 212` is treated as an internal transfer (savings). Transfers never count as spending.
- **Rules:** `merchant_rules` by priority, then pattern length. Unmatched rows get `Ostalo`. "To review" = `Ostalo`, no rule, not reviewed.
- **Always categorise this merchant** (detail drawer, `cleaner.plan_merchant_rule`/`save_merchant_rule`): offered only when the chosen category differs from what the rules give (never for transfers or incoming Flik). It edits the merchant's own plain rule that sorts the row in place, else saves one like `create_rule` (`rule_pattern`, priority 200, raised above the rule that sorts it now). Rebuild re-applies it to unreviewed rows only; the hand-edited row stays reviewed. `affected` = other rows whose category changes. Undo restores the rule row exactly and rebuilds, which returns every row to its earlier state (tested).
- **Effective amount:** expense amount plus linked Flik reimbursements; analytics use it, and expand splits by category.

## Categories

`core/database.py` → `CATEGORIES` (mirrored in `frontend/src/lib/api.ts`), owner-defined: Trgovina / Vsakdan, Hrana zunaj, Dostava (only eHrana and Wolt), Šport / Dodatki, Najem športa (court/hall rentals: Padel Arena, Ludus Črnuče, Ric Sava), Prevoz, Naročnine, Oblačila (ASOS, H&M …), Elektronika, Osebni nakupi / Oprema, Druženje / Zabava, Stave (betting; a real category, not a merchant), Gotovina, Bančni stroški (bank fees, e.g. NLB fees), P2P / Flik, Prihodki, Ostalo. Adding one: update both lists, the count in `tests/test_analytics.py`, restart uvicorn.

## Analytics rules (owner decisions)

- **Subscriptions:** monthly 26–35 d, quarterly 85–95 d, annual 360–370 d; at least 3 charges (2 for annual). The last 3 charges must vary under 15% (coefficient of variation); an annual seen only twice under 5%. Price rise = latest > previous by more than 1%. Cancelled when overdue by more than half a cycle (max 30 d).
- **Hidden subscriptions** ("Ni naročnina"): stored in `app_settings` key `hidden_subscriptions` (JSON list), never on transactions; `POST /api/subscriptions/hide` and `/restore`.
- **Fixed vs variable:** fixed = override, else a detected subscription merchant. The monthly limit counts variable spending only.
- **Safe to spend today:** (balances − unpaid bills until month end − savings target) ÷ days left including today.
- **Anomalies:** unusual amount (compared with that merchant's earlier purchases only: median + max(2×IQR, €15)), weekly frequency spike, expensive first purchase at a new merchant. Bank fees are never a frequency spike.
- **Anomaly explanations** (`core/insights.py`, returned as `explain` by `GET /api/anomalies`): why (numbers + chart data: strip / weeks / compare), what it means (extra over usual, share of the monthly limit, effect on safe-to-spend per day), possible reasons from nearby data (unlinked Flik within −1…+4 days → one-click link with undo; same amount at the same merchant within 2 days → double charge; big shop purchase → split receipt; new merchant in Ostalo → categorize), and actions. "To je v redu" is stored in `app_settings` key `acknowledged_anomalies`, reversible via `POST /api/anomalies/ack`.
- **History alignment:** NLB history starts later than Revolut's (bank APIs give ~90 days; Revolut also has a CSV import). Data-mining baselines start at `common_start_date` = latest first-transaction date across accounts, so earlier months never count as €0 NLB spending.
- **Data mining** (`core/datamining.py`; variable outflows, splits expanded, transfers and P2P excluded; fixed seeds):
  - *Forecast:* 2,000 simulated rest-of-months, each day drawn from same-weekday history (zero days kept) since `max(common_start, today − 180)`. Returns p10–p90 per day and the chance to stay under the limit. Shown on Overview in its own full-width card "Napoved meseca": one plain sentence (the day the most likely path crosses the limit) and a labelled chart (today, limit, crossing day, likely month-end range p25–p75); the forecast is shifted to start where the month line ends (that line also counts P2P).
  - *Category drift:* last 4 complete Mon–Sun weeks vs all earlier weeks (≥4) since alignment; one-sided Mann-Whitney U (exact permutation over midranks when small). Flag only when p < 0.05 and +€/month ≥ `category_drift_min_eur` (setting, default 25). Shown on Odstopanja.
  - *Chains:* tags CAT/DAY/TIME(evening ≥18 h, exact time)/SIZE(>€35); B within 2–48 h (date-only rows: 1–2 days); support ≥5, confidence ≥0.5, lift ≥1.8; top 5. Shown on Vzorci.
  - *Day archetypes:* features log spend, purchases, weekend (weight 0.5, else it splits by weekday alone), evening purchases; z-scored K-Means k=3 (k-means++, seed 42), labelled by mean spend. Shown on Vzorci.
- **Budgets** (`core/budgets.py`): `app_settings` key `category_budgets` = JSON `{category: monthly €}`, not for Prihodki or P2P / Flik. Spent = `analytics.category_totals` (same as Overview's categories: effective amounts, splits, no transfers, fixed included). Expected by today = limit × day ÷ days in month (past month: limit); status `over` > limit, `ahead` > expected × 1.05 (never for Naročnine and Bančni stroški, charged in lumps), else `ok` (colours of the month bar, `BUDGET_COLOR`). Suggestions = median of the last 3 complete months since `common_start_date`, rounded up to €10. Morning summary names a category going over once (`notified_budgets`, `month|category`). Overview's top-5 categories show `€spent / €limit`.
- **Savings goals** (`core/goals.py`, page Cilji): `app_settings` key `savings_goals` = JSON list of `{id, name (1–60), target, deadline?, created, deposits: [{id, date, amount (± = withdrawal), note?, tx?}], archived?}`. Saved = sum of deposits (never auto-assigned). `months_left` = calendar months from this one to the deadline's, both counted, 0 once past; `per_month_needed` = left ÷ months_left (past deadline: all of it); `on_track` = saved ≥ target × days since created ÷ days created→deadline; status `done`/`ok`/`behind`/`overdue`, `open` without a deadline, which gets `eta` (month) from the average deposit per 30.4 days over the last 91 days (from the goal's or its first deposit's start, at least a month). `savings_this_month` = net TRADING 212 internal transfers this month; `needed_per_month` = sum of `per_month_needed` over unfinished active goals with a deadline; deposits can't be dated in the future; `suggestion` = latest unassigned outgoing savings transfer (a deposit stores its `tx`). Only archived goals can be deleted; the UI confirms archiving, deposit removal and delete, each with undo.
- **Year in review** (`core/review.py`, page Leto v pregledu, `GET /api/review?year=`): range = the calendar year clipped to `common_start_date` and today (`years` = years with data since then; default this year once it has ≥28 days of data, before that last year, else the latest); `coverage` says the span ("Podatki od 16. avg. do 7. dec. · 114 dni"), `partial` when it is not the whole year. No new definition of spending: spent = sum of `analytics.category_totals` (fixed + P2P included, as Overview/budgets), income = `analytics.income_total` (as cash flow), net = income − spent, `savings_transfers` = net TRADING 212 transfers (`goals.savings_moves`). Merchant stats and the biggest purchase skip P2P, Gotovina, Bančni stroški, Prihodki. Day, no-spend streak (days without variable spending; bills don't break it), weekday (average per occurrence, ≥28 days) and typical hour (Revolut exact time, ≥20 rows) use variable spending without P2P (as data mining); months vs the monthly limit use variable spending (as the HP bar), complete months only (≥2). Biggest change = category with the largest € change vs the same days a year earlier (else the equally long span before), only when both accounts had data then and |Δ| ≥ €20. Subscriptions = detected subscriptions with charges in range, price rises = consecutive charges > 1% up. Budgets kept = (complete month × today's budget) pairs within limit; goals = deposits dated in the year and goals whose deposits crossed the target that year. Captions are server-written (`core.i18n`). **Rank** (first match wins; only with ≥28 days): savings ≥ 20% of income → VARČNI POPOTNIK / THRIFTY NOMAD; top merchant by visits (≥3 visits) looks like coffee (`KAV|CAF|COFFEE|KAFE|ESPRESSO|STARBUCKS`) → KAVNI MOJSTER / COFFEE MASTER; ≥3 complete months and ≥75% under the limit → ČUVAJ MEJE / LIMIT KEEPER; no-spend streak ≥ 7 days → MOJSTER PREMORA / PAUSE MASTER; top category Hrana zunaj or Dostava → GURMAN / GOURMET; Šport / Dodatki or Najem športa → ŠPORTNIK / ATHLETE; else RAZISKOVALEC / EXPLORER. Phones: full-screen scroll-snap slides (intro, one stat each, score screen) with progress dots; desktop: score card + grid of stat cards. Count-up and rise-in only on screen (`.rv`, `data-on`), off under reduced motion.
- **Month status** (`frontend/src/lib/weather.ts`): within plan (`V REDU`), more than 5% ahead of plan by today (`POZOR`), over the limit (`PREKORAČENO`).
- **Hourly patterns** use Revolut's *Started Date* (when you paid), exact-time rows only.

## API

`GET /api/overview?month=` (includes `monte_carlo`), `GET /api/transactions?month&category&source&search&unreviewed_only`, `PATCH /api/transactions/{id}` (category, fixed override, reviewed, `create_rule`), `GET /api/transactions/{id}/rule-preview?category=` (`{merchant, pattern, category, rule_category, affected, offer, existing_rule}`), `POST /api/transactions/{id}/rule` (`{category}` → `{rule, affected, undo}`), `POST /api/transactions/{id}/splits`, `POST /api/transactions/{id}/link-flik`, `DELETE /api/links/{id}`, `GET /api/patterns?days=`, `GET /api/patterns/sankey?month=`, `GET /api/datamining/insights`, `GET /api/subscriptions`, `POST /api/subscriptions/hide|restore`, `GET /api/budgets?month=` (budgets + suggestions), `PUT /api/budgets` (`{category, limit}`; null/0 removes), `GET /api/goals` (`{goals, archived, savings_this_month, savings_target, needed_per_month, suggestion}`), `POST /api/goals` (create; a full goal object with `id` restores a deleted one, 409 if it exists), `PATCH /api/goals/{id}` (name, target, deadline (null clears), archived), `DELETE /api/goals/{id}` (archived goals only; returns the object for undo), `POST /api/goals/{id}/deposits` (`{amount, date?, note?, tx?, id?}`; same `id` = undo), `DELETE /api/goals/{id}/deposits/{dep_id}`, `GET /api/review?year=` (`{year, years, from, to, days, months, partial, coverage, stats: [{key, label, value, unit, caption, name?, items?, …}], rank, summary}`), `GET /api/rules/unreviewed-groups`, `POST /api/rules/bulk-assign`, `GET|POST /api/rules`, `DELETE /api/rules/{id}`, `POST /api/rules/undo` (the `undo` from `/rule`: deletes the new rule or restores the replaced one, then rebuilds), `GET /api/anomalies?days=` (with explanations), `POST /api/anomalies/ack`, `GET /api/anomalies/bands?days=`, `POST /api/simulator`, `GET|PUT /api/settings`, `POST /api/sync`, `POST /api/import-csv`, `GET /api/health`, `POST /api/backup`. Unknown `/api/*` → JSON 404; any other GET serves `frontend/dist` (index.html for app routes) when built.

Security: CORS and an Origin check allow writes only from the Vite dev server and the app's own origins (`config.origins()`); `TrustedHostMiddleware` allows `localhost`, `127.0.0.1`, `BIND_HOST` and `ALLOWED_HOSTS`; writes (API and daily job) share `database.write_lock`.

## Frontend conventions

- Design: **Retro arcade** (see `DESIGN.md`). Press Start 2P for titles, buttons and hero figures; SF Pro for text and small numbers (`.num`). Pixel panels `.card`, buttons `.btn`/`.go`, inputs `.field`, dropdowns `PxSelect` (never a native `<select>`), icons from `lib/icons.tsx`.
- Overview shows only: safe-to-spend, month HP bar, last 30 days, month forecast (full width), next 3 bills, top 5 categories. Details live on their own pages.
- Every card is wrapped in `WidgetErrorBoundary`. Respect `prefers-reduced-motion`.
- Phones (Tailwind screen `desk:` = ≥768 px wide **and** ≥540 px tall; below that, incl. a landscape iPhone): bottom `TabBar` (five equal tabs: Pregled, Koledar, Transakcije, Odstopanja, Več → `Sheet` with Vzorci, Naročnine, Proračuni, Cilji, Leto v pregledu, Simulator, Sinhronizacija; selected = cyan icon + label and a pixel bar on the top edge). Sync on phones is pull-to-refresh on Pregled (`PullRefresh`, page shifts via `.pull-shift`) replaces the sidebar. Phone-only patterns, all behind `desk:`: day-grouped transaction feed with daily totals, filter chips + Filtri sheet, category `Tile` (`lib/categoryLook.ts`) and merchant `Monogram`, centred detail sheet. Desktop layout must stay unchanged. Pages use `.page` (or `.pb-tab`) so content clears the tab bar and home indicator. Overlays render through a portal to `<body>` (pages are `z-[1]` stacking contexts). Touch: 44 px targets and 16 px inputs under `pointer: coarse`; never hide an action behind hover alone.
- The sidebar shows the app version (`frontend/package.json` `version`) and git commit, injected by `vite.config.ts`.
