"""Export one month (or a date range): a CSV for spreadsheets and a printable HTML report (save as PDF from the browser).

No new spending definitions: totals come from `analytics` (category_totals, income_total, burn rate), `budgets` and
`goals.savings_moves`, so the report matches Overview, Budgets and Year in review for the same month.

CSV: one row per transaction, ordered by time. A split receipt becomes one row per part (same `tx_code`, column
`split` = "1/2", "2/2"); `effective_amount` is the part, `amount` the part's share of the bank amount (the last part
takes the rounding remainder), so both columns still add up to the transactions' totals. Excel-friendly: UTF-8 BOM;
Slovenian = `;` and decimal comma, English = `,` and decimal point; amounts are plain numbers (no thousands separator),
dates ISO. Text cells starting with = + - @ tab or CR get a leading ' (formula injection).
"""
import base64
import csv
import io
from collections import Counter, defaultdict
from datetime import date
from html import escape
from pathlib import Path

from core import analytics, budgets, goals
from core.database import P2P, get_setting
from core.i18n import cat, eur, lang, t
from core.review import MONTHS_EN_FULL, MONTHS_SL_FULL, NOT_MERCHANT

ROOT = Path(__file__).resolve().parent.parent
FONT_DIRS = (ROOT / "frontend" / "dist" / "fonts", ROOT / "frontend" / "public" / "fonts")
RISKY = ("=", "+", "-", "@", "\t", "\r")


def period(month: str | None, start: str | None, end: str | None, today: date | None = None) -> tuple[date, date, str | None]:
    """(first, last, month or None). A month wins; else from/to (both needed); else this month."""
    if month or not (start or end):
        month = month or (today or date.today()).strftime("%Y-%m")
        if not 1970 <= int(month[:4]) <= 2100:
            raise ValueError("month out of range")
        return *analytics.month_bounds(month), month
    if not (start and end):
        raise ValueError("from and to are both needed")
    a, b = date.fromisoformat(start), date.fromisoformat(end)
    if a.year < 1970 or b.year > 2100:   # the analytics helpers step past the end date; year 9999 would overflow
        raise ValueError("date out of range")
    if a > b:
        raise ValueError("from is after to")
    if (b - a).days > 3700:
        raise ValueError("range too long")
    return a, b, None


def slug(first: date, last: date, month: str | None) -> str:
    return f"nomad-{month}" if month else f"nomad-{first.isoformat()}_{last.isoformat()}"


def months(conn) -> list[str]:
    """Months with transactions, newest first."""
    return [r[0] for r in conn.execute("SELECT DISTINCT substr(timestamp, 1, 7) FROM transactions ORDER BY 1 DESC")]


def _rows(conn, first: date, last: date):
    return conn.execute("""SELECT * FROM transactions WHERE substr(timestamp, 1, 10) BETWEEN ? AND ?
        ORDER BY timestamp, id""", (first.isoformat(), last.isoformat())).fetchall()


def _splits(conn) -> dict[int, list]:
    out = defaultdict(list)
    for s in conn.execute("SELECT * FROM transaction_splits ORDER BY id"):
        out[s["parent_transaction_id"]].append(s)
    return out


def _safe(v) -> str:
    s = "" if v is None else str(v)
    # Also " =1+1": some spreadsheets trim leading whitespace before deciding a cell is a formula.
    return "'" + s if s.startswith(RISKY) or s.lstrip().startswith(RISKY) else s


def _bank(source: str) -> str:
    return "NLB" if source == "nlb" else "Revolut"


