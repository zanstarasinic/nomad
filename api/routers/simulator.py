from fastapi import APIRouter
from pydantic import BaseModel

from api.deps import DB
from api.models import Category
from core import analytics

router = APIRouter()


class Simulation(BaseModel):
    category_weekly_reductions: dict[Category, float] = {}


@router.post("/api/simulator")
def simulator(body: Simulation, conn=DB):
    return analytics.simulate_what_if(conn, body.model_dump())
