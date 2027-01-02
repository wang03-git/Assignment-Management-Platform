import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

import main
from db import metadata


@pytest.fixture
def client(tmp_path, monkeypatch):
    main.limiter.reset()
    engine = create_engine(f"sqlite:///{tmp_path}/test.db")
    metadata.create_all(engine)
    monkeypatch.setattr(main, "engine", engine)
    monkeypatch.setenv("ALLOW_REGISTRATION", "true")
    monkeypatch.delenv("INVITE_CODE", raising=False)
    return TestClient(main.app, base_url="http://testserver/api/v1/")


def register(client, name="alice"):
    r = client.post(
        "auth/register",
        json={"email": name + "@example.org", "password": "test-only-123"},
    )
    assert r.status_code == 201, r.text
    client.headers["Authorization"] = "Bearer " + r.json()["data"]["access_token"]


def test_auth(client, monkeypatch):
    assert client.get("health").is_success
    assert client.get("me").status_code == 401
    monkeypatch.setenv("INVITE_CODE", "test")
    assert (
        client.post(
            "auth/register", json={"email": "a@example.org", "password": "test-only"}
        ).status_code
        == 403
    )
    monkeypatch.delenv("INVITE_CODE")
    register(client)
    assert client.post("auth/refresh").is_success
    assert client.post("auth/logout").is_success
    assert client.get("me").status_code == 401
    assert client.post("auth/refresh").status_code == 401


def test_records(client):
    register(client)

    def dash():
        return client.get("dashboard/summary?date=2026-02-17").json()["data"]

    d = dash()
    assert d["selected"]["lunar"] == "正月初一"
    assert len(d["calendar"]) == 28
    tag = d["tags"][0]["id"]
    a, b = "2026-02-17T15:30:00Z", "2026-02-17T16:30:00Z"
    assert (
        client.post(
            "events", json={"title": "反向", "start_at": b, "end_at": a}
        ).status_code
        == 422
    )
    event = client.post(
        "events", json={"title": "跨日", "start_at": a, "end_at": b}
    ).json()["data"]
    task = client.post(
        "tasks",
        json={
            "title": "写作",
            "tags": [tag],
            "scheduled_start": a,
            "scheduled_end": b,
            "due_at": a,
        },
    ).json()["data"]
    path = "tasks/" + task["id"]
    assert client.get("tasks?tag=" + tag).json()["data"] == [task]
    assert client.delete("tags/" + tag).status_code == 409
    d = dash()
    assert (
        len(d["timeline"]) == 2
        and d["selected"]["tasks"] == 1
        and d["calendar"][17]["events"] == 1
    )
    assert client.post(path + "/toggle").is_success
    assert dash()["week"]["done"] == 1
    assert client.delete(path).is_success and dash()["kpi"]["total"] == 0
    assert client.post(path + "/restore").is_success
    assert client.patch(path, json={"status": "in_progress"}).is_success
    assert dash()["kpi"]["in_progress"] == 1
    register(client, "bob")
    assert not dash()["timeline"]
    assert client.delete("events/" + event["id"]).status_code == 404
    assert client.patch(path, json={"title": "越权"}).status_code == 404
    assert client.post("notes", json={"title": "x", "tags": [tag]}).status_code == 422


def test_schedule(client):
    register(client)
    body = {
        "title": "例会",
        "start_at": "2026-12-25T09:00:00+08:00",
        "end_at": "2026-12-25T10:00:00+08:00",
        "repeat": {"frequency": "weekdays", "count": 3},
    }
    assert client.post("events", json=body).is_success
    assert len(client.get("events?start=2026-12-28").json()["data"]) == 2
    assert client.get("calendar/export.ics").text.count("BEGIN:VEVENT") == 3
    key = client.post("tasks", json={"title": "test"}).json()["data"]["id"]
    assert (
        client.post("tasks/batch/complete", json={"ids": [key, "missing"]}).status_code
        == 404
    )
    assert not client.get("tasks?start=2000-01-01").json()["data"]
    assert client.get("tasks/" + key).json()["data"]["status"] == "todo"
    assert client.post("tasks/batch/complete", json={"ids": [key]}).is_success
    assert client.get("tasks/" + key).json()["data"]["status"] == "done"
    assert client.get("tasks?start=2000-01-01&end=2100-01-01").json()["data"]
    assert not client.get("tasks?end=2000-01-01").json()["data"]


