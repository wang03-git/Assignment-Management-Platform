import { confirmAction } from "./components/ConfirmDialog";
import { Updates } from "./Updates";
import { Push, References, Files } from "./Extras";
import { backup } from "./records";
import { useState, useRef, useEffect, ReactNode } from "react";
import { X, Trash2, Plus } from "lucide-react";
import { confirmSlot, api, Data, Kind, Row, local, instant } from "./api";
export const names = {
  tasks: "任务",
  events: "日程",
  notes: "笔记",
  reminders: "提醒",
  categories: "分类",
  tags: "标签",
  me: "个人设置",
};
export const states: Record<string, string> = {
  inbox: "待安排",
  todo: "待开始",
  in_progress: "进行中",
  done: "已完成",
  cancelled: "已取消",
  pending: "待开始",
};
export type Edit = {
  kind: Kind | "me";
  row?: Row;
  category?: string;
  tag?: string;
  project?: string;
};
export function Dialog({
  title,
  close,
  children,
  protect = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  protect?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const original = useRef("");
  function snapshot() {
    return JSON.stringify(
      Array.from(
        ref.current!.querySelectorAll("form input, form select, form textarea"),
        (el) => {
          const field = el as HTMLInputElement;
          return [field.name, field.value, field.checked];
        },
      ),
    );
  }
  async function requestClose() {
    if (
      !protect ||
      snapshot() === original.current ||
      (await confirmAction("有未保存的更改，确定放弃并关闭？"))
    )
      close();
  }
  useEffect(() => {
    ref.current?.showModal();
    original.current = snapshot();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        void requestClose();
      }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const b = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < b.left ||
          e.clientX > b.right ||
          e.clientY < b.top ||
          e.clientY > b.bottom
        )
          void requestClose();
      }}
    >
      <div className="bar">
        <h2>{title}</h2>
        <button aria-label="关闭" onClick={requestClose}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Editor({
  edit: { kind, row: r, category, tag, project },
  projects,
  data: d,
  close,
  done,
  logout,
}: {
  edit: Edit;
  projects: { id: string; title: string }[];
  data: Data;
  close: () => void;
  done: () => void;
  logout: () => Promise<void>;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [steps, setSteps] = useState(r?.subtasks || []);
  const [projectId, setProjectId] = useState(r?.project_id || project || "");
  const [repeat, setRepeat] = useState("");
  const tz = d.me.timezone,
    date = d.selected.date;
  const path = kind + (r ? "/" + r.id : "");
  const label = kind === "tags" || kind === "categories";
  const task = kind === "tasks",
    event = kind === "events";
  const times = task
    ? (["due_at", "scheduled_start", "scheduled_end"] as const)
    : event
      ? (["start_at", "end_at"] as const)
      : kind === "reminders"
        ? (["remind_at"] as const)
        : [];
  async function save(form?: HTMLFormElement) {
    setBusy(true);
    try {
      if (!form) await api(path, "DELETE");
      else {
        const entries = new FormData(form);
        const body: Record<string, unknown> = Object.fromEntries(entries);
        if (!label && kind !== "me") {
          body.tags = entries.getAll("tags");
          body.category_id = body.category_id || null;
          for (const k of times) body[k] = instant(String(body[k]), tz);
          if (task || event)
            body.lead_minutes = Number(body.lead_minutes) || null;
          if (repeat) {
            body.repeat = { frequency: repeat, count: Number(body.count) };
            delete body.count;
          }
          if (task) {
            body.is_focus = entries.has("is_focus");
            body.project_id = body.project_id || null;
            body.estimated_min = Number(body.estimated_min || 0);
            body.subtasks = steps.filter((s) => s.title.trim());
            if (body.status === "inbox")
              body.lead_minutes =
                body.due_at =
                body.scheduled_start =
                body.scheduled_end =
                  null;
          }
          if ((event || task) && !(await confirmSlot(body, r?.id))) {
            setBusy(false);
            return;
          }
        }
        await api(path, r || kind === "me" ? "PATCH" : "POST", body);
      }
      done();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={(kind === "me" ? "" : r ? "编辑" : "新建") + names[kind]}
      protect
      close={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(e.currentTarget);
        }}
      >
        {kind === "me" ? (
          <>
            <small>{d.me.email}</small>
            <Files path={"avatar/" + d.me.id} />
            <Push />
            <Updates />
            <label>
              主题
              <select
                defaultValue={document.documentElement.dataset.theme}
                onChange={(e) => {
                  document.documentElement.dataset.theme = e.target.value;
                  localStorage.setItem("theme:" + d.me.id, e.target.value);
                }}
              >
                <option value="">樱花粉</option>
                <option value="sea">海蓝</option>
                <option value="dark">深色</option>
              </select>
            </label>
            <div className="bar">
              {["json", "md"].map((ext) => (
                <button
                  key={ext}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    backup(d, ext)
                      .catch((e) => setError(e.message))
                      .finally(() => setBusy(false));
                  }}
                >
                  导出 {ext === "md" ? "Markdown" : "JSON"} 备份
                </button>
              ))}
            </div>
            <label>
              昵称
              <input
                name="display_name"
                defaultValue={d.me.display_name}
                required
              />
            </label>
            <label>
              问候语
              <input name="greeting_motto" defaultValue={d.me.greeting_motto} />
            </label>
            <label>
              时区
              <input name="timezone" required defaultValue={tz} />
            </label>
            <button
              type="button"
              onClick={() => logout().catch((e) => setError(e.message))}
            >
              退出登录
            </button>
          </>
        ) : label ? (
          <>
            <label>
              名称
              <input name="name" defaultValue={r?.name} required />
            </label>
            <label>
              颜色
              <input
                name="color"
                type="color"
                defaultValue={r?.color || "#c65381"}
              />
            </label>
          </>
        ) : (
          <>
            <label>
              标题
              <input
                name="title"
                maxLength={160}
                defaultValue={r?.title}
                required
                autoFocus
              />
            </label>
            {(task || event) && (
              <div className="pair">
                <label>
                  状态
                  <select
                    name="status"
                    defaultValue={r?.status || (task ? "todo" : "pending")}
                  >
                    {(task
                      ? ["todo", "in_progress", "done", "inbox", "cancelled"]
                      : ["pending", "in_progress", "done"]
                    ).map((k) => (
                      <option key={k} value={k}>
                        {states[k]}
                        {k === "inbox" ? "（清空日期）" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                {task ? (
                  <label>
                    优先级
                    <select name="priority" defaultValue={r?.priority || 2}>
                      {[1, 2, 3, 4].map((n) => (
                        <option key={n} value={n}>
                          P{n}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label>
                    地点
                    <input name="location" defaultValue={r?.location} />
                  </label>
                )}
              </div>
            )}
            {task && (
              <>
                <div className="pair">
                  <label>
                    所属项目
                    <select
                      name="project_id"
                      value={projectId}
                      onChange={(e) => setProjectId(e.target.value)}
                    >
                      <option value="">无直接关联</option>
                      {(r?.project_id || project) &&
                        !projects.some(
                          (p) => p.id === (r?.project_id || project),
                        ) && (
                          <option value={r?.project_id || project}>
                            原关联项目
                          </option>
                        )}
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    预估时长（分钟）
                    <input
                      name="estimated_min"
                      type="number"
                      min={0}
                      max={100000}
                      defaultValue={r?.estimated_min || 0}
                    />
                  </label>
                </div>
                <label className="chip">
                  <input
                    type="checkbox"
                    name="is_focus"
                    defaultChecked={r?.is_focus}
                  />
                  重点任务
                </label>
              </>
            )}
            {event && !r && (
              <>
                <label>
                  重复
                  <select
                    value={repeat}
                    onChange={(e) => setRepeat(e.target.value)}
                  >
                    <option value="">不重复</option>
                    <option value="daily">每天</option>
                    <option value="weekdays">工作日（周一至周五）</option>
                    <option value="weekly">每周</option>
                    <option value="monthly">
                      每月（跳过无对应日期的月份）
                    </option>
                  </select>
                </label>
                {repeat && (
                  <label>
                    生成独立日程的总次数（含首次）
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
              </>
            )}
            {times.map((k, i) => (
              <label key={k}>
                {k === "due_at"
                  ? "截止时间"
                  : k === "remind_at"
                    ? "提醒时间"
                    : k.includes("start")
                      ? "开始时间"
                      : "结束时间"}
                <input
                  name={k}
                  type="datetime-local"
                  required={!task}
                  defaultValue={
                    r
                      ? local(r[k], tz)
                      : task && i
                        ? ""
                        : date + "T" + (task ? "18:00" : i ? "10:00" : "09:00")
                  }
                />
              </label>
            ))}
            {(task || event) && (
              <label>
                提前提醒（按开始时间，未排程时按截止时间）
                <select
                  name="lead_minutes"
                  defaultValue={r?.lead_minutes || ""}
                >
                  <option value="">不提醒</option>
                  <option value="10">提前 10 分钟</option>
                  <option value="15">提前 15 分钟</option>
                  <option value="30">提前 30 分钟</option>
                  <option value="1440">提前 1 天</option>
                </select>
              </label>
            )}
            {kind === "reminders" && (
              <label>
                重要程度
                <select name="severity" defaultValue={r?.severity}>
                  <option value="normal">普通</option>
                  <option value="urgent">紧急</option>
                </select>
              </label>
            )}
            <label>
              分类
              <select
                name="category_id"
                defaultValue={r?.category_id || category || ""}
              >
                <option value="">未分类</option>
                {d.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex gap-2 flex-wrap">
              {d.tags.map((t) => (
                <label className="chip" key={t.id}>
                  <input
                    type="checkbox"
                    name="tags"
                    value={t.id}
                    defaultChecked={r ? r.tags.includes(t.id) : tag === t.id}
                  />
                  {t.name}
                </label>
              ))}
            </div>
            <label>
              内容
              <textarea
                rows={kind === "notes" ? 8 : 2}
                name="description"
                defaultValue={r?.description}
              />
            </label>
            {task && r && <References row={r} />}
            {kind === "notes" && r && <Files path={path} />}
            {task && (
              <>
                {steps.map((s, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      aria-label="完成子任务"
                      type="checkbox"
                      checked={s.done}
                      onChange={() =>
                        setSteps(
                          steps.map((x) =>
                            x === s ? { ...x, done: !x.done } : x,
                          ),
                        )
                      }
                    />
                    <input
                      aria-label="子任务"
                      value={s.title}
                      onChange={(e) =>
                        setSteps(
                          steps.map((x) =>
                            x === s ? { ...x, title: e.target.value } : x,
                          ),
                        )
                      }
                    />
                    <button
                      type="button"
                      aria-label="移除子任务"
                      onClick={() => setSteps(steps.filter((x) => x !== s))}
                    >
                      <X />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setSteps([...steps, { title: "", done: false }])
                  }
                >
                  <Plus />
                  子任务
                </button>
              </>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="bar">
          {r ? (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (await confirmAction("确认删除？")) save();
              }}
            >
              <Trash2 />
              删除
            </button>
          ) : (
            <span />
          )}
          <button className="primary" disabled={busy}>
            保存
          </button>
        </div>
      </form>
    </Dialog>
  );
}
