import datetime as dt

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from api.deps import DB, write_lock
from core import goals

router = APIRouter()
ID = r"^[a-z0-9]{1,16}$"


class Deposit(BaseModel):
    amount: float = Field(allow_inf_nan=False)
    date: dt.date | None = None
    note: str | None = Field(None, max_length=120)
    tx: int | None = None                      # the savings transfer it came from (suggestion)
    id: str | None = Field(None, pattern=ID)   # undo re-adds the same deposit


class Goal(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    target: float = Field(gt=0, allow_inf_nan=False)
    deadline: dt.date | None = None
    # restore after delete: the whole object as GET returned it
    id: str | None = Field(None, pattern=ID)
    created: dt.date | None = None
    deposits: list[Deposit] = []
    archived: bool = False


class GoalPatch(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=60)
    target: float | None = Field(None, gt=0, allow_inf_nan=False)
    deadline: dt.date | None = None
    archived: bool | None = None


def found(x):
    if x is None:
        raise HTTPException(404, "goal not found")
    return x


def iso(d):
    return d.isoformat() if d else None


@router.get("/api/goals")
def get_goals(conn=DB):
    return goals.get_goals(conn)


@router.post("/api/goals")
def create_goal(body: Goal, conn=DB):
    """New goal, or a restore when the body carries id/created/deposits."""
    with write_lock:
        g = goals.create(conn, body.name, body.target, iso(body.deadline), id=body.id, created=iso(body.created),
                         deposits=[{**d.model_dump(), "date": iso(d.date)} for d in body.deposits], archived=body.archived)
    if g is None:
        raise HTTPException(409, "goal exists")
    return g


@router.patch("/api/goals/{goal_id}")
def patch_goal(goal_id: str, body: GoalPatch, conn=DB):
    fields = body.model_dump(exclude_unset=True)
    if "deadline" in fields:
        fields["deadline"] = iso(fields["deadline"])
    for k in ("name", "target", "archived"):
        if k in fields and fields[k] is None:
            fields.pop(k)
    with write_lock:
        return found(goals.update(conn, goal_id, **fields))


@router.delete("/api/goals/{goal_id}")
def delete_goal(goal_id: str, conn=DB):
    """Only archived goals; returns the deleted object so the app can restore it."""
    with write_lock:
        return found(goals.remove(conn, goal_id))


@router.post("/api/goals/{goal_id}/deposits")
def add_deposit(goal_id: str, body: Deposit, conn=DB):
    with write_lock:
        return found(goals.add_deposit(conn, goal_id, body.amount, iso(body.date), body.note, body.tx, body.id))


@router.delete("/api/goals/{goal_id}/deposits/{dep_id}")
def delete_deposit(goal_id: str, dep_id: str, conn=DB):
    with write_lock:
        return found(goals.remove_deposit(conn, goal_id, dep_id))
