from datetime import date

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field

from api.deps import DB, MONTH, write_lock
from api.models import Category
from core import budgets

router = APIRouter()


class Budget(BaseModel):
    category: Category
    limit: float | None = Field(None, ge=0, allow_inf_nan=False)


@router.get("/api/budgets")
def get_budgets(month: str | None = Query(None, pattern=MONTH), conn=DB):
    return budgets.get_budgets(conn, month or date.today().strftime("%Y-%m"))


@router.put("/api/budgets")
def put_budget(body: Budget, conn=DB):
    """Set one monthly limit; null or 0 removes it."""
    with write_lock:
        return {"category_budgets": budgets.set_budget(conn, body.category, body.limit)}