def csv_text(conn, first: date, last: date) -> str:
    sl = lang() != "en"
    yes, no = t("da", "yes"), t("ne", "no")
    number = (lambda v: f"{v:.2f}".replace(".", ",")) if sl else (lambda v: f"{v:.2f}")
    fixed = analytics._fixed_merchants(conn)
    splits = _splits(conn)
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";" if sl else ",", lineterminator="\r\n")
    w.writerow([t("datum", "date"), t("čas", "time"), t("račun", "account"), t("trgovec", "merchant"), t("opis", "description"),
                t("kategorija", "category"), "category_key", t("znesek", "amount"), t("efektivni znesek", "effective amount"),
                t("valuta", "currency"), t("fiksno", "fixed"), t("interni prenos", "internal transfer"), t("pregledano", "reviewed"),
                t("razdelitev", "split"), t("opomba", "note"), t("koda", "code")])
    for r in _rows(conn, first, last):
        flags = [yes if analytics.is_fixed(r, fixed) else no, yes if r["is_internal_transfer"] else no, yes if r["is_reviewed"] else no]
        parts = splits.get(r["id"]) or [None]
        left = r["amount"]
        for i, s in enumerate(parts):
            category = s["category"] if s else r["category"]
            eff = s["amount"] if s else r["effective_amount"]
            if s and i < len(parts) - 1:
                amt = round(r["amount"] * s["amount"] / r["effective_amount"], 2) if r["effective_amount"] else 0.0
                left -= amt
            else:
                amt = round(left, 2)
            w.writerow([r["timestamp"][:10], r["timestamp"][11:16] if r["has_exact_time"] else "", _bank(r["source"]),
                        _safe(r["merchant_clean"]), _safe(r["raw_description"]), _safe(cat(category)), _safe(category),
                        number(amt), number(eff), _safe(r["currency"]), *flags,
                        f"{i + 1}/{len(parts)}" if s else "", _safe(s["note"]) if s else "", _safe(r["tx_code"])])
    return "﻿" + buf.getvalue()


# --- report -------------------------------------------------------------------------

def summary(conn, first: date, last: date, month: str | None, today: date | None = None) -> dict:
    """Every figure of the report, from the shared analytics helpers."""
    today = today or date.today()
    totals = analytics.category_totals(conn, first, last)
    spent = round(sum(totals.values()), 2)
    income = round(analytics.income_total(conn, first, last), 2)
    variable = (analytics.get_burn_rate_and_rhythm(conn, month, today)["actual_total"] if month
                else round(sum(x["spend"] for x in analytics._variable(conn, first, last)), 2))
    out_rows = analytics._outflows(conn, first, last)
    shops = [x for x in out_rows if x["category"] not in NOT_MERCHANT]
    money, visits = defaultdict(float), Counter()
    for x in shops:
        money[x["merchant_clean"]] += x["spend"]; visits[x["merchant_clean"]] += 1
    names = {s["merchant_clean"] for s in analytics.detect_subscriptions(conn, last, include_inactive=True)}
    subs = [{"date": x["timestamp"][:10], "merchant": x["merchant_clean"], "amount": round(x["spend"], 2)}
            for x in out_rows if x["merchant_clean"] in names and x["effective_amount"] < -0.50 and x["category"] != P2P]
    return {
        "from": first.isoformat(), "to": last.isoformat(), "month": month,
        "spent": spent, "income": income, "net": round(income - spent, 2), "variable": round(variable, 2),
        "limit": get_setting(conn, "monthly_variable_target") if month else None,
        "savings": round(sum(m["amount"] for m in goals.savings_moves(conn, last, first)), 2),
        "savings_target": get_setting(conn, "monthly_savings_target") if month else None,
        "categories": [{"category": c, "total": round(v, 2), "pct": round(v / spent * 100, 1) if spent else 0.0}
                       for c, v in sorted(totals.items(), key=lambda x: (-x[1], x[0])) if round(v, 2)],
        "budgets": budgets.get_budgets(conn, month, today, hints=False)["budgets"] if month else [],
        "subscriptions": subs,
        "merchants": [{"merchant": m, "total": round(money[m], 2), "visits": visits[m]}
                      for m in sorted(money, key=lambda k: (-money[k], k))[:8]],
    }


def _font() -> str:
    faces = []
    for name, rng in (("latin", "U+0000-00FF, U+2000-206F, U+20AC, U+2212"), ("latin-ext", "U+0100-02BA, U+1E00-1E9F")):
        for d in FONT_DIRS:
            f = d / f"PressStart2P-{name}.woff2"
            if f.exists():
                faces.append(f"@font-face{{font-family:'PX';src:url(data:font/woff2;base64,{base64.b64encode(f.read_bytes()).decode()}) format('woff2');unicode-range:{rng}}}")
                break
    return "".join(faces)


def _title(first: date, last: date, month: str | None) -> str:
    if month:
        return f"{MONTHS_EN_FULL[first.month - 1]} {first.year}" if lang() == "en" else f"{MONTHS_SL_FULL[first.month - 1]} {first.year}"
    fmt = (lambda d: d.strftime("%-d %b %Y")) if lang() == "en" else (lambda d: f"{d.day}. {d.month}. {d.year}")
    return f"{fmt(first)} – {fmt(last)}"


