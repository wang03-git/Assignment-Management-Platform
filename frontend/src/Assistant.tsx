import { confirmAction } from "./components/ConfirmDialog";
import { useState, useEffect } from "react";
import { confirmSlot, api, Data, instant, local } from "./api";
import { all, cents, download, periodBounds } from "./records";
type Action = {
  kind: string;
  fields: Record<string, unknown>;
  summary: string;
};
export function proposal(answer: string, d: Data): Action {
  const raw = answer.match(/\{(?:[^{}"\\]|"(?:\\.|[^"\\])*")*\}/u)?.[0] ?? "";
  const obj = JSON.parse(raw.replace(/,\s*}$/, "}"));
  const {
    type,
    title,
    date = d.today,
    time,
    minutes = 60,
    lead,
    group,
    amount,
  } = obj;
  if (
    !["任务", "日程", "收入", "支出"].includes(type) ||
    typeof title !== "string" ||
    !title.trim() ||
    !/^\d{4}-\d\d-\d\d$/.test(date)
  )
    throw Error("信息不完整，请补充标题、日期、金额或时间");
  if (type === "收入" || type === "支出") {
    const value = cents(String(amount));
    return {
      kind: "finance",
      fields: {
        title,
        kind: type,
        entry_date: date,
        amount_cents: value,
        group_name: group || "其他",
      },
      summary: [
        type,
        title,
        date,
        group || "其他",
        (value / 100).toFixed(2) + " 元",
      ].join(" · "),
    };
  }
  const at = instant(date + "T" + (time || "18:00"), d.me.timezone)!;
  const reminder = lead ? { lead_minutes: Number(lead) } : {};
  const summary = [
    type,
    title,
    date,
    time || "18:00",
    lead ? "提前 " + lead + " 分钟提醒" : "不提醒",
  ].join(" · ");
  if (type === "任务")
    return {
      kind: "tasks",
      fields: { title, due_at: at, ...reminder },
      summary,
    };
  if (!time || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440)
    throw Error("请明确日程时间和时长");
  return {
    kind: "events",
    fields: {
      title,
      start_at: at,
      end_at: new Date(Date.parse(at) + minutes * 60000).toISOString(),
      ...reminder,
    },
    summary: summary + " · " + minutes + " 分钟",
  };
}
async function report(
  date: string,
  tz: string,
  sensitive: boolean,
  cycle: string,
) {
  const { start, end } = periodBounds(date, cycle);
  const query = "&start=" + start + "&end=" + end;
  const within = (day: string) => day >= start && day < end;
  const [tasks, projects, study, health, finance] = await Promise.all([
    all("tasks", query),
    all("projects", query),
    all("learning", query),
    all("health_logs", query),
    sensitive ? all("finance", query) : [],
  ]);
  const exercise = health.filter(
    (r) => within(r.entry_date) && r.kind === "运动",
  );
  return {
    date,
    cycle,
    完成任务: tasks
      .filter(
        (r) => r.completed_at && within(local(r.completed_at, tz).slice(0, 10)),
      )
      .map((r) => r.title),
    项目当前已完成里程碑: projects
      .filter((r) => r.kind !== "归档")
      .map((r) => [
        r.title,
        r.milestones.filter((m) => m.done).map((m) => m.title),
      ]),
    学习分钟: study
      .filter((r) => within(r.entry_date))
      .reduce((n, r) => n + r.minutes, 0),
    运动次数: exercise.length,
    ...(sensitive
      ? {
          健康: health
            .filter((r) => within(r.entry_date))
            .map((r) => [r.title, r.metric, r.unit]),
          财务: finance
            .filter((r) => within(r.entry_date))
            .map((r) => [r.title, r.kind, r.amount_cents / 100]),
        }
      : {}),
  };
}
type Turn = { question: string; answer: string };
export function Assistant({
  d,
  done,
  initial = "",
}: {
  d: Data;
  done: () => void;
  initial?: string;
}) {
  const [mode, select] = useState(initial ? "快速录入" : "问答"),
    [question, ask] = useState(initial),
    [answer, write] = useState(""),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [entryType, changeType] = useState("任务"),
    [action, offer] = useState<Action>(),
    [sources, cite] = useState<{ title: string; id: string }[]>([]),
    [history, list] = useState<Turn[]>([]),
    [sensitive, permit] = useState(false),
    [provider, choose] = useState("cloud"),
    [date, setDate] = useState(d.selected.date),
    [cycle, setCycle] = useState("周复盘"),
    [ready, setReady] = useState(false);
  const draft = mode === "工作周报" || mode === "复盘";
  useEffect(() => {
    if (initial) {
      void send();
      return;
    }
    api("ai/history")
      .then((r) => list(r as Turn[]))
      .catch((e) => warn(e.message));
  }, []);
  function clear() {
    offer(undefined);
    warn("");
    write("");
    cite([]);
    setReady(false);
  }
  async function send() {
    clear();
    wait(true);
    let context: Awaited<ReturnType<typeof report>> | undefined;
    try {
      const q = question.trim() || (draft ? "生成" + mode : "");
      if (!q) throw Error("请输入问题或指令");
      context = draft
        ? await report(date, d.me.timezone, sensitive, cycle)
        : undefined;
      const stream = (await api("ai/chat", "POST", {
        question: q,
        mode,
        history: mode === "问答",
        context,
        provider,
      })) as ReadableStream<BufferSource>;
      const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "",
        text = "",
        finished = false;
      while (true) {
        const r = await reader.read();
        if (r.done) break;
        buffer += r.value;
        const frames = buffer.split("\n\n");
        buffer = frames.pop()!;
        for (const frame of frames) {
          const data = JSON.parse(frame.slice(6));
          if (data.error) throw Error(data.error);
          if (data.sources) cite(data.sources);
          if (data.delta) {
            text += data.delta;
            write(text);
          }
          if (data.done) finished = true;
        }
      }
      if (!finished) throw Error("连接中断，请重新生成");
      if (context) {
        const missing = context.完成任务.filter(
          (title) => !text.includes(title),
        );
        if (missing.length)
          write(
            text +
              "\n\n## 已完成任务补充\n" +
              missing.map((t) => "- " + t).join("\n"),
          );
      }
      if (mode === "快速录入") {
        try {
          offer(proposal(text, d));
        } catch {
          warn("未能解析，请修正草稿后预览。确认前不会写入。");
          changeType("任务");
          write(q);
          return;
        }
      }
      if (mode === "问答") {
        list([...history, { question: q, answer: text }]);
        write("");
      }
      setReady(true);
      ask("");
    } catch (e) {
      if (context) {
        write(
          [
            "# " + date + " · " + mode,
            "## 成果",
            ...context.完成任务.map((t) => "- " + t),
            "学习 " +
              context.学习分钟 +
              " 分钟，运动 " +
              context.运动次数 +
              " 次。",
            "## 关键问题",
            "",
            "## 下一步计划",
            "",
          ].join("\n"),
        );
        warn("模型未完成生成，已用真实记录填写模板，可编辑保存或重试。");
        setReady(true);
      } else warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function save(item: Action) {
    wait(true);
    try {
      if (item.kind === "events" && !(await confirmSlot(item.fields))) return;
      await api("ai/actions/confirm", "POST", {
        confirm: true,
        kind: item.kind,
        fields: item.fields,
      });
      clear();
      done();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="assistant">
      <div className="bar filters">
        <select
          aria-label="助手模式"
          value={mode}
          disabled={busy}
          onChange={(e) => {
            clear();
            select(e.target.value);
            setCycle("周复盘");
          }}
        >
          {["问答", "快速录入", "资料问答", "工作周报", "复盘"].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select
          aria-label="模型服务"
          value={provider}
          disabled={busy}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="cloud">Workers AI</option>
          <option value="auto">允许 Gemini 备用</option>
          <option value="custom">自配接口 / Ollama</option>
        </select>
      </div>
      {mode === "问答" && history.length > 0 && (
        <details open>
          <summary>最近对话</summary>
          <div className="chat">
            {history.map((r, i) => (
              <div key={i}>
                <b>{r.question}</b>
                <p>{r.answer}</p>
              </div>
            ))}
          </div>
          <button
            onClick={async () => {
              if (await confirmAction("删除全部对话历史？"))
                api("ai/history", "DELETE")
                  .then(() => list([]))
                  .catch((e) => warn(e.message));
            }}
          >
            清空对话
          </button>
        </details>
      )}
      {draft && (
        <>
          <label>
            周期内日期
            <input
              type="date"
              value={date}
              disabled={busy}
              onChange={(e) => {
                clear();
                setDate(e.target.value);
              }}
            />
          </label>
          {mode === "复盘" && (
            <select
              aria-label="复盘周期"
              disabled={busy}
              value={cycle}
              onChange={(e) => {
                clear();
                setCycle(e.target.value);
              }}
            >
              {["日复盘", "周复盘", "月复盘"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          )}
          <label className="chip">
            <input
              type="checkbox"
              checked={sensitive}
              onChange={(e) => permit(e.target.checked)}
            />
            允许发送该周期健康及财务明细
          </label>
        </>
      )}
      <small>
        {mode === "资料问答"
          ? "检索本账号未删除资料的标题和正文，最多发送 3 个相关片段，不含附件。仅用一两个字检索时限最近索引的 64 段。"
          : draft
            ? "发送完成任务、里程碑、学习时长与运动次数。"
            : mode === "问答"
              ? "问答会保存历史并附带最近四轮对话。"
              : "例如，明天下午三点开会一小时，提前 15 分钟提醒。"}
        输入的内容将发送给所选模型。
      </small>
      <textarea
        aria-label="指令"
        value={question}
        disabled={busy}
        rows={3}
        maxLength={3000}
        onChange={(e) => {
          ask(e.target.value);
          clear();
        }}
      />
      <button className="primary" disabled={busy || !date} onClick={send}>
        {busy ? "处理中…" : draft ? "生成草稿" : "发送"}
      </button>
      {error && <p role="alert">{error}</p>}
      {answer &&
        !action &&
        (mode === "快速录入" && !busy ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fields = Object.fromEntries(new FormData(e.currentTarget));
              try {
                offer(
                  proposal(
                    JSON.stringify({
                      ...fields,
                      minutes: Number(fields.minutes || 60),
                    }),
                    d,
                  ),
                );
                warn("");
              } catch (error) {
                warn((error as Error).message);
              }
            }}
          >
            <label>
              录入类型
              <select
                name="type"
                value={entryType}
                onChange={(e) => changeType(e.target.value)}
              >
                {["任务", "日程", "收入", "支出"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              草稿标题
              <input name="title" required defaultValue={answer} />
            </label>
            <label>
              日期
              <input type="date" name="date" required defaultValue={d.today} />
            </label>
            {entryType === "收入" || entryType === "支出" ? (
              <>
                <label>
                  金额（元）
                  <input name="amount" inputMode="decimal" required />
                </label>
                <label>
                  账目分类
                  <input name="group" defaultValue="其他" />
                </label>
              </>
            ) : (
              <>
                <label>
                  时间
                  <input
                    type="time"
                    name="time"
                    required
                    defaultValue="18:00"
                  />
                </label>
                {entryType === "日程" && (
                  <label>
                    时长（分钟）
                    <input
                      name="minutes"
                      type="number"
                      min="1"
                      max="1440"
                      defaultValue="60"
                      required
                    />
                  </label>
                )}
              </>
            )}
            <button>预览草稿</button>
          </form>
        ) : draft ? (
          <textarea
            aria-label="报告草稿"
            rows={9}
            value={answer}
            disabled={busy}
            onChange={(e) => write(e.target.value)}
          />
        ) : (
          <p className="whitespace-pre-wrap">{answer}</p>
        ))}
      {sources.map((s, i) => (
        <details key={i}>
          <summary>
            [{i + 1}] {s.title}
          </summary>
          <Source id={s.id} />
        </details>
      ))}
      {action && (
        <article>
          <h3>确认写入</h3>
          <p>{action.summary}</p>
          <div className="bar">
            <button onClick={clear}>取消</button>
            <button
              className="primary"
              disabled={busy}
              onClick={() => save(action)}
            >
              确认创建
            </button>
          </div>
        </article>
      )}
      {draft && ready && answer && (
        <div className="bar">
          <button onClick={() => download(date + ".md", answer)}>
            导出 Markdown
          </button>
          <button
            disabled={busy}
            onClick={() =>
              save({
                kind: "reviews",
                summary: "",
                fields: {
                  title: date + " " + mode,
                  entry_date: date,
                  kind: cycle,
                  description: answer,
                },
              })
            }
          >
            确认保存到复盘
          </button>
        </div>
      )}
    </div>
  );
}
function Source({ id }: { id: string }) {
  const [body, set] = useState("");
  useEffect(() => {
    api("kb/" + id)
      .then((r) => set((r as { description: string }).description))
      .catch((e) => set(e.message));
  }, [id]);
  return <p>{body}</p>;
}
