import { api, Data, Row } from "./api";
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
  unit: string;
  items: Row["subtasks"];
  mood: number;
  amount_cents: number;
  url: string;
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
  const json = JSON.stringify(data, null, 2);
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
export function period(date: string, kind: string) {
  const d = new Date(date + "T00:00:00Z");
  const iso = () => d.toISOString().slice(0, 10);
  if (kind === "月复盘") d.setUTCDate(1);
  if (kind === "周复盘")
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const start = iso();
  if (kind === "月复盘") d.setUTCMonth(d.getUTCMonth() + 1);
  else d.setUTCDate(d.getUTCDate() + (kind === "周复盘" ? 7 : 1));
  const end = iso();
  return (day: string) => day >= start && day < end;
}
