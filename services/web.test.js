import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import worker, { scheduled, allowed } from "./index.js";
import { chat } from "./assistant.js";
test("only HTTPS push providers and encrypted messages", async (t) => {
  const endpoint = "https://fcm.googleapis.com/fcm/send/test";
  assert(allowed(endpoint));
  for (const url of [
    "https://fcm.googleapis.com.example.org/test",
    "http://fcm.googleapis.com/test",
    "https://example.org/",
  ])
    assert(!allowed(url));
  const keys = () => {
    const k = createECDH("prime256v1");
    k.generateKeys();
    return {
      publicKey: k.getPublicKey().toString("base64url"),
      privateKey: k.getPrivateKey().toString("base64url"),
    };
  };
  const subscription = JSON.stringify({
    endpoint,
    keys: {
      p256dh: keys().publicKey,
      auth: randomBytes(16).toString("base64url"),
    },
  });
  const r = {
    id: crypto.randomUUID(),
    title: "task reminder",
    source: "tasks",
    remind_at: new Date().toISOString(),
    subscription,
  };
  const writes = [];
  const DB = {
    prepare: (sql) => ({
      bind: (...args) => ({
        all: () => ({ results: [r] }),
        run: () => writes.push({ sql, args }),
      }),
    }),
  };
  const post = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 201 }),
  );
  await scheduled(
    { scheduledTime: Date.parse("2026-12-31T18:00:00Z") },
    {
      DB,
      VAPID: JSON.stringify({ ...keys(), subject: "https://example.org" }),
    },
  );
  assert.equal(post.mock.callCount(), 1);
  const [target, payload] = post.mock.calls[0].arguments;
  assert.equal(target, endpoint);
  assert(!Buffer.from(payload.body).includes(r.title));
  assert.equal(
    new Headers(payload.headers).get("Content-Encoding"),
    "aes128gcm",
  );
  assert.deepEqual(writes.at(-1).args, [endpoint, r.id, r.remind_at]);
});
test("authentication and confirmation are both required", async () => {
  const url = "https://example.org/api/v1/ai/actions/confirm";
  const request = () =>
    new Request(url, {
      method: "POST",
      body: JSON.stringify({ kind: "tasks", fields: { title: "test" } }),
    });
  const API = { fetch: () => new Response(null, { status: 401 }) };
  assert.equal((await worker.fetch(request(), { API })).status, 401);
  API.fetch = () => Response.json({ data: { id: "user" } });
  assert.equal((await worker.fetch(request(), { API })).status, 422);
});
test("fragmented SSE responses", async () => {
  const AI = {
    run: async () =>
      new ReadableStream({
        start(c) {
          for (const chunk of [
            'data: {"res',
            'ponse":"hello"}\n\ndata: [DONE]\n\n',
          ])
            c.enqueue(new TextEncoder().encode(chunk));
          c.close();
        },
      }),
  };
  const r = await chat(
    { AI },
    { timezone: "Asia/Shanghai" },
    { question: "test", mode: "问答" },
  );
  const s = await r.text();
  assert.match(s, /"delta":"hello"/);
  assert.match(s, /"done":true/);
});
test("daily copies exclude login credentials and scope queries to one owner", async () => {
  const { backup } = await import("./backup.js");
  const copies = [];
  const env = {
    DB: {
      prepare: (sql) => ({
        all: () => ({ results: [{ id: "alice" }] }),
        bind: (id) => ({
          id,
          sql,
          all: () => ({ results: [{ id: "alice" }] }),
        }),
      }),
      batch: (queries) =>
        queries.map((q) => {
          assert.match(q.sql, /WHERE user_id=\?/);
          assert.equal(q.id, "alice");
          return { results: [] };
        }),
    },
    FILES: { put: (key, value) => copies.push([key, JSON.parse(value)]) },
  };
  await backup(env, new Date("2026-12-31T02:50:00Z"));
  assert.equal(copies[0][0], "daily/alice/4.json");
  assert(!("sessions" in copies[0][1]));
  assert.deepEqual(copies[0][1].tasks, []);
});
test("Bark only uses configured owner", async (t) => {
  const post = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ code: 200 }),
  );
  const calls = [];
  const DB = {
    prepare: (sql) => ({
      bind: (...args) => ({
        all: () => {
          if (sql.includes("JOIN push_subscriptions")) return { results: [] };
          assert.equal(args[0], "alice");
          return {
            results: [{ id: "reminder", title: "test", remind_at: "test" }],
          };
        },
        run: () => calls.push(args),
      }),
    }),
  };
  await scheduled(
    { scheduledTime: Date.parse("2026-12-31T18:00:00Z") },
    { DB, BARK_USER_ID: "alice", BARK_KEY: "example" },
  );
  assert.equal(post.mock.callCount(), 1);
  assert.equal(calls[0][0], "bark:alice");
});

