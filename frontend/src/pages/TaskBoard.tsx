import { useEffect, useState, type ReactNode } from "react";
import { readFresh, type Row } from "../api";
import { states } from "../Editor";

export type Total = { status: string; count: number; minutes: number };
export const lanes = ["todo", "in_progress", "done", "inbox", "cancelled"];

export function TaskBoard({
  query,
  totals,
  render,
  drop,
}: {
  query: string;
  totals: Total[];
  render: (rows: Row[]) => ReactNode;
  drop: (status: string) => void;
}) {
  const status = new URLSearchParams(query).get("status");
  return (
    <div className="board">
      {lanes
        .filter((k) =>
          status
            ? k === status
            : !["cancelled", "inbox"].includes(k) ||
              totals.some((t) => t.status === k),
        )
        .map((k) => (
          <Lane
            key={k}
            status={k}
            query={query}
            count={totals.find((t) => t.status === k)?.count || 0}
            render={render}
            drop={drop}
          />
        ))}
    </div>
  );
}
function Lane({
  status,
  query,
  count,
  render,
  drop,
}: {
  status: string;
  query: string;
  count: number;
  render: (rows: Row[]) => ReactNode;
  drop: (status: string) => void;
}) {
  const [page, jump] = useState(1),
    [items, fill] = useState<Row[]>([]),
    [error, warn] = useState("");
  const size = 12;
  useEffect(() => {
    if (!count) return;
    let current = true;
    const params = new URLSearchParams(query);
    params.set("status", status);
    params.set("page", String(page));
    params.set("size", String(size));
    const update = (rows: unknown) => {
      if (current) fill(rows as Row[]);
    };
    readFresh("tasks?" + params, update)
      .then(update)
      .catch((e) => {
        if (current) warn(e.message);
      });
    return () => {
      current = false;
    };
  }, [query, status, page, count]);
  return (
    <div
      data-lane={status}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        drop(status);
      }}
    >
      <b>
        {states[status]} · {count}
      </b>
      {error && <p role="alert">{error}</p>}
      {render(items)}
      {count > size && (
        <div className="bar">
          <button disabled={page === 1} onClick={() => jump(page - 1)}>
            上一页
          </button>
          {page}
          <button
            disabled={size * page >= count}
            onClick={() => jump(page + 1)}
          >
            下一页
          </button>
        </div>
      )}
    </div>
  );
}
