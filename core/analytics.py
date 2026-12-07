"""The five analytical modules. Plain arithmetic only; `today` can be injected for tests."""
import calendar
import json
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from statistics import mean, median, pstdev

from core.i18n import cat as cat_label, eur, num, t as tr
from core.database import P2P, get_setting

WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
CYCLES = {"monthly": (26, 35, 12), "quarterly": (85, 95, 4), "annual": (360, 370, 1)}


def _outflows(conn, start: date | None = None, end: date | None = None) -> list[dict]:
    rows = conn.execute("""SELECT * FROM transactions WHERE is_internal_transfer = 0
                           AND effective_amount < 0 ORDER BY timestamp, id""")
    out = []
    for r in rows:
        tx = dict(r)
        tx["date"] = date.fromisoformat(tx["timestamp"][:10])
        tx["spend"] = -tx["effective_amount"]
        if (start is None or tx["date"] >= start) and (end is None or tx["date"] <= end):
            out.append(tx)
    return out


def _parts(conn, txs) -> list[tuple[dict, str, float]]:
    """(transaction, category, spend), with splits replacing their parent."""
    splits = defaultdict(list)
    for s in conn.execute("SELECT * FROM transaction_splits ORDER BY id"):
        splits[s["parent_transaction_id"]].append(s)
    out = []
    for tx in txs:
        if splits[tx["id"]]:
            out += [(tx, s["category"], -s["amount"]) for s in splits[tx["id"]]]
        else:
            out.append((tx, tx["category"], tx["spend"]))
    return out


def month_bounds(month: str) -> tuple[date, date]:
    first = datetime.strptime(month, "%Y-%m").date()
    return first, first.replace(day=calendar.monthrange(first.year, first.month)[1])


def percentile(values, q: float) -> float:
    """Linear interpolation, same as numpy's default."""
    s = sorted(values)
    pos = (len(s) - 1) * q
    low = int(pos)
    high = min(low + 1, len(s) - 1)
    return s[low] + (s[high] - s[low]) * (pos - low)


# --- Module 2 (first, because Module 1 depends on it) ---------------------------------

def hidden_subscriptions(conn) -> set[str]:
    """Merchants the user marked "not a subscription". Kept apart from transactions so it can be undone."""
    row = conn.execute("SELECT value FROM app_settings WHERE key = 'hidden_subscriptions'").fetchone()
    return set(json.loads(row["value"])) if row else set()


def set_hidden_subscription(conn, merchant: str, hidden: bool) -> None:
    names = hidden_subscriptions(conn)
    names = names | {merchant} if hidden else names - {merchant}
    with conn:
        conn.execute("""INSERT INTO app_settings (key, value) VALUES ('hidden_subscriptions', ?)
                        ON CONFLICT(key) DO UPDATE SET value = excluded.value""", (json.dumps(sorted(names)),))


def detect_subscriptions(conn, today: date | None = None, include_inactive=False, include_hidden=False) -> list[dict]:
    today = today or date.today()
    hidden = set() if include_hidden else hidden_subscriptions(conn)
    groups = defaultdict(list)
    for tx in _outflows(conn, end=today):
        if tx["effective_amount"] < -0.50 and tx["category"] != P2P:
            groups[tx["merchant_clean"]].append(tx)
    found = []
    for merchant, charges in groups.items():
        if merchant in hidden:
            continue
        gaps = [(b["date"] - a["date"]).days for a, b in zip(charges, charges[1:])]
        for cycle, (low, high, multiplier) in CYCLES.items():
            matching = [g for g in gaps if low <= g <= high]
            enough = len(charges) >= (2 if cycle == "annual" else 3)
            if enough and gaps and len(matching) / len(gaps) >= 0.6:
                break
        else:
            continue
        # A bill costs about the same each time: the last 3 charges vary under 15%
        # (coefficient of variation); a yearly bill seen only twice must vary under 5%.
        recent = [c["spend"] for c in charges[-3:]]
        limit = 0.05 if cycle == "annual" and len(charges) < 3 else 0.15
        if pstdev(recent) / mean(recent) >= limit:
            continue
        latest, previous = charges[-1]["spend"], charges[-2]["spend"]
        interval = median(matching)
        due = charges[-1]["date"] + timedelta(days=round(interval))
        # Cancelled = overdue by more than half a cycle (at most 30 days).
        active = today <= due + timedelta(days=min(interval / 2, 30))
        if not (active or include_inactive):
            continue
        hike = (latest - previous) / previous > 0.01
        found.append({
            "merchant_clean": merchant, "category": charges[-1]["category"], "cycle": cycle,
            "charge_count": len(charges), "latest_amount": round(latest, 2),
            "previous_amount": round(previous, 2), "annualized_cost": round(latest * multiplier, 2),
            "monthly_equivalent": round(latest * multiplier / 12.0, 2),
            "median_interval_days": interval, "last_charge_date": charges[-1]["date"].isoformat(),
            "next_expected_date": due.isoformat(), "is_active": active, "price_hike": hike,
            "hike_delta_eur": round(latest - previous, 2) if hike else 0.0,
            "hike_delta_pct": round((latest - previous) / previous * 100, 2) if hike else 0.0,
        })
    return sorted(found, key=lambda s: (-s["annualized_cost"], s["merchant_clean"]))


