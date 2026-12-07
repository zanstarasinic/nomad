"""Enable Banking (PSD2) client.

  python -m ingestion.enable_banking connect nlb|revolut
  python -m ingestion.enable_banking sync
"""
import os
import secrets
import sys
import time
from datetime import date, datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import json
import logging

import jwt
import requests
from dotenv import load_dotenv

from core import cleaner, config, database
from core.i18n import t
from core.records import store_payloads

log = logging.getLogger("nomad.sync")

API = "https://api.enablebanking.com"
BANKS = {"nlb": ("SI", "nlb"), "revolut": ("LT", "revolut")}


class EnableBankingError(RuntimeError):
    pass


def reason(error: str) -> str:
    """The bank's raw error in one plain sentence the owner can act on."""
    e = error.lower()
    if "http 429" in e or "rate" in e and "limit" in e:
        return t("Banka je omejila število osvežitev (PSD2 dovoli le nekaj na dan). Poskusi znova jutri.",
                 "The bank limited refreshes (PSD2 allows only a few a day). Try again tomorrow.")
    if any(k in e for k in ("http 401", "http 403", "consent", "expired", "session")):
        return t("Dostop do banke je potekel ali bil preklican. Ponovno poveži banko.",
                 "Bank access expired or was revoked. Reconnect the bank.")
    if "network error" in e or "timed out" in e or "timeout" in e:
        return t("Strežnik banke ni dosegljiv. Poskusi znova kasneje.", "The bank could not be reached. Try again later.")
    if any(f"http {c}" in e for c in (500, 502, 503, 504)):
        return t("Banka ima trenutno težave. Poskusi znova kasneje.", "The bank is having problems right now. Try again later.")
    if "eb_app_id" in e or "private key" in e:
        return t("Nastavitev Enable Banking manjka (.env ali ključ).", "Enable Banking setup is missing (.env or key).")
    return t("Banka je vrnila napako.", "The bank returned an error.")


def make_jwt(app_id: str, private_key: str | bytes) -> str:
    now = int(time.time())
    return jwt.encode(
        {"iss": "enablebanking.com", "aud": "api.enablebanking.com", "iat": now, "exp": now + 3600},
        private_key, algorithm="RS256", headers={"typ": "JWT", "kid": app_id})


class Client:
    def __init__(self, app_id=None, private_key=None, http=None):
        load_dotenv(database.ROOT / ".env")
        self.app_id = app_id or os.getenv("EB_APP_ID")
        if not self.app_id:
            raise EnableBankingError("EB_APP_ID is missing from .env")
        if private_key is None:
            path = config.private_key_path()
            if not path.exists():
                raise EnableBankingError(f"private key not found: {path}")
            private_key = path.read_bytes()
        self.private_key = private_key
        self.http = http or requests.Session()

    def call(self, method, path, **kwargs):
        headers = {"Authorization": f"Bearer {make_jwt(self.app_id, self.private_key)}"}
        try:
            r = self.http.request(method, API + path, headers=headers, timeout=60, **kwargs)
        except requests.RequestException as e:
            raise EnableBankingError(f"network error: {e}") from e
        if r.status_code >= 400:
            raise EnableBankingError(f"{method} {path}: HTTP {r.status_code}: {r.text[:300]}")
        return r.json()

    def balances(self, uid):
        return self.call("GET", f"/accounts/{uid}/balances").get("balances", [])

    def transactions(self, uid, date_from: date, today: date | None = None):
        """All transactions since date_from.

        NLB can cut a long range short without a continuation_key, so when the answer ends
        well before today we ask again from its last day. That day is taken only from the
        second answer, which keeps repeats out.
        """
        recent = (today or date.today()) - timedelta(days=3)
        start = date_from
        while True:
            items = list(self._window(uid, start))
            days = [date.fromisoformat(t["booking_date"][:10]) for t in items if t.get("booking_date")]
            last = max(days, default=start)
            if last <= start or last >= recent:
                yield from items
                return
            yield from (t for t in items if (t.get("booking_date") or "")[:10] != last.isoformat())
            start = last

    def _window(self, uid, date_from: date):
        params, seen = {"date_from": date_from.isoformat()}, set()
        while True:
            page = self.call("GET", f"/accounts/{uid}/transactions", params=params)
            yield from page.get("transactions", [])
            key = page.get("continuation_key")
            if not key:
                return
            if key in seen:
                raise EnableBankingError("bank repeated a continuation_key")
            seen.add(key)
            params = {**params, "continuation_key": key}


