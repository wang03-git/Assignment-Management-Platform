import os
import secrets
import time
from datetime import UTC, datetime, timedelta
from datetime import date as Date
from hashlib import sha256
from uuid import uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import jwt
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pwdlib import PasswordHash
from pydantic import BaseModel, EmailStr, Field
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from sqlalchemy import String, case, func, select, text
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException as HTTPError

from db import engine, sessions, tables, users
from domain import (
    Event,
    Kind,
    conflict_query,
    modules,
    occurrences,
    project_predicate,
    search_query,
    task_window,
    utc,
)
from records import query, rows, summary, validate
from schedule import export_calendar

app = FastAPI()
api = "/api/v1"
secret = os.getenv("JWT_SECRET_KEY", "")
if len(secret) < 32 or secret.startswith("replace-with"):
    secret = secrets.token_hex(32)
passwords = PasswordHash.recommended()
limiter = Limiter(key_func=get_remote_address)
app.state.limiter = limiter


def now():
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def uid():
    return str(uuid4())


def ok(data):
    return {"data": data, "meta": {"request_id": uid(), "server_time": now()}}


@app.exception_handler(HTTPError)
@app.exception_handler(RequestValidationError)
@app.exception_handler(RateLimitExceeded)
@app.exception_handler(IntegrityError)
async def error(request, exc):
    if isinstance(exc, RateLimitExceeded):
        code, msg = 429, "操作太频繁，请稍后再试"
    elif isinstance(exc, IntegrityError):
        code, msg = 409, "邮箱或名称已存在"
    elif isinstance(exc, HTTPError):
        code, msg = exc.status_code, exc.detail
    else:
        code, msg = 422, "请检查邮箱、密码和输入格式"
    return JSONResponse(
        {"error": {"code": f"HTTP_{code}", "message": msg, "details": {}}},
        status_code=code,
    )


@app.get(api + "/health")
def health():
    return ok({"status": "ok"})


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(default="", max_length=40)
    invite_code: str = Field(default="", max_length=128)
    timezone: str = "Asia/Shanghai"


def zone(name):
    try:
        return ZoneInfo(name)
    except (ValueError, ZoneInfoNotFoundError):
        raise HTTPException(422, "时区无效")


def issue(user, sid):
    return ok(
        {
            "user_id": user,
            "access_token": jwt.encode(
                {
                    "sub": user,
                    "sid": sha256(sid.encode()).hexdigest(),
                    "exp": datetime.now(UTC) + timedelta(minutes=15),
                },
                secret,
                algorithm="HS256",
            ),
        }
    )


@app.post(api + "/auth/register", status_code=201)
@app.post(api + "/auth/login")
@limiter.limit("12/minute")
def login(request: Request, response: Response, body: Credentials):
    email = body.email.lower()
    with engine.begin() as db:
        if request.url.path.endswith("/register"):
            invite = os.getenv("INVITE_CODE")
            if os.getenv("ALLOW_REGISTRATION", "true").lower() != "true" or (
                invite and invite != body.invite_code
            ):
                raise HTTPException(403, "注册已关闭或邀请码不正确")
            zone(body.timezone)
            user = uid()
            db.execute(
                users.insert().values(
                    id=user,
                    email=email,
                    password_hash=passwords.hash(body.password),
                    display_name=body.display_name.strip() or email.split("@")[0],
                    timezone=body.timezone,
                    greeting_motto="保持专注，高效完成每一件重要的事！",
                )
            )
            for kind, names in [
                ("categories", "工作规划 学习成长 健康管理 生活事务 财务管理 长期目标"),
                ("tags", "工作 学习 生活 健康 家庭 长期目标"),
            ]:
                for name, color in zip(
                    names.split(),
                    ["#538973", "#a46094", "#c67b4e", "#568aa9", "#bf5776", "#8175b4"],
                ):
                    db.execute(
                        tables[kind]
                        .insert()
                        .values(
                            id=uid(),
                            user_id=user,
                            name=name,
                            color=color,
                            created_at=now(),
                            updated_at=now(),
                        )
                    )
        else:
            row = db.execute(select(users).where(users.c.email == email)).first()
            if not row or not passwords.verify(body.password, row.password_hash):
                raise HTTPException(401, "邮箱或密码不正确")
            user = row.id
        sid = secrets.token_urlsafe(32)
        age = 30 * 86400
        db.execute(
            sessions.insert().values(
                id=sha256(sid.encode()).hexdigest(),
                user_id=user,
                expires=int(time.time()) + age,
                created_at=now(),
                updated_at=now(),
            )
        )
        response.set_cookie(
            "refresh",
            sid,
            max_age=age,
            httponly=True,
            samesite="strict",
            secure=request.url.scheme == "https",
            path=api + "/auth",
        )
        return issue(user, sid)