# --- Module 1 -------------------------------------------------------------------------

def _fixed_merchants(conn) -> set[str]:
    # Judged on all data, so cancelling a subscription does not rewrite past months:
    # it was active when each of its charges happened.
    return {s["merchant_clean"] for s in detect_subscriptions(conn, date.max - timedelta(days=800), True)}


def is_fixed(tx, fixed_merchants) -> bool:
    if tx["is_fixed_override"] is not None:
        return tx["is_fixed_override"] == 1
    return tx["merchant_clean"] in fixed_merchants


def _variable(conn, start=None, end=None):
    fixed = _fixed_merchants(conn)
    return [t for t in _outflows(conn, start, end) if not is_fixed(t, fixed)]


def get_fixed_vs_variable(conn, month_str: str) -> dict:
    merchants = _fixed_merchants(conn)

    def totals(start, end):
        fixed = variable = 0.0
        for tx in _outflows(conn, start, end):
            if is_fixed(tx, merchants):
                fixed += tx["spend"]
            else:
                variable += tx["spend"]
        total = fixed + variable
        fixed_pct = round(fixed / total * 100, 1) if total else 0.0
        return fixed, variable, total, fixed_pct, round(100 - fixed_pct, 1) if total else 0.0

    first, last = month_bounds(month_str)
    prev = month_bounds((first - timedelta(days=1)).strftime("%Y-%m"))
    fixed, variable, total, fp, vp = totals(first, last)
    *_, pfp, pvp = totals(*prev)
    return {"month": month_str, "fixed_total": round(fixed, 2), "variable_total": round(variable, 2),
            "total_outflow": round(total, 2), "fixed_pct": fp, "variable_pct": vp,
            "prev_month_fixed_pct": pfp, "prev_month_variable_pct": pvp}


# --- Module 3 -------------------------------------------------------------------------

def _paid_at(conn, tx) -> datetime:
    """Revolut's Started Date is when the user paid; the timestamp is when it was processed."""
    raw = conn.execute("SELECT raw_payload FROM raw_transactions WHERE id = ?", (tx["raw_id"],)).fetchone()
    paid = json.loads(raw["raw_payload"]).get("Started Date") or tx["timestamp"]
    return datetime.fromisoformat(paid.strip())


def _paid_hour(conn, tx) -> int:
    return _paid_at(conn, tx).hour


def get_burn_rate_and_rhythm(conn, month_str: str, today: date | None = None, window: int = 90) -> dict:
    today = today or date.today()
    first, last = month_bounds(month_str)
    days = last.day
    target = get_setting(conn, "monthly_variable_target")
    variable = _variable(conn)
    per_day = defaultdict(float)
    for tx in variable:
        if first <= tx["date"] <= min(last, today):
            per_day[tx["date"].day] += tx["spend"]
    as_of = 0 if today < first else min(today, last).day
    series, running = [], 0.0
    for d in range(1, days + 1):
        running += per_day[d]
        series.append({"day": d, "actual_cumulative": round(running, 2) if d <= as_of else None,
                       "ideal_cumulative": round(target * d / days, 2)})
    ideal = target * as_of / days
    delta = running - ideal
    status = ("over_pace" if running > ideal * 1.05 else
              "under_pace" if running < ideal * 0.95 else "on_pace")

    # `window` days including today
    start = today - timedelta(days=window - 1)
    occurrences = Counter((start + timedelta(days=i)).weekday() for i in range(window))
    by_day, hours, counts = defaultdict(float), defaultdict(float), Counter()
    heat = [[[0.0, 0] for _ in range(24)] for _ in range(7)]   # weekday -> hour -> [spend, count]
    for tx in variable:
        if not start <= tx["date"] <= today:
            continue
        by_day[tx["date"].weekday()] += tx["spend"]
        if tx["has_exact_time"] == 1:
            paid = _paid_at(conn, tx)
            hours[paid.hour] += tx["spend"]
            counts[paid.hour] += 1
            heat[paid.weekday()][paid.hour][0] += tx["spend"]
            heat[paid.weekday()][paid.hour][1] += 1
    return {
        "month": month_str, "monthly_variable_target": target, "series": series,
        "actual_total": round(running, 2), "ideal_total": round(ideal, 2), "as_of_day": as_of,
        "pace_delta_eur": round(delta, 2),
        "pace_delta_pct": round(delta / ideal * 100, 1) if ideal else 0.0, "status": status,
        "by_weekday": [{"weekday": n, "average_spend": round(by_day[i] / (occurrences[i] or 1), 2),
                        "occurrences": occurrences[i]} for i, n in enumerate(WEEKDAYS)],
        "by_hour": [{"hour": h, "total_spend": round(hours[h], 2), "count": counts[h]} for h in range(24)],
        "exact_time_sample_count": sum(counts.values()),
        "by_weekday_hour": [{"weekday": WEEKDAYS[d], "hour": h, "total_spend": round(heat[d][h][0], 2), "count": heat[d][h][1]}
                            for d in range(7) for h in range(24)],
    }


