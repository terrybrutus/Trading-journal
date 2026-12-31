import { type Snapshot, renderEntries } from "./journalCloud";
import type { Row } from "./journalCloud";
import { chartHistory } from "./noteCharts";
import { performanceFor } from "./performance";
export type Item = { id: string; row: Row; stamp: string };
export type Session = {
  parts?: { name: string; session: Session }[];
  pairs?: import("./performance").Trade[];
  date: string;
  rows: Item[];
  closed?: number;
  openedTrades?: number;
  sessionFlat?: boolean;
  verifiedCash?: { pnl: number; orders: Row[] };
  reported?: number;
  reportedTime?: number;
  brokerTime?: number;
  broker?: number;
  pnl?: number;
  source?: string;
  note: string;
  chartGroups?: Map<string, string[]>;
  tags: string[];
  images: string[];
};
const iso = /^\d{4}-\d\d-\d\d/;
function stamp(value = "") {
  if (/(?:Z|[+-]\d\d:\d\d)$/i.test(value) && Number.isFinite(Date.parse(value)))
    return new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/New_York",
      dateStyle: "short",
      timeStyle: "medium",
      hourCycle: "h23",
    }).format(new Date(value));
  return value
    .replace(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/, (_, m, d, y) =>
      [y, m.padStart(2, "0"), d.padStart(2, "0")].join("-"),
    )
    .replace(", ", " ")
    .replace("T", " ");
}
function day(time: string, futures: boolean) {
  if (!iso.test(time)) return "";
  const d = new Date(`${time.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(+d)) return "";
  if (futures) {
    const hour = Number(time.match(/ (\d{1,2}):/)?.[1] ?? 0);
    if ((/PM/i.test(time) ? (hour % 12) + 12 : hour) >= 18)
      d.setUTCDate(d.getUTCDate() + 1);
    while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}
function split(s: string) {
  try {
    const v = JSON.parse(s);
    if (Array.isArray(v)) return v.map(String);
  } catch {}
  return [s];
}
export function sessions(snapshots: Snapshot[]) {
  const { records, fields, images } = renderEntries(snapshots);
  const recent = new Map<string, number>();
  const accounts = new Map<string, Map<string, Session>>();
  const links = new Map<string, Set<string>>();
  for (const s of snapshots)
    for (const [key, data] of s.trades) {
      const name = key.slice(key.indexOf("/") + 1);
      const ps = links.get(name) ?? new Set<string>();
      if (key.startsWith("py-tradovate-records/")) ps.add("Tradovate");
      if (key.startsWith("py-connections/"))
        for (const p of Object.values(data))
          if (typeof p === "string") ps.add(p);
      links.set(name, ps);
    }
  function lucid(name: string) {
    const set = links.get(name);
    return `${set?.size === 1 ? [...set][0] : "Lucid"}/${name}`;
  }
  function get(account: string, date: string) {
    const key = account.startsWith("Lucid/")
      ? lucid(account.slice(6))
      : account;
    const days = accounts.get(key) ?? new Map<string, Session>();
    accounts.set(key, days);
    const d: Session = days.get(date) ?? {
      date,
      rows: [],
      note: "",
      tags: [],
      images: [],
    };
    days.set(date, d);
    return d;
  }
  function note(path: string) {
    const [a, date] = split(
      path.slice("py-day-note/".length).replace(/\/tags$/, ""),
    );
    return get(a.includes("/") ? a : `Paper Trading/${a}`, date || "");
  }
  for (const [key, r] of fields) {
    const [path, date] = JSON.parse(key);
    if (path.startsWith("py-day-note/")) {
      const d = note(path);
      if (path.endsWith("/tags"))
        d.tags = String(r.value)
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
      else {
        d.note = String(r.value);
        d.chartGroups = chartHistory(
          snapshots.flatMap((s) => {
            const field = s.fields[key];
            if (!field || typeof field.value !== "string") return [];
            return [
              {
                time: field.time,
                value: field.value,
                ids: Object.keys(s.images).filter(
                  (id) => s.images[id].entry === path && !s.images[id].deleted,
                ),
              },
            ];
          }),
          d.note,
        );
      }
    } else if (typeof r.value === "number") {
      const name = path.slice(path.indexOf("/") + 1);
      if (path.startsWith("py-lucid-daily/")) {
        const d = get(lucid(name), date);
        d.reported = r.value;
        d.reportedTime = r.time;
      } else if (path.startsWith("py-journal-closed/")) {
        const d = get(split(name).join("/"), date);
        d.broker = r.value;
        d.brokerTime = r.time;
      }
    }
  }
  for (const s of snapshots) {
    for (const [key, f] of Object.entries(s.fields)) {
      const [path, date] = JSON.parse(key);
      if (
        typeof path !== "string" ||
        !/^py-challenge-cash\/LTE\d+$/.test(path) ||
        typeof f.value !== "number"
      )
        continue;
      const account = path.split("/")[1];
      const rows = s.trades.find(
        ([p]) => p === `py-tradovate-records/${account}`,
      )?.[1];
      if (Array.isArray(rows) && rows.length)
        get(`Tradovate/${account}`, date).verifiedCash = {
          pnl: f.value,
          orders: rows,
        };
    }
  }
  for (const [uid, r] of images) if (!r.deleted) note(r.entry).images.push(uid);
  for (const [id, { account, row }] of records) {
    const path = JSON.parse(id)[0];
    const paper = path.startsWith("profit-yellow-broker-v1/");
    const name = paper
      ? `Paper Trading/${account}`
      : path.startsWith("py-tradovate-records/")
        ? `Tradovate/${account}`
        : split(account).join("/");
    const time =
      paper && row.closed
        ? new Date(row.closed).toISOString().replace("T", " ").slice(0, 19)
        : [stamp(row.time), stamp(row.bought), stamp(row.sold)].sort().at(-1) ||
          "";
    const ms =
      paper && row.closed
        ? Date.parse(`${stamp(new Date(row.closed).toISOString())} GMT`)
        : iso.test(time) && time.includes(":")
          ? Date.parse(`${time.replace("T", " ")} GMT`)
          : undefined;
    if (ms && Number.isFinite(ms))
      recent.set(name, Math.max(recent.get(name) ?? 0, ms));
    get(name, day(time, name.startsWith("Tradovate/"))).rows.push({
      id,
      row,
      stamp: time,
    });
  }
  for (const [account, days] of accounts) {
    const pos = new Map<string, number>();
    for (const d of [...days.values()].sort((a, b) =>
      a.date.localeCompare(b.date),
    )) {
      // Lucid evaluation positions cannot carry into the next session.
      if (/^Tradovate\/LTE\d{6,}$/i.test(account)) {
        pos.clear();
        d.sessionFlat = true;
      }
      d.rows.sort(
        (a, b) =>
          a.stamp.localeCompare(b.stamp) ||
          a.id.localeCompare(b.id, "en", { numeric: true }),
      );
      const outcomes = d.rows.filter(
        ({ row: r }) => r.kind !== "order" && Number.isFinite(r.pnl),
      );
      if (d.reported != null) {
        d.pnl = d.reported;
        d.source = "Lucid";
      } else if (d.broker != null) {
        d.pnl = d.broker;
        d.source = "Broker";
      } else if (outcomes.length) {
        d.pnl = outcomes.reduce((s, x) => s + Number(x.row.pnl), 0);
        d.source = "Saved trades";
      }
      if (!d.date) continue;
      const orders = d.rows.filter((x) => x.row.kind === "order");
      if (!orders.length) {
        if (outcomes.length) d.closed = outcomes.length;
        continue;
      }
      let opened = 0;
      let closed = 0;
      for (const { row: r } of orders) {
        if (!r.symbol || !r.qty || !["Buy", "Sell"].includes(String(r.side)))
          continue;
        const before = pos.get(r.symbol) ?? 0;
        const after = before + (r.side === "Buy" ? r.qty : -r.qty);
        if (after && Math.sign(before) !== Math.sign(after)) opened++;
        pos.set(r.symbol, after);
        if (before && Math.sign(before) !== Math.sign(after)) closed++;
      }
      d.closed = closed;
      d.openedTrades = opened;
      // An older evaluation snapshot can predate intraday fills. Retain both reports.
      if (
        d.sessionFlat &&
        closed &&
        closed === opened &&
        d.broker != null &&
        d.reported != null &&
        d.brokerTime &&
        d.reportedTime &&
        d.brokerTime > d.reportedTime
      ) {
        const last = orders.at(-1)?.stamp;
        const result = performanceFor([d]);
        if (
          last &&
          stamp(new Date(d.brokerTime).toISOString()) >= last &&
          !result.open &&
          !result.skipped &&
          result.trades.length === closed
        ) {
          d.pnl = d.broker;
          d.source = "Broker";
        }
      }
      const cash = d.verifiedCash;
      if (
        cash &&
        orders.length === cash.orders.length &&
        cash.orders.every((r) =>
          orders.some(
            ({ row }) =>
              row.key === r.key &&
              row.qty === r.qty &&
              row.symbol === r.symbol &&
              row.side === r.side &&
              Math.abs((row.price ?? 0) - (r.price ?? 0)) < 0.000001,
          ),
        )
      ) {
        d.pnl = cash.pnl;
        d.source = "Challenge cash history";
      }
    }
  }
  return [...accounts]
    .map(([name, map]) => ({
      last: recent.get(name) ?? 0,
      name,
      days: [...map.values()].sort((a, b) => b.date.localeCompare(a.date)),
    }))
    .sort(
      (a, b) =>
        b.last - a.last ||
        b.days[0].date.localeCompare(a.days[0].date) ||
        a.name.localeCompare(b.name),
    );
}

export function combined(groups: ReturnType<typeof sessions>) {
  const dates = new Map<string, Session>();
  for (const g of groups)
    for (const d of g.days) {
      const day: Session = dates.get(d.date) ?? {
        date: d.date,
        rows: [],
        note: "",
        tags: [],
        images: [],
        parts: [],
      };
      day.parts?.push({ name: g.name, session: d });
      day.rows.push(...d.rows);
      if (d.pnl != null) day.pnl = (day.pnl ?? 0) + d.pnl;
      if (d.closed != null) day.closed = (day.closed ?? 0) + d.closed;
      if (d.openedTrades != null || d.closed != null)
        day.openedTrades =
          (day.openedTrades ?? 0) + (d.openedTrades ?? d.closed ?? 0);
      if (d.note)
        day.note += [day.note ? "\n" : "", g.name, " · ", d.note].join("");
      day.tags.push(...d.tags);
      day.images.push(...d.images);
      day.source = day.parts?.some(
        (x) => x.session.pnl == null && x.session.rows.length,
      )
        ? "Partial · reported accounts only"
        : "Reported accounts";
      dates.set(d.date, day);
    }
  return {
    name: "All accounts",
    days: [...dates.values()].sort((a, b) => b.date.localeCompare(a.date)),
  };
}
