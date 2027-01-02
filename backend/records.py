from calendar import monthrange
from datetime import datetime, timedelta
from functools import lru_cache

from fastapi import HTTPException
from lunar_python import Solar
from lunar_python.util import HolidayUtil
from sqlalchemy import or_, select

from db import tables
from domain import aggregate, utc, validate_fields


def validate(db, user, kind, body, old):
    fields = validate_fields(kind, body, old)
    if fields.get("project_id") and fields["project_id"] != old.get("project_id"):
        projects = tables["projects"].c
        if not db.scalar(
            query("projects", user)
            .where(projects.id == fields["project_id"])
            .with_only_columns(projects.id)
        ):
            raise HTTPException(422, "项目不存在")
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
    r = tables["reminders"].c
    return {
        **aggregate(day, tz, tasks, events, lunar),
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
