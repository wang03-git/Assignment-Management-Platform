"""Precompute lunar dates at build time to avoid repeating them inside Workers."""

from datetime import date, timedelta
from pathlib import Path

from records import lunar

target = Path(__file__).resolve().parents[1] / "cloud" / "almanac.py"
day = date(1901, 1, 1)
with target.with_suffix(".tmp").open("w", encoding="utf8") as out:
    out.write("DAYS=(\n")
    while day.year <= 2099:
        entry = lunar(day)
        out.write(
            repr("|".join(entry[k] for k in ("lunar", "term", "holiday"))) + ",\n"
        )
        day += timedelta(days=1)
    out.write(")\n")
target.with_suffix(".tmp").replace(target)
