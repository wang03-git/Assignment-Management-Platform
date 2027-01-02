import { confirmAction } from "./components/ConfirmDialog";
import { api, cloud } from "./api";
import type { Entry } from "./records";

type Draft = { revision?: string; fields?: Partial<Entry> };

export async function openDraft(
  user: string,
  record: Partial<Entry>,
  status: (s: string) => void,
) {
  const id = record.id || "new",
    path = "drafts/" + id,
    legacy = "kb:" + user + ":" + id,
    key = "draft:" + legacy;
  const remote: Draft = cloud ? ((await api(path)) as Draft) : {};
  let revision = remote.revision || "";
  const raw = localStorage.getItem(key),
    old = localStorage.getItem(legacy);
  const local: Draft = raw
    ? JSON.parse(raw)
    : old !== null
      ? { fields: { description: old } }
      : {};
  let fields = remote.fields;
  if (
    local.fields &&
    (!fields ||
      (JSON.stringify(fields) !== JSON.stringify(local.fields) &&
        (await confirmAction("本机和云端草稿不同。确定选本机，取消选云端。"))))
  )
    fields = local.fields;
  const restore = fields && (await confirmAction("恢复未提交的资料草稿？"));
  let timer: number | undefined,
    pending = Promise.resolve();
  let flush = () => pending;
  function change(form: HTMLFormElement) {
    const data = new FormData(form);
    const snapshot = {
      ...Object.fromEntries(data),
      tags: data.getAll("tags"),
      links: data.getAll("links"),
    };
    try {
      localStorage.setItem(key, JSON.stringify({ fields: snapshot }));
      status(cloud ? "正在同步草稿…" : "草稿已存本机");
    } catch {
      status("本机存储不足，草稿未在本机保存");
    }
    if (!cloud) return;
    clearTimeout(timer);
    flush = () => {
      clearTimeout(timer);
      flush = () => pending;
      pending = pending
        .then(async () => {
          const result = (await api(path, "PUT", {
            revision,
            fields: snapshot,
          })) as { revision: string };
          revision = result.revision;
          status("草稿已同步到云端");
        })
        .catch((e) => status("草稿未同步 · " + e.message));
      return pending;
    };
    timer = window.setTimeout(flush, 1200);
  }
  return {
    record: restore ? { ...record, ...fields, id: record.id } : record,
    change,
    flush: () => flush(),
    cancel: () => clearTimeout(timer),
    async finish() {
      clearTimeout(timer);
      await pending;
      localStorage.removeItem(key);
      localStorage.removeItem(legacy);
      if (revision) await api(path, "DELETE", { revision });
    },
  };
}
