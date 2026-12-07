from fastapi import APIRouter, Query

from api.deps import DB
from core import review

router = APIRouter()


@router.get("/api/review")
def get_review(year: int | None = Query(None, ge=2000, le=2100), conn=DB):
    """Year in review; default: this year (or the latest with data). `years` lists the years to switch to."""
    return review.year_review(conn, year)
