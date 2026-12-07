"""Savings goals, kept in `app_settings` (`savings_goals`) apart from transactions. Progress = sum of the owner's own deposits."""
import json
import math
import secrets
from datetime import date, timedelta

from core.cleaner import SAVINGS
from core.database import get_setting
from core.i18n import t

KEY = "savings_goals"
MAX_EUR = 10_000_000


def load(conn) -> list[dict]:
    row = conn.execute("SELECT value FROM app_settings WHERE key = ?", (KEY,)).fetchone()
    return json.loads(row["value"]) if row else []


def save(conn, goals: list[dict]) -> None:
    with conn:
        conn.execute("INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)", (KEY, json.dumps(goals, ensure_ascii=False)))


def _id(taken) -> str:
    while (i := secrets.token_hex(3)) in taken:
        pass
    return i


def _name(v: str) -> str:
    v = (v or "").strip()
    if not 1 <= len(v) <= 60:
        raise ValueError(t("Ime cilja mora imeti 1–60 znakov.", "A goal name needs 1–60 characters."))
    return v


def _money(v: float, zero_ok=False) -> float:
    if not math.isfinite(v) or abs(v) > MAX_EUR or (v <= 0 and not zero_ok):
        raise ValueError(t("Znesek ni veljaven.", "The amount is not valid."))
    return round(v, 2)


def _deadline(deadline: str | None, created: str) -> str | None:
    if deadline and deadline < created:
        raise ValueError(t("Rok ne more biti pred začetkom cilja.", "The deadline cannot be before the goal started."))
    return deadline or None


def _deposit(d: dict, taken: set) -> dict:
    if d.get("id") in taken:
        raise ValueError(t("Ta polog že obstaja.", "This deposit already exists."))
    amount = _money(d["amount"], zero_ok=True)
    if not amount:
        raise ValueError(t("Polog ne more biti €0.", "A deposit cannot be €0."))
    when = date.fromisoformat(str(d.get("date") or date.today()))
    if when > date.today():
        raise ValueError(t("Polog ne more biti v prihodnosti.", "A deposit cannot be in the future."))
    out = {"id": d.get("id") or _id(taken), "date": when.isoformat(), "amount": amount}
    if (note := (d.get("note") or "").strip()):
        out["note"] = note[:120]
    if d.get("tx") is not None:
        out["tx"] = int(d["tx"])
    return out


def find(goals: list[dict], goal_id: str) -> dict | None:
    return next((g for g in goals if g["id"] == goal_id), None)


def create(conn, name: str, target: float, deadline: str | None = None, today: date | None = None, **restore) -> dict | None:
    """New goal; with `id`/`created`/`deposits`/`archived` it restores a deleted one as it was (None if that id exists)."""
    goals = load(conn)
    if restore.get("id") and find(goals, restore["id"]):
        return None
    created = str(restore.get("created") or today or date.today())
    taken: set = set()
    deposits = []
    for d in restore.get("deposits") or []:
        deposits.append(_deposit(d, taken)); taken.add(deposits[-1]["id"])
    goal = {"id": restore.get("id") or _id({g["id"] for g in goals}), "name": _name(name), "target": _money(target),
            "deadline": _deadline(deadline, created), "created": created, "deposits": deposits}
    if restore.get("archived"):
        goal["archived"] = True
    save(conn, goals + [goal])
    return goal


def update(conn, goal_id: str, **fields) -> dict | None:
    """Change name, target, deadline (None clears it) or archived; only the keys given."""
    goals = load(conn)
    if not (g := find(goals, goal_id)):
        return None
    if "name" in fields:
        g["name"] = _name(fields["name"])
    if "target" in fields:
        g["target"] = _money(fields["target"])
    if "deadline" in fields:
        g["deadline"] = _deadline(fields["deadline"], g["created"])
    if "archived" in fields:
        g.pop("archived", None)
        if fields["archived"]:
            g["archived"] = True
    save(conn, goals)
    return g


def remove(conn, goal_id: str) -> dict | None:
    """Delete an archived goal for good (the app keeps the object for undo). Active goals must be archived first."""
    goals = load(conn)
    if not (g := find(goals, goal_id)):
        return None
    if not g.get("archived"):
        raise ValueError(t("Najprej arhiviraj cilj.", "Archive the goal first."))
    save(conn, [x for x in goals if x["id"] != goal_id])
    return g