def _d(iso: str) -> str:
    d = date.fromisoformat(iso[:10])
    return f"{d.day:02d}/{d.month:02d}" if lang() == "en" else f"{d.day}. {d.month}."


CSS = """
:root{--ink:#15133A;--muted:#5D5A86;--line:#DCDAEE;--soft:#F4F3FB;--cyan:#0AA9B5;--yellow:#F2B705;--green:#0E9F4F;--mag:#D61F7F;--orange:#E06A00}
*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:#fff;color:var(--ink);font:13px/1.45 -apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif}
main{max-width:186mm;margin:0 auto;padding:24px 16px 48px}
.px{font-family:'PX',ui-monospace,Menlo,monospace;font-weight:400;letter-spacing:0}
.num{font-variant-numeric:tabular-nums;font-weight:600;white-space:nowrap}
header{display:flex;align-items:center;gap:14px;padding-bottom:14px;border-bottom:4px solid var(--ink);margin-bottom:18px}
header .brand{display:flex;align-items:center;gap:10px}header .brand span{font-size:15px}
header .what{margin-left:auto;text-align:right}header h1{margin:0;font-size:14px;line-height:1.4;text-transform:uppercase}
header p{margin:4px 0 0;color:var(--muted);font-size:11px}
.tiles{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-bottom:8px}
.tile{border:2px solid var(--ink);box-shadow:4px 4px 0 var(--ink);padding:10px 12px;min-width:0}
.tile b{display:block;font-size:8px;text-transform:uppercase;color:var(--muted);margin-bottom:8px;line-height:1.4}
.tile .v{font-size:15px}.tile small{display:block;color:var(--muted);font-size:11px;margin-top:4px}
.bar{height:8px;background:var(--soft);margin-top:7px;position:relative}.bar i{position:absolute;inset:0 auto 0 0;background:var(--c,var(--cyan))}
h2{font-size:10px;text-transform:uppercase;margin:26px 0 10px;display:flex;align-items:center;gap:8px;break-after:avoid}
h2:before{content:'';width:8px;height:8px;background:var(--cyan);box-shadow:3px 3px 0 var(--yellow)}
table{width:100%;border-collapse:collapse}thead{display:table-header-group}
th{font-weight:600;font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);text-align:left;padding:6px 8px;border-bottom:2px solid var(--ink)}
td{padding:5px 8px;border-bottom:1px solid var(--line);vertical-align:top}tr{break-inside:avoid}
.r{text-align:right}.mut{color:var(--muted)}.in{color:var(--green)}.share{width:34%}.share .bar{margin:5px 0 0}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:0 22px}.cols>section{min-width:0}
.tx td{font-size:11.5px;padding:4px 6px}.tx th{padding:5px 6px}.tx .m{max-width:62mm;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tag{font-size:9px;border:1px solid currentColor;padding:0 3px;margin-left:4px;color:var(--muted);text-transform:uppercase}
.ok{--c:var(--green)}.ahead{--c:var(--yellow)}.over{--c:var(--mag)}.empty{color:var(--muted);padding:6px 0}
.bar-top{display:flex;justify-content:flex-end;margin-bottom:14px}.print{font:10px 'PX',monospace;background:#2CE8F5;color:#0B0A1F;border:0;padding:12px 14px;box-shadow:4px 4px 0 #15133A;cursor:pointer;min-height:44px}
footer{margin-top:28px;padding-top:10px;border-top:2px solid var(--line);color:var(--muted);font-size:10px;display:flex;justify-content:space-between}
@media (max-width:640px){.tiles{grid-template-columns:1fr 1fr}.cols{grid-template-columns:1fr}.tx .m{max-width:30vw}.tx th:nth-child(4),.tx td:nth-child(4){display:none}.share{width:22%}main{overflow-x:hidden}header{flex-wrap:wrap}header .what{margin-left:0;text-align:left;width:100%}}
@page{size:A4;margin:14mm 12mm 16mm}
@page{@bottom-right{content:counter(page) ' / ' counter(pages);font:9px -apple-system,Helvetica,sans-serif;color:#5D5A86}}
@media print{main{max-width:none;padding:0}.bar-top{display:none}.tile{box-shadow:3px 3px 0 var(--ink)}h2{margin-top:18px}td{padding:4px 8px}}
"""

