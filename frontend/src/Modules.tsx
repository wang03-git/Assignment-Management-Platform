import { FolderKanban } from "lucide-react";
import { QuickCapture, captureModes } from "./components/QuickCapture";
import { confirmAction, chooseTime } from "./components/ConfirmDialog";
import { Files } from "./Extras";
import { openDraft } from "./drafts";
import { useState, useEffect, useRef } from "react";
import Markdown from "react-markdown";
import Papa from "papaparse";
import { Data, Row, confirmSlot, api, local, instant } from "./api";
import { Dialog, names } from "./Editor";
import {
  all,
  cents,
  collections,
  download,
  Entry,
  modules,
  period,
} from "./records";

const options: Record<string, string[]> = {
  projects: ["进行中", "暂停", "已完成", "归档"],
  learning: ["课程", "阅读", "练习"],
  health_logs: ["运动", "饮食", "睡眠", "体重", "喝水", "习惯"],
  life: ["购物", "家务", "出行", "日记"],
  finance: ["支出", "收入", "预算", "储蓄", "储蓄目标"],
  kb: ["文档", "书签"],
  reviews: ["周复盘", "日复盘", "月复盘"],
};
const money = (n: number) => (n / 100).toFixed(2);
const total = (rows: Entry[], kind: string) =>
  rows.reduce((sum, r) => sum + (r.kind === kind ? r.amount_cents : 0), 0);