test("knowledge retrieval spans old documents, long text and chunk boundaries", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { retrieve } = await import("./assistant.js");
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE kb(id INTEGER PRIMARY KEY, user_id TEXT, title TEXT, description TEXT, created_at INTEGER, deleted_at TEXT)",
  );
  const insert = db.prepare("INSERT INTO kb VALUES(NULL,?, '记录', ?, ?, ?)");
  const body = "甲".repeat(5048) + "榕树厅读书会";
  insert.run("user", body, 0, null);
  const schema = readFileSync(new URL("./chunks.sql", import.meta.url), "utf8");
  db.exec(schema);
  db.exec(schema);
  for (let i = 1; i < 45; i++) insert.run("user", "其他", i, null);
  insert.run("other", body, 50, null);
  insert.run("user", body, 51, "deleted");
  const DB = {
    prepare: (sql) => ({
      bind: (...params) => ({
        all: () => ({ results: db.prepare(sql).all(...params) }),
      }),
    }),
  };
  const hits = await retrieve({ DB }, "user", "榕树厅读书会在哪？");
  assert.equal(hits[0].id, "1");
  assert.ok(hits[0].body.includes("榕树厅读书会"));
  assert.ok(hits.every((r) => r.id <= 45));
  assert.deepEqual(await retrieve({ DB }, "empty", "读书会"), []);
  assert.equal(hits.length, 1);
  assert.equal(
    (await retrieve({ DB }, "user", "榕树厅读书会在哪？"))[0].id,
    "1",
  );
  db.exec("UPDATE kb SET description='蓝色天空' WHERE id=1");
  assert.deepEqual(await retrieve({ DB }, "user", "榕树厅读书会在哪？"), []);
  assert.equal((await retrieve({ DB }, "user", "蓝色"))[0].id, "1");
  db.exec("UPDATE kb SET deleted_at='today' WHERE id=1");
  assert.deepEqual(await retrieve({ DB }, "user", "蓝色"), []);
  db.exec("UPDATE kb SET deleted_at=NULL WHERE id=1");
  assert.equal((await retrieve({ DB }, "user", "蓝色天空"))[0].id, "1");
  db.exec("DELETE FROM kb WHERE id=1");
  assert.deepEqual(await retrieve({ DB }, "user", "蓝色天空"), []);
  db.close();
});

test("drafts isolate owners and reject stale saves and deletes", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readFileSync } = await import("node:fs");
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE users(id TEXT PRIMARY KEY); INSERT INTO users VALUES ('one'),('two');",
  );
  db.exec(readFileSync(new URL("./drafts.sql", import.meta.url), "utf8"));
  const DB = {
    prepare: (sql) => ({
      bind: (...p) => ({
        first: () => db.prepare(sql).get(...p),
        run: () => ({ meta: db.prepare(sql).run(...p) }),
      }),
    }),
  };
  const fields = {
    title: "A",
    description: "内容",
    url: "",
    group_name: "路径",
    category_id: "",
    entry_date: "2026-12-31",
    kind: "文档",
    links: [],
    tags: [],
  };
  const call = (id, method = "GET", revision = "") =>
    worker.fetch(
      new Request("https://test/api/v1/drafts/new", {
        method,
        body:
          method === "GET" ? undefined : JSON.stringify({ revision, fields }),
      }),
      { DB, API: { fetch: () => Response.json({ data: { id } }) } },
    );
  const rev = (await (await call("one", "PUT")).json()).data.revision;
  assert.ok(rev);
  assert.deepEqual((await (await call("two")).json()).data, {});
  assert.deepEqual((await (await call("one")).json()).data.fields, fields);
  assert.equal((await call("one", "PUT")).status, 409);
  const next = (await (await call("one", "PUT", rev)).json()).data.revision;
  assert.equal((await call("one", "DELETE", rev)).status, 409);
  assert.equal((await call("one", "DELETE", next)).status, 200);
  assert.deepEqual((await (await call("one")).json()).data, {});
  db.close();
});