LOGO = ('<svg width="24" height="24" viewBox="0 0 14 14" role="img" aria-label="NOMAD" shape-rendering="crispEdges">'
        '<path fill="#15133A" d="M4 1h6v2H4zM2 3h2v2H2zM1 5h2v4H1zM2 9h2v2H2zM4 11h6v2H4z"/><path fill="#FF8A1F" d="M11 4h2v6h-2z"/></svg>')


def report_html(conn, first: date, last: date, month: str | None, auto_print: bool = False, today: date | None = None,
                nonce: str = "") -> str:
    """`nonce` = the CSP script nonce sent with the page (no inline handlers, so the CSP needs no 'unsafe-inline' script)."""
    today = today or date.today()
    s = summary(conn, first, last, month, today)
    e = escape
    title = _title(first, last, month)
    pct = lambda v, whole: max(0.0, min(100.0, v / whole * 100)) if whole else 0.0

    def tile(label, value, note="", bar=None, cls=""):
        b = f'<div class="bar {cls}"><i style="width:{bar:.1f}%"></i></div>' if bar is not None else ""
        return f'<div class="tile"><b class="px">{e(label)}</b><span class="num v">{e(value)}</span>{b}<small>{e(note)}</small></div>'

    tiles = [tile(t("Porabljeno", "Spent"), eur(s["spent"]), t("vse kategorije, brez prenosov", "all categories, no transfers")),
             tile(t("Prihodki", "Income"), eur(s["income"]), t("brez prenosov med računi", "no transfers between accounts")),
             tile(t("Neto", "Net"), ("+" if s["net"] > 0 else "") + eur(s["net"]), t("prihodki − porabljeno", "income − spent"))]
    if s["limit"]:
        over = s["variable"] > s["limit"]
        tiles.append(tile(t("Mesečna meja", "Monthly limit"), f'{eur(s["variable"], 0)} / {eur(s["limit"], 0)}',
                          t("prekoračeno za ", "over by ") + eur(s["variable"] - s["limit"], 0) if over else t("ostane ", "left ") + eur(s["limit"] - s["variable"], 0),
                          pct(s["variable"], s["limit"]), "over" if over else "ok"))
    else:
        tiles.append(tile(t("Spremenljivi stroški", "Variable spending"), eur(s["variable"]), t("brez naročnin", "bills left out")))
    savings = tile(t("Varčevanje", "Savings"), eur(s["savings"]),
                   (t("cilj ", "target ") + eur(s["savings_target"], 0)) if s["savings_target"] else "TRADING 212",
                   pct(s["savings"], s["savings_target"]) if s["savings_target"] else None, "ok")

    cats = "".join(f'<tr><td>{e(cat(c["category"]))}</td><td class="share"><div class="bar"><i style="width:{pct(c["total"], s["categories"][0]["total"]):.1f}%"></i></div></td>'
                   f'<td class="r num">{e(eur(c["total"]))}</td><td class="r mut num">{c["pct"]:.0f} %</td></tr>' for c in s["categories"])
    cat_table = (f'<table><thead><tr><th>{t("Kategorija", "Category")}</th><th></th><th class="r">{t("Znesek", "Amount")}</th><th class="r">{t("Delež", "Share")}</th></tr></thead><tbody>{cats}</tbody></table>'
                 if cats else f'<p class="empty">{t("V tem obdobju ni porabe.", "No spending in this period.")}</p>')
    status_word = {"ok": t("V REDU", "OK"), "ahead": t("POZOR", "WATCH"), "over": t("PREKORAČENO", "OVER")}
    budget_html = "".join(f'<tr class="{b["status"]}"><td>{e(cat(b["category"]))}</td><td class="share"><div class="bar"><i style="width:{pct(b["spent"], b["limit"]):.1f}%"></i></div></td>'
                          f'<td class="r num">{e(eur(b["spent"]))} / {e(eur(b["limit"], 0))}</td><td class="r"><span class="tag">{status_word[b["status"]]}</span></td></tr>' for b in s["budgets"])
    subs_html = "".join(f'<tr><td class="mut num">{_d(x["date"])}</td><td>{e(x["merchant"])}</td><td class="r num">{e(eur(x["amount"]))}</td></tr>' for x in s["subscriptions"])
    merch_html = "".join(f'<tr><td>{e(m["merchant"])}</td><td class="r mut num">{m["visits"]}×</td><td class="r num">{e(eur(m["total"]))}</td></tr>' for m in s["merchants"])

    splits = _splits(conn)
    tx_rows = []
    for r in _rows(conn, first, last):
        v = r["effective_amount"]
        parts = splits.get(r["id"])
        label = (t("Prenos", "Transfer") if r["is_internal_transfer"] else
                 t("Razdeljeno: ", "Split: ") + ", ".join(cat(p["category"]) for p in parts) if parts else cat(r["category"]))
        orig = f'<div class="mut" style="font-size:10px">{t("prvotno", "originally")} {e(eur(r["amount"]))}</div>' if abs(r["amount"] - v) > 0.004 else ""
        tx_rows.append(f'<tr><td class="mut num">{_d(r["timestamp"])}{(" " + r["timestamp"][11:16]) if r["has_exact_time"] else ""}</td>'
                       f'<td class="m" title="{e(r["raw_description"])}">{e(r["merchant_clean"])}</td><td class="mut">{e(label)}</td>'
                       f'<td class="mut">{_bank(r["source"])}</td><td class="r num {"in" if v > 0 and not r["is_internal_transfer"] else ""}">{"+" if v > 0 else ""}{e(eur(v))}{orig}</td></tr>')
    tx_table = (f'<table class="tx"><thead><tr><th>{t("Datum", "Date")}</th><th>{t("Trgovec", "Merchant")}</th><th>{t("Kategorija", "Category")}</th>'
                f'<th>{t("Račun", "Account")}</th><th class="r">{t("Znesek", "Amount")}</th></tr></thead><tbody>{"".join(tx_rows)}</tbody></table>'
                if tx_rows else f'<p class="empty">{t("Ni transakcij.", "No transactions.")}</p>')

    def section(head, body, empty):
        return f'<section><h2 class="px">{e(head)}</h2>{body if body else f"<p class=empty>{e(empty)}</p>"}</section>'

    small_table = lambda rows, heads: f'<table><thead><tr>{heads}</tr></thead><tbody>{rows}</tbody></table>' if rows else ""
    budgets_sec = section(t("Proračuni", "Budgets"), small_table(budget_html, f'<th>{t("Kategorija", "Category")}</th><th></th><th class="r">{t("Porabljeno", "Spent")}</th><th class="r">{t("Stanje", "Status")}</th>'), "") if budget_html else ""
    script = (f'<script nonce="{e(nonce)}">document.getElementById("print").addEventListener("click",()=>print());'
              + ("addEventListener('load',()=>setTimeout(()=>print(),300));" if auto_print else "") + "</script>")
    made = today.strftime("%-d %b %Y") if lang() == "en" else f"{today.day}. {today.month}. {today.year}"
    return f"""<!doctype html><html lang="{lang()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>NOMAD · {e(title)}</title><style>{_font()}{CSS}</style></head><body>
<main><div class="bar-top"><button class="print" id="print" type="button">{t("NATISNI / PDF", "PRINT / PDF")}</button></div>
<header><div class="brand">{LOGO}<span class="px">NOMAD</span></div><div class="what"><h1 class="px">{e(title)}</h1>
<p>{t("Mesečno poročilo", "Monthly report") if month else t("Poročilo za obdobje", "Report for a period")} · NLB + Revolut · {len(tx_rows)} {t("transakcij", "transactions")}</p></div></header>
<div class="tiles">{"".join(tiles)}{savings}</div>
<section><h2 class="px">{t("Kategorije", "Categories")}</h2>{cat_table}</section>
{budgets_sec}<div class="cols">{section(t("Naročnine", "Subscriptions"), small_table(subs_html, f'<th>{t("Datum", "Date")}</th><th>{t("Trgovec", "Merchant")}</th><th class="r">{t("Znesek", "Amount")}</th>'), t("V tem obdobju ni plačanih naročnin.", "No subscriptions charged in this period."))}
{section(t("Največ porabljeno pri", "Top merchants"), small_table(merch_html, f'<th>{t("Trgovec", "Merchant")}</th><th class="r">{t("Nakupi", "Visits")}</th><th class="r">{t("Znesek", "Amount")}</th>'), t("Ni nakupov.", "No purchases."))}
</div>
<section class="tx-sec"><h2 class="px">{t("Vse transakcije", "All transactions")}</h2>{tx_table}</section>
<footer><span>NOMAD · Explore. Discover. Understand.</span><span>{t("Ustvarjeno", "Made")} {made}</span></footer>
</main>{script}</body></html>"""