def session(sid):
    with engine.connect() as db:
        user = db.scalar(
            select(sessions.c.user_id).where(
                sessions.c.id == sid, sessions.c.expires > time.time()
            )
        )
        if not user:
            raise HTTPException(401, "请重新登录")
        return user


@app.post(api + "/auth/refresh")
def refresh(request: Request):
    sid = request.cookies.get("refresh")
    return issue(session(sha256((sid or "").encode()).hexdigest()), sid)


@app.post(api + "/auth/logout")
def logout(request: Request, response: Response):
    with engine.begin() as db:
        db.execute(
            sessions.delete().where(
                sessions.c.id
                == sha256(request.cookies.get("refresh", "").encode()).hexdigest()
            )
        )
    response.delete_cookie("refresh", path=api + "/auth")
    return ok(True)


def current(request: Request):
    try:
        token = jwt.decode(
            request.headers.get("Authorization", "").removeprefix("Bearer "),
            secret,
            algorithms=["HS256"],
        )
    except jwt.InvalidTokenError:
        raise HTTPException(401, "请重新登录")
    return session(token["sid"])


authenticated = Depends(current)


def profile(db, user):
    return dict(
        db.execute(
            select(
                users.c.id,
                users.c.email,
                users.c.display_name,
                users.c.greeting_motto,
                users.c.timezone,
            ).where(users.c.id == user)
        )
        .mappings()
        .one()
    )


class Profile(BaseModel):
    display_name: str = Field(min_length=1, max_length=40)
    greeting_motto: str = Field(max_length=150)
    timezone: str


@app.get(api + "/me")
def me(user=authenticated):
    with engine.connect() as db:
        return ok(profile(db, user))


@app.patch(api + "/me")
def update_profile(body: Profile, user=authenticated):
    zone(body.timezone)
    with engine.begin() as db:
        db.execute(users.update().where(users.c.id == user).values(**body.model_dump()))
        return ok(profile(db, user))


@app.get(api + "/dashboard/summary")
def dashboard(date: Date | None = None, user=authenticated):
    with engine.connect() as db:
        person = profile(db, user)
        tz = zone(person["timezone"])
        clock = datetime.now(tz)
        day = date or clock.date()
        if not 1901 <= day.year <= 2099:
            raise HTTPException(422, "请选择 1901 至 2099 年")
        return ok(
            {
                "me": person,
                "today": clock.date(),
                "hour": clock.hour,
                **summary(db, user, day, tz),
            }
        )


@app.get(api + "/calendar/month")
def month(
    year: int = Query(ge=1901, le=2099),
    month: int = Query(ge=1, le=12),
    user=authenticated,
):
    return ok(dashboard(Date(year, month, 1), user)["data"]["calendar"])


def lookup(db, kind, user, key, trash=False):
    result = rows(db, query(kind, user, trash).where(tables[kind].c.id == key))
    if not result:
        raise HTTPException(404, "记录不存在")
    return result[0]


@app.post(api + "/calendar/conflicts")
def conflicts(
    event: Event, repeat: dict | None = None, exclude: str = "", user=authenticated
):
    with engine.connect() as db:
        tz = zone(profile(db, user)["timezone"]) if repeat else UTC
        query, params = conflict_query(event, repeat, tz, user, exclude)
        row = db.exec_driver_sql(query, params).first()
        return ok({"title": row[0]} if row else {})


@app.get(api + "/calendar/export.ics")
def calendar_export(user=authenticated):
    with engine.connect() as db:
        return Response(
            export_calendar(db, user),
            media_type="text/calendar",
            headers={
                "Content-Disposition": "attachment; filename=workbench.ics",
                "Cache-Control": "no-store",
            },
        )


def sync_reminder(db, kind, user, row):
    if kind not in ("tasks", "events"):
        return
    r = tables["reminders"]
    key = row["id"]
    where = (r.c.user_id == user) & (r.c.id == key) & (r.c.source == kind)
    if (
        not row.get("lead_minutes")
        or row["status"] in ("done", "cancelled")
        or row.get("deleted_at")
    ):
        db.execute(r.delete().where(where))
        return
    base = row.get("start_at") or row.get("scheduled_start") or row.get("due_at")
    when = utc(datetime.fromisoformat(base) - timedelta(minutes=row["lead_minutes"]))
    old = db.execute(select(r.c.remind_at).where(where)).first()
    if old:
        db.execute(
            r.update()
            .where(where)
            .values(
                title=row["title"],
                remind_at=when,
                is_read=r.c.is_read if old.remind_at == when else False,
                updated_at=now(),
            )
        )
    else:
        db.execute(
            r.insert().values(
                id=key,
                user_id=user,
                source=kind,
                title=row["title"],
                remind_at=when,
                is_read=False,
                severity="normal",
                tags=[],
                description="",
                created_at=now(),
                updated_at=now(),
            )
        )


