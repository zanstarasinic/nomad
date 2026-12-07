from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from api.deps import DB, write_lock
from core import database, scheduler

router = APIRouter()


def get_settings_dict(conn):
    return {**{k: database.get_setting(conn, k) for k in database.DEFAULT_SETTINGS},
            "language": scheduler.get_text(conn, "language", "sl")}


class Settings(BaseModel):
    monthly_variable_target: float | None = Field(None, ge=0, allow_inf_nan=False)
    monthly_savings_target: float | None = Field(None, ge=0, allow_inf_nan=False)
    new_merchant_anomaly_threshold: float | None = Field(None, ge=0, allow_inf_nan=False)
    category_drift_min_eur: float | None = Field(None, ge=0, allow_inf_nan=False)
    language: Literal["sl", "en"] | None = None


@router.get("/api/settings")
def settings(conn=DB):
    return get_settings_dict(conn)


@router.put("/api/settings")
def put_settings(body: Settings, conn=DB):
    with write_lock, conn:
        conn.executemany("INSERT OR REPLACE INTO app_settings VALUES (?, ?)",
                         [(k, str(v)) for k, v in body.model_dump(exclude_none=True).items()])
    return get_settings_dict(conn)