# --- Module 4 -------------------------------------------------------------------------

def detect_anomalies(conn, lookback_days: int = 60, today: date | None = None) -> list[dict]:
    today = today or date.today()
    since = today - timedelta(days=lookback_days)
    variable = _variable(conn, end=today)
    found = []

    def add(kind, key, tx, category, amount, reason, high, band=None, ids=None):
        found.append({"id": f"{kind}:{key}", "timestamp": tx["timestamp"], "tx_code": tx["tx_code"],
                      "transaction_id": None if ids else tx["id"], "transaction_ids": ids or [tx["id"]],
                      "merchant_clean": tx["merchant_clean"], "category": category,
                      "amount": round(amount, 2), "anomaly_type": kind, "reason": reason,
                      "severity": "high" if high else "medium",
                      "merchant_median": None, "merchant_q1": None, "merchant_q3": None, "iqr_upper_bound": None,
                      **(band or {})})

    # Compared with earlier purchases only: a spike must not raise its own threshold.
    history = defaultdict(list)
    for tx in variable:
        past = history[tx["merchant_clean"]]
        if tx["date"] >= since and len(past) >= 4:
            mid, q1, q3 = median(past), percentile(past, .25), percentile(past, .75)
            tau = mid + max(2.0 * (q3 - q1), 15.0)
            if tx["spend"] > tau:
                add("merchant_outlier", tx["id"], tx, tx["category"], tx["effective_amount"],
                    tr(f"{num(tx['spend'] / mid)}× nad tvojo mediano pri {tx['merchant_clean']} (mediana {eur(mid)})",
                      f"{num(tx['spend'] / mid)}× your median at {tx['merchant_clean']} (median {eur(mid)})"), tx["spend"] > 2 * tau,
                    {"merchant_median": round(mid, 2), "merchant_q1": round(q1, 2), "merchant_q3": round(q3, 2),
                     "iqr_upper_bound": round(tau, 2)})
        past.append(tx["spend"])

    # 12 ISO weeks ending with this one. Quiet weeks count as zero, but weeks before
    # the first known transaction do not: there is no data for them.
    def monday(d):
        return d - timedelta(days=d.weekday())

    first = conn.execute("SELECT MIN(timestamp) FROM transactions WHERE is_internal_transfer = 0").fetchone()[0]
    if first:
        weeks = [monday(today) - timedelta(weeks=i) for i in range(12)]
        weeks = [w for w in weeks if w >= monday(date.fromisoformat(first[:10]))]
        groups = defaultdict(lambda: defaultdict(dict))   # category -> week -> tx id -> (tx, spend)
        for tx, category, spend in _parts(conn, variable):
            week = monday(tx["date"])
            if week in weeks:
                old = groups[category][week].get(tx["id"], (tx, 0.0))[1]
                groups[category][week][tx["id"]] = (tx, old + spend)
        for category, by_week in groups.items():
            if category == "Bančni stroški":   # fees follow the bank's schedule, not a spending habit
                continue
            usual = median([len(by_week.get(w, {})) for w in weeks])
            for week, items in by_week.items():
                count = len(items)
                if week + timedelta(days=6) >= since and count > usual + 2 and count >= 3:
                    last_tx = list(items.values())[-1][0]
                    year, number, _ = week.isocalendar()
                    add("frequency_spike", f"{category}:{year}-W{number:02d}", last_tx, category,
                        -sum(s for _, s in items.values()),
                        tr(f"{count} nakupov v kategoriji {cat_label(category)} ta teden (običajno {usual:.0f}/teden)",
                          f"{count} purchases in {cat_label(category)} this week (usually {usual:.0f}/week)"),
                        count > 2 * usual + 2, ids=list(items.keys()))

    threshold = get_setting(conn, "new_merchant_anomaly_threshold")
    seen = set()
    for tx in _outflows(conn, end=today):
        if tx["category"] == P2P or tx["merchant_clean"] in seen:
            continue
        seen.add(tx["merchant_clean"])
        if tx["date"] >= since and tx["spend"] > threshold:
            add("new_merchant_high", tx["id"], tx, tx["category"], tx["effective_amount"],
                tr(f"Prvi nakup pri trgovcu {tx['merchant_clean']} nad {eur(threshold, 0)}", f"First purchase at {tx['merchant_clean']} above {eur(threshold, 0)}"),
                tx["spend"] > 3 * threshold)
    return sorted(found, key=lambda a: (a["timestamp"], a["id"]), reverse=True)


