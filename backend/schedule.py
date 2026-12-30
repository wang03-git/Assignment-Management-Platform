from domain import format_calendar
from records import query, rows


def export_calendar(db, user):
    return format_calendar(
        row for kind in ("events", "tasks") for row in rows(db, query(kind, user))
    )
