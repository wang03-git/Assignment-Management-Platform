import { api, cloud, Data, Row } from "./api";
export const modules = [
  "projects",
  "learning",
  "health_logs",
  "life",
  "finance",
  "kb",
  "reviews",
];
export const collections = [
  "tasks",
  "events",
  "notes",
  "reminders",
  ...modules,
];
export type Entry = Omit<Row, "kind"> & {
  kind: string;
  entry_date: string;
  group_name: string;
  links: string[];
  end_date: string;
  milestones: Row["subtasks"];
  minutes: number;
  target: number;
  metric: number;
  duration_min?: number;
  quality?: number;
  calories?: number;
  unit: string;
  items: Row["subtasks"];
  mood: number;
  amount_cents: number;
  url: string;
  is_starred?: boolean;
  completed_at: string;
};
export async function all(name: string, query = "") {
  const rows: Entry[] = [];
  for (let page = 1; ; page++) {
    const batch = (await api(
      name + "?size=200&page=" + page + query,
    )) as Entry[];
    rows.push(...batch);
    if (batch.length < 200) return rows;
  }
}
export function download(filename: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" }),
  );
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export async function backup(d: Data, ext: string) {
  const data: Record<string, unknown> = {
    me: d.me,
    categories: d.categories,
    tags: d.tags,
  };
  for (const name of collections)
    data[name] = [...(await all(name)), ...(await all(name, "&trash=true"))];
  if (cloud) {
    const history: { id: number }[] = [];
    let more = true;
    while (more) {
      const page = (await api(
        "ai/export?from=" + (history.at(-1)?.id || 0),
      )) as { id: number }[];
      history.push(...page);
      more = page.length === 100;
    }
    data.ai_history = history;
    const files: {
      path: string;
      name: string;
      size: number;
      content?: string;
    }[] = [];
    let cursor = "";
    do {
      const page = (await api(
        "files/manifest?cursor=" + encodeURIComponent(cursor),
      )) as { cursor: string; files: typeof files };
      files.push(...page.files);
      cursor = page.cursor;
    } while (cursor);
    for (const file of files) {
      const blob = (await api("files/" + file.path)) as Blob;
      file.content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(Error("附件备份失败"));
        reader.readAsDataURL(blob);
      });
    }
    data.files = files;
  }
  const json = ext === "json" ? JSON.stringify(data, null, 2) : "";
  download(
    "workbench-" + d.today + "." + ext,
    ext === "json"
      ? json
      : Object.entries(data)
          .map(
            ([k, v]) =>
              "## " +
              k +
              "\n\n" +
              JSON.stringify(v, null, 2)
                .split("\n")
                .map((l) => "    " + l)
                .join("\n"),
          )
          .join("\n\n"),
  );
}
export function cents(value: string) {
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value)) throw Error("金额最多两位小数");
  const [whole, frac = ""] = value.split(".");
  const amount = Number(whole + frac.padEnd(2, "0"));
  if (!amount) throw Error("金额必须大于零");
  return amount;
}
export function periodBounds(date: string, kind: string) {
  const d = new Date(date + "T00:00:00Z");
  const iso = () => d.toISOString().slice(0, 10);
  if (kind === "月复盘") d.setUTCDate(1);
  if (kind === "周复盘")
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const start = iso();
  if (kind === "月复盘") d.setUTCMonth(d.getUTCMonth() + 1);
  else d.setUTCDate(d.getUTCDate() + (kind === "周复盘" ? 7 : 1));
  const end = iso();
  return { start, end };
}
export function period(date: string, kind: string) {
  const { start, end } = periodBounds(date, kind);
  return (day: string) => day >= start && day < end;
}
