import itertools
import json
from calendar import monthrange
from datetime import UTC, date, datetime, timedelta
from typing import Literal

from dateutil.rrule import DAILY, MONTHLY, WEEKLY, rrule
from fastapi import HTTPException
from icalendar import Calendar
from icalendar import Event as CalendarEvent
from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    ValidationError,
    model_validator,
)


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
    estimated_min: int = Field(default=0, ge=0, le=100000)
    project_id: str | None = None
    is_focus: bool = False
    lead_minutes: Literal[10, 15, 30, 1440] | None = None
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
    lead_minutes: Literal[10, 15, 30, 1440] | None = None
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


class Entry(Note):
    entry_date: date
    kind: str = Field(min_length=1, max_length=40)
    links: list[str] = Field(default_factory=list, max_length=100)
    group_name: str = Field(default="", max_length=100)


class Project(Entry):
    kind: Literal["进行中", "暂停", "已完成", "归档"]
    end_date: date | None = None
    milestones: list[Step] = Field(default_factory=list, max_length=100)


class Study(Entry):
    minutes: int = Field(ge=1, le=1440)
    target: int = Field(default=0, ge=0, le=1000000)


class Health(Entry):
    duration_min: int | None = Field(default=None, ge=1, le=1440)
    calories: int | None = Field(default=None, ge=0, le=100000)
    quality: int | None = Field(default=None, ge=1, le=5)
    metric: float = Field(ge=0, le=10000000, allow_inf_nan=False)
    unit: str = Field(min_length=1, max_length=16)


class Life(Entry):
    items: list[Step] = Field(default_factory=list, max_length=100)
    mood: int = Field(default=3, ge=1, le=5)


class Finance(Entry):
    kind: Literal["收入", "支出", "储蓄", "预算", "储蓄目标"]
    amount_cents: int = Field(strict=True, ge=1, le=99999999999)
    group_name: str = Field(min_length=1, max_length=100)


class Knowledge(Entry):
    is_starred: bool = False
    kind: Literal["文档", "书签"]
    url: str = Field(default="", max_length=2000, pattern=r"^(https?://[^\s]+)?$")


class Review(Entry):
    kind: Literal["日复盘", "周复盘", "月复盘"]


modules = {
    "projects": Project,
    "learning": Study,
    "health_logs": Health,
    "life": Life,
    "finance": Finance,
    "kb": Knowledge,
    "reviews": Review,
}
models = {
    **modules,
    "tasks": Task,
    "events": Event,
    "reminders": Reminder,
    "notes": Note,
    "categories": Label,
    "tags": Label,
}
Kind = Literal[
    "tasks",
    "events",
    "reminders",
    "notes",
    "categories",
    "tags",
    "projects",
    "learning",
    "health_logs",
    "life",
    "finance",
    "kb",
    "reviews",
]


def utc(dt):
    return dt.astimezone(UTC).isoformat(timespec="microseconds").replace("+00:00", "Z")


def task_window(scope, tz):
    today = datetime.now(tz).date()
    first = today - timedelta(days=today.weekday()) if scope == "week" else today
    last = first + timedelta(days=7 if scope == "week" else 1)
    return utc(datetime.combine(first, datetime.min.time(), tz)), utc(
        datetime.combine(last, datetime.min.time(), tz)
    )


def validate_fields(kind, body, old):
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
        elif isinstance(value, date):
            fields[key] = value.isoformat()
    if fields.get("end_date") and fields["end_date"] < fields["entry_date"]:
        raise HTTPException(422, "结束日早于开始日")
    if kind == "kb" and fields["kind"] == "书签" and not fields["url"]:
        raise HTTPException(422, "请填写网页地址")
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


def aggregate(day, tz, tasks, events, lunar):
    first = day.replace(day=1)
    length = monthrange(day.year, day.month)[1]
    monday = day - timedelta(days=day.weekday())
    sunday = monday + timedelta(days=6)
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
    }


class Repeat(BaseModel):
    frequency: Literal["daily", "weekdays", "weekly", "monthly"]
    count: int = Field(ge=2, le=52)


