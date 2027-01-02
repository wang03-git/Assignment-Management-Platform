"""Cloudflare Python Worker. All business queries are scoped to the authenticated account."""

import base64
import hmac
import json
import secrets
import time
from calendar import monthrange
from datetime import UTC, datetime, timedelta
from datetime import date as Date
from hashlib import sha256
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import asgi
import jwt
from almanac import DAYS
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from workers import WorkerEntrypoint

from domain import (
    Event,
    Kind,
    aggregate,
    conflict_query,
    format_calendar,
    modules,
    occurrences,
    project_predicate,
    search_query,
    task_window,
    utc,
    validate_fields,
)

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
api = "/api/v1"
labels = ("categories", "tags")
profile_columns = "id,email,display_name,greeting_motto,timezone"


def uid():
    return str(uuid4())


def now():
    return utc(datetime.now(UTC))


def ok(data):
    return {"data": data, "meta": {"request_id": uid(), "server_time": now()}}


@app.exception_handler(HTTPException)
@app.exception_handler(RequestValidationError)
async def error(request, exc):
    code = exc.status_code if isinstance(exc, HTTPException) else 422
    msg = exc.detail if isinstance(exc, HTTPException) else "请检查输入格式"
    return JSONResponse(
        {"error": {"code": f"HTTP_{code}", "message": msg, "details": {}}},
        status_code=code,
    )


def zone(name):
    try:
        return ZoneInfo(name)
    except (ValueError, ZoneInfoNotFoundError):
        raise HTTPException(422, "无效时区")


def value(x):
    if isinstance(x, bool):
        return int(x)
    if isinstance(x, list):
        return json.dumps(x, ensure_ascii=False)
    return x


def sql(db, query, *params):
    stmt = db.prepare(query)
    return stmt.bind(*(value(x) for x in params)) if params else stmt


def unpack(result):
    records = result.results
    for row in records:
        for field in ("tags", "subtasks", "links", "items", "milestones"):
            if field in row:
                row[field] = json.loads(row[field])
        if "is_focus" in row:
            row["is_focus"] = bool(row["is_focus"])
        if "is_starred" in row:
            row["is_starred"] = bool(row["is_starred"])
        if "is_read" in row:
            row["is_read"] = bool(row["is_read"])
    return records


async def rows(db, query, *params):
    return unpack(await sql(db, query, *params).all())


async def batch(db, stmts):
    return await db.batch(stmts)


def insert(db, table, fields):
    # Columns come only from server constants and the validated domain schema.
    return sql(
        db,
        f"INSERT INTO {table} ({','.join(fields)}) VALUES ({','.join('?' for _ in fields)})",
        *fields.values(),
    )


def update(db, table, fields, user, key):
    return sql(
        db,
        f"UPDATE {table} SET "
        + ",".join(k + "=?" for k in fields)
        + " WHERE user_id=? AND id=?",
        *fields.values(),
        user,
        key,
    )


@app.get(api + "/health")
async def health(request: Request):
    row = await request.scope["env"].DB.prepare("SELECT 1 AS ok").first()
    return ok({"status": "ok" if row.ok else "error"})


class Email(BaseModel):
    email: str = Field(
        min_length=3, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
    )


class Credentials(Email):
    proof: str = Field(pattern="^[0-9a-f]{64}$")
    display_name: str = Field(default="", max_length=40)
    invite_code: str = Field(default="", max_length=128)
    timezone: str = "Asia/Shanghai"


async def limited(request: Request):
    env = request.scope["env"]
    ip = request.headers.get("cf-connecting-ip", "unknown")
    allowed = await env.AUTH_LIMIT.limit({"key": ip})
    if not allowed.success:
        raise HTTPException(429, "操作太频繁，请稍后再试")
    return env


login_env = Depends(limited)


def salt(env, email):
    return (
        base64.b64encode(
            hmac.digest(
                env.PASSWORD_PEPPER.encode(), b"salt:" + email.encode(), "sha256"
            )[:16]
        )
        .decode()
        .rstrip("=")
    )