def test_lead(client):
    register(client)
    task = client.post(
        "tasks",
        json={"title": "交作业", "due_at": "2026-12-31T00:05:00Z", "lead_minutes": 10},
    ).json()["data"]
    path = "tasks/" + task["id"]

    def alerts():
        return client.get("reminders").json()["data"]

    assert alerts()[0]["remind_at"].startswith("2026-12-30T23:55")
    assert client.patch("reminders/" + task["id"], json={"is_read": True}).is_success
    assert client.patch(path, json={"lead_minutes": 30}).is_success
    assert not alerts()[0]["is_read"]
    assert client.delete(path).is_success and not alerts()
    assert client.post(path + "/restore").is_success and alerts()
    assert client.post(path + "/toggle").is_success and not alerts()


def test_modules(client):
    register(client)
    tag = client.get("tags").json()["data"][0]["id"]
    base = {"title": "测试", "entry_date": "2026-12-31", "tags": [tag]}
    cash = dict(**base, kind="支出", group_name="餐饮", amount_cents=123)
    assert (
        client.post(
            "finance/import", json=[cash, {**cash, "amount_cents": 1.2}]
        ).status_code
        == 422
    )
    assert client.get("finance").json()["data"] == []
    assert client.post("finance/import", json=[cash]).is_success
    paths = []
    for name, fields in {
        "projects": {"kind": "进行中", "milestones": [{"title": "一期"}]},
        "learning": {"kind": "阅读", "minutes": 15},
        "health_logs": {"kind": "运动", "metric": 22, "unit": "分钟", "calories": 160},
        "life": {"kind": "日记", "items": [{"title": "苹果"}]},
        "finance": cash,
        "kb": {"kind": "书签", "url": "https://example.org"},
        "reviews": {"kind": "周复盘"},
    }.items():
        result = client.post(name, json={**base, **fields})
        assert result.status_code == 201, result.text
        if name in ("learning", "health_logs", "finance", "projects"):
            assert client.get(name + "?start=2026-12-31&end=2027-01-01").json()["data"]
            assert not client.get(name + "?end=2026-12-31").json()["data"]
            if name != "projects":
                assert not client.get(name + "?start=2027-01-01").json()["data"]
        path = name + "/" + result.json()["data"]["id"]
        if name == "kb":
            assert not client.get("kb?starred=true").json()["data"]
            assert client.patch(path, json={"is_starred": True}).is_success
            assert client.get("kb?starred=true").json()["data"][0]["is_starred"] is True
            assert client.patch(path, json={"is_starred": False}).is_success
            assert not client.get("kb?starred=true").json()["data"]
        paths.append(path)
        assert (
            client.patch(path, json={"title": "修改"}).json()["data"]["title"] == "修改"
        )
        assert client.get(name + "?tag=" + tag).json()["data"]
        assert client.delete(path).is_success
        assert client.post(path + "/restore").is_success
    assert client.delete("tags/" + tag).status_code == 409
    register(client, "bob")
    for path in paths:
        assert client.get(path).status_code == 404


def test_household_repeat(client):
    register(client)
    fields = {
        "kind": "家务",
        "title": "清洁",
        "entry_date": "2026-12-29",
        "repeat": {"frequency": "weekly", "count": 2},
    }
    assert client.post("life", json=fields).is_success
    assert [r["entry_date"] for r in client.get("life").json()["data"]] == [
        "2026-12-29",
        "2027-01-05",
    ]
    assert client.post("life", json={**fields, "kind": "日记"}).status_code == 422