class Batch(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=50)


@app.post(api + "/tasks/batch/complete")
def complete(body: Batch, user=authenticated):
    t = tables["tasks"]
    with engine.begin() as db:
        selected = rows(db, query("tasks", user).where(t.c.id.in_(body.ids)))
        if len(selected) != len(body.ids):
            raise HTTPException(404, "任务不存在")
        db.execute(
            t.update()
            .where(
                t.c.user_id == user,
                t.c.id.in_(body.ids),
                t.c.status != "done",
                t.c.deleted_at.is_(None),
            )
            .values(status="done", completed_at=now(), updated_at=now())
        )
        r = tables["reminders"]
        db.execute(
            r.delete().where(
                r.c.user_id == user, r.c.source == "tasks", r.c.id.in_(body.ids)
            )
        )
        return ok(True)


@app.get(api + "/search")
def search(
    q: str = Query(min_length=1, max_length=80, pattern=r"\S"), user=authenticated
):
    with engine.connect() as db:
        return ok(
            [dict(r) for r in db.exec_driver_sql(*search_query(user, q)).mappings()]
        )


@app.get(api + "/{kind}")
def listing(
    kind: Kind,
    user=authenticated,
    q: str = "",
    category: str = "",
    tag: str = "",
    status: str = "",
    trash: bool = False,
    starred: bool = False,
    scope: str = Query("", pattern="^(today|week|overdue|all)?$"),
    priority: int | None = Query(None, ge=1, le=4),
    is_focus: bool | None = None,
    project_id: str = "",
    totals: bool = False,
    compact: bool = False,
    due: Date | None = None,
    start: Date | None = None,
    end: Date | None = None,
    page: int = Query(1, ge=1),
    size: int = Query(100, ge=1, le=200),
):
    stmt = query(kind, user, trash)
    c = tables[kind].c
    if q:
        stmt = stmt.where(
            (c.title if "title" in c else c.name).contains(q, autoescape=True)
        )
    if kind == "kb" and starred:
        stmt = stmt.where(c.is_starred.is_(True))
    if category and "category_id" in c:
        stmt = stmt.where(c.category_id == category)
    if status and "status" in c:
        stmt = stmt.where(c.status == status)
    if tag and "tags" in c:
        stmt = stmt.where(
            c.tags.cast(String).contains('"' + tag + '"', autoescape=True)
        )
    with engine.connect() as db:
        tz = zone(profile(db, user)["timezone"])

        def boundary(day):
            return utc(datetime.combine(day, datetime.min.time(), tz))

        if compact and kind == "projects":
            stmt = stmt.with_only_columns(c.id, c.title, c.links)
        if kind == "tasks":
            if priority is not None:
                stmt = stmt.where(c.priority == priority)
            if is_focus is not None:
                stmt = stmt.where(c.is_focus == is_focus)
            if project_id:
                stmt = stmt.where(text(project_predicate).bindparams(pid=project_id))
            if scope == "overdue":
                stmt = stmt.where(
                    c.due_at < now(), c.status.not_in(["cancelled", "done"])
                )
            elif scope in ("today", "week"):
                lo, hi = task_window(scope, tz)
                stmt = stmt.where(
                    ((c.due_at >= lo) & (c.due_at < hi))
                    | ((c.scheduled_start < hi) & (c.scheduled_end > lo))
                )
        if kind == "tasks" and due:
            stmt = stmt.where(
                c.due_at >= boundary(due), c.due_at < boundary(due + timedelta(days=1))
            )
        if kind in ("tasks", "learning", "health_logs", "finance", "projects"):
            column = c.completed_at if kind == "tasks" else c.entry_date
            if start:
                if kind == "projects":
                    stmt = stmt.where(
                        c.end_date.is_(None) | (c.end_date >= start.isoformat())
                    )
                else:
                    stmt = stmt.where(
                        column
                        >= (boundary(start) if kind == "tasks" else start.isoformat())
                    )
            if end:
                stmt = stmt.where(
                    column < (boundary(end) if kind == "tasks" else end.isoformat())
                )
        if kind == "events":
            if start:
                stmt = stmt.where(c.end_at > boundary(start))
            if end:
                stmt = stmt.where(c.start_at < boundary(end))
        if kind == "tasks" and totals:
            minutes = case(
                (c.status.in_(["cancelled", "done"]), 0), else_=c.estimated_min
            )
            return ok(
                rows(
                    db,
                    stmt.order_by(None)
                    .with_only_columns(
                        c.status,
                        func.count().label("count"),
                        func.sum(minutes).label("minutes"),
                    )
                    .group_by(c.status),
                )
            )
        data = rows(db, stmt.limit(size + 1).offset((page - 1) * size))
        return {
            **ok(data[:size]),
            "pagination": {"page": page, "size": size, "more": len(data) > size},
        }