@app.post(api + "/auth/salt")
async def challenge(body: Email, env=login_env):
    email = body.email.lower()
    stored = await rows(env.DB, "SELECT password_hash FROM users WHERE email=?", email)
    return ok(
        {
            "salt": stored[0]["password_hash"].split("$")[0]
            if stored
            else salt(env, email)
        }
    )


def issue(env, user, session):
    access = jwt.encode(
        {"sub": user, "sid": session, "exp": int(time.time()) + 900},
        env.JWT_SECRET_KEY,
        algorithm="HS256",
    )
    return ok({"user_id": user, "access_token": access})


@app.post(api + "/auth/register", status_code=201)
@app.post(api + "/auth/login")
async def login(request: Request, response: Response, body: Credentials, env=login_env):
    email = body.email.lower()
    db = env.DB
    proof = hmac.digest(
        env.PASSWORD_PEPPER.encode(), bytes.fromhex(body.proof), "sha256"
    ).hex()
    writes = []
    if request.url.path.endswith("/register"):
        if not getattr(env, "INVITE_CODE", None) or not hmac.compare_digest(
            body.invite_code.encode(), env.INVITE_CODE.encode()
        ):
            raise HTTPException(403, "注册需有效邀请码")
        zone(body.timezone)
        if await rows(db, "SELECT id FROM users WHERE email=?", email):
            raise HTTPException(409, "邮箱已注册")
        user = uid()
        writes.append(
            insert(
                db,
                "users",
                {
                    "id": user,
                    "email": email,
                    "password_hash": salt(env, email) + "$" + proof,
                    "timezone": body.timezone,
                    "display_name": body.display_name.strip() or email.split("@")[0],
                    "greeting_motto": "保持专注，高效完成每一件重要的事！",
                },
            )
        )
        for kind, names in (
            ("categories", "工作规划 学习成长 健康管理 生活事务 财务管理 长期目标"),
            ("tags", "工作 学习 生活 健康 家庭 长期目标"),
        ):
            for name, color in zip(
                names.split(),
                ["#538973", "#a46094", "#c67b4e", "#568aa9", "#bf5776", "#8175b4"],
            ):
                writes.append(
                    insert(
                        db,
                        kind,
                        {
                            "id": uid(),
                            "user_id": user,
                            "name": name,
                            "color": color,
                            "created_at": now(),
                            "updated_at": now(),
                        },
                    )
                )
    else:
        found = await rows(
            db, "SELECT id,password_hash FROM users WHERE email=?", email
        )
        if not found or not hmac.compare_digest(
            found[0]["password_hash"].split("$")[-1], proof
        ):
            raise HTTPException(401, "邮箱或密码不正确")
        user = found[0]["id"]
    sid = secrets.token_urlsafe(32)
    hashed = sha256(sid.encode()).hexdigest()
    age = 30 * 86400
    writes.append(
        insert(
            db,
            "sessions",
            {
                "id": hashed,
                "user_id": user,
                "expires": int(time.time()) + age,
                "created_at": now(),
                "updated_at": now(),
            },
        )
    )
    await batch(db, writes)
    response.set_cookie(
        "refresh",
        sid,
        max_age=age,
        httponly=True,
        secure=True,
        samesite="strict",
        path=api + "/auth",
    )
    return issue(env, user, hashed)


def session_id(request):
    return sha256(request.cookies.get("refresh", "").encode()).hexdigest()


async def session(env, sid):
    found = await rows(
        env.DB,
        "SELECT user_id FROM sessions WHERE id=? AND expires>?",
        sid,
        int(time.time()),
    )
    if not found:
        raise HTTPException(401, "请重新登录")
    return found[0]["user_id"]


@app.post(api + "/auth/refresh")
async def refresh(request: Request):
    env = request.scope["env"]
    sid = session_id(request)
    return issue(env, await session(env, sid), sid)


@app.post(api + "/auth/logout")
async def logout(request: Request, response: Response):
    await sql(
        request.scope["env"].DB, "DELETE FROM sessions WHERE id=?", session_id(request)
    ).run()
    response.delete_cookie(
        "refresh", path=api + "/auth", secure=True, httponly=True, samesite="strict"
    )
    return ok(True)


