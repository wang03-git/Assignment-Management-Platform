import { backup } from "./backup.js";
import { buildPushPayload } from "@block65/webcrypto-web-push";
import { chat } from "./assistant.js";
const ok = (data) => Response.json({ data });
const fail = (message, status = 400) =>
  Response.json({ error: { message } }, { status });
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const mime = {
  "image/png": [137, 80, 78, 71, 13, 10, 26, 10],
  "image/jpeg": [255, 216, 255],
  "image/webp": [82, 73, 70, 70],
  "application/pdf": [37, 80, 68, 70, 45],
};
async function drafts(req, db, user, id) {
  if (id !== "new" && !uuid.test(id)) return fail("无效草稿编号");
  if (req.method === "GET") {
    const row = await db
      .prepare(
        "SELECT revision,payload FROM kb_drafts WHERE user_id=? AND record_id=?",
      )
      .bind(user, id)
      .first();
    return ok(
      row ? { revision: row.revision, fields: JSON.parse(row.payload) } : {},
    );
  }
  if (!["PUT", "DELETE"].includes(req.method)) return fail("无效操作", 405);
  if (Number(req.headers.get("Content-Length")) > 150000)
    return fail("草稿过长", 413);
  const { revision, fields } = await req.json();
  if (revision !== "" && !uuid.test(revision)) return fail("无效版本");
  const conflict = () =>
    fail("其他设备已更改草稿，本次未覆盖。请重新打开核对。", 409);
  if (req.method === "DELETE") {
    const result = await db
      .prepare(
        "DELETE FROM kb_drafts WHERE user_id=? AND record_id=? AND revision=?",
      )
      .bind(user, id, revision)
      .run();
    return result.meta.changes ? ok(true) : conflict();
  }
  const limits = {
    title: 160,
    description: 20000,
    url: 2000,
    group_name: 100,
    entry_date: 10,
    category_id: 36,
  };
  if (
    !fields ||
    !["文档", "书签"].includes(fields.kind) ||
    Object.entries(limits).some(
      ([k, n]) => typeof fields[k] !== "string" || fields[k].length > n,
    ) ||
    ["links", "tags"].some(
      (k) =>
        !Array.isArray(fields[k]) ||
        fields[k].length > 100 ||
        fields[k].some((x) => typeof x !== "string" || !uuid.test(x)),
    ) ||
    Object.keys(fields).length !== 9
  )
    return fail("请检查草稿内容及字段长度", 422);
  if (
    id !== "new" &&
    !(await db
      .prepare(
        "SELECT id FROM kb WHERE user_id=? AND id=? AND deleted_at IS NULL",
      )
      .bind(user, id)
      .first())
  )
    return fail("资料不存在", 404);
  const next = crypto.randomUUID(),
    payload = JSON.stringify(fields);
  const result = await (
    revision
      ? db
          .prepare(
            "UPDATE kb_drafts SET revision=?,payload=? WHERE user_id=? AND record_id=? AND revision=?",
          )
          .bind(next, payload, user, id, revision)
      : db
          .prepare(
            "INSERT OR IGNORE INTO kb_drafts(revision,payload,user_id,record_id) VALUES(?,?,?,?)",
          )
          .bind(next, payload, user, id)
  ).run();
  return result.meta.changes ? ok({ revision: next }) : conflict();
}
async function files(req, env, user, kind, id, key) {
  const avatar = kind === "avatar" && id === user;
  if (kind === "manifest" && req.method === "GET") {
    const page = await env.FILES.list({
      prefix: user + "/",
      cursor: new URL(req.url).searchParams.get("cursor") || undefined,
      include: ["customMetadata"],
    });
    return ok({
      cursor: page.truncated ? page.cursor : null,
      files: page.objects.map((f) => ({
        path: f.key.slice(user.length + 1),
        name: f.customMetadata.name,
        size: f.size,
      })),
    });
  }
  if (
    (!avatar && !["life", "notes", "kb"].includes(kind)) ||
    !uuid.test(id) ||
    (key && !uuid.test(key))
  )
    return fail("无效文件路径");
  if (
    !avatar &&
    !(await env.DB.prepare(
      "SELECT id FROM " +
        kind +
        " WHERE user_id=? AND id=?" +
        (req.method === "GET" ? "" : " AND deleted_at IS NULL"),
    )
      .bind(user, id)
      .first())
  )
    return fail("记录不存在", 404);
  const prefix = user + "/" + kind + "/" + id + "/";
  if (key) {
    if (req.method === "DELETE") {
      await env.FILES.delete(prefix + key);
      return ok(true);
    }
    if (req.method !== "GET") return fail("不支持此操作");
    const file = await env.FILES.get(prefix + key);
    if (!file) return fail("附件不存在", 404);
    return new Response(file.body, {
      headers: {
        "Content-Type": file.httpMetadata.contentType,
        "Content-Disposition":
          "attachment; filename*=UTF-8''" +
          encodeURIComponent(file.customMetadata.name),
        "Cache-Control": "private,no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  const list = await env.FILES.list({
    prefix,
    include: ["customMetadata"],
    limit: 51,
  });
  if (req.method === "GET")
    return ok(
      list.objects.map((f) => ({
        key: f.key.slice(prefix.length),
        name: f.customMetadata.name,
        size: f.size,
      })),
    );
  if (req.method !== "POST" || list.objects.length >= 50)
    return fail("每条记录最多 50 个附件");
  const size = Number(req.headers.get("Content-Length")),
    type = req.headers.get("Content-Type");
  const name = new URL(req.url).searchParams.get("name");
  if (
    !name ||
    name.length > 160 ||
    /[\\/\x00-\x1f]/.test(name) ||
    !Object.hasOwn(mime, type) ||
    (avatar && (!type.startsWith("image/") || size > 2097152)) ||
    !(size > 0 && size <= 20 * 1024 * 1024)
  )
    return fail("仅支持 20 MB 内的 PNG、JPEG、WebP 或 PDF");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (
    bytes.length !== size ||
    !mime[type].every((v, i) => bytes[i] === v) ||
    (type === "image/webp" &&
      String.fromCharCode(...bytes.slice(8, 12)) !== "WEBP")
  )
    return fail("文件内容与类型不匹配");
  const file = avatar ? user : crypto.randomUUID();
  await env.FILES.put(prefix + file, bytes, {
    customMetadata: { name },
    httpMetadata: { contentType: type },
  });
  return ok({ key: file, name, size });
}
export function allowed(endpoint) {
  return (
    typeof endpoint === "string" &&
    endpoint.length < 3000 &&
    /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([\w-]+\.)?push\.apple\.com|[\w-]+\.notify\.windows\.com)\//.test(
      endpoint,
    )
  );
}
async function send(env, sub, data) {
  const payload = await buildPushPayload(
    { data: JSON.stringify(data), options: { ttl: 3600 } },
    sub,
    JSON.parse(env.VAPID),
  );
  const result = await fetch(sub.endpoint, { ...payload, redirect: "manual" });
  if ([404, 410].includes(result.status))
    await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint=?")
      .bind(sub.endpoint)
      .run();
  return result.ok;
}
export async function scheduled(event, env) {
  const now = new Date(event.scheduledTime).toISOString();

  const since = new Date(event.scheduledTime - 3600000).toISOString();
  if (now.slice(11, 16) === "00:00")
    await env.DB.prepare("DELETE FROM push_log WHERE stamp<?")
      .bind(since)
      .run();
  const { results } = await env.DB.prepare(
    `SELECT s.subscription,r.id,r.title,r.source,r.remind_at
 FROM reminders r JOIN push_subscriptions s ON s.user_id=r.user_id
 WHERE r.deleted_at IS NULL AND r.is_read=0 AND r.remind_at BETWEEN ? AND ? AND r.remind_at>=s.joined
 AND NOT EXISTS(SELECT 1 FROM push_log WHERE endpoint=s.endpoint AND reminder=r.id AND stamp=r.remind_at)
 ORDER BY r.remind_at LIMIT 8`,
  )
    .bind(since, now)
    .all();
  for (const r of results) {
    const sub = JSON.parse(r.subscription);
    try {
      if (
        await send(env, sub, {
          title: r.title,
          path: (r.source || "reminders") + "/" + r.id,
        })
      )
        await env.DB.prepare("INSERT OR IGNORE INTO push_log VALUES(?,?,?)")
          .bind(sub.endpoint, r.id, r.remind_at)
          .run();
    } catch {
      console.warn("Push delivery failed");
    }
  }
  if (env.BARK_USER_ID && env.BARK_KEY) {
    const target = "bark:" + env.BARK_USER_ID;
    const { results: due } = await env.DB.prepare(
      `SELECT id,source,title,remind_at FROM reminders r
 WHERE user_id=? AND is_read=0 AND deleted_at IS NULL AND remind_at BETWEEN ? AND ?
 AND NOT EXISTS(SELECT 1 FROM push_log WHERE endpoint=? AND reminder=r.id AND stamp=r.remind_at)
 ORDER BY remind_at LIMIT 5`,
    )
      .bind(env.BARK_USER_ID, since, now, target)
      .all();
    for (const r of due) {
      try {
        const response = await fetch("https://api.day.app/push", {
          method: "POST",
          redirect: "error",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            device_key: env.BARK_KEY,
            title: "工作台提醒",
            body: r.title,
            url:
              "https://assignment-management-platform.pages.dev/#" +
              (r.source || "reminders") +
              "/" +
              r.id,
          }),
        });
        if (response.ok && (await response.json()).code === 200)
          await env.DB.prepare("INSERT OR IGNORE INTO push_log VALUES(?,?,?)")
            .bind(target, r.id, r.remind_at)
            .run();
      } catch {
        console.warn("Bark delivery failed");
      }
    }
  }
  await backup(env, new Date(event.scheduledTime));
}
async function handle(req, env) {
  const url = new URL(req.url),
    [route, a, b, c] = url.pathname.slice("/api/v1/".length).split("/");
  const headers = { Authorization: req.headers.get("Authorization") || "" };
  const profile = await env.API.fetch(url.origin + "/api/v1/me", { headers });
  if (!profile.ok) return profile;
  const me = (await profile.json()).data,
    user = me.id;
  if (route === "drafts") return drafts(req, env.DB, user, a);
  if (route === "files") return files(req, env, user, a, b, c);
  if (req.method === "GET" && route === "push")
    return ok(JSON.parse(env.VAPID).publicKey);
  if (route === "ai" && a === "export" && req.method === "GET") {
    const from = Number(url.searchParams.get("from") || 0);
    return ok(
      (
        await env.DB.prepare(
          "SELECT id,question,answer FROM ai_history WHERE user_id=? AND id>? ORDER BY id LIMIT 100",
        )
          .bind(user, from)
          .all()
      ).results,
    );
  }
  if (route === "ai" && a === "history") {
    if (req.method === "DELETE") {
      await env.DB.prepare("DELETE FROM ai_history WHERE user_id=?")
        .bind(user)
        .run();
      return ok(true);
    }
    return ok(
      (
        await env.DB.prepare(
          "SELECT question,answer FROM ai_history WHERE user_id=? ORDER BY id DESC LIMIT 12",
        )
          .bind(user)
          .all()
      ).results.reverse(),
    );
  }
  if (
    !["POST", "DELETE"].includes(req.method) ||
    Number(req.headers.get("Content-Length")) > 64000
  )
    return fail("无效请求");
  const data = await req.json();
  if (route === "push" && a === "subscribe") {
    const { endpoint, keys } = data;
    if (!allowed(endpoint)) return fail("浏览器推送地址不受支持");
    if (req.method === "DELETE") {
      await env.DB.prepare(
        "DELETE FROM push_subscriptions WHERE endpoint=? AND user_id=?",
      )
        .bind(endpoint, user)
        .run();
      return ok(true);
    }
    if (
      !/^[A-Za-z0-9_-]{87}$/.test(keys?.p256dh) ||
      !/^[A-Za-z0-9_-]{22}$/.test(keys?.auth)
    )
      return fail("无效订阅");
    if (!(await env.LIMIT.limit({ key: user })).success)
      return fail("请稍后再试", 429);
    const sub = { endpoint, keys };
    if (!(await send(env, sub, { title: "工作台推送已开启", path: "" })))
      return fail("推送服务未接受订阅");
    await env.DB.prepare(
      "INSERT OR REPLACE INTO push_subscriptions VALUES(?,?,?,?)",
    )
      .bind(endpoint, user, JSON.stringify(sub), new Date().toISOString())
      .run();
    return ok(true);
  }
  if (route === "ai" && a === "chat") {
    if (!(await env.LIMIT.limit({ key: user })).success)
      return fail("请稍后再试", 429);
    return chat(env, me, data);
  }
  if (
    route === "ai" &&
    a === "actions" &&
    b === "confirm" &&
    data.confirm === true &&
    ["tasks", "events", "finance", "reviews"].includes(data.kind)
  ) {
    return env.API.fetch(url.origin + "/api/v1/" + data.kind, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(data.fields),
    });
  }
  return fail("请先确认操作", 422);
}
export default {
  scheduled,
  async fetch(req, env) {
    try {
      return await handle(req, env);
    } catch (e) {
      console.error(e.name);
      return fail("服务暂不可用，请稍后重试", 503);
    }
  },
};