# --- Module 5 -------------------------------------------------------------------------

def get_safe_to_spend(conn, today: date | None = None) -> dict:
    today = today or date.today()
    synced = conn.execute("SELECT current_balance FROM accounts WHERE balance_updated_at IS NOT NULL").fetchall()
    if synced:
        liquid = sum(r[0] for r in synced)
    else:
        liquid = conn.execute("SELECT COALESCE(SUM(amount), 0) FROM transactions").fetchone()[0]
    _, last = month_bounds(today.strftime("%Y-%m"))
    bills = [{"merchant_clean": s["merchant_clean"], "amount": s["latest_amount"],
              "next_expected_date": s["next_expected_date"]}
             for s in detect_subscriptions(conn, today)
             if today < date.fromisoformat(s["next_expected_date"]) <= last]
    unpaid = sum(b["amount"] for b in bills)
    savings = get_setting(conn, "monthly_savings_target")
    remaining = max((last - today).days + 1, 1)
    free = liquid - unpaid - savings
    return {"daily_safe_to_spend": round(free / remaining, 2), "free_pool": round(free, 2),
            "total_liquid": round(liquid, 2), "unpaid_fixed_bills": round(unpaid, 2),
            "unpaid_bills_list": sorted(bills, key=lambda b: b["next_expected_date"]),
            "monthly_savings_target": savings, "remaining_days": remaining}


def simulate_what_if(conn, adjustments: dict, today: date | None = None) -> dict:
    """`adjustments`: {"category_weekly_reductions": {category: EUR per week}}."""
    today = today or date.today()
    baseline = defaultdict(float)
    for _, category, spend in _parts(conn, _outflows(conn, today - timedelta(days=89), today)):
        baseline[category] += spend / (90 / 7)
    rows, weekly = [], 0.0
    for category, wanted in adjustments.get("category_weekly_reductions", {}).items():
        if wanted < 0:
            raise ValueError("reductions must not be negative")
        applied = min(wanted, baseline[category])   # cannot save more than is spent
        weekly += applied
        rows.append({"category": category, "baseline_weekly": round(baseline[category], 2),
                     "requested_reduction": wanted, "applied_reduction": round(applied, 2)})
    return {"baseline_weekly": {c: round(v, 2) for c, v in sorted(baseline.items())},
            "categories": rows, "weekly_saved": round(weekly, 2),
            "monthly_saved": round(weekly * 4.333, 2), "six_month_saved": round(weekly * 26, 2),
            "twelve_month_saved": round(weekly * 52, 2)}


def category_totals(conn, start: date | None = None, end: date | None = None) -> defaultdict:
    """Spending per category (effective amounts, splits expanded, transfers left out), as on Overview."""
    totals = defaultdict(float)
    for _, category, spend in _parts(conn, _outflows(conn, start, end)):
        totals[category] += spend
    return totals


def get_category_breakdown(conn, days: int = 90, today: date | None = None) -> list[dict]:
    today = today or date.today()
    totals = category_totals(conn, today - timedelta(days=days - 1), today)
    whole = sum(totals.values())
    return [{"category": c, "total": round(v, 2), "pct": round(v / whole * 100, 1)}
            for c, v in sorted(totals.items(), key=lambda x: -x[1])]


# --- Flow and comparison --------------------------------------------------------------