def pick_balance(balances) -> float | None:
    eur = [b for b in balances if b["balance_amount"].get("currency") == "EUR"]
    for wanted in ("CLAV", "ITAV"):
        for b in eur:
            if b.get("balance_type") == wanted:
                return float(b["balance_amount"]["amount"])
    return float(eur[0]["balance_amount"]["amount"]) if eur else None


def first_date(conn, source, today: date) -> date:
    last = conn.execute("SELECT MAX(timestamp) FROM transactions WHERE source = ?", (source,)).fetchone()[0]
    if not last:
        return today - timedelta(days=90)
    return min(date.fromisoformat(last[:10]), today) - timedelta(days=5)


def sync_all(conn=None, client=None, today: date | None = None) -> dict:
    """Sync every configured account. One bank failing does not stop the other."""
    own = conn is None
    conn = conn or database.connect()
    today = today or date.today()
    results = {}
    try:
        load_dotenv(database.ROOT / ".env")
        for source in BANKS:
            account_id = f"{source}_eur"
            row = conn.execute("SELECT account_uid FROM accounts WHERE id = ?", (account_id,)).fetchone()
            uid = (row and row["account_uid"]) or os.getenv(f"{source.upper()}_ACCOUNT_UID")
            if not uid:
                results[account_id] = {"status": "not_configured"}
                continue
            try:
                client = client or Client()
                balance = pick_balance(client.balances(uid))
                fetched = list(client.transactions(uid, first_date(conn, source, today)))
                stored = store_payloads(conn, source, fetched)
                fields = {"account_uid": uid}
                if balance is not None:
                    fields |= {"current_balance": balance,
                               "balance_updated_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
                database.upsert_account(conn, account_id, **fields)
                results[account_id] = {"status": "ok", **stored}
            except Exception as e:   # noqa: BLE001 - one bank failing (even on a bad payload) must not stop the other
                log.warning("%s sync failed: %s", source, e)
                results[account_id] = {"status": "error", "error": str(e)[:500], "reason": reason(str(e))}
        results["pipeline"] = cleaner.rebuild_transactions(conn)
        remember(conn, results)
        return results
    finally:
        if own:
            conn.close()


def remember(conn, results: dict) -> None:
    """Keep the last outcome per bank, so a failure in the nightly job can still be read later in the app."""
    when = datetime.now().astimezone().isoformat(timespec="seconds")
    last = {k: {"at": when, **{f: v[f] for f in ("status", "error") if f in v}}
            for k, v in results.items() if k.endswith("_eur") and v.get("status") in ("ok", "error")}
    with conn:
        conn.execute("INSERT INTO app_settings (key, value) VALUES ('last_sync_result', ?) "
                     "ON CONFLICT(key) DO UPDATE SET value = excluded.value", (json.dumps(last),))


def wait_for_code(state: str, redirect_url: str, timeout: int = 600) -> str:
    """Serve the callback on localhost until the bank redirects back with our state."""
    url, answer = urlparse(redirect_url), {}

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            got = urlparse(self.path)
            query = {k: v[0] for k, v in parse_qs(got.query).items()}
            valid = got.path == url.path and secrets.compare_digest(
                query.get("state", "").encode(), state.encode())
            if valid:
                answer.update(query)
            self.send_response(200 if valid else 400)
            self.end_headers()
            self.wfile.write(b"NOMAD: done, you can close this tab." if valid else b"Invalid callback.")

        def log_message(self, *args):   # the URL contains the auth code
            pass

    server = HTTPServer(("127.0.0.1", url.port or 80), Handler)
    server.timeout = 1
    deadline = time.time() + timeout
    try:
        while not answer and time.time() < deadline:
            server.handle_request()
    finally:
        server.server_close()
    if "code" not in answer:
        raise EnableBankingError(answer.get("error_description") or answer.get("error") or "no answer from the bank")
    return answer["code"]


def paste_code(state: str, redirect_url: str, ask=input) -> str:
    """For https redirects: nothing listens there, so the user pastes the final address."""
    try:
        import readline  # noqa: F401  (macOS cuts pasted lines at 1024 characters without it)
    except ImportError:
        pass
    print("\nAfter approving, the browser shows a page that cannot load. That is expected.\n"
          "Copy the whole address from the address bar and paste it here.")
    got, expected = urlparse(ask("Address: ").strip()), urlparse(redirect_url)
    query = {k: v[0] for k, v in parse_qs(got.query).items()}
    if (got.netloc, got.path) != (expected.netloc, expected.path):
        raise EnableBankingError(f"the address must start with {redirect_url}")
    if not secrets.compare_digest(query.get("state", "").encode(), state.encode()):
        raise EnableBankingError("this address belongs to a different login attempt; start again")
    if "code" not in query:
        raise EnableBankingError(query.get("error_description") or query.get("error") or "no code in the address")
    return query["code"]


def get_code(state: str, redirect_url: str) -> str:
    https = urlparse(redirect_url).scheme == "https"
    return (paste_code if https else wait_for_code)(state, redirect_url)


def connect_bank(source: str, conn=None, client=None, wait=get_code) -> dict:
    client = client or Client()
    country, needle = BANKS[source]
    aspsps = client.call("GET", "/aspsps", params={"country": country})["aspsps"]
    matches = [a for a in aspsps if needle in a["name"].lower()]
    if not matches:
        raise EnableBankingError(f"{source} not offered for {country}")
    bank = min(matches, key=lambda a: len(a["name"]))   # 'Revolut' before 'Revolut Business'
    seconds = int(bank["maximum_consent_validity"]) - 300
    valid_until = (datetime.now(timezone.utc) + timedelta(seconds=seconds)).isoformat(timespec="seconds")
    redirect = os.getenv("EB_REDIRECT_URL", "http://localhost:8080/callback")
    state = secrets.token_urlsafe(24)
    auth = client.call("POST", "/auth", json={
        "access": {"valid_until": valid_until}, "aspsp": {"name": bank["name"], "country": country},
        "state": state, "redirect_url": redirect, "psu_type": "personal"})
    print("Open this link and approve access:\n", auth["url"])
    session = client.call("POST", "/sessions", json={"code": wait(state, redirect)})
    accounts = [a for a in session.get("accounts", []) if a.get("uid")]
    eur = [a for a in accounts if a.get("currency") == "EUR"] or accounts
    if not eur:
        raise EnableBankingError("the bank returned no accounts")
    if len(eur) > 1:
        print(f"Note: {len(eur)} EUR accounts returned; using the first.")
    uid = eur[0]["uid"]
    valid_until = (session.get("access") or {}).get("valid_until", valid_until)
    own = conn is None
    conn = conn or database.connect()
    try:
        database.upsert_account(conn, f"{source}_eur", account_uid=uid,
                                session_id=session["session_id"], consent_valid_until=valid_until)
    finally:
        if own:
            conn.close()
    print(f"Add to .env:\n{source.upper()}_SESSION_ID={session['session_id']}\n{source.upper()}_ACCOUNT_UID={uid}")
    return {"session_id": session["session_id"], "account_uid": uid, "consent_valid_until": valid_until}


if __name__ == "__main__":
    args = sys.argv[1:]
    try:
        if len(args) == 2 and args[0] == "connect" and args[1] in BANKS:
            connect_bank(args[1])
        elif args == ["sync"]:
            print(sync_all())
        else:
            sys.exit(__doc__)
    except EnableBankingError as e:
        sys.exit(f"Error: {e}")
