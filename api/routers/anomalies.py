from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from api.deps import DB, write_lock
from core import analytics, insights

router = APIRouter()


@router.get("/api/anomalies")
def anomalies(days: int = Query(60, ge=1, le=3650), conn=DB):
    """Each anomaly with a plain-language explanation and whether the owner marked it as fine."""
    ok = insights.acknowledged(conn)
    return [{**a, "acknowledged": a["id"] in ok, "explain": insights.explain(conn, a)} for a in analytics.detect_anomalies(conn, days)]


class Ack(BaseModel):
    id: str = Field(min_length=3, max_length=200)
    ok: bool = True


@router.post("/api/anomalies/ack")
def ack_anomaly(body: Ack, conn=DB):
    """'To je v redu': mark an anomaly as expected, or undo that (ok=false). Stored apart from transactions."""
    with write_lock:
        insights.set_acknowledged(conn, body.id, body.ok)
    return {"acknowledged": sorted(insights.acknowledged(conn))}


@router.get("/api/anomalies/bands")
def anomaly_bands(days: int = Query(60, ge=1, le=3650), conn=DB):
    return analytics.get_merchant_bands(conn, days)