const minutes = (rows: Entry[]) => rows.reduce((sum, r) => sum + r.minutes, 0);
function Trend({ rows, today }: { rows: Entry[]; today: string }) {
  const [days, setDays] = useState(7);
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - days + 1);
  const recent = rows
    .filter(
      (r) =>
        r.entry_date >= start.toISOString().slice(0, 10) &&
        r.entry_date <= today,
    )
    .reverse();
  const label = (r: Entry) => [r.kind, r.group_name, r.unit].join(" · ");
  return (
    <>
      <div className="bar filters">
        {[7, 30].map((n) => (
          <button
            key={n}
            className={days === n ? "primary" : ""}
            onClick={() => setDays(n)}
          >
            近 {n} 天
          </button>
        ))}
      </div>
      <div className="records">
        {[...new Set(recent.map(label))].map((name) => {
          const values = recent.filter((r) => label(r) === name);
          const max = Math.max(1, ...values.map((r) => r.metric));
          const points = values.map((r) => [
            6 +
              (288 * (Date.parse(r.entry_date) - start.getTime())) /
                86400000 /
                (days - 1),
            75 - (68 * r.metric) / max,
          ]);
          return (
            <article key={name}>
              {name}
              <svg role="img" aria-label={name + "趋势"} viewBox="0 0 300 82">
                <polyline
                  points={points.join(" ")}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2"
                />
                {points.map(([x, y], i) => (
                  <circle key={i} cx={x} cy={y} r="3" fill="var(--accent)">
                    <title>
                      {values[i].entry_date} · {values[i].metric}
                    </title>
                  </circle>
                ))}
              </svg>
              <small>
                {values[0].entry_date} 至 {values[values.length - 1].entry_date}{" "}
                · 最高 {Math.max(...values.map((r) => r.metric))}
              </small>
            </article>
          );
        })}
      </div>
    </>
  );
}
function Ledger({ rows }: { rows: Entry[] }) {
  const groups = [...new Set(rows.map((r) => r.group_name))];
  return (
    <>
      <h2>
        收入 {money(total(rows, "收入"))} · 支出 {money(total(rows, "支出"))} ·
        储蓄 {money(total(rows, "储蓄"))}
      </h2>
      <div className="bar filters">
        {["收入", "支出", "储蓄"].map((k) => (
          <label key={k}>
            {k}
            <progress
              max={Math.max(
                1,
                ...["收入", "支出", "储蓄"].map((x) => total(rows, x)),
              )}
              value={total(rows, k)}
            />
          </label>
        ))}
      </div>
      {groups.map((g) => {
        const group = rows.filter((r) => r.group_name === g);
        return (
          <div key={g}>
            {["预算", "储蓄目标"].map((k, i) => {
              const limit = total(group, k),
                amount = total(group, i ? "储蓄" : "支出");
              if (!limit && !amount) return null;
              return (
                <div key={k} className="bar filters">
                  {g} · {i ? "储蓄" : "支出"} {money(amount)}{" "}
                  {limit > 0 && (
                    <>
                      {" "}
                      / {k} {money(limit)}{" "}
                      <progress value={amount} max={limit} />
                      {!i && amount > limit && (
                        <strong role="alert">
                          超支 {(((amount - limit) * 100) / limit).toFixed(1)}%
                        </strong>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </>
  );
}
function stage(r: Entry) {
  if (r.kind === "暂停") return "未开始";
  if (
    r.kind === "进行中" &&
    r.milestones.length &&
    r.milestones.filter((m) => m.done).length / r.milestones.length >= 0.8
  )
    return "收尾中";
  return r.kind;
}
export default function Modules({
  newTask,
  entry,
  action,
  showTasks,
  onNote,
  target,
  consumed,
  page,
  nav,
  d,
  tag,
  rev,
}: {
  entry?: Row;
  action?: string;
  showTasks: () => void;
  newTask: (project: string) => void;
  onNote: () => void;
  target?: string;
  consumed: () => void;
  page: number;
  nav: string[];
  d: Data;
  tag: string;
  rev: number;
}) {
  const name = modules[page - 3],
    goal = entry?.name === "长期目标",
    work = entry?.name === "工作规划",
    goalId = d.categories.find((c) => c.name === "长期目标")?.id,
    title =
      entry?.name || nav[page] || "# " + d.tags.find((t) => t.id === tag)?.name;
  const label = (key: string) =>
    nav[modules.indexOf(key) + 3] && modules.includes(key)
      ? nav[modules.indexOf(key) + 3]
      : names[key as keyof typeof names];
  const [data, setData] = useState<Record<string, Entry[]>>({}),
    [error, warn] = useState(""),
    [version, reload] = useState(0),
    [busy, wait] = useState(false);
  const [starred, stars] = useState(false),
    [upload, setUpload] = useState("");
  const [trash, bin] = useState(false),
    [q, search] = useState(""),
    [month, setMonth] = useState(d.today.slice(0, 7)),
    [mood, setMood] = useState(""),
    [day, setDay] = useState("");
  const [edit, open] = useState<Partial<Entry>>(),
    [body, write] = useState(""),
    [date, setDate] = useState(d.today),
    [kind, choose] = useState("");
  const [folder, changeFolder] = useState(""),
    [repeat, setRepeat] = useState("");
  const linked = ["projects", "learning", "kb"].includes(name);
  const draft = useRef<Awaited<ReturnType<typeof openDraft>>>();
  const [draftStatus, setDraftStatus] = useState("");
  useEffect(() => () => draft.current?.cancel(), []);
  useEffect(() => {
    let current = true;
    const keys = tag
      ? collections
      : [
          name,
          ...(name === "reviews"
            ? ["tasks", "learning", "health_logs", "finance"]
            : linked
              ? [
                  "tasks",
                  "events",
                  "notes",
                  ...(name === "kb" ? ["projects", "learning"] : ["kb"]),
                ]
              : []),
        ];
    setData({});
    Promise.all(
      keys.map(async (k) => [
        k,
        await all(
          k,
          tag
            ? "&tag=" + encodeURIComponent(tag)
            : k === name && trash
              ? "&trash=true"
              : "",
        ),
      ]),
    )
      .then((entries) => {
        if (current) setData(Object.fromEntries(entries));
      })
      .catch((e) => {
        if (current) warn(e.message);
      });
    return () => {
      current = false;
    };
  }, [tag, name, trash, version, rev, linked]);
  const matches = (r: Entry) =>
    [r.title, r.description, r.kind, r.group_name, r.url]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().toLowerCase());
  const rows = (data[name] || [])
    .filter((r) =>
      goal || (entry && !action)
        ? r.category_id === entry?.id
        : !work || !goalId || r.category_id !== goalId,
    )
    .filter((r) => name !== "finance" || r.entry_date.startsWith(month))
    .sort((a, b) => b.entry_date.localeCompare(a.entry_date));
  const [phase, setPhase] = useState("全部");
  const visible = rows.filter(
    (r) =>
      matches(r) &&
      (name !== "projects" || phase === "全部" || phase === stage(r)) &&
      (!starred || r.is_starred) &&
      (!folder ||
        r.group_name === folder ||
        r.group_name.startsWith(folder + "/")) &&
      (!day || r.entry_date === day) &&
      (!mood || String(r.mood) === mood),
  );
  const refs = Object.entries(data)
    .filter(([k]) => k !== name)
    .flatMap(([k, list]) => list.map((r) => ({ ...r, sourceName: k })));
  async function start(r: Partial<Entry> = {}, mode = "") {
    if (busy) return;
    setUpload(mode);
    warn("");
    if (name === "kb") {
      wait(true);
      setDraftStatus("");
      try {
        draft.current = await openDraft(d.me.id, r, setDraftStatus);
        r = draft.current.record;
      } catch (e) {
        warn("读取草稿失败，" + (e as Error).message);
        return;
      } finally {
        wait(false);
      }
    }
    setRepeat("");
    open(r);
    choose(r.kind || options[name][0]);
    setDate(
      r.entry_date ||
        (name === "finance" && !d.today.startsWith(month)
          ? month + "-01"
          : d.today),
    );
    write(r.description || "");
  }
  function collect(mode: string) {
    if (mode === "灵感笔记") {
      if (name === "life") void start({ kind: "日记", group_name: "灵感笔记" });
      else onNote();
    } else if (mode === "网页收藏") void start({ kind: "书签" });
    else void start({ kind: "文档" }, mode);
  }
  useEffect(() => {
    if (!target || !data[name] || busy) return;
    if (trash) {
      bin(false);
      return;
    }
    const record = data[name].find((r) => r.id === target);
    consumed();
    if (captureModes.includes(target)) collect(target);
    else if (record) void start(record);
    else warn("记录已不可用，请重新搜索");
  }, [target, data, name, busy]);
  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      await action();
      if (edit && name === "kb") {
        try {
          await draft.current?.finish();
        } catch {
          warn("资料已保存，未能清理草稿，请重新打开核对。");
        }
      }
      open(undefined);
      reload(version + 1);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function summary() {
    const within = period(date, kind);
    const select = (k: string) => data[k].filter((r) => within(r.entry_date));
    const tasks = data.tasks.filter(
      (r) =>
        r.completed_at &&
        within(local(r.completed_at, d.me.timezone).slice(0, 10)),
    );
    const cash = select("finance");
    return [
      "## " + date + " · " + kind,
      "完成任务 " +
        tasks.length +
        " 项，学习 " +
        minutes(select("learning")) +
        " 分钟，运动 " +
        select("health_logs").filter((r) => r.kind === "运动").length +
        " 次。",
      "收入 " +
        money(total(cash, "收入")) +
        "，支出 " +
        money(total(cash, "支出")) +
        "。",
      ...tasks.map((t) => "- " + t.title),
      "\n## 收获与反思\n",
      "## 下一步\n",
    ].join("\n");
  }
  async function save(form: HTMLFormElement) {
    const f = new FormData(form);
    const values = Object.fromEntries(f);
    const field = (k: string) => String(f.get(k) || "");
    const payload: Record<string, unknown> = {
      ...values,
      entry_date: date,
      kind,
      description: body,
      tags: f.getAll("tags"),
      category_id: field("category_id") || null,
    };
    if (repeat) {
      payload.repeat = { frequency: repeat, count: Number(field("count")) };
      delete payload.count;
    }
    if (name === "health_logs") {
      for (const key of ["duration_min", "quality", "calories"])
        payload[key] = field(key) || null;
    }
    if (linked) payload.links = f.getAll("links");
    if (name === "kb")
      payload.group_name = field("group_name")
        .split("/")
        .map((v) => v.trim())
        .filter(Boolean)
        .join("/");
    if (name === "finance") {
      payload.amount_cents = cents(field("amount"));
      delete payload.amount;
    }
    if (name === "projects") payload.end_date = field("end_date") || null;
    if (name === "life" || name === "projects") {
      const key = name === "life" ? "items" : "milestones";
      payload[key] = field(key)
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => ({
          title: x.replace(/^\[x\]\s*/i, ""),
          done: /^\[x\]/i.test(x),
        }));
    }
    const file =
      form.querySelector<HTMLInputElement>("[data-capture]")?.files?.[0];
    if (
      file &&
      (file.size > 20971520 ||
        ![
          "image/png",
          "image/jpeg",
          "image/webp",
          ...(upload === "资料上传" ? ["application/pdf"] : []),
        ].includes(file.type))
    )
      throw Error("请检查附件格式和大小");
    const record = (await api(
      edit?.id ? name + "/" + edit.id : name,
      edit?.id ? "PATCH" : "POST",
      payload,
    )) as Entry;
    if (file) {
      try {
        await api(
          "files/kb/" + record.id + "?name=" + encodeURIComponent(file.name),
          "POST",
          file,
        );
      } catch {
        warn("资料已保存，附件上传失败。请编辑该资料重新上传。");
      }
    }
  }
  async function schedule(r: Entry, time: string) {
    const start = instant(r.entry_date + "T" + time, d.me.timezone)!;
    const fields = {
      title: r.title,
      start_at: start,
      end_at: new Date(Date.parse(start) + r.minutes * 60000).toISOString(),
      tags: r.tags,
      category_id: r.category_id,
    };
    if (!(await confirmSlot(fields))) return;
    const event = (await api("events", "POST", fields)) as Entry;
    try {
      await api("learning/" + r.id, "PATCH", { links: [...r.links, event.id] });
    } catch {
      await api("events/" + event.id, "DELETE");
      throw Error("关联失败，已撤回排程");
    }
  }
  const presets = ["工作方法论", "项目文档", "会议纪要", "行业与市场资料"];
  const folders = new Set<string>(presets);
  if (name === "kb")
    for (const r of rows) {
      const parts = r.group_name.split("/").filter(Boolean);
      parts.forEach((_, i) => folders.add(parts.slice(0, i + 1).join("/")));
    }
  const editingGoal = edit?.id ? !!goalId && edit.category_id === goalId : goal;
  const checklist = name === "life" ? "items" : "milestones";
  return (
    <section className="module">
      <div className="bar">
        <h2>
          {title}
          {entry && title !== nav[page] && <small>{nav[page]}</small>}
        </h2>
        {!tag && (
          <div className="bar">
            {entry && <button onClick={showTasks}>分类任务</button>}
            <button onClick={() => bin(!trash)}>
              {trash ? "返回记录" : "回收站"}
            </button>
            {!trash && (
              <button
                className="primary"
                disabled={!data[name]}
                onClick={() => start()}
              >
                新建{action || "记录"}
              </button>
            )}
          </div>
        )}
      </div>
      {name === "kb" && !trash && data[name] && (
        <QuickCapture choose={collect} />
      )}
      <div className="bar filters">
        <input
          aria-label="搜索记录"
          placeholder="搜索标题、正文或分组"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        {name === "life" && (
          <>
            <input
              aria-label="回顾日期"
              type="date"
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
            <select
              aria-label="筛选心情"
              value={mood}
              onChange={(e) => setMood(e.target.value)}
            >
              <option value="">全部心情</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} 星
                </option>
              ))}
            </select>
          </>
        )}
        {name === "finance" && (
          <>
            <input
              type="month"
              aria-label="月份"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
            {!trash && data[name] && (
              <>
                <button
                  disabled={!rows.length}
                  onClick={() =>
                    download(
                      month + ".csv",
                      "\ufeff" +
                        Papa.unparse(
                          rows.map((r) => ({
                            日期: r.entry_date,
                            类型: r.kind,
                            分类: r.group_name,
                            标题: r.title,
                            金额: money(r.amount_cents),
                            备注: r.description,
                          })),
                          { escapeFormulae: true },
                        ),
                    )
                  }
                >
                  导出本月 CSV
                </button>
                <label>
                  导入 CSV
                  <input
                    type="file"
                    accept=".csv"
                    disabled={busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file)
                        run(async () => {
                          if (file.size > 1024 * 1024)
                            throw Error("文件不能超过 1 MB");
                          const csv = Papa.parse<Record<string, string>>(
                            await file.text(),
                            { header: true, skipEmptyLines: "greedy" },
                          );
                          if (
                            csv.errors.length ||
                            !csv.data.length ||
                            csv.data.length > 50
                          )
                            throw Error("请按导出格式提供 1–50 行记录");
                          const batch = csv.data.map((r) => ({
                            category_id: entry?.id ?? null,
                            entry_date: r.日期,
                            kind: r.类型,
                            group_name: r.分类,
                            title: r.标题,
                            amount_cents: cents(r.金额),
                            description: r.备注 || "",
                          }));
                          if (
                            await confirmAction(
                              "追加 " +
                                batch.length +
                                " 条记录？重复导入会重复记账。",
                            )
                          ) {
                            await api("finance/import", "POST", batch);
                            setMonth(batch[0].entry_date.slice(0, 7));
                          }
                        });
                    }}
                  />
                </label>
              </>
            )}
          </>
        )}
      </div>
      {error && !edit && <p role="alert">{error}</p>}
      {!Object.keys(data).length && !error ? (
        <p>正在加载…</p>
      ) : tag ? (
        <>
          {Object.entries(data).map(([k, list]) => (
            <div key={k}>
              {list.filter(matches).map((r) => (
                <article key={r.id}>
                  <small>{label(k)}</small>
                  <h3>{r.title}</h3>
                  {r.description}
                </article>
              ))}
            </div>
          ))}
          {!refs.some(matches) && <p>没有关联记录</p>}
        </>
      ) : (
        <>
          {!trash && name === "finance" && <Ledger rows={rows} />}
          {!trash && name === "health_logs" && (
            <Trend rows={visible} today={d.today} />
          )}
          {!trash && name === "learning" && (
            <h2>
              {["周复盘", "月复盘"]
                .map(
                  (k) =>
                    "本" +
                    k[0] +
                    " " +
                    minutes(
                      rows.filter((r) => period(d.today, k)(r.entry_date)),
                    ) +
                    " 分钟",
                )
                .join(" · ")}
            </h2>
          )}
          {name === "kb" && (
            <div className="bar filters">
              <button
                onClick={() => {
                  changeFolder("");
                  stars(false);
                  search("");
                }}
              >
                全部资料
              </button>
              {presets.map((f) => (
                <button
                  key={f}
                  className={folder === f ? "chip" : ""}
                  aria-pressed={folder === f}
                  onClick={() => changeFolder(folder === f ? "" : f)}
                >
                  {f}
                </button>
              ))}
              <button
                aria-pressed={starred}
                className={starred ? "chip" : ""}
                onClick={() => stars(!starred)}
              >
                ★ 星标收藏
              </button>
              <select
                aria-label="文件夹"
                value={folder}
                onChange={(e) => changeFolder(e.target.value)}
              >
                <option value="">所有文件夹</option>
                {Array.from(folders)
                  .sort()
                  .map((f) => (
                    <option key={f} value={f}>
                      {"　".repeat(f.split("/").length - 1)}↳ {f}
                    </option>
                  ))}
              </select>
              {folder && (
                <button
                  onClick={() =>
                    changeFolder(folder.split("/").slice(0, -1).join("/"))
                  }
                >
                  上一级
                </button>
              )}
              {Array.from(folders)
                .sort()
                .filter(
                  (path) =>
                    !presets.includes(path) &&
                    path.split("/").slice(0, -1).join("/") === folder,
                )
                .map((path) => (
                  <button
                    key={path}
                    onClick={() => changeFolder(path)}
                    aria-label={"打开文件夹 " + path}
                  >
                    📁 {path.split("/").at(-1)}
                  </button>
                ))}
            </div>
          )}
          {name === "projects" && (
            <div className="tabs flex-wrap">
              {["全部", "进行中", "收尾中", "未开始", "已完成", "归档"].map(
                (item) => (
                  <button
                    key={item}
                    className={phase === item ? "active" : ""}
                    onClick={() => setPhase(item)}
                  >
                    {item}
                  </button>
                ),
              )}
            </div>
          )}
          {!visible.length && <p className="empty">暂无记录</p>}
          <div className={name === "projects" ? "records projects" : "records"}>
            {visible.map((r) => {
              const related = refs.filter(
                (t) =>
                  r.links.includes(t.id) ||
                  t.links?.includes(r.id) ||
                  (name === "projects" && t.project_id === r.id),
              );
              const tasks = related.filter((t) => t.sourceName === "tasks");
              const steps = r[checklist];
              const stepsDone = steps?.filter((s) => s.done).length;
              const days = r.end_date
                ? Math.round(
                    (Date.parse(r.end_date) - Date.parse(d.today)) / 86400000,
                  )
                : null;
              const progress = tasks.length
                ? Math.round(
                    (tasks.filter((t) => t.status === "done").length * 100) /
                      tasks.length,
                  )
                : null;
              return (
                <article key={r.id}>
                  <small>
                    {r.entry_date} {r.end_date && "至 " + r.end_date} · {r.kind}{" "}
                    {r.group_name}
                  </small>
                  <h3>{r.title}</h3>
                  {name === "kb" && !trash && (
                    <button
                      disabled={busy}
                      aria-pressed={!!r.is_starred}
                      onClick={() =>
                        run(() =>
                          api("kb/" + r.id, "PATCH", {
                            is_starred: !r.is_starred,
                          }),
                        )
                      }
                    >
                      {r.is_starred ? "★ 取消星标" : "☆ 添加星标"}
                    </button>
                  )}
                  {r.amount_cents && <b>{money(r.amount_cents)}</b>}
                  {name === "health_logs" && (
                    <b>
                      {r.metric} {r.unit}
                      {r.duration_min != null &&
                        " · " + r.duration_min + " 分钟"}
                      {r.calories != null && " · " + r.calories + " 千卡"}
                      {r.quality != null && " · 睡眠质量 " + r.quality + "/5"}
                    </b>
                  )}
                  {name === "learning" && (
                    <p>
                      {r.minutes} 分钟{" "}
                      {r.target > 0 && (
                        <>
                          {" "}
                          · 课程累计{" "}
                          {minutes(
                            rows.filter(
                              (x) =>
                                (x.group_name || x.title) ===
                                (r.group_name || r.title),
                            ),
                          )}{" "}
                          / {r.target} 分钟
                        </>
                      )}
                    </p>
                  )}
                  {name === "life" && <small>心情 {"★".repeat(r.mood)}</small>}
                  {name === "projects" && (
                    <>
                      <div className="bar">
                        <FolderKanban />
                        <span className="chip">{stage(r)}</span>
                        <small>{tasks.length} 项任务</small>
                      </div>
                      <div>
                        {progress === null ? "里程碑完成" : "任务完成"}{" "}
                        {progress ??
                          Math.round((100 * stepsDone) / (steps.length || 1))}
                        %
                        <progress
                          aria-label={
                            progress === null
                              ? "里程碑完成进度"
                              : "任务完成进度"
                          }
                          value={
                            progress ??
                            Math.round((100 * stepsDone) / (steps.length || 1))
                          }
                          max={100}
                        />
                      </div>
                      <small>
                        {days === null
                          ? "未设置截止日期"
                          : days === 0
                            ? "今日截止"
                            : days > 0
                              ? "还剩 " + days + " 天"
                              : "已过截止日 " + -days + " 天"}
                      </small>
                      {!trash && (
                        <div className="bar filters">
                          <button onClick={() => newTask(r.id)}>
                            ＋新任务
                          </button>
                          <button onClick={() => start(r)}>项目详情</button>
                        </div>
                      )}
                    </>
                  )}
                  {r.url && (
                    <a rel="noreferrer" target="_blank" href={r.url}>
                      {r.url}
                    </a>
                  )}
                  {name === "kb" || name === "reviews" ? (
                    <Markdown skipHtml disallowedElements={["img"]}>
                      {r.description}
                    </Markdown>
                  ) : (
                    <p className="whitespace-pre-wrap">{r.description}</p>
                  )}
                  {steps?.map((s, i) => (
                    <label className="chip" key={i}>
                      <input
                        type="checkbox"
                        checked={s.done}
                        disabled={busy || trash}
                        onChange={() =>
                          run(() =>
                            api(name + "/" + r.id, "PATCH", {
                              [checklist]: steps.map((v, j) =>
                                i === j ? { ...v, done: !v.done } : v,
                              ),
                            }),
                          )
                        }
                      />
                      {s.title}
                    </label>
                  ))}
                  {related.map((t) => (
                    <p key={t.id}>
                      ↳ {label(t.sourceName)} · {t.title}
                    </p>
                  ))}
                  {d.tags
                    .filter((t) => r.tags.includes(t.id))
                    .map((t) => (
                      <span
                        key={t.id}
                        style={{
                          borderInlineStart: "3px solid " + t.color,
                          paddingInline: "4px",
                        }}
                      >
                        #{t.name}{" "}
                      </span>
                    ))}
                  <div className="bar filters">
                    {trash ? (
                      <button
                        disabled={busy}
                        onClick={() =>
                          run(() => api(name + "/" + r.id + "/restore", "POST"))
                        }
                      >
                        恢复
                      </button>
                    ) : (
                      <>
                        <button onClick={() => start(r)}>编辑</button>
                        {name === "learning" && (
                          <button
                            disabled={busy}
                            onClick={async () => {
                              const time = await chooseTime(
                                "将学习排入 " +
                                  r.entry_date +
                                  " 的时间轴，输入开始时间 HH:mm",
                                "09:00",
                              );
                              if (time) run(() => schedule(r, time));
                            }}
                          >
                            排入日程
                          </button>
                        )}
                        {name === "reviews" && (
                          <button
                            onClick={() =>
                              download(r.title + ".md", r.description)
                            }
                          >
                            导出报告
                          </button>
                        )}
                        {name === "life" && (
                          <button
                            onClick={() =>
                              start({
                                ...r,
                                id: undefined,
                                entry_date: d.today,
                                items: r.items.map((t) => ({
                                  ...t,
                                  done: false,
                                })),
                              })
                            }
                          >
                            复用清单
                          </button>
                        )}
                        <button
                          disabled={busy}
                          onClick={async () => {
                            if (await confirmAction("移入回收站？"))
                              run(() => api(name + "/" + r.id, "DELETE"));
                          }}
                        >
                          删除
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
      {edit && (
        <Dialog
          protect={name !== "kb" || !!upload}
          title={(edit.id ? "编辑" : "新建") + title}
          close={async () => {
            if (!busy) {
              wait(true);
              await draft.current?.flush();
              wait(false);
              open(undefined);
            }
          }}
        >
          <form
            onChange={
              name === "kb"
                ? (e) => draft.current?.change(e.currentTarget)
                : undefined
            }
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              run(() => save(form));
            }}
          >
            {upload && (
              <label>
                {upload} · 最大 20 MB
                <input
                  type="file"
                  required
                  data-capture
                  accept={
                    "image/png,image/jpeg,image/webp" +
                    (upload === "资料上传" ? ",application/pdf" : "")
                  }
                  onChange={(e) => {
                    const title = e.currentTarget.form?.elements.namedItem(
                      "title",
                    ) as HTMLInputElement;
                    if (!title.value)
                      title.value =
                        e.currentTarget.files?.[0]?.name.slice(0, 160) || "";
                  }}
                />
                <small>保存后上传。草稿不包含文件，重新打开需重新选择。</small>
              </label>
            )}
            <label>
              标题
              <input
                name="title"
                required
                maxLength={160}
                defaultValue={edit.title}
              />
            </label>
            <div className="pair">
              <label>
                日期
                <input
                  name="entry_date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <label>
                类型
                <select
                  name="kind"
                  value={kind}
                  onChange={(e) => {
                    setRepeat("");
                    choose(e.target.value);
                  }}
                >
                  {options[name].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
            </div>
            {name === "life" && kind === "家务" && !edit.id && (
              <div className="pair">
                <label>
                  重复
                  <select
                    value={repeat}
                    onChange={(e) => setRepeat(e.target.value)}
                  >
                    <option value="">不重复</option>
                    <option value="daily">每天</option>
                    <option value="weekly">每周</option>
                    <option value="monthly">每月</option>
                  </select>
                </label>
                {repeat && (
                  <label>
                    总次数
                    <input
                      name="count"
                      type="number"
                      min={2}
                      max={52}
                      required
                      defaultValue={4}
                    />
                  </label>
                )}
              </div>
            )}
            {name !== "reviews" && (
              <label>
                {
                  (
                    {
                      projects: editingGoal
                        ? "目标周期（年度、季度等）"
                        : "项目组",
                      learning: "课程或书名",
                      health_logs: "运动类型或习惯名称",
                      life: "分组",
                      finance: "记账分类",
                      kb: "文件夹路径（用 / 分层）",
                    } as Record<string, string>
                  )[name]
                }
                <input
                  list={name === "kb" ? "folder-paths" : undefined}
                  name="group_name"
                  maxLength={100}
                  required={name === "finance"}
                  defaultValue={edit.group_name ?? folder}
                />
                {name === "kb" && (
                  <datalist id="folder-paths">
                    {Array.from(folders).map((path) => (
                      <option key={path} value={path} />
                    ))}
                  </datalist>
                )}
              </label>
            )}
            {name === "projects" && (
              <label>
                {editingGoal ? "目标截止日期" : "结束日期"}
                <input
                  type="date"
                  name="end_date"
                  min={date}
                  defaultValue={edit.end_date || ""}
                />
              </label>
            )}
            {name === "learning" && (
              <div className="pair">
                <label>
                  学习分钟
                  <input
                    name="minutes"
                    type="number"
                    min={1}
                    max={1440}
                    required
                    defaultValue={edit.minutes || 30}
                  />
                </label>
                <label>
                  目标分钟
                  <input
                    name="target"
                    type="number"
                    min={0}
                    required
                    defaultValue={edit.target || 0}
                  />
                </label>
              </div>
            )}
            {name === "health_logs" && (
              <div className="pair">
                <label>
                  记录值
                  <input
                    name="metric"
                    type="number"
                    min={0}
                    step="any"
                    required
                    defaultValue={edit.metric}
                  />
                </label>
                <label>
                  单位
                  <input
                    name="unit"
                    required
                    key={kind}
                    defaultValue={
                      edit.kind === kind
                        ? edit.unit
                        : (
                            {
                              睡眠: "小时",
                              体重: "kg",
                              喝水: "ml",
                              饮食: "份",
                              习惯: "次",
                            } as Record<string, string>
                          )[kind] || "分钟"
                    }
                  />
                </label>
              </div>
            )}
            {name === "health_logs" && kind === "运动" && (
              <div className="pair">
                <label>
                  时长（分钟，可选）
                  <input
                    type="number"
                    name="duration_min"
                    min={1}
                    max={1440}
                    defaultValue={edit.duration_min ?? ""}
                  />
                </label>
                <label>
                  消耗（千卡，可选）
                  <input
                    type="number"
                    name="calories"
                    min={0}
                    max={100000}
                    defaultValue={edit.calories ?? ""}
                  />
                </label>
              </div>
            )}
            {name === "health_logs" && kind === "睡眠" && (
              <label>
                睡眠质量（1–5）
                <input
                  type="number"
                  min={1}
                  max={5}
                  name="quality"
                  defaultValue={edit.quality ?? ""}
                />
              </label>
            )}
            {name === "life" && (
              <label>
                心情（1–5）
                <input
                  type="number"
                  required
                  min={1}
                  max={5}
                  name="mood"
                  defaultValue={edit.mood || 3}
                />
              </label>
            )}
            {["projects", "life"].includes(name) && (
              <label>
                {name === "life" ? "清单" : "里程碑"}（每行一项，已完成项以 [x]
                开头）
                <textarea
                  name={checklist}
                  defaultValue={edit[checklist]
                    ?.map((s) => (s.done ? "[x] " : "") + s.title)
                    .join("\n")}
                />
              </label>
            )}
            {name === "finance" && (
              <label>
                金额
                <input
                  name="amount"
                  inputMode="decimal"
                  required
                  defaultValue={
                    edit.amount_cents ? money(edit.amount_cents) : ""
                  }
                />
              </label>
            )}
            {name === "kb" && (
              <label>
                网页地址
                <input
                  type="url"
                  required={kind === "书签"}
                  name="url"
                  defaultValue={edit.url}
                />
              </label>
            )}
            {name === "reviews" && (
              <button
                type="button"
                disabled={!date || !data.tasks}
                onClick={() => write(body + summary())}
              >
                插入周期总结与模板
              </button>
            )}
            <label>
              {name === "kb"
                ? "Markdown 正文"
                : name === "projects"
                  ? editingGoal
                    ? "达成标准"
                    : "项目目标"
                  : "备注"}
              <textarea
                name="description"
                rows={5}
                maxLength={20000}
                value={body}
                onChange={(e) => {
                  write(e.target.value);
                }}
              />
            </label>
            {name === "kb" && (
              <article>
                <small role="status">{draftStatus}</small>
                <small>实时预览</small>
                <Markdown skipHtml disallowedElements={["img"]}>
                  {body}
                </Markdown>
              </article>
            )}
            <label>
              所属分类
              <select
                name="category_id"
                defaultValue={
                  edit.id
                    ? edit.category_id || ""
                    : (edit.category_id ?? entry?.id ?? "")
                }
              >
                <option value="">无</option>
                {d.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="bar filters">
              {d.tags.map((t) => (
                <label key={t.id} className="chip">
                  <input
                    name="tags"
                    type="checkbox"
                    value={t.id}
                    defaultChecked={edit.tags?.includes(t.id)}
                  />
                  {t.name}
                </label>
              ))}
            </div>
            {edit.id && ["life", "kb"].includes(name) && (
              <Files path={name + "/" + edit.id} />
            )}
            {linked && !!refs.length && (
              <details>
                <summary>关联记录</summary>
                {refs.map((t) => (
                  <label className="chip" key={t.id}>
                    <input
                      name="links"
                      type="checkbox"
                      value={t.id}
                      defaultChecked={edit.links?.includes(t.id)}
                    />
                    {label(t.sourceName)} · {t.title}
                  </label>
                ))}
              </details>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              保存
            </button>
          </form>
        </Dialog>
      )}
    </section>
  );
}