async def current(request: Request):
    env = request.scope["env"]
    try:
        claims = jwt.decode(
            request.headers.get("authorization", "").removeprefix("Bearer "),
            env.JWT_SECRET_KEY,
            algorithms=["HS256"],
        )
    except jwt.InvalidTokenError:
        raise HTTPException(401, "请重新登录")
    return env.DB, await session(env, claims["sid"])


auth = Depends(current)


async def profile(db, user):
    return (await rows(db, f"SELECT {profile_columns} FROM users WHERE id=?", user))[0]


class Profile(BaseModel):
    display_name: str = Field(min_length=1, max_length=40)
    greeting_motto: str = Field(max_length=150)
    timezone: str


@app.get(api + "/me")
async def me(ctx=auth):
    return ok(await profile(*ctx))


@app.patch(api + "/me")
async def patch_me(body: Profile, ctx=auth):
    zone(body.timezone)
    db, user = ctx
    await sql(
        db,
        "UPDATE users SET display_name=?,greeting_motto=?,timezone=? WHERE id=?",
        body.display_name,
        body.greeting_motto,
        body.timezone,
        user,
    ).run()
    return ok(await profile(db, user))


def lunar(day):
    moon, term, holiday = DAYS[(day - Date(1901, 1, 1)).days].split("|")
    return {
        "date": day.isoformat(),
        "lunar": moon,
        "term": term,
        "holiday": holiday,
        "weekday": "周" + "一二三四五六日"[day.weekday()],
    }


def midnight(day, tz):
    return utc(datetime.combine(day, datetime.min.time(), tz))


@app.get(api + "/dashboard/summary")
async def dashboard(date: Date | None = None, ctx=auth):
    db, user = ctx
    person = await profile(db, user)
    tz = zone(person["timezone"])
    clock = datetime.now(tz)
    day = date or clock.date()
    if not 1901 <= day.year <= 2099:
        raise HTTPException(422, "请选择 1901 至 2099 年")
    first = day.replace(day=1)
    monday = day - timedelta(days=day.weekday())
    lo = midnight(min(first, monday), tz)
    hi = midnight(
        max(
            first + timedelta(days=monthrange(day.year, day.month)[1]),
            monday + timedelta(days=7),
        ),
        tz,
    )
    result = await batch(
        db,
        [
            sql(
                db,
                """SELECT * FROM tasks WHERE user_id=? AND deleted_at IS NULL AND
        ((due_at>=? AND due_at<?) OR (scheduled_start<? AND scheduled_end>?)
        OR (completed_at>=? AND completed_at<?) OR (due_at IS NULL AND scheduled_start IS NULL AND status!='done')) ORDER BY created_at""",
                user,
                lo,
                hi,
                hi,
                lo,
                lo,
                hi,
            ),
            sql(
                db,
                "SELECT * FROM events WHERE user_id=? AND deleted_at IS NULL AND start_at<? AND end_at>? ORDER BY created_at",
                user,
                hi,
                lo,
            ),
            sql(
                db,
                "SELECT * FROM reminders WHERE user_id=? AND deleted_at IS NULL AND is_read=0 ORDER BY remind_at LIMIT 50",
                user,
            ),
            *(
                sql(
                    db,
                    f"SELECT * FROM {kind} WHERE user_id=? ORDER BY created_at",
                    user,
                )
                for kind in labels
            ),
        ],
    )
    tasks, events, reminders, categories, tags = map(unpack, result)
    return ok(
        dict(
            me=person,
            today=clock.date().isoformat(),
            hour=clock.hour,
            reminders=reminders,
            categories=categories,
            tags=tags,
            **aggregate(day, tz, tasks, events, lunar),
        )
    )


@app.get(api + "/calendar/month")
async def month(
    year: int = Query(ge=1901, le=2099), month: int = Query(ge=1, le=12), ctx=auth
):
    return ok((await dashboard(Date(year, month, 1), ctx))["data"]["calendar"])


