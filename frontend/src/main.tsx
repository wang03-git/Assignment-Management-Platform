import { all, type Entry } from "./records";
import { TaskBoard, lanes, type Total } from "./pages/TaskBoard";
import { QuickCapture } from "./components/QuickCapture";
import { GlobalSearch, type Hit } from "./components/Search";
import { confirmAction } from "./components/ConfirmDialog";
import { Updates, useUpdates } from "./Updates";
import { Assistant } from "./Assistant";
import { Avatar, unsubscribe } from "./Extras";
import {
  lazy,
  Suspense,
  useEffect,
  useState,
  useRef,
  type CSSProperties,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Search,
  Home,
  SquareCheckBig,
  CalendarDays,
  BriefcaseBusiness,
  BookOpen,
  HeartPulse,
  Coffee,
  Wallet,
  LibraryBig,
  ChartColumn,
  Sparkles,
  Bell,
  Settings,
  CalendarCheck,
  CircleCheckBig,
  Clock3,
  CalendarPlus,
  PlusCircle,
  NotebookPen,
  FileText,
  Folder,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Layers,
  Target,
  Zap,
  Menu,
  Tags,
  Check,
  Plus,
  X,
  Flower2,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import {
  sync,
  complete,
  readFresh,
  confirmSlot,
  api,
  authenticate,
  Data,
  Kind,
  Row,
  local,
  instant,
} from "./api";
import { Editor, Dialog, Edit, names, states } from "./Editor";
import "./tokens.css";

const Modules = lazy(() => import("./Modules"));
const nav = [
  "工作台",
  "任务管理",
  "日程日历",
  "项目管理",
  "学习成长",
  "健康管理",
  "生活记录",
  "财务管理",
  "资料知识库",
  "复盘总结",
  "AI 助手",
];
const icons = [
  Home,
  SquareCheckBig,
  CalendarDays,
  BriefcaseBusiness,
  BookOpen,
  HeartPulse,
  Coffee,
  Wallet,
  LibraryBig,
  ChartColumn,
  Sparkles,
];
const groups = [
  { title: "工作枢纽", pages: [0, 1, 2, 3] },
  { title: "知识与记录", pages: [8, 4, 5, 6] },
  { title: "洞察与成长", pages: [9, 7] },
  { title: "智能与系统", pages: [10] },
];
const shortcuts = [
  "新建任务",
  "新建日程",
  "工作汇报",
  "随手笔记",
  "资料库",
  "AI 助手",
];
const categoryViews: Record<
  string,
  { page: number; hint: string; action: string }
> = {
  工作规划: { page: 3, hint: "项目 · 汇报 · 协同", action: "项目" },
  学习成长: { page: 4, hint: "英语 · 专业 · 证书", action: "学习记录" },
  健康管理: { page: 5, hint: "运动 · 饮食 · 睡眠", action: "健康记录" },
  生活事务: { page: 6, hint: "购物 · 家务 · 出行", action: "生活记录" },
  财务管理: { page: 7, hint: "收支 · 预算 · 储蓄", action: "账目" },
  长期目标: { page: 3, hint: "目标周期 · 里程碑 · 进度", action: "目标" },
};
const labels = ["今日任务", "已完成", "进行中", "待安排"];
const kinds: Kind[] = ["tasks", "events", "notes", "reminders"];
function Login({ enter }: { enter: () => void }) {
  const [register, set] = useState(false),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  return (
    <main className="login">
      <section>
        <img src="/rose.svg" width={52} alt="" />
        <h1>个人管理工作台</h1>
        <p>工作 · 学习 · 生活 · 成长</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            warn("");
            try {
              await authenticate(e.currentTarget, register);
              enter();
            } catch (e) {
              warn((e as Error).message);
            } finally {
              wait(false);
            }
          }}
        >
          {register && (
            <label>
              昵称
              <input
                name="display_name"
                autoComplete="nickname"
                maxLength={40}
              />
            </label>
          )}
          <label>
            邮箱
            <input
              type="email"
              name="email"
              placeholder="name@example.com"
              autoComplete="email"
              required
            />
          </label>
          <label>
            密码
            <input
              type="password"
              name="password"
              placeholder="至少 8 位"
              minLength={8}
              maxLength={128}
              autoComplete={register ? "new-password" : "current-password"}
              required
            />
          </label>
          {register && (
            <label>
              {import.meta.env.VITE_CLOUD === "true"
                ? "邀请码（必填）"
                : "邀请码（选填）"}
              <input
                name="invite_code"
                required={import.meta.env.VITE_CLOUD === "true"}
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary">
            {register ? "创建账号" : "登录"}
            <ArrowRight />
          </button>
        </form>
        <button
          className="switch"
          onClick={() => {
            set(!register);
            warn("");
          }}
        >
          {register ? "已有账号？登录" : "还没有账号？注册"}
        </button>
        <Updates />
      </section>
    </main>
  );
}
function App() {
  useUpdates();
  const [data, set] = useState<Data>(),
    [loading, wait] = useState(true),
    [error, warn] = useState(""),
    [rev, bump] = useState(0);
  const seq = useRef(0);
  function exit() {
    seq.current++;
    set(undefined);
    wait(false);
    warn("");
  }
  async function load(date = "") {
    const id = ++seq.current;
    try {
      const d = (await readFresh(
        "dashboard/summary" + (date ? "?date=" + date : ""),
        (preview) => {
          if (id === seq.current && date && date !== data?.selected.date)
            set(preview as Data);
        },
      )) as Data;
      if (id === seq.current) {
        set(d);
        bump((n) => n + 1);
        warn("");
      }
    } catch (e) {
      if (id === seq.current) warn((e as Error).message);
    } finally {
      if (id === seq.current) wait(false);
    }
  }
  useEffect(() => {
    window.addEventListener("expired", exit);
    load();
    return () => window.removeEventListener("expired", exit);
  }, []);
  return (
    <>
      {error && (
        <button className="toast" onClick={() => load()}>
          {error} · 重试
        </button>
      )}
      {data ? (
        <Desk key={data.me.id} d={data} rev={rev} load={load} exit={exit} />
      ) : loading ? (
        <main className="login">正在打开工作台…</main>
      ) : (
        <Login enter={() => load()} />
      )}
    </>
  );
}

function Desk({
  d,
  load,
  exit,
  rev,
}: {
  d: Data;
  load: (s?: string) => Promise<void>;
  exit: () => void;
  rev: number;
}) {
  const [edit, open] = useState<Edit>(),
    [menu, show] = useState(false),
    [page, go] = useState(0),
    [entry, setEntry] = useState<Row>(),
    [picker, setPicker] = useState<Row>(),
    [tab, choose] = useState(""),
    [panel, pop] = useState(""),
    [error, warn] = useState("");
  const [target, setTarget] = useState<string>();
  const [capture, setCapture] = useState("");
  const [kind, list] = useState<Kind>("tasks"),
    [q, search] = useState(""),
    [category, filter] = useState(""),
    [tag, mark] = useState(""),
    [status, state] = useState(""),
    [trash, bin] = useState(false),
    [items, fill] = useState<Row[]>([]),
    [board, columns] = useState(false),
    [num, jump] = useState(1);
  const [scope, setScope] = useState("all"),
    [priority, setPriority] = useState(""),
    [project, setProject] = useState(""),
    [focus, setFocus] = useState(false),
    [projects, setProjects] = useState<Entry[]>([]),
    [totals, setTotals] = useState<Total[]>();
  const totalCount = totals?.reduce((n, t) => n + t.count, 0);
  const remaining = totals?.reduce((n, t) => n + t.minutes, 0) || 0;
  const [view, switchView] = useState("月"),
    [batch, pick] = useState<string[]>([]),
    [selecting, selectMode] = useState(false);
  const [notice, notify] = useState("");
  useEffect(() => {
    let active = true;
    async function reconnect() {
      if (!navigator.onLine) {
        notify("离线浏览 · 新任务和勾选将在联网后同步");
        return;
      }
      try {
        notify("");
        if ((await sync(d.me.id)) && active) await load();
      } catch (e) {
        if (active)
          notify("同步暂停 · " + (e as Error).message + " · 点击重试");
      }
    }
    reconnect();
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", reconnect);
    return () => {
      active = false;
      window.removeEventListener("online", reconnect);
      window.removeEventListener("offline", reconnect);
    };
  }, [d.me.id]);
  useEffect(() => {
    const match = location.hash.match(
      /^#(tasks|events|reminders)\/([a-f0-9-]+)$/,
    );
    if (match) {
      history.replaceState(null, "", location.pathname);
      api(match[1] + "/" + match[2])
        .then((row) => open({ kind: match[1] as Kind, row: row as Row }))
        .catch((e) => warn(e.message));
    }
  }, []);
  const [clock, tickClock] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tickClock(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    pick([]);
    selectMode(false);
  }, [
    kind,
    page,
    trash,
    q,
    category,
    tag,
    status,
    num,
    rev,
    scope,
    priority,
    project,
    focus,
    board,
  ]);
  useEffect(() => {
    document.documentElement.dataset.theme =
      localStorage.getItem("theme:" + d.me.id) || "";
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [d.me.id]);
  const drag = useRef<Row>();
  async function schedule(day: string) {
    const item = drag.current;
    drag.current = undefined;
    if (!item) return;
    try {
      const start = instant(day + "T09:00", tz),
        end = instant(day + "T10:00", tz);
      const fields = {
        scheduled_start: start,
        scheduled_end: end,
        status: item.status === "inbox" ? "todo" : item.status,
      };
      if (
        (await confirmAction(
          "将「" + item.title + "」排入 " + day + " 09:00–10:00？",
        )) &&
        (await confirmSlot(fields, item.id))
      )
        await perform("tasks/" + item.id, "PATCH", fields);
    } catch (e) {
      warn((e as Error).message);
    }
  }
  async function detail(k: Kind, r: Row) {
    if (!r.source) {
      open({ kind: k, row: r });
      return;
    }
    try {
      open({ kind: r.source, row: (await api(r.source + "/" + r.id)) as Row });
    } catch (e) {
      warn((e as Error).message);
    }
  }
  async function download() {
    try {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        (await api("calendar/export.ics")) as Blob,
      );
      link.download = "workbench.ics";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (e) {
      warn((e as Error).message);
    }
  }
  const { selected: s, me, week: w } = d;
  useEffect(() => {
    if (tab && !d.categories.some((c) => c.id === tab)) choose("");
  }, [tab, d.categories]);
  const date = s.date,
    tz = me.timezone;
  useEffect(() => {
    if (
      date === d.today &&
      local(new Date(clock).toISOString(), tz).slice(0, 10) !== date &&
      !edit &&
      !panel
    )
      load();
  }, [clock, date, tz, d.today, edit, panel]);
  const stamp = (iso: string) => local(iso, tz).slice(5).replace("T", " ");
  const total = Object.values(w).reduce((a, b) => a + b, 0),
    rate = total ? Math.round((w.done / total) * 100) : 0;
  const hour = Number(local(new Date(clock).toISOString(), tz).slice(11, 13));
  const month = Number(date.slice(5, 7)),
    year = Number(date.slice(0, 4));
  const shift = (offset: number) =>
    load(
      new Date(Date.UTC(year, month - 1 + offset, 1))
        .toISOString()
        .slice(0, 10),
    );
  const refresh = () => load(date);
  const perform = async (path: string, method = "POST", body?: unknown) => {
    try {
      await api(path, method, body);
      await refresh();
    } catch (e) {
      warn((e as Error).message);
    }
  };
  function browse(k: Kind, c = "", t = "") {
    setScope("all");
    setPriority("");
    setProject("");
    setFocus(false);
    list(k);
    filter(c);
    mark(t);
    search("");
    state("");
    bin(false);
    jump(1);
    go(1);
    show(false);
    pop("");
  }
  async function selectHit(hit: Hit) {
    const kind = hit.source;
    if (kind === "tasks" || kind === "events") {
      try {
        const row = (await api(kind + "/" + hit.id)) as Row;
        pop("");
        open({ kind, row });
      } catch (e) {
        pop("");
        warn((e as Error).message);
      }
    } else {
      pop("");
      navigate(kind === "projects" ? 3 : 8);
      setTarget(hit.id);
    }
  }
  function navigate(i: number, source?: Row) {
    setTarget(undefined);
    show(false);
    if (i === 1) browse("tasks");
    else if (i === 10) pop("AI 助手");
    else {
      setEntry(source);
      go(i);
    }
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector("dialog[open]")) {
          show(false);
          pop("全局搜索");
        }
        return;
      }
      if (
        !edit &&
        !panel &&
        !document.querySelector("dialog[open]") &&
        e.key === "n" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !(e.target as HTMLElement).matches("input,textarea,select")
      ) {
        e.preventDefault();
        open({ kind: "tasks" });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [edit, panel]);
  const planning = page === 1 && kind === "tasks";
  const needProjects = planning || edit?.kind === "tasks";
  useEffect(() => {
    if (!needProjects || !navigator.onLine) return;
    let current = true;
    all("projects", "&compact=true")
      .then((a) => {
        if (current) setProjects(a);
      })
      .catch((e) => {
        if (current) warn(e.message);
      });
    return () => {
      current = false;
    };
  }, [needProjects, rev, notice]);
  const params = new URLSearchParams({
    category,
    tag,
    q,
    status,
    trash: String(trash),
  });
  if (planning) {
    if (scope !== "all") params.set("scope", scope);
    if (priority) params.set("priority", priority);
    if (project) params.set("project_id", project);
    if (focus) params.set("is_focus", "true");
  }
  const query = params.toString();
  const kanban = planning && board && !trash && navigator.onLine;
  useEffect(() => {
    if (page !== 1) return;
    let active = true;
    setTotals(undefined);
    fill([]);
    const timer = setTimeout(
      () => {
        const fail = (e: Error) => {
          if (active) warn(e.message);
        };
        if (planning && navigator.onLine)
          api("tasks?" + query + "&totals=true")
            .then((data) => {
              if (active) setTotals(data as Total[]);
            })
            .catch(fail);
        if (!kanban) {
          const update = (a: unknown) => {
            if (active) fill(a as Row[]);
          };
          readFresh(kind + "?" + query + "&page=" + num + "&size=50", update)
            .then(update)
            .catch(fail);
        }
      },
      q ? 220 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [kind, page, query, q, rev, num, planning, kanban, notice]);
  async function move(r: Row, next: string) {
    if (next === r.status) return;
    const clear = next === "inbox" && (r.due_at || r.scheduled_start);
    if (
      clear &&
      !(await confirmAction("移到待安排会清空截止、排程和关联提醒，继续吗？"))
    )
      return;
    await perform("tasks/" + r.id, "PATCH", {
      status: next,
      ...(clear
        ? {
            due_at: null,
            scheduled_start: null,
            scheduled_end: null,
            lead_minutes: null,
          }
        : {}),
    });
  }
  const rows = (arr: Row[], type: Kind) =>
    arr.map((r) => {
      const k = r.kind || type,
        done = r.status === "done",
        cat = d.categories.find((c) => c.id === r.category_id);
      const tick = () =>
        k === "tasks"
          ? complete(r.id, done ? "todo" : "done", r.updated_at)
              .then(refresh)
              .catch((e) => warn(e.message))
          : perform(
              k + "/" + r.id,
              "PATCH",
              k === "reminders"
                ? { is_read: !r.is_read }
                : { status: done ? "pending" : "done" },
            );
      const check = (
        <button
          className={"tick " + (done || r.is_read ? "checked" : "")}
          aria-label={"切换完成 " + r.title}
          onClick={tick}
        >
          {(done || r.is_read) && <Check />}
        </button>
      );
      return (
        <div
          key={r.id}
          draggable={k === "tasks" && !trash}
          onDragStart={(e) => {
            drag.current = r;
            e.dataTransfer.setData("text/plain", r.title);
          }}
          onDragEnd={() => {
            drag.current = undefined;
          }}
          className={"row " + (r.kind ? "timed " : "") + (done ? "done" : "")}
        >
          {selecting && k === "tasks" && page === 1 ? (
            <input
              type="checkbox"
              aria-label={"选择 " + r.title}
              checked={batch.includes(r.id)}
              onChange={(e) =>
                pick(
                  e.target.checked
                    ? [...batch, r.id]
                    : batch.filter((id) => id !== r.id),
                )
              }
            />
          ) : r.kind ? (
            <span className="time">
              {stamp(r.scheduled_start || r.start_at).slice(-5)} –{" "}
              {stamp(r.end_at || r.scheduled_end).slice(-5)}
            </span>
          ) : (
            !trash && ["tasks", "events", "reminders"].includes(k) && check
          )}
          {r.kind && (k === "tasks" ? <SquareCheckBig /> : <CalendarDays />)}
          <button
            className="subject"
            disabled={trash}
            onClick={() => detail(k, r)}
          >
            {r.name || r.title}
          </button>
          {cat && !r.kind && (
            <span
              className="badge"
              style={{
                borderInlineStart: "3px solid " + cat.color,
                background: cat.color + "16",
              }}
            >
              {cat.name.slice(0, 2)}
            </span>
          )}
          {r.kind ? (
            check
          ) : (
            <>
              {page === 1 && <small>{states[r.status]}</small>}
              <small
                className={
                  r.severity === "urgent" ||
                  (!done &&
                    r.status !== "cancelled" &&
                    r.due_at &&
                    Date.parse(r.due_at) < clock)
                    ? "urgent"
                    : ""
                }
              >
                {stamp(r.due_at || r.start_at || r.remind_at).replace(
                  d.today.slice(5),
                  "今天",
                )}
              </small>
            </>
          )}
          {planning && !trash && k === "tasks" && (
            <div className="task-meta">
              <small>
                {r.is_focus ? "★ " : ""}P{r.priority} ·{" "}
                {projects
                  .filter(
                    (p) => p.id === r.project_id || p.links?.includes(r.id),
                  )
                  .map((p) => p.title)
                  .join("、") || "无项目"}{" "}
                · {r.estimated_min || 0} 分钟
              </small>
              {kanban && (
                <>
                  <select
                    aria-label={"更改状态 " + r.title}
                    value={r.status}
                    onChange={(e) => move(r, e.target.value)}
                  >
                    {lanes.map((k) => (
                      <option key={k} value={k}>
                        {states[k]}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => {
                      drag.current = r;
                      void schedule(d.today);
                    }}
                  >
                    今日排期
                  </button>
                </>
              )}
            </div>
          )}
          {trash && (
            <button onClick={() => perform(k + "/" + r.id + "/restore")}>
              恢复
            </button>
          )}
        </div>
      );
    });
  const add = (k: Kind) => (
    <button
      className="add"
      onClick={() =>
        open({
          kind: k,
          category: page === 1 ? category : k === "tasks" ? tab : "",
          tag: page === 1 ? tag : "",
        })
      }
    >
      <Plus />
      新建{names[k]}
    </button>
  );
  const timeline = (
    <section>
      <div className="bar">
        <h2>
          <Clock3 />
          {date === d.today ? "今日" : "当日"}时间安排
        </h2>
        <small>
          {month}月{Number(date.slice(-2))}日（{s.weekday}）
        </small>
      </div>
      <div className="scroll">{rows(d.timeline, "events")}</div>
      {!d.timeline.length && (
        <div className="empty">这一天还没有安排{add("events")}</div>
      )}
    </section>
  );
  const calendar = (
    <section className="calendar">
      <div className="bar">
        <h2>
          <CalendarDays />
          日历排程
        </h2>
        <div className="flex items-center gap-2">
          <button aria-label="上个月" onClick={() => shift(-1)}>
            <ChevronLeft />
          </button>
          <button onClick={() => load()}>
            {year}年{month}月
          </button>
          <button aria-label="下个月" onClick={() => shift(1)}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="days">
        {[..."一二三四五六日"].map((x) => (
          <b key={x}>{x}</b>
        ))}
        {d.calendar.map((day, i) => (
          <button
            key={day.date}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              schedule(day.date);
            }}
            style={
              i
                ? {}
                : {
                    gridColumnStart:
                      ((new Date(day.date).getUTCDay() + 6) % 7) + 1,
                  }
            }
            className={
              day.date === date
                ? "selected"
                : day.date === d.today
                  ? "today"
                  : ""
            }
            title={[day.date, day.lunar, day.term, day.holiday].join(" ")}
            onClick={() => load(day.date)}
          >
            {i + 1}
            <span>
              {day.tasks > 0 && <i />}
              {day.events > 0 && <i className="event-dot" />}
            </span>
          </button>
        ))}
      </div>
      <div className="bar foot">
        <small>
          {[s.lunar, s.term, s.holiday].filter(Boolean).join(" · ")}
        </small>
        <button onClick={() => load()}>回到今天</button>
      </div>
    </section>
  );
  const tabs = d.categories.filter((c) =>
    ["工作规划", "学习成长", "生活事务"].includes(c.name),
  );
  const subset = tab ? d.tasks.filter((r) => r.category_id === tab) : d.tasks;
  const tasks = (
    <section>
      <div className="bar">
        <h2>
          <SquareCheckBig />
          任务管理
        </h2>
        <button onClick={() => browse("tasks")}>
          全部任务
          <ChevronRight />
        </button>
      </div>
      <div className="tabs">
        {[{ name: "全部", id: "" }, ...tabs].map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? "active" : ""}
            onClick={() => choose(t.id)}
          >
            {t.name.slice(0, 2)} (
            {t.id
              ? d.tasks.filter((r) => r.category_id === t.id).length
              : d.tasks.length}
            )
          </button>
        ))}
      </div>
      <div className="scroll">{rows(subset, "tasks")}</div>
      {!subset.length && (
        <div className="empty">当天没有匹配的任务{add("tasks")}</div>
      )}
    </section>
  );
  const kpi = [
    d.tasks,
    d.tasks.filter((r) => r.status === "done"),
    d.tasks.filter((r) => r.status === "in_progress"),
    d.inbox,
  ];
  const allKinds: Kind[] = [...kinds, "categories", "tags"];
  return (
    <div className="shell">
      {error && (
        <button className="toast" onClick={() => warn("")}>
          {error}
          <X />
        </button>
      )}
      {menu && (
        <button
          className="shade"
          aria-label="收起"
          onClick={() => show(false)}
        />
      )}
      <aside className={menu ? "shown" : ""}>
        <div className="brand">
          <img width="28" src="/rose.svg" alt="" />
          <div>
            个人管理工作台<small>工作 · 学习 · 生活 · 成长</small>
          </div>
        </div>
        {groups.map((group) => (
          <div key={group.title}>
            <small className="navgroup">
              <span>{group.title}</span>
            </small>
            {group.pages.map((i) => {
              const Icon = icons[i];
              return (
                <button
                  key={i}
                  title={nav[i]}
                  className={
                    (page === 1 && kind !== "tasks" ? -1 : page) === i
                      ? "active"
                      : ""
                  }
                  onClick={() => navigate(i)}
                >
                  <Icon />
                  <span>{nav[i]}</span>
                </button>
              );
            })}
            {group.title === "智能与系统" && (
              <button
                title="个人设置"
                onClick={() => {
                  show(false);
                  open({ kind: "me" });
                }}
              >
                <Settings />
                <span>个人设置</span>
              </button>
            )}
          </div>
        ))}
        <hr />
        <button title="管理标签" onClick={() => browse("tags")}>
          <Tags />
          <span>我的标签</span>
          <ChevronDown />
        </button>
        {d.tags.map((t) => (
          <button
            title={t.name}
            key={t.id}
            onClick={() => {
              mark(t.id);
              show(false);
              go(11);
            }}
          >
            <Folder style={{ color: t.color, fill: t.color + "24" }} />
            <span>{t.name}</span>
          </button>
        ))}
      </aside>
      <main className="desk">
        <header>
          <button className="avatar" onClick={() => open({ kind: "me" })}>
            <Avatar user={me.id} initial={me.display_name[0]} />
          </button>
          <div className="greet">
            <h1>
              {hour < 6
                ? "夜深了"
                : hour < 12
                  ? "早上好"
                  : hour < 18
                    ? "下午好"
                    : "晚上好"}
              ，{me.display_name} 👋
            </h1>
            <p>{me.greeting_motto}</p>
            <small className="mobile-date">
              {month}月{Number(date.slice(-2))}日 {s.weekday} · 农历{s.lunar}
            </small>
          </div>
          <button className="date" title="回到今天" onClick={() => load()}>
            {month}月{Number(date.slice(-2))}日 {s.weekday}
            <small>农历 {s.lunar}</small>
          </button>
          <button
            aria-label="全局搜索"
            title="全局搜索 (⌘K / Ctrl+K)"
            onClick={() => pop("全局搜索")}
          >
            <Search />
          </button>
          <button
            aria-label="通知"
            className="bell"
            onClick={() => browse("reminders")}
          >
            <Bell />
            {d.reminders.some((r) => Date.parse(r.remind_at) <= clock) && <i />}
          </button>
          <button aria-label="设置" onClick={() => open({ kind: "me" })}>
            <Settings />
          </button>
        </header>
        {notice && (
          <button
            role="status"
            onClick={() => {
              if (navigator.onLine) location.reload();
            }}
          >
            {notice}
          </button>
        )}
        {page === 0 && (
          <>
            <form
              className="capture"
              onSubmit={(e) => {
                e.preventDefault();
                if (capture.trim()) pop("快速录入");
              }}
            >
              <input
                aria-label="快速录入"
                required
                maxLength={3000}
                value={capture}
                onChange={(e) => setCapture(e.target.value)}
                placeholder="下午 3 点开需求会，或记一笔午餐 28 元"
              />
              <button className="primary">
                <Sparkles />
                发送给 AI
              </button>
            </form>
            <div className="metrics">
              {[CalendarCheck, CircleCheckBig, Clock3, CalendarPlus].map(
                (Icon, i) => (
                  <button key={i} onClick={() => pop(labels[i])}>
                    <Icon />
                    <div>
                      {i === 0 && date !== d.today ? "当日任务" : labels[i]}
                      <strong>
                        {kpi[i].length}
                        <small>项</small>
                      </strong>
                    </div>
                  </button>
                ),
              )}
            </div>
            <QuickCapture
              choose={(mode) => {
                navigate(mode === "灵感笔记" ? 6 : 8);
                setTarget(mode);
              }}
            />
            <div className="gridbox">
              {timeline}
              {tasks}
              {calendar}
              <section>
                <div className="bar">
                  <h2>
                    <Layers />
                    工作与生活分类
                  </h2>
                  <button onClick={() => browse("categories")}>
                    管理
                    <ChevronRight />
                  </button>
                </div>
                <div className="cats">
                  {d.categories.map((c) => {
                    const view = Object.hasOwn(categoryViews, c.name)
                      ? categoryViews[c.name]
                      : undefined;
                    const Icon =
                      c.name === "长期目标"
                        ? Target
                        : view
                          ? icons[view.page]
                          : Folder;
                    return (
                      <button
                        key={c.id}
                        onClick={() => {
                          if (view) navigate(view.page, c);
                          else setPicker(c);
                        }}
                      >
                        <Icon style={{ color: c.color }} />
                        <div>
                          {c.name}
                          <small>{view?.hint || "选择模块"}</small>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
              <section>
                <h2>
                  <ChartColumn />
                  任务进度概览
                </h2>
                <div className="stats">
                  <div
                    className="progress-ring"
                    style={
                      {
                        "--progress": rate + "%",
                        "--active":
                          (total
                            ? ((w.done + w.in_progress) / total) * 100
                            : 0) + "%",
                      } as CSSProperties
                    }
                  >
                    <div>
                      {rate}%<small>本周完成率</small>
                    </div>
                  </div>
                  <div>
                    {["已完成", "进行中", "待开始"].map((l, i) => (
                      <div className="legend" key={i}>
                        <i />
                        {l}
                        <b>{[w.done, w.in_progress, w.todo + w.inbox][i]} 项</b>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
              <section>
                <div className="bar">
                  <h2>
                    <Bell />
                    重要提醒
                  </h2>
                  <button onClick={() => open({ kind: "reminders" })}>
                    设置提醒
                    <ChevronRight />
                  </button>
                </div>
                {d.reminders.slice(0, 3).map((r) => (
                  <button
                    className="notice"
                    key={r.id}
                    onClick={() => detail("reminders", r)}
                  >
                    {r.severity === "urgent" ? (
                      <AlertCircle className="urgent" />
                    ) : (
                      <Clock3 />
                    )}
                    <small>
                      {stamp(r.remind_at).replace(d.today.slice(5), "今天")}
                    </small>
                    {r.title}
                  </button>
                ))}
                {!d.reminders.length && (
                  <div className="empty compact">
                    <Flower2 />
                    暂无未读提醒
                  </div>
                )}
              </section>
            </div>
            <section>
              <h2>
                <Zap />
                快捷入口
              </h2>
              <div className="quick">
                {[
                  PlusCircle,
                  CalendarPlus,
                  FileText,
                  NotebookPen,
                  Folder,
                  Sparkles,
                ].map((Icon, i) => (
                  <button
                    key={i}
                    onClick={() =>
                      [
                        () => open({ kind: "tasks" }),
                        () => open({ kind: "events" }),
                        () => pop("工作汇报"),
                        () => open({ kind: "notes" }),
                        () => navigate(8),
                        () => pop("AI 助手"),
                      ][i]()
                    }
                  >
                    <Icon />
                    {shortcuts[i]}
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
        {page === 2 && (
          <>
            <section className="bar flex-wrap">
              <h2>日程日历</h2>
              <div className="tabs">
                {["月", "周", "日"].map((v) => (
                  <button
                    key={v}
                    className={view === v ? "active" : ""}
                    onClick={() => switchView(v)}
                  >
                    {v}视图
                  </button>
                ))}
              </div>
              <button onClick={() => browse("events")}>所有日程</button>
              <button onClick={download}>导出 .ics</button>
              {add("events")}
              {add("tasks")}
            </section>
            {view !== "月" && (
              <section>
                <div className="bar">
                  {[-1, 0, 1].map((n) => (
                    <button
                      key={n}
                      onClick={() =>
                        load(
                          n
                            ? new Date(
                                Date.parse(date) +
                                  86400000 * n * (view === "周" ? 7 : 1),
                              )
                                .toISOString()
                                .slice(0, 10)
                            : undefined,
                        )
                      }
                    >
                      {n ? (n < 0 ? "上一" : "下一") + view : "今天"}
                    </button>
                  ))}
                </div>
                {Object.entries(d.agenda)
                  .filter(([day]) => view === "周" || day === date)
                  .map(([day, entries]) => (
                    <div className="py-3 border-b" key={day}>
                      <button onClick={() => load(day)}>
                        {day} · 周{"日一二三四五六"[new Date(day).getUTCDay()]}
                      </button>
                      {entries.length ? (
                        rows(entries, "events")
                      ) : (
                        <small>暂无安排</small>
                      )}
                    </div>
                  ))}
              </section>
            )}
            <div className="gridbox">
              {view === "月" && (
                <>
                  {calendar}
                  {timeline}
                </>
              )}
              {tasks}
              <section>
                <h2>待安排</h2>
                <p>可将任务拖到月历日期，或点击任务编辑时间段。</p>
                {rows(d.inbox, "tasks")}
              </section>
            </div>
          </>
        )}
        {page === 1 && (
          <section className="list">
            <div className="bar">
              <h2>{names[kind]}管理</h2>
              {add(kind)}
            </div>
            <div className="tabs flex-wrap">
              {allKinds.map((k) => (
                <button
                  className={kind === k ? "active" : ""}
                  key={k}
                  onClick={() =>
                    browse(
                      k,
                      kinds.includes(k) ? category : "",
                      kinds.includes(k) ? tag : "",
                    )
                  }
                >
                  {names[k]}
                </button>
              ))}
            </div>
            {planning && (
              <div className="tabs flex-wrap">
                {Object.entries({
                  all: "全部",
                  today: "当日",
                  week: "本周",
                  overdue: "已逾期",
                }).map(([key, title]) => (
                  <button
                    key={key}
                    className={scope === key ? "active" : ""}
                    onClick={() => {
                      setScope(key);
                      jump(1);
                    }}
                  >
                    {title}
                  </button>
                ))}
              </div>
            )}
            <div className="filters">
              {planning && (
                <>
                  <select
                    aria-label="筛选项目"
                    value={project}
                    onChange={(e) => {
                      setProject(e.target.value);
                      jump(1);
                    }}
                  >
                    <option value="">所有项目</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="筛选优先级"
                    value={priority}
                    onChange={(e) => {
                      setPriority(e.target.value);
                      jump(1);
                    }}
                  >
                    <option value="">所有优先级</option>
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>
                        P{n}
                      </option>
                    ))}
                  </select>
                  <button
                    aria-pressed={focus}
                    className={focus ? "chip" : ""}
                    onClick={() => {
                      setFocus(!focus);
                      jump(1);
                    }}
                  >
                    {focus ? "★" : "☆"} 重点任务
                  </button>
                </>
              )}
              <input
                placeholder="搜索"
                value={q}
                onChange={(e) => {
                  search(e.target.value);
                  jump(1);
                }}
              />
              {kinds.includes(kind) && (
                <>
                  <select
                    aria-label="分类"
                    value={category}
                    onChange={(e) => {
                      filter(e.target.value);
                      jump(1);
                    }}
                  >
                    <option value="">所有分类</option>
                    {d.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="标签"
                    value={tag}
                    onChange={(e) => {
                      mark(e.target.value);
                      jump(1);
                    }}
                  >
                    <option value="">所有标签</option>
                    {d.tags.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {kind === "tasks" && (
                    <>
                      <select
                        aria-label="状态"
                        value={status}
                        onChange={(e) => {
                          state(e.target.value);
                          jump(1);
                        }}
                      >
                        <option value="">所有状态</option>
                        {Object.keys(states)
                          .slice(0, 5)
                          .map((k) => (
                            <option key={k} value={k}>
                              {states[k]}
                            </option>
                          ))}
                      </select>
                      {!trash && (
                        <button
                          onClick={() => {
                            selectMode(!selecting);
                            pick([]);
                          }}
                        >
                          {selecting ? "取消选择" : "批量选择"}
                        </button>
                      )}
                      {selecting && (
                        <button
                          disabled={!batch.length}
                          onClick={() =>
                            perform("tasks/batch/complete", "POST", {
                              ids: batch,
                            })
                          }
                        >
                          完成选中 ({batch.length})
                        </button>
                      )}
                      <button
                        disabled={trash || !navigator.onLine}
                        onClick={() => {
                          columns(!board);
                          jump(1);
                        }}
                      >
                        {board ? "列表" : "看板"}
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => {
                      bin(!trash);
                      jump(1);
                    }}
                  >
                    {trash ? "返回列表" : "回收站"}
                  </button>
                </>
              )}
            </div>
            {planning && totals && (
              <p className="totals">
                共 {totalCount} 项 · 剩余预估 {Math.floor(remaining / 60)} 小时{" "}
                {remaining % 60} 分钟
              </p>
            )}
            {kanban ? (
              totals && (
                <TaskBoard
                  key={query + rev}
                  totals={totals}
                  query={query}
                  render={(a) => rows(a, "tasks")}
                  drop={(k) => {
                    if (drag.current) void move(drag.current, k);
                    drag.current = undefined;
                  }}
                />
              )
            ) : (
              <>
                {rows(items, kind)}
                {!items.length && <div className="empty">暂无记录</div>}
                <div className="bar">
                  <button disabled={num === 1} onClick={() => jump(num - 1)}>
                    上一页
                  </button>
                  {num}
                  <button
                    disabled={
                      planning && totalCount !== undefined
                        ? num * 50 >= totalCount
                        : items.length < 50
                    }
                    onClick={() => jump(num + 1)}
                  >
                    下一页
                  </button>
                </div>
              </>
            )}
          </section>
        )}
        {page >= 3 && (
          <Suspense fallback={<p role="status">正在打开…</p>}>
            <Modules
              key={page === 11 ? tag : entry?.id || page}
              newTask={(project) => open({ kind: "tasks", project })}
              onNote={() => {
                navigate(6);
                setTarget("灵感笔记");
              }}
              target={target}
              consumed={() => setTarget(undefined)}
              entry={page === 11 ? undefined : entry}
              action={
                entry && Object.hasOwn(categoryViews, entry.name)
                  ? categoryViews[entry.name].action
                  : undefined
              }
              showTasks={() => browse("tasks", entry?.id)}
              page={page}
              nav={nav}
              d={d}
              tag={page === 11 ? tag : ""}
              rev={rev}
            />
          </Suspense>
        )}
      </main>
      <footer>
        {[Home, SquareCheckBig, CalendarDays, Sparkles, Menu].map((Icon, i) => (
          <button
            key={i}
            onClick={() => (i === 4 ? show(!menu) : navigate(i === 3 ? 10 : i))}
          >
            <Icon />
            {["工作台", "任务", "日历", "AI 助手", "更多"][i]}
          </button>
        ))}
      </footer>
      {picker && (
        <Dialog title={picker.name} close={() => setPicker(undefined)}>
          <div className="bar filters">
            {nav.slice(3, 10).map((item, i) => (
              <button
                key={item}
                onClick={() => {
                  navigate(i + 3, picker);
                  setPicker(undefined);
                }}
              >
                {item}
              </button>
            ))}
            <button
              onClick={() => {
                browse("tasks", picker.id);
                setPicker(undefined);
              }}
            >
              分类任务
            </button>
          </div>
        </Dialog>
      )}
      {panel && (
        <Dialog title={panel} close={() => pop("")}>
          {panel === "工作汇报" ? (
            <textarea
              aria-label="周报草稿"
              rows={10}
              defaultValue={
                "# 本周工作汇报\n\n" +
                ["done", "in_progress", "todo"]
                  .map(
                    (k) =>
                      "## " +
                      states[k] +
                      "\n" +
                      d.weekly_tasks
                        .filter((r) => r.status === k)
                        .map((r) => "- " + r.title)
                        .join("\n"),
                  )
                  .join("\n\n")
              }
            />
          ) : panel === "全局搜索" ? (
            <GlobalSearch select={selectHit} />
          ) : panel === "AI 助手" || panel === "快速录入" ? (
            <Assistant
              initial={panel === "快速录入" ? capture.trim() : ""}
              d={d}
              done={() => {
                if (panel === "快速录入") setCapture("");
                pop("");
                refresh();
              }}
            />
          ) : (
            <>
              {rows(kpi[labels.indexOf(panel)], "tasks")}
              {add("tasks")}
            </>
          )}
        </Dialog>
      )}
      {edit && (
        <Editor
          projects={projects}
          edit={edit}
          data={d}
          close={() => open(undefined)}
          done={() => {
            open(undefined);
            refresh();
          }}
          logout={async () => {
            await unsubscribe().catch(() => {});
            await api("auth/logout", "POST");
            exit();
          }}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
