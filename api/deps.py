"""Shared by the routers: database dependency, write lock and common SQL."""
from fastapi import Depends

from core import database

MONTH = r"^\d{4}-(0[1-9]|1[0-2])$"
write_lock = database.write_lock


def get_db():
    conn = database.connect()
    try:
        yield conn
    finally:
        conn.close()


DB = Depends(get_db)

# Needs a look: no rule recognised it and the user has not checked it.
UNREVIEWED = """(t.is_reviewed = 0 AND t.category = 'Ostalo' AND t.is_internal_transfer = 0
    AND t.amount != 0 AND t.merchant_clean NOT IN (SELECT merchant_clean FROM merchant_rules))"""
