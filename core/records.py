"""Raw layer: turn bank payloads into uniform records and store them exactly once.

Parsing lives here, not in the importers, so `transactions` can be rebuilt from
`raw_transactions` without contacting a bank or re-reading a file.
"""
import hashlib
import json
import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone

# The brief says "BOOKED"; Enable Banking's live API sends the ISO 20022 code "BOOK".
BOOKED = {"BOOKED", "BOOK"}


@dataclass
class Record:
    source: str
    timestamp: str
    has_exact_time: int
    amount: float
    description: str
    channel: str               # 'api' | 'csv'
    external_id: str
    repeatable: bool = False   # id is a content hash, so genuine twins would collide
    match_date: str = ""       # date used to spot the CSV/API copy of one purchase

    @property
    def match_key(self):
        return self.match_date or self.timestamp[:10], round(self.amount, 2)


def sha(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def tx_code(external_id: str) -> str:
    digest = external_id if re.fullmatch(r"[0-9a-f]{64}", external_id) else sha(external_id)
    return f"TXN-{digest[:8].upper()}"


def squash(text) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def header_key(text) -> str:
    """'Prejemnik / Plačnik' -> 'prejemnikplacnik'."""
    plain = unicodedata.normalize("NFKD", str(text or "")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", plain.lower())


def find_column(row, *names):
    """Value of the first column matching a name: exact match first, then prefix."""
    keys = {header_key(k): v for k, v in row.items() if k}
    for name in names:
        if name in keys:
            return keys[name]
    for name in names:
        for key, value in keys.items():
            if key.startswith(name):
                return value
    return None


def parse_number(text) -> float:
    """Slovenian '1.234,56' plus plain '1234.56'."""
    s = re.sub(r"[\s €]|EUR", "", str(text or "")).replace("−", "-")
    if "," in s and s.rfind(",") > s.rfind("."):
        s = s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", "")
    elif re.fullmatch(r"[+-]?\d{1,3}(\.\d{3})+", s):
        s = s.replace(".", "")
    value = float(s)
    if value != value or abs(value) == float("inf"):
        raise ValueError(f"not a number: {text!r}")
    return value


def parse_date(text) -> str:
    s = squash(text).replace(". ", ".")
    for fmt in ("%d.%m.%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(s[:10].strip(), fmt).strftime("%Y-%m-%dT00:00:00")
        except ValueError:
            pass
    raise ValueError(f"unknown date: {text!r}")


def parse_api(source, p) -> Record | None:
    """Enable Banking transaction. None = deliberately ignored."""
    money = p["transaction_amount"]
    if str(p.get("status", "")).upper() not in BOOKED or money.get("currency", "EUR") != "EUR":
        return None
    direction = p["credit_debit_indicator"]
    if direction not in ("DBIT", "CRDT"):
        raise ValueError(f"unknown credit_debit_indicator: {direction!r}")
    amount = abs(float(money["amount"])) * (-1 if direction == "DBIT" else 1)
    party = (p.get("creditor") if direction == "DBIT" else p.get("debtor")) or {}
    remittance = p.get("remittance_information") or []
    if isinstance(remittance, str):
        remittance = [remittance]
    parts = []
    for part in [*remittance, party.get("name")]:
        part = squash(part)
        if part and part not in parts:
            parts.append(part)
    description = " ".join(parts) or "Neznano"
    booked = p.get("booking_date") or p.get("transaction_date") or p.get("value_date")
    if not booked:
        raise ValueError("transaction without a date")
    exact = int(source == "revolut" and "T" in booked)
    stamp = booked[:19] if exact else f"{booked[:10]}T00:00:00"
    datetime.fromisoformat(stamp)
    ref = p.get("entry_reference")
    ext = ref or sha(f"{source}|{booked[:10]}|{amount:.2f}|{description}")
    return Record(source, stamp, exact, amount, description, "api", str(ext), not ref,
                  # Revolut: value_date is the CSV's Completed Date; booking_date is not.
                  str(p.get("value_date") or "")[:10] if source == "revolut" else "")


def parse_revolut_csv(p) -> Record | None:
    if squash(p["State"]).upper() != "COMPLETED" or squash(p["Currency"]).upper() != "EUR":
        return None
    completed = squash(p["Completed Date"])
    stamp = datetime.fromisoformat(completed).strftime("%Y-%m-%dT%H:%M:%S")
    net = round(float(p["Amount"]) - float(p.get("Fee") or 0), 2)
    description = squash(p["Description"])
    # Balance is part of the hash, so genuine twins already differ.
    ext = sha(f"revolut|{completed}|{net:.2f}|{description}|{p['Balance']}")
    return Record("revolut", stamp, 1, net, description, "csv", ext)


def parse_nlb_csv(p) -> Record | None:
    currency = squash(find_column(p, "valuta")).upper()
    if re.fullmatch(r"[A-Z]{3}", currency) and currency != "EUR":
        return None
    stamp = parse_date(find_column(p, "datumknjizenja", "datum"))
    debit, credit = squash(find_column(p, "breme")), squash(find_column(p, "dobro"))
    if debit and parse_number(debit):
        amount = -abs(parse_number(debit))
    elif credit and parse_number(credit):
        amount = abs(parse_number(credit))
    else:
        amount = parse_number(find_column(p, "znesek"))
    parts = [squash(find_column(p, "namen")),
             squash(find_column(p, "prejemnikplacnik", "prejemnik", "placnik", "naziv"))]
    description = " ".join(x for x in parts if x) or "Neznano"
    ext = sha(f"nlb|{stamp[:10]}|{amount:.2f}|{description}")
    return Record("nlb", stamp, 0, amount, description, "csv", ext, True)


def parse_payload(source, payload) -> Record | None:
    if "transaction_amount" in payload:
        return parse_api(source, payload)
    return parse_revolut_csv(payload) if source == "revolut" else parse_nlb_csv(payload)


def store_payloads(conn, source, payloads) -> dict:
    """Save one import batch. Safe to repeat with the same or overlapping data.

    The same purchase can arrive through both CSV and API under different ids. One copy
    stays BOOKED, the other is kept as DUPLICATE so it is never counted twice. Matching is
    one-to-one on (date, amount), so two real identical purchases both survive.
    """
    result = {"imported": 0, "duplicates": 0, "ignored": 0, "errors": []}
    known = set()
    booked = defaultdict(list)     # (channel, key) -> unmatched BOOKED raw ids
    dup_count = Counter()          # (channel, key) -> DUPLICATE rows
    for r in conn.execute("SELECT * FROM raw_transactions WHERE source = ? ORDER BY id", (source,)):
        known.add(r["external_id"])
        rec = parse_payload(source, json.loads(r["raw_payload"]))
        if r["booking_status"] == "DUPLICATE":
            dup_count[rec.channel, rec.match_key] += 1
        else:
            booked[rec.channel, rec.match_key].append(r["id"])
    for (channel, key), n in dup_count.items():   # those BOOKED rows already have a twin
        other = booked["csv" if channel == "api" else "api", key]
        del other[:n]

    seen = Counter()
    with conn:
        for i, payload in enumerate(payloads, 1):
            try:
                rec = parse_payload(source, payload)
            except (KeyError, ValueError, TypeError, AttributeError) as e:
                result["errors"].append(f"row {i}: {type(e).__name__}: {e}")
                continue
            if rec is None:
                result["ignored"] += 1
                continue
            ext = rec.external_id
            if rec.repeatable:     # 2nd identical same-day purchase gets its own stable id
                seen[ext] += 1
                if seen[ext] > 1:
                    ext = sha(f"{ext}|#{seen[ext]}")
            elif ext not in known and conn.execute(
                    "SELECT 1 FROM raw_transactions WHERE external_id = ? AND source != ?",
                    (ext, source)).fetchone():
                ext = f"{source}|{ext}"   # two banks used the same reference
            if ext in known:
                result["duplicates"] += 1
                continue
            known.add(ext)
            twins = booked["csv" if rec.channel == "api" else "api", rec.match_key]
            twin = twins.pop(0) if twins else None
            # A Revolut CSV row has the exact time, so it replaces its API twin.
            replaces = twin is not None and source == "revolut" and rec.channel == "csv"
            status = "DUPLICATE" if twin is not None and not replaces else "BOOKED"
            new_id = conn.execute(
                "INSERT INTO raw_transactions (source, external_id, booking_status, raw_payload,"
                " imported_at) VALUES (?, ?, ?, ?, ?)",
                (source, ext, status, json.dumps(payload, ensure_ascii=False),
                 datetime.now(timezone.utc).isoformat(timespec="seconds"))).lastrowid
            if replaces:
                conn.execute("UPDATE raw_transactions SET booking_status='DUPLICATE' WHERE id=?", (twin,))
                conn.execute("UPDATE transactions SET raw_id=? WHERE raw_id=?", (new_id, twin))
            if twin is None:
                booked[rec.channel, rec.match_key].append(new_id)
            result["duplicates" if twin is not None else "imported"] += 1
    return result