@app.post(api + "/calendar/conflicts")
async def conflicts(
    event: Event, repeat: dict | None = None, exclude: str = "", ctx=auth
):
    db, user = ctx
    tz = zone((await profile(db, user))["timezone"]) if repeat else UTC
    query, params = conflict_query(event, repeat, tz, user, exclude)
    matches = await rows(db, query, *params)
    return ok(matches[0] if matches else {})


@app.get(api + "/calendar/export.ics")
async def calendar_export(ctx=auth):
    db, user = ctx
    items = []
    for k in ("events", "tasks"):
        items.extend(
            await rows(
                db, f"SELECT * FROM {k} WHERE user_id=? AND deleted_at IS NULL", user
            )
        )
    return Response(
        format_calendar(items),
        media_type="text/calendar",
        headers={"Content-Disposition": "attachment; filename=workbench.ics"},
    )


async def lookup(db, user, kind, key, trash=False):
    suffix = (
        ""
        if kind in labels
        else (" AND deleted_at IS NOT NULL" if trash else " AND deleted_at IS NULL")
    )
    items = await rows(
        db, f"SELECT * FROM {kind} WHERE user_id=? AND id=?" + suffix, user, key
    )
    if not items:
        raise HTTPException(404, "记录不存在")
    return items[0]


@app.get(api + "/search")
async def search(q: str = Query(min_length=1, max_length=80, pattern=r"\S"), ctx=auth):
    db, user = ctx
    statement, params = search_query(user, q)
    return ok(await rows(db, statement, *params))


@app.get(api + "/{kind}")
async def listing(
    kind: Kind,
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
    ctx=auth,
):
    db, user = ctx
    columns = "id,title,links" if kind == "projects" and compact else "*"
    if kind == "tasks" and totals:
        columns = "status,count(*) AS count,sum(CASE WHEN status IN ('done','cancelled') THEN 0 ELSE estimated_min END) AS minutes"
    query = f"SELECT {columns} FROM {kind} WHERE user_id=?"
    args = [user]
    if q:
        field = "name" if kind in labels else "title"
        query += f" AND instr(lower({field}),lower(?))>0"
        args.append(q)
    if kind not in labels:
        query += " AND deleted_at IS NOT NULL" if trash else " AND deleted_at IS NULL"
        if kind == "tasks":
            if priority is not None:
                query += " AND priority=?"
                args.append(priority)
            if is_focus is not None:
                query += " AND is_focus=?"
                args.append(is_focus)
            if project_id:
                query += " AND " + project_predicate.replace(":pid", "?")
                args.extend([project_id, project_id])
            if scope == "overdue":
                query += " AND due_at<? AND status NOT IN ('done','cancelled')"
                args.append(now())
            elif scope in ("today", "week"):
                lo, hi = task_window(scope, zone((await profile(db, user))["timezone"]))
                query += " AND ((due_at>=? AND due_at<?) OR (scheduled_start<? AND scheduled_end>?))"
                args.extend([lo, hi, hi, lo])
        if kind == "kb" and starred:
            query += " AND is_starred=1"
        if category:
            query += " AND category_id=?"
            args.append(category)
        if tag:
            query += " AND EXISTS(SELECT 1 FROM json_each(tags) WHERE value=?)"
            args.append(tag)
        if status and kind in ("tasks", "events"):
            query += " AND status=?"
            args.append(status)
        if kind in ("learning", "health_logs", "finance", "projects"):
            if start:
                query += (
                    " AND (end_date IS NULL OR end_date>=?)"
                    if kind == "projects"
                    else " AND entry_date>=?"
                )
                args.append(start.isoformat())
            if end:
                query += " AND entry_date<?"
                args.append(end.isoformat())
        if kind in ("events", "tasks") and (start or end or due):
            tz = zone((await profile(db, user))["timezone"])
            if kind == "tasks" and start:
                query += " AND completed_at>=?"
                args.append(midnight(start, tz))
            if kind == "tasks" and end:
                query += " AND completed_at<?"
                args.append(midnight(end, tz))
            if due and kind == "tasks":
                query += " AND due_at>=? AND due_at<?"
                args.extend([midnight(due, tz), midnight(due + timedelta(days=1), tz)])
            if kind == "events" and start:
                query += " AND end_at>?"
                args.append(midnight(start, tz))
            if kind == "events" and end:
                query += " AND start_at<?"
                args.append(midnight(end, tz))
    if kind == "tasks" and totals:
        return ok(await rows(db, query + " GROUP BY status", *args))
    data = await rows(
        db,
        query + " ORDER BY created_at LIMIT ? OFFSET ?",
        *args,
        size + 1,
        (page - 1) * size,
    )
    return {
        **ok(data[:size]),
        "pagination": {"page": page, "size": size, "more": len(data) > size},
    }


