import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import (
    JSON,
    Boolean,
    Float,
    Index,
    Integer,
    MetaData,
    String,
    Table,
    UniqueConstraint,
    create_engine,
)
from sqlalchemy import Column as C

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
engine = create_engine(os.getenv("DATABASE_URL", "sqlite:///./dev.db"))
metadata = MetaData()


def common():
    return [
        C("id", String, primary_key=True),
        C("user_id", String, nullable=False),
        C("created_at", String),
        C("updated_at", String),
    ]


users = Table(
    "users",
    metadata,
    C("id", String, primary_key=True),
    C("email", String, unique=True),
    C("password_hash", String),
    C("display_name", String),
    C("greeting_motto", String),
    C("timezone", String),
)
sessions = Table("sessions", metadata, *common(), C("expires", Integer))
tables = {}
for kind in ("tags", "categories"):
    tables[kind] = Table(
        kind,
        metadata,
        *common(),
        C("name", String),
        C("color", String),
        UniqueConstraint("user_id", "name"),
    )
fields_by_kind: dict[str, list[C]] = {
    "tasks": [
        C("status", String),
        C("lead_minutes", Integer),
        C("priority", Integer),
        C("estimated_min", Integer, nullable=False, server_default="0"),
        C("is_focus", Boolean, nullable=False, server_default="0"),
        C("project_id", String),
        C("due_at", String),
        C("scheduled_start", String),
        C("scheduled_end", String),
        C("completed_at", String),
        C("subtasks", JSON),
    ],
    "events": [
        C("status", String),
        C("lead_minutes", Integer),
        C("start_at", String),
        C("end_at", String),
        C("location", String),
    ],
    "reminders": [
        C("remind_at", String),
        C("source", String),
        C("is_read", Boolean),
        C("severity", String),
    ],
    "notes": [],
}
module_fields: dict[str, list[C]] = {
    "projects": [C("end_date", String), C("milestones", JSON)],
    "learning": [C("minutes", Integer), C("target", Integer)],
    "health_logs": [
        C("metric", Float),
        C("unit", String),
        C("duration_min", Integer),
        C("calories", Integer),
        C("quality", Integer),
    ],
    "life": [C("items", JSON), C("mood", Integer)],
    "finance": [C("amount_cents", Integer)],
    "kb": [
        C("url", String),
        C("is_starred", Boolean, nullable=False, server_default="0"),
    ],
    "reviews": [],
}
for kind, extras in module_fields.items():
    fields_by_kind[kind] = [
        C("entry_date", String),
        C("kind", String),
        C("links", JSON),
        C("group_name", String),
        *extras,
    ]
for kind, fields in fields_by_kind.items():
    table = Table(
        kind,
        metadata,
        *common(),
        C("title", String),
        C("description", String),
        C("category_id", String),
        C("tags", JSON),
        C("deleted_at", String),
        *fields,
    )
    tables[kind] = table
    Index(f"ix_{kind}_owner", table.c.user_id, table.c.deleted_at, table.c.created_at)
Index("ix_tasks_due", tables["tasks"].c.user_id, tables["tasks"].c.due_at)
Index("ix_tasks_start", tables["tasks"].c.user_id, tables["tasks"].c.scheduled_start)
Index(
    "ix_events_start",
    tables["events"].c.user_id,
    tables["events"].c.start_at,
    tables["events"].c.end_at,
)
Index(
    "ix_reminders_time", tables["reminders"].c.user_id, tables["reminders"].c.remind_at
)

Index(
    "ix_kb_starred",
    tables["kb"].c.user_id,
    tables["kb"].c.deleted_at,
    tables["kb"].c.is_starred,
    tables["kb"].c.created_at,
)

task_cols = tables["tasks"].c
Index(
    "ix_tasks_board",
    task_cols.user_id,
    task_cols.deleted_at,
    task_cols.status,
    task_cols.created_at,
)
Index("ix_tasks_project", task_cols.user_id, task_cols.project_id)