def add_deposit(conn, goal_id: str, amount: float, when: str | None = None, note: str | None = None, tx: int | None = None, dep_id: str | None = None) -> dict | None:
    goals = load(conn)
    if not (g := find(goals, goal_id)):
        return None
    taken = {d["id"] for d in g["deposits"]}
    dep = _deposit({"id": dep_id, "date": when, "amount": amount, "note": note, "tx": tx}, taken)
    g["deposits"].append(dep)
    save(conn, goals)
    return dep


def remove_deposit(conn, goal_id: str, dep_id: str) -> dict | None:
    goals = load(conn)
    if not (g := find(goals, goal_id)) or not (dep := next((d for d in g["deposits"] if d["id"] == dep_id), None)):
        return None
    g["deposits"].remove(dep)
    save(conn, goals)
    return dep


def months_left(today: date, deadline: date) -> int:
    """Calendar months from this one to the deadline's, both counted; 0 once the deadline has passed."""
    return 0 if deadline < today else (deadline.year - today.year) * 12 + deadline.month - today.month + 1


def _month_after(today: date, n: int) -> str:
    m = today.month - 1 + n
    return f"{today.year + m // 12}-{m % 12 + 1:02d}"


def derive(g: dict, today: date) -> dict:
    saved = round(sum(d["amount"] for d in g["deposits"]), 2)
    target, left = g["target"], round(max(g["target"] - saved, 0), 2)
    done = saved >= target
    out = {**g, "deposits": sorted(g["deposits"], key=lambda d: (d["date"], d["id"]), reverse=True), "archived": bool(g.get("archived")),
           "saved": saved, "left": left, "pct": round(saved / target * 100, 1), "done": done,
           "months_left": None, "per_month_needed": None, "expected": None, "on_track": None, "eta": None, "avg_monthly": None}
    created = date.fromisoformat(g["created"])
    if g.get("deadline"):
        end = date.fromisoformat(g["deadline"])
        n = months_left(today, end)
        span = (end - created).days
        expected = target if span <= 0 or today >= end else target * max((today - created).days, 0) / span
        out.update(months_left=n, per_month_needed=round(left / n, 2) if n else left, expected=round(expected, 2),
                   on_track=done or saved >= round(expected, 2))
        out["status"] = "done" if done else "overdue" if n == 0 else "ok" if out["on_track"] else "behind"
    else:
        # Average monthly deposit over the last 3 months (or since the goal or its first deposit started, counted as at least a month).
        dates = [date.fromisoformat(d["date"]) for d in g["deposits"]]
        start = max(min([created, *dates]), today - timedelta(days=91))
        recent = sum(d["amount"] for d, when in zip(g["deposits"], dates) if start <= when <= today)
        avg = round(recent / max((today - start).days + 1, 30) * 30.4375, 2)
        out["avg_monthly"] = avg if avg > 0 else None
        if not done and avg > 0 and (n := math.ceil(left / avg)) <= 1200:   # beyond 100 years is no estimate
            out["eta"] = _month_after(today, n)
        out["status"] = "done" if done else "open"
    return out


def savings_moves(conn, today: date, start: date | None = None) -> list[dict]:
    """Transfers to and from savings (TRADING 212, an internal transfer; see cleaner) from `start` (default: this month's first) to today."""
    first = (start or today.replace(day=1)).isoformat()
    rows = conn.execute("""SELECT id, timestamp, amount, raw_description FROM transactions WHERE is_internal_transfer = 1
        AND timestamp >= ? AND timestamp < ? ORDER BY timestamp""", (first, (today + timedelta(days=1)).isoformat())).fetchall()
    return [{"transaction_id": r["id"], "date": r["timestamp"][:10], "amount": round(-r["amount"], 2)} for r in rows if SAVINGS.search(r["raw_description"])]


def get_goals(conn, today: date | None = None) -> dict:
    today = today or date.today()
    goals = [derive(g, today) for g in load(conn)]
    active = [g for g in goals if not g["archived"]]
    active.sort(key=lambda g: (g["done"], g["deadline"] or "9999", g["created"], g["id"]))
    moves = savings_moves(conn, today)
    used = {d.get("tx") for g in goals for d in g["deposits"]}
    free = [m for m in moves if m["amount"] > 0 and m["transaction_id"] not in used]
    return {"goals": active, "archived": [g for g in goals if g["archived"]],
            "savings_this_month": round(sum(m["amount"] for m in moves), 2),
            "savings_target": get_setting(conn, "monthly_savings_target"),
            "needed_per_month": round(sum(g["per_month_needed"] or 0 for g in active if not g["done"]), 2),
            "suggestion": free[-1] if free and any(not g["done"] for g in active) else None}
