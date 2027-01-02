import { confirmAction } from "./components/ConfirmDialog";
import { get, set, update, keys, delMany } from "idb-keyval";
import type { Data, Row } from "./api";
type Job = {
  id: string;
  fields: Partial<Row>;
  create: boolean;
  version?: string;
  stamp: string;
};
const queue = (user: string) => "pending:" + user;
const prefix = (user: string) => "desk:" + user + ":";
export const pending = async (user: string) =>
  (await get<Job[]>(queue(user))) || [];
export const cacheable = (path: string) =>
  !path.includes("&totals=true") &&
  /^(dashboard\/summary|tasks|events)(\?|$)/.test(path);
export async function remember(user: string, path: string, data: unknown) {
  if (!user || !cacheable(path)) return;
  await set(prefix(user) + path, data);
  if (path.startsWith("dashboard/")) {
    await set(
      prefix(user) + "dashboard/summary?date=" + (data as Data).selected.date,
      data,
    );
    await set(prefix(user) + "dashboard/summary", data);
  }
}
export async function forget(user: string) {
  await delMany(
    (await keys()).filter((k) => String(k).startsWith(prefix(user))),
  );
}
export async function enqueue(
  user: string,
  id: string,
  create: boolean,
  fields: Partial<Row>,
  version?: string,
) {
  if (!user || !id || (!create && Object.keys(fields).join() !== "status"))
    throw Error("离线时仅支持新增任务和勾选完成");
  await update(queue(user), (jobs: Job[] = []) => {
    const old = jobs.find((j) => j.id === id);
    if (old) {
      Object.assign(old.fields, fields);
      old.stamp = crypto.randomUUID();
    } else
      jobs.push({ id, create, fields, version, stamp: crypto.randomUUID() });
    return jobs;
  });
  return { ...fields, id };
}
export async function cached(user: string, path: string) {
  if (!user || !cacheable(path)) throw Error("请联网后操作");
  const data = await get(prefix(user) + path);
  const jobs = await pending(user);
  if (!data && !path.startsWith("tasks?")) throw Error("该页面尚未缓存");
  if (path.startsWith("events")) return data;
  function apply(
    rows: Row[],
    add: (fields: Partial<Row>) => boolean = () => false,
  ) {
    for (const j of jobs) {
      const row = rows.find((r) => r.id === j.id);
      if (row) Object.assign(row, j.fields);
      else if (j.create && add(j.fields))
        rows.unshift({ ...j.fields, id: j.id } as Row);
    }
  }
  if (path.startsWith("tasks?")) {
    const rows = data || [];
    const params = new URLSearchParams(path.split("?")[1]);
    apply(
      rows,
      (r) =>
        !params.has("scope") &&
        (!params.has("project_id") ||
          params.get("project_id") === r.project_id) &&
        (!params.has("priority") ||
          Number(params.get("priority")) === Number(r.priority)) &&
        (!params.has("is_focus") || r.is_focus === true) &&
        params.get("trash") !== "true" &&
        Number(params.get("page") || 1) === 1,
    );
    return rows.filter(
      (r: Row) =>
        (!params.get("status") || r.status === params.get("status")) &&
        (!params.get("category") || r.category_id === params.get("category")) &&
        (!params.get("tag") || r.tags.includes(params.get("tag")!)) &&
        r.title.toLowerCase().includes((params.get("q") || "").toLowerCase()),
    );
  }
  const d = data as Data;
  const day = (iso?: string) =>
    iso
      ? new Date(iso).toLocaleDateString("sv-SE", { timeZone: d.me.timezone })
      : "";
  const scheduled = (r: Partial<Row>, date: string) =>
    !!r.scheduled_start &&
    day(r.scheduled_start) <= date &&
    day(new Date(Date.parse(r.scheduled_end!) - 1).toISOString()) >= date;
  const belongs = (r: Partial<Row>, date: string) =>
    day(r.due_at) === date || scheduled(r, date);
  apply(d.tasks, (r) => belongs(r, d.selected.date));
  apply(d.weekly_tasks, (r) =>
    Object.keys(d.agenda).some((key) => belongs(r, key)),
  );
  apply(d.inbox, (r) => !r.due_at && !r.scheduled_start);
  d.inbox = d.inbox.filter((r) => !["done", "cancelled"].includes(r.status));
  for (const [date, rows] of Object.entries(d.agenda)) {
    apply(rows, (r) => scheduled(r, date));
    for (const r of rows) if (!r.kind) r.kind = "tasks";
  }
  d.timeline = d.agenda[d.selected.date];
  for (const date of d.calendar)
    date.tasks += jobs.filter(
      (j) => j.create && belongs(j.fields, date.date),
    ).length;
  const counts = (rows: Row[]) =>
    Object.fromEntries(
      ["done", "todo", "in_progress"].map((k) => [
        k,
        rows.filter((r) => r.status === k).length,
      ]),
    );
  Object.assign(d.kpi, counts(d.tasks), {
    total: d.tasks.length,
    inbox: d.inbox.length,
  });
  Object.assign(d.week, counts(d.weekly_tasks));
  return d;
}
export async function replay(
  user: string,
  send: (path: string, method: string, fields: unknown) => Promise<unknown>,
) {
  return navigator.locks.request(queue(user), async () => {
    let changed = false;
    for (const job of await pending(user)) {
      const { create, fields, id, version } = job;
      try {
        await send(
          create ? "tasks" : "tasks/" + id,
          create ? "POST" : "PATCH",
          create
            ? { ...fields, client_id: id }
            : { ...fields, base_version: version },
        );
      } catch (e) {
        if ((e as Error).message !== "云端任务已有更新，请确认状态") throw e;
        if (
          await confirmAction(
            "此任务已在云端更新。确定采用离线勾选状态？取消则保留云端状态。",
          )
        )
          await send("tasks/" + id, "PATCH", fields);
      }
      await update(queue(user), (list: Job[] = []) =>
        list.filter((j) => j.stamp !== job.stamp),
      );
      changed = true;
    }
    return changed;
  });
}
