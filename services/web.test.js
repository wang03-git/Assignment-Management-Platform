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
