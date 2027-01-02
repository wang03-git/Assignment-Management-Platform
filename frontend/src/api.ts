/// <reference types="vite/client" />
import { confirmAction } from "./components/ConfirmDialog";
import {
  cacheable,
  remember,
  cached,
  enqueue,
  forget,
  replay,
} from "./offline";
export type Kind =
  "tasks" | "events" | "reminders" | "notes" | "tags" | "categories";
export type Row = {
  updated_at?: string;
  id: string;
  title: string;
  description: string;
  status: string;
  category_id: string;
  tags: string[];
  due_at: string;
  scheduled_start: string;
  scheduled_end: string;
  start_at: string;
  end_at: string;
  location: string;
  priority: number;
  estimated_min?: number;
  is_focus?: boolean;
  project_id?: string | null;
  subtasks: { title: string; done: boolean }[];
  remind_at: string;
  source?: "tasks" | "events";
  lead_minutes?: number;
  severity: string;
  is_read: boolean;
  name: string;
  color: string;
  kind?: Kind;
};
export type Day = {
  date: string;
  weekday: string;
  lunar: string;
  holiday: string;
  term: string;
  tasks: number;
  events: number;
};
export type Data = {
  me: {
    id: string;
    email: string;
    display_name: string;
    greeting_motto: string;
    timezone: string;
  };
  today: string;
  hour: number;
  selected: Day;
  calendar: Day[];
  agenda: Record<string, Row[]>;
  timeline: Row[];
  tasks: Row[];
  inbox: Row[];
  week: Record<string, number>;
  weekly_tasks: Row[];
  kpi: Record<string, number>;
  tags: Row[];
  categories: Row[];
  reminders: Row[];
};
export const cloud =
  typeof window !== "undefined" && import.meta.env.VITE_CLOUD === "true";
let token = "",
  account =
    cloud && !navigator.onLine
      ? localStorage.getItem("offline-user") || ""
      : "";
export async function sync(user: string) {
  if (!cloud || !navigator.onLine || account !== user) return false;
  if (!token) await api("auth/refresh", "POST");
  return replay(user, async (p, m, b) => {
    if (account !== user || !navigator.onLine) throw Error("同步暂停");
    return api(p, m, b);
  });
}
export function complete(id: string, status: string, updated?: string) {
  if (cloud && !navigator.onLine)
    return enqueue(account, id, false, { status }, updated);
  return api("tasks/" + id, "PATCH", { status });
}
// Only preview an authenticated account's own data. A late cache read must never replace a fresh response.
export async function readFresh(
  path: string,
  preview: (data: unknown) => void,
) {
  const user = account;
  let loading = true;
  if (cloud && token && user && navigator.onLine && cacheable(path)) {
    cached(user, path)
      .then((data) => {
        if (loading && user === account) preview(data);
      })
      .catch(() => {});
  }
  try {
    return await api(path);
  } finally {
    loading = false;
  }
}
export async function api(
  path: string,
  method = "GET",
  body?: unknown,
  retry = true,
): Promise<unknown> {
  if (cloud && !navigator.onLine) {
    if (method === "GET") return cached(account, path);
    if (method === "POST" && path === "tasks")
      return enqueue(account, crypto.randomUUID(), true, body as Partial<Row>);
    throw Error("请联网后操作");
  }
  const owner = account;
  const response = await fetch("/api/v1/" + path, {
    signal: path === "ai/chat" ? AbortSignal.timeout(35000) : undefined,
    method,
    headers: {
      ...(body instanceof File
        ? { "Content-Type": body.type }
        : { "Content-Type": "application/json" }),
      Authorization: "Bearer " + token,
    },
    body: body instanceof File ? body : JSON.stringify(body),
  });
  if (response.status === 401 && retry && !path.startsWith("auth/")) {
    await api("auth/refresh", "POST");
    return api(path, method, body, false);
  }
  if (response.ok && path === "ai/chat") return response.body;
  if (
    response.ok &&
    path.startsWith("files/") &&
    !response.headers.get("content-type")?.startsWith("application/json")
  )
    return response.blob();
  if (response.ok && path === "calendar/export.ics") return response.blob();
  const json = await response.json();
  if (!response.ok) {
    if (response.status === 401 && path === "auth/refresh") {
      localStorage.removeItem("offline-user");
      window.dispatchEvent(new Event("expired"));
    }
    throw Error(json.error?.message || "请求失败");
  }
  if (path === "auth/logout") {
    token = account = "";
    localStorage.removeItem("offline-user");
    await forget(owner).catch(() => {});
  }
  if (path === "auth/refresh" && account && account !== json.data.user_id) {
    token = account = "";
    window.dispatchEvent(new Event("expired"));
    throw Error("账号已切换，请重新登录");
  }
  if (json.data.access_token) account = json.data.user_id;
  if (json.data.access_token) {
    token = json.data.access_token;
    if (cloud) localStorage.setItem("offline-user", account);
  }
  if (cloud && owner === account && method === "GET")
    await remember(owner, path, json.data).catch(() => {});
  return json.data;
}
export async function confirmSlot(
  fields: Record<string, unknown>,
  exclude = "",
) {
  const start_at = fields.start_at || fields.scheduled_start;
  const end_at = fields.end_at || fields.scheduled_end;
  if ((!start_at && !end_at) || fields.status === "cancelled") return true;
  if (!start_at || !end_at || String(start_at) >= String(end_at))
    throw Error("请填写完整时间段，结束时间须晚于开始时间");
  if (cloud && !navigator.onLine)
    return await confirmAction(
      "离线时无法核对时间冲突，仍要加入待同步任务吗？",
    );
  const { title } = (await api(
    "calendar/conflicts?exclude=" + encodeURIComponent(exclude),
    "POST",
    {
      event: { title: "排程", start_at, end_at },
      repeat: fields.repeat,
    },
  )) as { title?: string };
  return (
    !title || (await confirmAction("与「" + title + "」时间重叠，继续保存吗？"))
  );
}

export function local(iso: string, zone: string) {
  return iso
    ? new Date(iso)
        .toLocaleString("sv-SE", { timeZone: zone })
        .replace(" ", "T")
        .slice(0, 16)
    : "";
}
export function instant(value: string, zone: string) {
  if (!value) return null;
  const guess = Date.parse(value + "Z");
  let stamp = guess;
  for (let i = 0; i < 3; i++)
    stamp +=
      guess - Date.parse(local(new Date(stamp).toISOString(), zone) + "Z");
  const iso = new Date(stamp).toISOString();
  if (local(iso, zone) !== value) throw Error("该时区不存在此时间");
  return iso;
}

// Production D1 stores a keyed verifier. Only the browser runs the Docker Argon2id parameters.
export async function authenticate(form: HTMLFormElement, register: boolean) {
  const fields = Object.fromEntries(new FormData(form));
  const path = register ? "auth/register" : "auth/login";
  if (import.meta.env.VITE_CLOUD === "true") {
    const { argon2id } = await import("hash-wasm");
    const { salt } = (await api("auth/salt", "POST", {
      email: fields.email,
    })) as { salt: string };
    fields.proof = await argon2id({
      password: String(fields.password),
      salt: Uint8Array.from(atob(salt), (c) => c.charCodeAt(0)),
      memorySize: 65536,
      iterations: 3,
      parallelism: 4,
      hashLength: 32,
    });
    delete fields.password;
  }
  return api(path, "POST", {
    ...fields,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
}
