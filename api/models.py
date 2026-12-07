"""Request models used by more than one router."""
from typing import Literal

from pydantic import BaseModel, Field

from core import database

Category = Literal[tuple(database.CATEGORIES)]


class Merchant(BaseModel):
    merchant_clean: str = Field(min_length=1)