def test_conflicts(client):
    register(client, "calendar")
    a, b = "2027-01-08T23:30:00Z", "2027-01-09T01:00:00Z"
    task = client.post(
        "tasks", json={"title": "夜班", "scheduled_start": a, "scheduled_end": b}
    ).json()["data"]

    def check(start, end, repeat=None, exclude=""):
        response = client.post(
            "calendar/conflicts",
            params={"exclude": exclude},
            json={
                "event": {"title": "会议", "start_at": start, "end_at": end},
                "repeat": repeat,
            },
        )
        assert response.is_success, response.text
        return response.json()["data"]

    assert check(a, b) == {"title": "夜班"}
    assert not check(a, b, exclude=task["id"])
    assert not check(b, "2027-01-09T02:00:00Z")
    assert check(
        "2027-01-02T00:00:00Z",
        "2027-01-02T01:00:00Z",
        {"frequency": "weekly", "count": 52},
    )
    assert (
        check(a, "2027-01-10T01:00:00Z", {"frequency": "daily", "count": 2})["title"]
        == "同一组重复日程"
    )
    client.patch("tasks/" + task["id"], json={"status": "cancelled"})
    assert not check(a, b)
    event = client.post(
        "events", json={"title": "跨日", "start_at": a, "end_at": b}
    ).json()["data"]
    assert check(a, b)["title"] == "跨日"
    client.delete("events/" + event["id"])
    assert not check(a, b)
    client.patch("tasks/" + task["id"], json={"status": "todo"})
    register(client, "another")
    assert not check(a, b)


def test_global_search(client):
    register(client)
    assert client.get("search?q=%20").status_code == 422
    for i in range(7):
        client.post("tasks", json={"title": f"Plan%{i}"})
    body = {"title": "plan%项目", "kind": "进行中", "entry_date": "2027-01-01"}
    assert client.post("projects", json=body).is_success
    result = client.post("kb", json={**body, "kind": "文档"}).json()["data"]
    client.delete("kb/" + result["id"])
    hits = client.get("search", params={"q": "plan%"}).json()["data"]
    assert len(hits) == 6
    assert {r["source"] for r in hits} == {"tasks", "projects"}
    register(client, "bob")
    assert not client.get("search?q=plan").json()["data"]


def test_task_board(client):
    from datetime import UTC, datetime, timedelta

    register(client)
    now = datetime.now(UTC)
    project = client.post(
        "projects", json={"title": "项目", "entry_date": "2026-01-01", "kind": "进行中"}
    ).json()["data"]
    pid = project["id"]
    base = {
        "title": "测试",
        "estimated_min": 15,
        "priority": 1,
        "is_focus": True,
        "project_id": pid,
        "due_at": now.isoformat(),
    }
    for i in range(51):
        r = client.post("tasks", json={**base, "title": str(i)})
        assert r.is_success, r.text
    path = "tasks?project_id=" + pid + "&priority=1&is_focus=true"
    assert len(client.get(path + "&scope=today&page=2&size=50").json()["data"]) == 1
    assert client.get(path + "&scope=week&totals=true").json()["data"] == [
        {"status": "todo", "count": 51, "minutes": 765}
    ]
    key = r.json()["data"]["id"]
    assert client.patch("tasks/" + key, json={"status": "done"}).is_success
    assert client.get(path + "&scope=overdue&totals=true").json()["data"] == [
        {"status": "todo", "count": 50, "minutes": 750}
    ]
    assert not client.get("tasks?priority=2").json()["data"]
    legacy = client.post(
        "tasks",
        json={
            "title": "旧记录",
            "scheduled_start": (now - timedelta(days=1)).isoformat(),
            "scheduled_end": (now + timedelta(days=1)).isoformat(),
        },
    ).json()["data"]
    client.patch("projects/" + pid, json={"links": [legacy["id"]]})
    assert client.get("tasks?scope=today&project_id=" + pid + "&priority=2").json()[
        "data"
    ] == [legacy]
    assert client.post("tasks", json={**base, "estimated_min": -1}).status_code == 422
    register(client, "other")
    assert not client.get(path + "&totals=true").json()["data"]
    assert not client.post("tasks", json=base).is_success
