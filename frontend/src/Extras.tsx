import { confirmAction } from "./components/ConfirmDialog";
import { useState, useEffect } from "react";
import { api, cloud, Row } from "./api";
import { all } from "./records";
type FileInfo = { key: string; name: string; size: number };
export function Files({ path }: { path: string }) {
  const [files, list] = useState<FileInfo[]>([]),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const avatar = path.startsWith("avatar/");
  const [preview, view] = useState("");
  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);
  const base = "files/" + path;
  useEffect(() => {
    if (cloud)
      api(base)
        .then((r) => list(r as FileInfo[]))
        .catch((e) => warn(e.message));
  }, [base]);
  if (!cloud) return null;
  async function run(action: () => Promise<void>) {
    warn("");
    wait(true);
    try {
      await action();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div>
      <small>
        {avatar
          ? "头像 · 图片 ≤ 2 MB，上传后立即替换"
          : "附件 · 单个 ≤ 20 MB，立即生效"}
      </small>
      <input
        type="file"
        aria-label={avatar ? "上传头像" : "上传附件"}
        disabled={busy}
        accept={
          "image/png,image/jpeg,image/webp" + (avatar ? "" : ",application/pdf")
        }
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f)
            run(async () => {
              if (f.size > 20971520) throw Error("文件超过 20 MB");
              const uploaded = (await api(
                base + "?name=" + encodeURIComponent(f.name),
                "POST",
                f,
              )) as FileInfo;
              view("");
              if (avatar) window.dispatchEvent(new Event("avatar"));
              list(avatar ? [uploaded] : [...files, uploaded]);
            });
        }}
      />
      {files.map((f) => (
        <div key={f.key} className="bar">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const blob = (await api(base + "/" + f.key)) as Blob;
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = f.name;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 5000);
              })
            }
          >
            下载 {f.name} · {Math.ceil(f.size / 1024)} KB
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const blob = (await api(base + "/" + f.key)) as Blob;
                if (!blob.type.startsWith("image/"))
                  throw Error("PDF 请下载后查看");
                view(URL.createObjectURL(blob));
              })
            }
          >
            预览图片
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (await confirmAction("永久删除附件 " + f.name + "？"))
                run(async () => {
                  await api(base + "/" + f.key, "DELETE");
                  view("");
                  if (avatar) window.dispatchEvent(new Event("avatar"));
                  list(files.filter((t) => t.key !== f.key));
                });
            }}
          >
            删除附件
          </button>
        </div>
      ))}
      {preview && <img src={preview} alt="附件预览" />}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export async function unsubscribe() {
  if (!cloud || !("serviceWorker" in navigator) || !("PushManager" in window))
    return;
  const sub = await (
    await navigator.serviceWorker.getRegistration()
  )?.pushManager.getSubscription();
  if (sub) {
    await api("push/subscribe", "DELETE", sub);
    await sub.unsubscribe();
  }
}
export function Push() {
  const [message, set] = useState(""),
    [busy, wait] = useState(false);
  if (!cloud) return null;
  async function change(on: boolean) {
    wait(true);
    try {
      if (!("PushManager" in window) || !("Notification" in window))
        throw Error("请在支持推送的浏览器中打开。iPhone 请先添加到主屏幕。");
      if (on) {
        if ((await Notification.requestPermission()) !== "granted")
          throw Error("请在浏览器中允许通知");
        const reg = await navigator.serviceWorker.ready;
        const key = (await api("push/key")) as string;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
        await api("push/subscribe", "POST", sub);
      } else await unsubscribe();
      set(on ? "推送已开启，请查看测试通知" : "已关闭此设备的推送");
    } catch (e) {
      set((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div>
      <div className="bar">
        <button type="button" disabled={busy} onClick={() => change(true)}>
          开启系统推送
        </button>
        <button type="button" disabled={busy} onClick={() => change(false)}>
          关闭推送
        </button>
      </div>
      <small role="status">{message}</small>
    </div>
  );
}
export function References({ row }: { row: Row }) {
  const [docs, set] = useState<Awaited<ReturnType<typeof all>>>([]),
    [msg, warn] = useState("");
  useEffect(() => {
    all("kb")
      .then(set)
      .catch((e) => warn(e.message));
  }, []);
  return (
    <details>
      <summary>关联资料（立即保存）</summary>
      {docs.map((r) => (
        <details key={r.id}>
          <summary>
            {r.links.includes(row.id) ? "✓ " : ""}
            {r.title}
          </summary>
          <p>{r.description}</p>
          <button
            type="button"
            onClick={async () => {
              try {
                const links = r.links.includes(row.id)
                  ? r.links.filter((id) => id !== row.id)
                  : [...r.links, row.id];
                await api("kb/" + r.id, "PATCH", { links });
                set(docs.map((t) => (t.id === r.id ? { ...t, links } : t)));
              } catch (e) {
                warn((e as Error).message);
              }
            }}
          >
            {r.links.includes(row.id) ? "解除关联" : "关联此资料"}
          </button>
        </details>
      ))}
      {msg || (!docs.length && "暂无资料")}
    </details>
  );
}
export function Avatar({ user, initial }: { user: string; initial: string }) {
  const [src, show] = useState("");
  useEffect(() => {
    if (!cloud || !navigator.onLine) return;
    let current = true,
      url = "";
    async function load() {
      try {
        const path = "files/avatar/" + user;
        const files = (await api(path)) as FileInfo[];
        if (!files.length) {
          show("");
          return;
        }
        const blob = (await api(path + "/" + files[0].key)) as Blob;
        if (current) {
          URL.revokeObjectURL(url);
          url = URL.createObjectURL(blob);
          show(url);
        }
      } catch {
        show("");
      }
    }
    load();
    window.addEventListener("avatar", load);
    return () => {
      current = false;
      window.removeEventListener("avatar", load);
      URL.revokeObjectURL(url);
    };
  }, [user]);
  return src ? (
    <img
      className="w-full h-full rounded-full object-cover"
      src={src}
      alt="头像"
    />
  ) : (
    <>{initial}</>
  );
}
