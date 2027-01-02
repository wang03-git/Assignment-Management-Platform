import { confirmAction } from "./components/ConfirmDialog";
import { useEffect, useState } from "react";
import releases from "../releases.json";

declare const __APP_VERSION__: string;

const current = __APP_VERSION__;
let ready = false;
let checking: Promise<string> | undefined;

function markReady() {
  if (ready) return;
  ready = true;
  window.dispatchEvent(new Event("release-ready"));
  // Wait for a modal to close or for login to finish without discarding the form.
  window.setInterval(refreshWhenSafe, 2000);
  refreshWhenSafe();
}

function refreshWhenSafe() {
  if (!ready || document.hidden || !navigator.onLine) return;
  if (
    document.querySelector(
      "dialog[open], .login form:focus-within, .login button:disabled, .desk input:focus, .desk textarea:focus",
    )
  )
    return;
  if (
    [
      ...document.querySelectorAll<HTMLInputElement>(
        ".login input, .capture input",
      ),
    ].some((input) => input.value)
  )
    return;
  location.reload();
}

async function inspect() {
  if (!navigator.onLine) return "当前离线，联网后再检查";
  if (ready) return "新版已就绪，关闭编辑窗口后自动刷新";
  if (import.meta.env.DEV) return "开发环境不检查线上版本";
  const response = await fetch("/version.json", {
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error();
  const { version } = await response.json();
  if (
    typeof version !== "string" ||
    !/^\d+\.\d+\.\d+\+(?:[a-f0-9]{10}|local)$/.test(version)
  )
    throw Error();
  if (version === current) return "已是最新版本";
  const reg = await navigator.serviceWorker?.getRegistration();
  if (reg) await reg.update();
  if (
    reg &&
    !reg.installing &&
    !reg.waiting &&
    !ready &&
    navigator.serviceWorker.controller
  )
    return "新版正在发布，请稍后再检查";
  if (!navigator.serviceWorker?.controller) {
    markReady();
  }
  return ready
    ? "新版已就绪，关闭编辑窗口后自动刷新"
    : "发现 v" + version + "，正在下载";
}

function check() {
  return (checking ??= inspect()
    .catch(() => "检查失败，请稍后重试")
    .finally(() => {
      checking = undefined;
    }));
}

export function useUpdates() {
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const sw = navigator.serviceWorker;
    let controlled = !!sw?.controller;
    function activated() {
      if (controlled) markReady();
      controlled = true;
    }
    function resume() {
      if (!document.hidden) {
        if (ready) refreshWhenSafe();
        else void check();
      }
    }
    sw?.addEventListener("controllerchange", activated);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    const timer = window.setInterval(resume, 30 * 60 * 1000);
    resume();
    return () => {
      clearInterval(timer);
      sw?.removeEventListener("controllerchange", activated);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, []);
}

export function Updates() {
  const [message, set] = useState(
    ready ? "新版已就绪，关闭编辑窗口后自动刷新" : "",
  );
  useEffect(() => {
    const notify = () => set("新版已就绪，关闭编辑窗口后自动刷新");
    window.addEventListener("release-ready", notify);
    return () => window.removeEventListener("release-ready", notify);
  }, []);
  return (
    <div className="updates">
      <div className="bar">
        <small>当前版本 v{current}</small>
        <button
          type="button"
          disabled={message === "正在检查…"}
          onClick={async () => {
            if (ready) {
              if (
                await confirmAction("立即刷新会放弃当前未保存的输入，继续吗？")
              )
                location.reload();
              return;
            }
            set("正在检查…");
            set(await check());
          }}
        >
          {ready ? "立即更新" : "检查更新"}
        </button>
      </div>
      {message && <small role="status">{message}</small>}
      <details>
        <summary>更新日志</summary>
        {releases.map((r) => (
          <div key={r.version}>
            <b>
              v{r.version} · {r.date}
            </b>
            <ul>
              {r.changes.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        ))}
      </details>
    </div>
  );
}
