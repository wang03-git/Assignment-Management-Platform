from calendar import monthrange
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from typing import Literal

from fastapi import HTTPException
from lunar_python import Solar
from lunar_python.util import HolidayUtil
from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    ValidationError,
    model_validator,
)
from sqlalchemy import or_, select

from db import tables


class Label(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=40)
    color: str = Field(pattern="^#[0-9a-fA-F]{6}$", default="#ba5278")


class Note(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=20000)
    category_id: str | None = None
    tags: list[str] = Field(default_factory=list, max_length=40)


class Step(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    done: bool = False


class Task(Note):
    lead_minutes: Literal[10, 30, 1440] | None = None
    status: Literal["inbox", "todo", "in_progress", "done", "cancelled"] = "todo"
    priority: int = Field(default=2, ge=1, le=4)
    due_at: AwareDatetime | None = None
    scheduled_start: AwareDatetime | None = None
    scheduled_end: AwareDatetime | None = None
    subtasks: list[Step] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def check_time(self):
        if (self.scheduled_start is None) != (self.scheduled_end is None) or (
            self.scheduled_start
            and self.scheduled_end
            and self.scheduled_start >= self.scheduled_end
        ):
            raise ValueError("时间段无效")
        return self


class Event(Note):
    lead_minutes: Literal[10, 30, 1440] | None = None
    status: Literal["pending", "in_progress", "done"] = "pending"
    start_at: AwareDatetime
    end_at: AwareDatetime
    location: str = Field(default="", max_length=200)

    @model_validator(mode="after")
    def check_time(self):
        if self.start_at >= self.end_at:
            raise ValueError("时间段无效")
        return self


class Reminder(Note):
    remind_at: AwareDatetime
    is_read: bool = False
    severity: Literal["normal", "urgent"] = "normal"


models = {
    "tasks": Task,
    "events": Event,
    "reminders": Reminder,
    "notes": Note,
    "categories": Label,
    "tags": Label,
}
Kind = Literal["tasks", "events", "reminders", "notes", "categories", "tags"]


def utc(dt):
    return dt.astimezone(UTC).isoformat(timespec="microseconds").replace("+00:00", "Z")


def validate(db, user, kind, body, old):
    model = models[kind]
    try:
        fields = model.model_validate(
            {**{k: v for k, v in old.items() if k in model.model_fields}, **body}
        ).model_dump()
    except ValidationError:
        raise HTTPException(422, "请检查必填项、状态及起止时间")
    for key, value in fields.items():
        if isinstance(value, datetime):
            fields[key] = utc(value)
    for name, ids in [
        (
            "categories",
            [fields["category_id"]] if fields.get("category_id") is not None else [],
        ),
        ("tags", fields.get("tags", [])),
    ]:
        t = tables[name]
        if ids and len(
            db.execute(select(t.c.id).where(t.c.user_id == user, t.c.id.in_(ids))).all()
        ) != len(ids):
            raise HTTPException(422, "标签或分类无效")
    if kind == "tasks":
        fields["completed_at"] = (
            (old.get("completed_at") or utc(datetime.now(UTC)))
            if fields["status"] == "done"
            else None
        )
    if fields.get("lead_minutes") and not (
        fields.get("start_at") or fields.get("scheduled_start") or fields.get("due_at")
    ):
        raise HTTPException(422, "提前提醒需要开始或截止时间")
    return fields


def query(kind, user, trash=False):
    t = tables[kind]
    stmt = select(t).where(t.c.user_id == user)
    if "deleted_at" in t.c:
        stmt = stmt.where(
            t.c.deleted_at.is_not(None) if trash else t.c.deleted_at.is_(None)
        )
    return stmt.order_by(t.c.created_at)


def rows(db, stmt):
    return [dict(r) for r in db.execute(stmt).mappings()]


@lru_cache(maxsize=400)
def lunar(day):
    solar = Solar.fromYmd(day.year, day.month, day.day)
    moon = solar.getLunar()
    holiday = HolidayUtil.getHoliday(day.year, day.month, day.day)
    return {
        "date": day.isoformat(),
        "lunar": moon.getMonthInChinese() + "月" + moon.getDayInChinese(),
        "term": moon.getJieQi(),
        "holiday": ("调休上班" if holiday.isWork() else holiday.getName())
        if holiday
        else "",
        "weekday": "周" + "一二三四五六日"[day.weekday()],
    }


def summary(db, user, day, tz):
    first = day.replace(day=1)
    length = monthrange(day.year, day.month)[1]
    monday = day - timedelta(days=day.weekday())
    sunday = monday + timedelta(days=6)

    def midnight(d):
        return utc(datetime.combine(d, datetime.min.time(), tz))

    lo = midnight(min(first, monday))
    hi = midnight(max(first + timedelta(days=length), sunday + timedelta(days=1)))
    t = tables["tasks"].c
    e = tables["events"].c
    tasks = rows(
        db,
        query("tasks", user).where(
            or_(
                (t.due_at >= lo) & (t.due_at < hi),
                (t.scheduled_start < hi) & (t.scheduled_end > lo),
                (t.completed_at >= lo) & (t.completed_at < hi),
                (t.due_at.is_(None))
                & (t.scheduled_start.is_(None))
                & (t.status != "done"),
            )
        ),
    )
    events = rows(db, query("events", user).where(e.start_at < hi, e.end_at > lo))
    days = [
        {**lunar(first + timedelta(days=i)), "tasks": 0, "events": 0}
        for i in range(length)
    ]
    agenda = {(monday + timedelta(days=i)).isoformat(): [] for i in range(7)}

    today = []
    week = []
    for item in tasks + events:
        if item["status"] == "cancelled":
            continue
        task = "due_at" in item
        start = item.get("scheduled_start") or item.get("start_at")
        end = item.get("scheduled_end") or item.get("end_at")

        def local(value):
            return datetime.fromisoformat(value).astimezone(tz).date()

        dates = set()
        if start:
            a = max(local(start), min(first, monday))
            b = min(
                (datetime.fromisoformat(end) - timedelta(microseconds=1))
                .astimezone(tz)
                .date(),
                max(first + timedelta(days=length - 1), sunday),
            )
            dates.update(a + timedelta(days=i) for i in range((b - a).days + 1))
            for d in dates:
                if monday <= d <= sunday:
                    agenda[d.isoformat()].append(
                        {**item, "kind": "tasks" if task else "events", "time": start}
                    )

        if task:
            if item["due_at"]:
                dates.add(local(item["due_at"]))
            if not dates and item["completed_at"]:
                dates.add(local(item["completed_at"]))
            if day in dates:
                today.append(item)
            if any(monday <= d <= sunday for d in dates):
                week.append(item)
        for d in dates:
            if d.replace(day=1) == first:
                days[d.day - 1]["tasks" if task else "events"] += 1

    def counts(items):
        return {
            key: sum(i["status"] == key for i in items)
            for key in ("done", "in_progress", "todo", "inbox")
        }

    r = tables["reminders"].c
    for group in agenda.values():
        group.sort(key=lambda i: i["time"])
    inbox = [
        i
        for i in tasks
        if not i["due_at"]
        and not i["scheduled_start"]
        and i["status"] not in ("done", "cancelled")
    ]
    return {
        "agenda": agenda,
        "calendar": days,
        "selected": days[day.day - 1],
        "timeline": agenda[day.isoformat()],
        "tasks": today,
        "inbox": inbox,
        "kpi": {"total": len(today), **counts(today), "inbox": len(inbox)},
        "week": counts(week),
        "weekly_tasks": week,
        "reminders": rows(
            db,
            query("reminders", user)
            .where(r.is_read.is_(False))
            .order_by(None)
            .order_by(r.remind_at)
            .limit(50),
        ),
        **{k: rows(db, query(k, user)) for k in ("categories", "tags")},
    }