def occurrences(fields, rule, tz):
    if not rule:
        return [fields]
    try:
        repeat = Repeat.model_validate(rule)
    except ValidationError:
        raise HTTPException(422, "重复次数须在 2 至 52 之间")
    if "entry_date" in fields:
        if fields["kind"] != "家务" or repeat.frequency == "weekdays":
            raise HTTPException(422, "仅家务可按日、周或月重复")
        freq = {"weekly": WEEKLY, "monthly": MONTHLY}.get(repeat.frequency, DAILY)
        return [
            {**fields, "entry_date": dt.date().isoformat()}
            for dt in rrule(
                freq,
                dtstart=datetime.fromisoformat(fields["entry_date"]),
                count=repeat.count,
            )
        ]
    start = datetime.fromisoformat(fields["start_at"]).astimezone(tz)
    duration = datetime.fromisoformat(fields["end_at"]) - start
    days = None
    if repeat.frequency == "weekdays":
        if start.weekday() >= 5:
            raise HTTPException(422, "工作日重复请从周一至周五开始")
        days = range(5)
    freq = {"weekly": WEEKLY, "monthly": MONTHLY}.get(repeat.frequency, DAILY)
    return [
        {**fields, "start_at": utc(dt), "end_at": utc(dt.astimezone(UTC) + duration)}
        for dt in rrule(freq, dtstart=start, byweekday=days, count=repeat.count)
    ]


def conflict_query(event: Event, repeat, tz, user, exclude):
    fields = {"start_at": utc(event.start_at), "end_at": utc(event.end_at)}
    slots = occurrences(fields, repeat, tz)
    for prev, slot in itertools.pairwise(slots):
        if slot["start_at"] < prev["end_at"]:
            return "SELECT ? AS title", ("同一组重复日程",)
    # A single bound JSON array keeps even 52 occurrences below D1's parameter limit.
    return (
        """
        WITH slots AS (
            SELECT json_extract(value,'$.start_at') AS a, json_extract(value,'$.end_at') AS b
            FROM json_each(?)
        )
        SELECT title FROM events JOIN slots ON start_at < b AND end_at > a
        WHERE user_id=? AND deleted_at IS NULL AND id<>?
        UNION ALL
        SELECT title FROM tasks JOIN slots ON scheduled_start < b AND scheduled_end > a
        WHERE user_id=? AND deleted_at IS NULL AND status<>'cancelled' AND id<>?
        LIMIT 1
    """,
        (json.dumps(slots), user, exclude, user, exclude),
    )


def format_calendar(items):
    cal = Calendar()
    cal.add("prodid", "-//Personal Workbench//CN")
    cal.add("version", "2.0")
    for row in items:
        start = row.get("start_at") or row.get("scheduled_start")
        if not start or row["status"] == "cancelled":
            continue
        item = CalendarEvent()
        item.add("uid", row["id"] + "@workbench")
        item.add("dtstamp", datetime.fromisoformat(row["updated_at"]))
        item.add("summary", row["title"])
        item.add("dtstart", datetime.fromisoformat(start))
        item.add(
            "dtend",
            datetime.fromisoformat(row.get("end_at") or row["scheduled_end"]),
        )
        item.add("description", row["description"])
        if row.get("location"):
            item.add("location", row["location"])
        cal.add_component(item)
    return cal.to_ical()


def search_query(user: str, q: str):
    kinds = ("tasks", "events", "projects", "kb")
    return " UNION ALL ".join(
        f"""SELECT * FROM (SELECT '{kind}' AS source,id,title FROM {kind}
            WHERE user_id=? AND deleted_at IS NULL AND instr(lower(title),lower(?))>0
            ORDER BY created_at DESC LIMIT 5)"""
        for kind in kinds
    ), (user, q.strip()) * len(kinds)


# Existing projects may link tasks through their JSON list.
project_predicate = """(tasks.project_id=:pid OR tasks.id IN (
    SELECT j.value FROM projects p, json_each(p.links) j
    WHERE p.id=:pid AND p.user_id=tasks.user_id AND p.deleted_at IS NULL
))"""