@app.get(api + "/{kind}/{key}")
async def get(kind: Kind, key: str, ctx=auth):
    return ok(await lookup(*ctx, kind, key))


async def fields_for(db, user, kind, body, old):
    if old.get("source") and set(body) != {"is_read"}:
        raise HTTPException(422, "请在原记录中编辑提醒")
    fields = validate_fields(kind, body, old)
    if kind in labels:
        if await rows(
            db,
            f"SELECT id FROM {kind} WHERE user_id=? AND name=? AND id!=?",
            user,
            fields["name"],
            old.get("id", ""),
        ):
            raise HTTPException(409, "名称已存在")
        return fields
    if fields.get("project_id") and fields["project_id"] != old.get("project_id"):
        await lookup(db, user, "projects", fields["project_id"])
    if fields["category_id"] is not None:
        await lookup(db, user, "categories", fields["category_id"])
    ids = fields["tags"]
    if ids and len(
        await rows(
            db,
            "SELECT id FROM tags WHERE user_id=? AND id IN (SELECT value FROM json_each(?))",
            user,
            ids,
        )
    ) != len(ids):
        raise HTTPException(422, "标签无效")
    return fields


def reminder(db, user, kind, row):
    if kind not in ("events", "tasks"):
        return []
    if (
        not row.get("lead_minutes")
        or row["status"] in ("done", "cancelled")
        or row.get("deleted_at")
    ):
        return [
            sql(
                db,
                "DELETE FROM reminders WHERE user_id=? AND source=? AND id=?",
                user,
                kind,
                row["id"],
            )
        ]
    start = row.get("start_at") or row.get("scheduled_start") or row["due_at"]
    when = utc(datetime.fromisoformat(start) - timedelta(minutes=row["lead_minutes"]))
    return [
        sql(
            db,
            """INSERT INTO reminders (id,user_id,source,title,remind_at,is_read,severity,tags,description,created_at,updated_at)
    VALUES (?,?,?,?,?,0,'normal','[]','',?,?) ON CONFLICT(id) DO UPDATE SET
    title=excluded.title, is_read=CASE WHEN remind_at=excluded.remind_at THEN is_read ELSE 0 END,
    remind_at=excluded.remind_at,updated_at=excluded.updated_at
    WHERE reminders.user_id=excluded.user_id AND reminders.source=excluded.source""",
            row["id"],
            user,
            kind,
            row["title"],
            when,
            now(),
            now(),
        )
    ]


@app.post(api + "/finance/import")
async def import_finance(body: list[dict], ctx=auth):
    if not 1 <= len(body) <= 50:
        raise HTTPException(422, "一次导入 1–50 行")
    db, user = ctx
    writes = []
    for item in body:
        fields = await fields_for(db, user, "finance", item, {})
        writes.append(
            insert(
                db,
                "finance",
                {
                    "id": uid(),
                    "user_id": user,
                    "created_at": now(),
                    "updated_at": now(),
                    **fields,
                },
            )
        )
    await batch(db, writes)
    return ok(len(writes))