def income_total(conn, start: date, end: date) -> float:
    """Money in, own transfers left out; linked Flik reimbursements already lowered their expense (effective_amount)."""
    return sum(r["effective_amount"] for r in conn.execute(
        """SELECT effective_amount FROM transactions WHERE is_internal_transfer = 0 AND effective_amount > 0
           AND substr(timestamp, 1, 10) BETWEEN ? AND ?""", (start.isoformat(), end.isoformat())))


def get_cash_flow(conn, month_str: str) -> dict:
    """Income of one month flowing into fixed bills, variable categories and what is left.

    Transfers between own accounts are left out; Flik reimbursements count only with what
    is left after linking (effective_amount), so a paid-back dinner is not income.
    """
    year, month = map(int, month_str.split("-"))
    start = date(year, month, 1)
    end = date(year, month, calendar.monthrange(year, month)[1])
    income = income_total(conn, start, end)
    fixed_merchants = _fixed_merchants(conn)
    fixed, variable = 0.0, defaultdict(float)
    outflows = _outflows(conn, start, end)
    for tx, category, spend in _parts(conn, outflows):
        if is_fixed(tx, fixed_merchants):
            fixed += spend
        else:
            variable[category] += spend
    spent = fixed + sum(variable.values())
    nodes = [{"id": "income", "label": "Prihodki", "color": "#4ADE80"}]
    links = []
    if spent > income:
        nodes.append({"id": "savings_in", "label": tr("Iz prihrankov", "From savings"), "color": "#64748B"})
    sources = [("income", income)] + ([("savings_in", spent - income)] if spent > income else [])

    def flow(target, value):
        # Spread each target across the sources in proportion, so the diagram balances.
        total = sum(v for _, v in sources) or 1
        for source, v in sources:
            if v > 0 and value > 0:
                links.append({"source": source, "target": target, "value": round(value * v / total, 2)})

    if fixed > 0:
        nodes.append({"id": "fixed", "label": tr("Fiksne obveznosti", "Fixed bills"), "color": "#A78BFA"})
        flow("fixed", fixed)
    for category, value in sorted(variable.items(), key=lambda x: -x[1]):
        if value >= 0.5:
            nodes.append({"id": f"cat:{category}", "label": category, "color": "#38BDF8"})
            flow(f"cat:{category}", value)
    if income > spent:
        nodes.append({"id": "left", "label": "Prosto / Varčevanje", "color": "#4ADE80"})
        links.append({"source": "income", "target": "left", "value": round(income - spent, 2)})
    return {"month": month_str, "income": round(income, 2), "spent": round(spent, 2), "nodes": nodes, "links": links}


def get_category_comparison(conn, today: date | None = None) -> list[dict]:
    """This month so far per category against the average month of the previous 90 days."""
    today = today or date.today()
    start = today.replace(day=1)
    now, before = category_totals(conn, start, today), category_totals(conn, start - timedelta(days=90), start - timedelta(days=1))
    names = sorted(set(now) | set(before), key=lambda c: -(now[c] or before[c] / 3))
    return [{"category": c, "current": round(now[c], 2), "monthly_average": round(before[c] / 3, 2)} for c in names]


def get_merchant_bands(conn, lookback_days: int = 60, limit: int = 8, today: date | None = None) -> list[dict]:
    """Normal spending range per frequent merchant (Q1, median, alert line) with its recent payments.

    The same rule as merchant_outlier, so a payment past `upper` is exactly what the anomaly check flags.
    """
    today = today or date.today()
    since = today - timedelta(days=lookback_days)
    by_merchant = defaultdict(list)
    for tx in _variable(conn, end=today):
        by_merchant[tx["merchant_clean"]].append(tx)
    bands = []
    for merchant, txs in by_merchant.items():
        recent = [t for t in txs if t["date"] >= since]
        history = [t["spend"] for t in txs]
        if len(history) < 4 or not recent:
            continue
        mid, q1, q3 = median(history), percentile(history, .25), percentile(history, .75)
        upper = mid + max(2.0 * (q3 - q1), 15.0)
        bands.append({"merchant_clean": merchant, "median": round(mid, 2), "q1": round(q1, 2), "q3": round(q3, 2),
                      "upper": round(upper, 2), "count": len(history),
                      "recent": [{"timestamp": t["timestamp"], "amount": round(t["spend"], 2), "outlier": t["spend"] > upper} for t in recent]})
    return sorted(bands, key=lambda b: (-any(r["outlier"] for r in b["recent"]), -len(b["recent"])))[:limit]
