"""Import historical CSV exports.  python -m ingestion.csv_importer <file> <nlb|revolut>"""
import csv
import io
import sys
from pathlib import Path

from core import cleaner, database
from core.records import header_key, store_payloads

REVOLUT_COLUMNS = {"Type", "Product", "Started Date", "Completed Date", "Description",
                   "Amount", "Fee", "Currency", "State", "Balance"}


def decode(data: bytes) -> str:
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1250")


def read_rows(text: str, source: str) -> list[dict]:
    """Find the header (NLB may put account info above it) and return row dicts."""
    lines = text.splitlines(keepends=True)
    for i, line in enumerate(lines[:40]):
        delimiter = ";" if line.count(";") > line.count(",") else ","
        header = [h.strip() for h in next(csv.reader([line], delimiter=delimiter), [])]
        if source == "revolut":
            found = REVOLUT_COLUMNS <= set(header)
        else:
            keys = [header_key(h) for h in header]
            found = any(k.startswith("datum") for k in keys) and any(
                k.startswith(("znesek", "breme", "dobro")) for k in keys)
        if found:
            reader = csv.DictReader(io.StringIO("".join(lines[i + 1:]), newline=""),
                                    fieldnames=header, delimiter=delimiter)
            rows = []
            for row in reader:
                row.pop(None, None)
                if any((v or "").strip() for v in row.values()):
                    rows.append(row)
            return rows
    raise ValueError(f"no {source} header row found; is this the right bank and file?")


def import_csv(file_path_or_bytes, source: str, conn=None) -> dict:
    if source not in ("nlb", "revolut"):
        raise ValueError("source must be 'nlb' or 'revolut'")
    data = (file_path_or_bytes if isinstance(file_path_or_bytes, bytes)
            else Path(file_path_or_bytes).read_bytes())
    rows = read_rows(decode(data), source)
    own = conn is None
    conn = conn or database.connect()
    try:
        result = store_payloads(conn, source, rows)
        result.update(cleaner.rebuild_transactions(conn))
        return result
    finally:
        if own:
            conn.close()


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    print(import_csv(sys.argv[1], sys.argv[2]))
