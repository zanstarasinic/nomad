from datetime import date

from fastapi import APIRouter, Query

from api.deps import DB, MONTH, UNREVIEWED
from core import analytics, datamining

router = APIRouter()


@router.get("/api/overview")
def overview(month: str | None = Query(None, pattern=MONTH), conn=DB):
    month = month or date.today().strftime("%Y-%m")
    recent = conn.execute("""SELECT * FROM transactions t WHERE is_internal_transfer = 0 AND amount != 0
        AND substr(timestamp, 1, 7) = ? ORDER BY timestamp DESC, id DESC LIMIT 8""", (month,)).fetchall()
    return {
        "month": month,
        "safe_to_spend": analytics.get_safe_to_spend(conn),
        "fixed_vs_variable": analytics.get_fixed_vs_variable(conn, month),
        "burn_rate": analytics.get_burn_rate_and_rhythm(conn, month),
        "monte_carlo": datamining.run_monte_carlo_burn_rate(conn, month),
        "anomalies": analytics.detect_anomalies(conn)[:5],
        "recent": [dict(r) for r in recent],
        "unreviewed_count": conn.execute(f"SELECT COUNT(*) FROM transactions t WHERE {UNREVIEWED}").fetchone()[0],
        "accounts": [dict(r) for r in conn.execute(
            "SELECT id, name, source, consent_valid_until, current_balance, balance_updated_at FROM accounts ORDER BY id")],
    }


@router.get("/api/patterns")
def patterns(days: int = Query(90, ge=1, le=3650), conn=DB):
    rhythm = analytics.get_burn_rate_and_rhythm(conn, date.today().strftime("%Y-%m"), window=days)
    return {"days": days, "by_weekday": rhythm["by_weekday"], "by_hour": rhythm["by_hour"],
            "by_weekday_hour": rhythm["by_weekday_hour"],
            "exact_time_sample_count": rhythm["exact_time_sample_count"],
            "by_category": analytics.get_category_breakdown(conn, days),
            "category_comparison": analytics.get_category_comparison(conn)}


@router.get("/api/datamining/insights")
def datamining_insights(conn=DB):
    return datamining.insights(conn)


@router.get("/api/patterns/sankey")
def sankey(month: str | None = Query(None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$"), conn=DB):
    return analytics.get_cash_flow(conn, month or date.today().strftime("%Y-%m"))
