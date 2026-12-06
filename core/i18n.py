"""Slovenian / English for text the server writes: anomaly explanations, data-mining summaries, the morning summary.

The language is chosen per request (the app sends `X-Nomad-Lang`, otherwise the `language` setting) and per daily
job, and kept in a context variable, so deep helpers can call `t(sl, en)` without passing it around.
Stored data never changes: categories stay under their Slovenian names and only their label is translated.
"""
from contextvars import ContextVar
from datetime import date

LANGS = ("sl", "en")
_lang: ContextVar[str] = ContextVar("nomad_lang", default="sl")


def set_lang(value: str | None) -> None:
    _lang.set(value if value in LANGS else "sl")


def lang() -> str:
    return _lang.get()


def t(sl: str, en: str) -> str:
    return en if _lang.get() == "en" else sl


CATEGORY_EN = {
    "Trgovina / Vsakdan": "Groceries / Everyday", "Hrana zunaj": "Eating out", "Dostava": "Delivery",
    "Šport / Dodatki": "Sport / Supplements", "Najem športa": "Sports venues", "Prevoz": "Transport",
    "Naročnine": "Subscriptions", "Oblačila": "Clothing", "Elektronika": "Electronics",
    "Osebni nakupi / Oprema": "Personal / Gear", "Druženje / Zabava": "Going out / Fun", "Stave": "Betting",
    "Gotovina": "Cash", "Bančni stroški": "Bank fees", "P2P / Flik": "P2P / Flik", "Prihodki": "Income", "Ostalo": "Other",
}


def cat(name: str) -> str:
    """A category's label in the active language (stored values stay Slovenian)."""
    return CATEGORY_EN.get(name, name) if _lang.get() == "en" else name


def eur(v: float, decimals: int = 2) -> str:
    """€1.234,56 in Slovenian, €1,234.56 in English; minus sign for outflows."""
    s = f"{abs(v):,.{decimals}f}"
    if _lang.get() != "en":
        s = s.replace(",", " ").replace(".", ",").replace(" ", ".")
    return f"{'−' if v < 0 else ''}€{s}"


def num(x: float, decimals: int = 1) -> str:
    s = f"{x:.{decimals}f}"
    return s if _lang.get() == "en" else s.replace(".", ",")


MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
MONTHS_EN_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]


def day(d: date) -> str:
    """'6. 12.' or '6 Dec'."""
    return f"{d.day} {MONTHS_EN[d.month - 1]}" if _lang.get() == "en" else f"{d.day}. {d.month}."
