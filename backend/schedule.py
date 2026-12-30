from datetime import UTC, datetime
from typing import Literal

from dateutil.rrule import DAILY, MONTHLY, WEEKLY, rrule
from fastapi import HTTPException
from icalendar import Calendar, Event
from pydantic import BaseModel, Field, ValidationError

from records import query, rows, utc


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


def export_calendar(db, user):
    cal = Calendar()
    cal.add("prodid", "-//Personal Workbench//CN")
    cal.add("version", "2.0")
    for kind in ("events", "tasks"):
        for row in rows(db, query(kind, user)):
            start = row.get("start_at") or row.get("scheduled_start")
            if not start or row["status"] == "cancelled":
                continue
            item = Event()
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