@app.get(api + "/{kind}/{key}")
def get(kind: Kind, key: str, user=authenticated):
    with engine.connect() as db:
        return ok(lookup(db, kind, user, key))


@app.post(api + "/finance/import")
def import_finance(body: list[dict], user=authenticated):
    if not 1 <= len(body) <= 50:
        raise HTTPException(422, "一次导入 1–50 行")
    with engine.begin() as db:
        for item in body:
            fields = validate(db, user, "finance", item, {})
            db.execute(
                tables["finance"]
                .insert()
                .values(
                    id=uid(), user_id=user, created_at=now(), updated_at=now(), **fields
                )
            )
        return ok(len(body))


@app.post(api + "/{kind}", status_code=201)
def create(kind: Kind, body: dict, user=authenticated):
    with engine.begin() as db:
        rule = body.pop("repeat", None) if kind in ("events", "life") else None
        fields = validate(db, user, kind, body, {})
        records = (
            occurrences(fields, rule, zone(profile(db, user)["timezone"]))
            if rule
            else [fields]
        )
        inserts = [
            dict(id=uid(), user_id=user, created_at=now(), updated_at=now(), **data)
            for data in records
        ]
        db.execute(tables[kind].insert(), inserts)
        for row in inserts:
            if row.get("lead_minutes"):
                sync_reminder(db, kind, user, row)
        return ok(lookup(db, kind, user, inserts[0]["id"]))


def change(db, kind, user, key, /, **values):
    t = tables[kind]
    db.execute(
        t.update()
        .where(t.c.id == key, t.c.user_id == user)
        .values(updated_at=now(), **values)
    )

    if kind in ("tasks", "events"):
        if values.get("deleted_at"):
            sync_reminder(db, kind, user, {"id": key})
        else:
            sync_reminder(db, kind, user, lookup(db, kind, user, key))


@app.patch(api + "/{kind}/{key}")
def edit(kind: Kind, key: str, body: dict, user=authenticated):
    with engine.begin() as db:
        old = lookup(db, kind, user, key)
        if old.get("source") and set(body) != {"is_read"}:
            raise HTTPException(422, "请在关联任务或日程中修改提醒")
        change(db, kind, user, key, **validate(db, user, kind, body, old))
        return ok(lookup(db, kind, user, key))


@app.post(api + "/tasks/{key}/toggle")
def toggle(key: str, user=authenticated):
    with engine.begin() as db:
        old = lookup(db, "tasks", user, key)
        status = "todo" if old["status"] == "done" else "done"
        change(
            db,
            "tasks",
            user,
            key,
            **validate(db, user, "tasks", {"status": status}, old),
        )
        task = lookup(db, "tasks", user, key)
    return ok({"task": task, "kpi": dashboard(None, user)["data"]["kpi"]})


@app.delete(api + "/{kind}/{key}")
def remove(kind: Kind, key: str, user=authenticated):
    with engine.begin() as db:
        old = lookup(db, kind, user, key)
        if old.get("source"):
            raise HTTPException(422, "请在关联任务或日程中取消提醒")
        t = tables[kind]
        if "deleted_at" in t.c:
            change(db, kind, user, key, deleted_at=now())
        else:
            for name in ("tasks", "events", "notes", "reminders", *modules):
                c = tables[name].c
                match = (
                    c.category_id == key
                    if kind == "categories"
                    else c.tags.cast(String).contains('"' + key + '"', autoescape=True)
                )
                if db.scalar(select(c.id).where(c.user_id == user, match).limit(1)):
                    raise HTTPException(
                        409, "该名称仍有关联记录（含回收站），请先解除关联"
                    )
            db.execute(t.delete().where(t.c.id == key, t.c.user_id == user))
        return ok(True)


@app.post(api + "/{kind}/{key}/restore")
def restore(kind: Kind, key: str, user=authenticated):
    if kind in ("tags", "categories"):
        raise HTTPException(422, "无法恢复")
    with engine.begin() as db:
        lookup(db, kind, user, key, True)
        change(db, kind, user, key, deleted_at=None)
        return ok(lookup(db, kind, user, key))
