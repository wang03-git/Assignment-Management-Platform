import { useEffect, useState } from "react";
import { api } from "../api";
const labels = { tasks: "任务", events: "日程", projects: "项目", kb: "资料" };
export type Hit = { source: keyof typeof labels; id: string; title: string };
export function GlobalSearch({ select }: { select: (hit: Hit) => void }) {
  const [q, set] = useState(""),
    [hits, show] = useState<Hit[]>([]),
    [message, status] = useState("");
  useEffect(() => {
    if (!q.trim()) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const rows = (await api(
          "search?q=" + encodeURIComponent(q.trim()),
        )) as Hit[];
        if (current) {
          show(rows);
          status(rows.length ? "" : "没有匹配的标题");
        }
      } catch (e) {
        if (current) status((e as Error).message);
      }
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [q]);
  return (
    <>
      <input
        autoFocus
        type="search"
        maxLength={80}
        aria-label="搜索标题"
        placeholder="搜索任务、日程、项目、资料标题"
        value={q}
        onChange={(e) => {
          set(e.target.value);
          show([]);
          status(e.target.value.trim() ? "搜索中…" : "");
        }}
      />
      <small role="status">{message}</small>
      {hits.map((hit) => (
        <button
          className="row w-full break-all"
          key={hit.source + hit.id}
          onClick={() => select(hit)}
        >
          <small className="shrink-0">{labels[hit.source]}</small>
          {hit.title}
        </button>
      ))}
    </>
  );
}
