"""Monthly budgets per category, kept in `app_settings` (`category_budgets`) apart from transactions."""
import json
import math
from datetime import date, timedelta
from statistics import median

from core.analytics import category_totals, month_bounds
from core.database import CATEGORIES, P2P
from core.datamining import common_start_date

KEY = "category_budgets"
# Income and P2P are not spending you plan; everything else can get a budget.
BUDGET_CATEGORIES = [c for c in CATEGORIES if c not in (P2P, "Prihodki")]


def budgets(conn) -> dict[str, float]:
    row = conn.execute("SELECT value FROM app_settings WHERE key = ?", (KEY,)).fetchone()
    return json.loads(row["value"]) if row else {}


def set_budget(conn, category: str, limit: float | None) -> dict[str, float]:
    """Set one monthly limit; None or 0 removes it."""
    if category not in BUDGET_CATEGORIES:
        raise ValueError(f"no budget for category: {category}")
    if limit is not None and (limit < 0 or not math.isfinite(limit)):
        raise ValueError("limit must be ≥ 0")
    out = budgets(conn)
    if limit:
        out[category] = round(limit, 2)
    else:
        out.pop(category, None)
    with conn:
        conn.execute("INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)", (KEY, json.dumps(out, ensure_ascii=False)))
    return out


# Charged in lumps (often early in the month), so an even daily pace says nothing: only "over" applies.
LUMPY = {"Naročnine", "Bančni stroški"}


def status(spent: float, limit: float, expected: float, category: str = "") -> str:
    """Same rule as the month status: over the limit, more than 5% ahead of plan by today, else ok."""
    if spent > limit:
        return "over"
    return "ok" if category in LUMPY or spent <= expected * 1.05 else "ahead"


def suggest(conn, before: date, months: int = 3) -> dict[str, float]:
    """Median of the last complete months before `before`, rounded up to €10. Months before all accounts have data are skipped."""
    start = common_start_date(conn)
    if not start:
        return {}
    spans, end = [], before.replace(day=1) - timedelta(days=1)
    for _ in range(months):
        first = end.replace(day=1)
        if first >= start:
            spans.append((first, end))
        end = first - timedelta(days=1)
    if not spans:
        return {}
    totals = [category_totals(conn, a, b) for a, b in spans]
    out = {}
    for c in BUDGET_CATEGORIES:
        m = median(t[c] for t in totals)
        if m > 0:
            out[c] = math.ceil(round(m, 2) / 10) * 10
    return out


def get_budgets(conn, month: str, today: date | None = None, hints: bool = True) -> dict:
    today = today or date.today()
    first, last = month_bounds(month)
    share = 1.0 if today > last else 0.0 if today < first else today.day / last.day
    spent = category_totals(conn, first, last)
    rows = []
    for c, limit in budgets(conn).items():
        s, expected = round(spent.get(c, 0), 2), round(limit * share, 2)
        rows.append({"category": c, "limit": limit, "spent": s, "expected_by_today": expected,
                     "left": round(limit - s, 2), "status": status(s, limit, expected, c)})
    rows.sort(key=lambda r: (-r["spent"] / r["limit"], r["category"]))
    have = {r["category"] for r in rows}
    hints = suggest(conn, min(first, today.replace(day=1))) if hints else {}
    return {"month": month, "budgets": rows, "categories": BUDGET_CATEGORIES,
            "suggestions": [{"category": c, "limit": v} for c, v in sorted(hints.items(), key=lambda x: -x[1]) if c not in have]}