@app.post(api + "/{kind}", status_code=201)
async def create(kind: Kind, body: dict, ctx=auth):
    db, user = ctx
    rule = body.pop("repeat", None) if kind in ("events", "life") else None
    key = uid()
    if kind == "tasks" and "client_id" in body:
        try:
            key = str(UUID(str(body.pop("client_id"))))
        except ValueError:
            raise HTTPException(422, "无效同步编号")
        existing = await rows(
            db, "SELECT * FROM tasks WHERE user_id=? AND id=?", user, key
        )
        if existing:
            return ok(existing[0])
    fields = await fields_for(db, user, kind, body, {})
    records = (
        occurrences(fields, rule, zone((await profile(db, user))["timezone"]))
        if rule
        else [fields]
    )
    writes = []
    for i, fields in enumerate(records):
        row = dict(
            id=uid() if i else key,
            user_id=user,
            created_at=now(),
            updated_at=now(),
            **fields,
        )
        writes.append(insert(db, kind, row))
        if fields.get("lead_minutes"):
            writes.extend(reminder(db, user, kind, row))
    await batch(db, writes)
    return ok(await lookup(db, user, kind, key))


@app.patch(api + "/{kind}/{key}")
async def edit(kind: Kind, key: str, body: dict, ctx=auth):
    db, user = ctx
    old = await lookup(db, user, kind, key)
    if (
        kind == "tasks"
        and body.pop("base_version", old["updated_at"]) != old["updated_at"]
    ):
        if body == {"status": old["status"]}:
            return ok(old)
        raise HTTPException(409, "云端任务已有更新，请确认状态")
    fields = await fields_for(db, user, kind, body, old)
    fields["updated_at"] = now()
    row = {**old, **fields}
    await batch(
        db, [update(db, kind, fields, user, key), *reminder(db, user, kind, row)]
    )
    return ok(row)


@app.post(api + "/tasks/{key}/toggle")
async def toggle(key: str, ctx=auth):
    old = await lookup(*ctx, "tasks", key)
    result = await edit(
        "tasks", key, {"status": "todo" if old["status"] == "done" else "done"}, ctx
    )
    return ok(
        {"task": result["data"], "kpi": (await dashboard(None, ctx))["data"]["kpi"]}
    )


class Batch(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=50)


@app.post(api + "/tasks/batch/complete")
async def complete(body: Batch, ctx=auth):
    db, user = ctx
    where = " WHERE user_id=? AND id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL"
    if len(await rows(db, "SELECT id FROM tasks" + where, user, body.ids)) != len(
        body.ids
    ):
        raise HTTPException(404, "任务不存在")
    await batch(
        db,
        [
            sql(
                db,
                "UPDATE tasks SET status='done',completed_at=?,updated_at=?"
                + where
                + " AND status!='done'",
                now(),
                now(),
                user,
                body.ids,
            ),
            sql(
                db,
                "DELETE FROM reminders" + where + " AND source='tasks'",
                user,
                body.ids,
            ),
        ],
    )
    return ok(True)


@app.delete(api + "/{kind}/{key}")
async def remove(kind: Kind, key: str, ctx=auth):
    db, user = ctx
    row = await lookup(db, user, kind, key)
    if row.get("source"):
        raise HTTPException(422, "请在原记录中取消提醒")
    if kind in labels:
        match = (
            "category_id=?"
            if kind == "categories"
            else "EXISTS (SELECT 1 FROM json_each(tags) WHERE value=?)"
        )
        for name in ("tasks", "events", "notes", "reminders", *modules):
            if await rows(
                db,
                f"SELECT id FROM {name} WHERE user_id=? AND {match} LIMIT 1",
                user,
                key,
            ):
                raise HTTPException(409, "仍有关联记录")
        await sql(db, f"DELETE FROM {kind} WHERE user_id=? AND id=?", user, key).run()
    else:
        changes = {"deleted_at": now(), "updated_at": now()}
        await batch(
            db,
            [
                update(db, kind, changes, user, key),
                *reminder(db, user, kind, {**row, **changes}),
            ],
        )
    return ok(True)


@app.post(api + "/{kind}/{key}/restore")
async def restore(kind: Kind, key: str, ctx=auth):
    if kind in labels:
        raise HTTPException(422, "无法恢复")
    db, user = ctx
    row = await lookup(db, user, kind, key, True)
    changes = {"deleted_at": None, "updated_at": now()}
    row.update(changes)
    await batch(
        db, [update(db, kind, changes, user, key), *reminder(db, user, kind, row)]
    )
    return ok(row)


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        return await asgi.fetch(app, request, self.env)
