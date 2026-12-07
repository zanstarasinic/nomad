from fastapi import APIRouter, HTTPException

from api.deps import DB, write_lock
from api.models import Merchant
from core import analytics

router = APIRouter()


@router.get("/api/subscriptions")
def subscriptions(conn=DB):
    subs = analytics.detect_subscriptions(conn)
    shown = {s["merchant_clean"] for s in subs}
    hidden = [s for s in analytics.detect_subscriptions(conn, include_hidden=True)
              if s["merchant_clean"] in analytics.hidden_subscriptions(conn) and s["merchant_clean"] not in shown]
    return {"subscriptions": subs, "annualized_total": round(sum(s["annualized_cost"] for s in subs), 2),
            "monthly_total": round(sum(s["monthly_equivalent"] for s in subs), 2),
            "price_hikes": [s for s in subs if s["price_hike"]], "hidden": hidden}


@router.post("/api/subscriptions/hide")
def hide_subscription(body: Merchant, conn=DB):
    """Not a subscription: no longer counted as a bill. Undo with /api/subscriptions/restore."""
    with write_lock:
        if not conn.execute("SELECT 1 FROM transactions WHERE merchant_clean = ?", (body.merchant_clean,)).fetchone():
            raise HTTPException(404, "Merchant not found")
        analytics.set_hidden_subscription(conn, body.merchant_clean, True)
    return {"hidden": sorted(analytics.hidden_subscriptions(conn))}


@router.post("/api/subscriptions/restore")
def restore_subscription(body: Merchant, conn=DB):
    with write_lock:
        analytics.set_hidden_subscription(conn, body.merchant_clean, False)
    return {"hidden": sorted(analytics.hidden_subscriptions(conn))}
