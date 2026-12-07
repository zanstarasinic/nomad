import secrets
from datetime import date
from typing import Literal

from fastapi import APIRouter, Query
from fastapi.responses import HTMLResponse, Response

from api.deps import DB, MONTH
from core import export

router = APIRouter()
DAY = r"^\d{4}-\d{2}-\d{2}$"
# Real money data: never cached by the browser or a proxy, never indexed.
PRIVATE = {"Cache-Control": "no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff"}


@router.get("/api/export/months")
def export_months(conn=DB):
    return export.months(conn)


@router.get("/api/export.csv")
def export_csv(month: str | None = Query(None, pattern=MONTH), start: str | None = Query(None, alias="from", pattern=DAY),
               end: str | None = Query(None, alias="to", pattern=DAY), lang: Literal["sl", "en"] | None = None, conn=DB):
    """Transactions of a month (or from–to) as CSV; `lang` (or X-Nomad-Lang) picks headers and dialect. Read-only."""
    first, last, m = export.period(month, start, end)
    return Response(export.csv_text(conn, first, last), media_type="text/csv; charset=utf-8",
                    headers={**PRIVATE, "Content-Disposition": f'attachment; filename="{export.slug(first, last, m)}.csv"'})


@router.get("/api/export/report", response_class=HTMLResponse)
def export_report(month: str | None = Query(None, pattern=MONTH), start: str | None = Query(None, alias="from", pattern=DAY),
                  end: str | None = Query(None, alias="to", pattern=DAY), lang: Literal["sl", "en"] | None = None,
                  print_: bool = Query(False, alias="print"), conn=DB):
    """Standalone print-ready HTML report (A4); `print=1` opens the print dialog, where it is saved as PDF."""
    first, last, m = export.period(month, start, end)
    nonce = secrets.token_urlsafe(16)
    csp = (f"default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; script-src 'nonce-{nonce}'; "
           "base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
    return HTMLResponse(export.report_html(conn, first, last, m, print_, date.today(), nonce),
                        headers={**PRIVATE, "Content-Security-Policy": csp})
