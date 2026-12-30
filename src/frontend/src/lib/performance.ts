import type { Session } from "./sessions";
export type Trade = {
  key?: string;
  qty?: number;
  entry?: number;
  exit?: number;
  begin?: string;
  end?: string;
  account?: string;
  estimated?: boolean;
  orderType?: string;
  sl?: number;
  tp?: number;
  date: string;
  symbol: string;
  side: string;
  pnl: number;
  move?: number;
  minutes?: number;
  stop?: number;
  target?: number;
  mae?: number;
  mfe?: number;
  sampled?: boolean;
};
const points: Record<string, number> = {
  MGC: 10,
  MNQ: 2,
  NQ: 20,
  MES: 5,
  ES: 50,
  MYM: 0.5,
  YM: 5,
  M2K: 5,
  RTY: 50,
};
export function average(v: number[]) {
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
}
export function stats(v: number[]) {
  const w = v.filter((x) => x > 0);
  const l = v.filter((x) => x < 0);
  const sum = (x: number[]) => x.reduce((a, b) => a + b, 0);
  let equity = 0;
  let peak = 0;
  let dd = 0;
  let streak = 0;
  let maxLosses = 0;
  for (const n of v) {
    equity += n;
    peak = Math.max(peak, equity);
    dd = Math.max(dd, peak - equity);
    streak = n < 0 ? streak + 1 : 0;
    maxLosses = Math.max(streak, maxLosses);
  }
  return {
    n: v.length,
    net: equity,
    giveback: peak > 0 ? peak - equity : undefined,
    dd,
    maxLosses,
    w: w.length,
    l: l.length,
    win: average(w),
    loss: average(l),
    expectancy: average(v),
    pf: l.length
      ? sum(w) / -sum(l)
      : w.length
        ? Number.POSITIVE_INFINITY
        : undefined,
  };
}
export function performanceFor(days: Session[]) {
  if (!days.some((d) => d.parts)) return matchTrades(days);
  const groups = new Map<string, Session[]>();
  for (const day of days)
    for (const { name, session } of day.parts ?? []) {
      const list = groups.get(name) ?? [];
      list.push(session);
      groups.set(name, list);
    }
  const results = Array.from(groups, ([account, list]) => ({
    account,
    ...matchTrades(list),
  }));
  return {
    trades: results
      .flatMap((g) => g.trades.map((t) => ({ ...t, account: g.account })))
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          (a.end ?? "").localeCompare(b.end ?? ""),
      ),
    skipped: results.reduce((s, g) => s + g.skipped, 0),
    open: results.reduce((s, g) => s + g.open, 0),
    undated: results.reduce((s, g) => s + g.undated, 0),
    estimated: results.some((g) => g.estimated),
    dated: days
      .filter((d) => d.date && Number.isFinite(d.pnl))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}
function matchTrades(days: Session[]) {
  const sorted = days
    .filter((d) => d.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  const trades: Trade[] = [];
  const positions = new Map<
    string,
    {
      qty: number;
      volume: number;
      cash: number;
      entryCash: number;
      first: Partial<Trade>;
      samples?: import("./journalCloud").Sample[];
      scaled?: boolean;
      start: number;
      side: string;
    }
  >();
  const orders = new Set(
    sorted.flatMap((d) =>
      d.rows.filter((x) => x.row.kind === "order").map((x) => x.row.symbol),
    ),
  );
  let skipped = 0;
  for (const d of sorted) {
    if (d.sessionFlat) {
      skipped += positions.size;
      positions.clear();
    }
    for (const { id, row: r, stamp } of d.rows) {
      const symbol = r.symbol || r.chart || "Unknown";
      if (r.kind !== "order") {
        if (
          (r.kind === "pair" && orders.has(symbol)) ||
          !Number.isFinite(r.pnl)
        ) {
          skipped++;
          continue;
        }
        const side =
          r.kind === "pair" && r.bought && r.sold && r.bought !== r.sold
            ? Date.parse(r.bought) < Date.parse(r.sold)
              ? "Long"
              : "Short"
            : r.side === 1
              ? "Long"
              : r.side === -1
                ? "Short"
                : "Matched";
        const delta = (level?: number) =>
          Number.isFinite(level) && Number.isFinite(r.entry)
            ? Math.abs(level! - r.entry!)
            : undefined;
        trades.push({
          symbol,
          date: d.date,
          side,
          key: id,
          qty: r.qty,
          entry: r.entry ?? (side === "Long" ? r.buyPrice : r.sellPrice),
          exit: r.exit ?? (side === "Long" ? r.sellPrice : r.buyPrice),
          begin: r.opened
            ? new Date(r.opened).toISOString()
            : side === "Long"
              ? r.bought
              : r.sold,
          end: stamp,
          sl: r.initialStop,
          tp: r.initialTarget,
          orderType: r.orderType,
          pnl: r.pnl!,
          move: delta(r.exit),
          minutes:
            r.opened && r.closed && r.closed >= r.opened
              ? (r.closed - r.opened) / 60000
              : undefined,
          stop: delta(r.initialStop),
          target: delta(r.initialTarget),
          mae: r.maePoints,
          mfe: r.mfePoints,
        });
        continue;
      }
      const root = symbol
        .toUpperCase()
        .split(":")
        .pop()
        ?.match(
          /^(MGC|MNQ|NQ|MES|ES|MYM|YM|M2K|RTY)(?:[FGHJKMNQUVXZ]\d{1,4}|1!)?$/,
        )?.[1];
      const time = Date.parse(`${stamp.replace("T", " ")} GMT`);
      if (
        !root ||
        !Number.isFinite(time) ||
        !Number.isFinite(r.price) ||
        !Number.isSafeInteger(r.qty) ||
        !(r.qty! > 0) ||
        !["Buy", "Sell"].includes(String(r.side))
      ) {
        skipped++;
        continue;
      }
      let q = r.side === "Buy" ? r.qty! : -r.qty!;
      const pos = positions.get(symbol);
      if (pos) {
        const part =
          q * pos.qty < 0
            ? Math.sign(q) * Math.min(Math.abs(q), Math.abs(pos.qty))
            : q;
        if (pos.qty * part > 0) {
          pos.volume += Math.abs(part);
          pos.entryCash += Math.abs(part) * r.price!;
          pos.first = {
            ...pos.first,
            sl: undefined,
            tp: undefined,
            orderType: "Scaled",
          };
        }
        if (pos.qty + part) pos.scaled = true;
        pos.qty += part;
        pos.cash -= part * r.price!;
        q -= part;
        if (!pos.qty) {
          const obs = pos.scaled
            ? []
            : (pos.samples ?? []).filter(
                (o) =>
                  o &&
                  Number.isSafeInteger(o.count) &&
                  o.count > 0 &&
                  Number.isFinite(o.best) &&
                  o.best >= 0 &&
                  Number.isFinite(o.worst) &&
                  o.worst <= 0 &&
                  typeof o.first === "string" &&
                  typeof o.last === "string" &&
                  o.first > pos.first.begin! &&
                  o.first <= o.last &&
                  o.last < stamp,
              );
          const unit = points[root] * pos.volume;
          const sampled = obs.length
            ? {
                sampled: true,
                mfe:
                  Math.max(
                    0,
                    pos.cash * points[root],
                    ...obs.map((o) => o.best),
                  ) / unit,
                mae:
                  -Math.min(
                    0,
                    pos.cash * points[root],
                    ...obs.map((o) => o.worst),
                  ) / unit,
              }
            : {};
          trades.push({
            ...sampled,
            symbol,
            date: d.date,
            ...pos.first,
            side: pos.side,
            estimated: true,
            qty: pos.volume,
            entry: pos.entryCash / pos.volume,
            exit:
              (pos.entryCash + (pos.side === "Long" ? pos.cash : -pos.cash)) /
              pos.volume,
            end: stamp,
            stop: pos.first.sl
              ? Math.abs(pos.first.sl - pos.entryCash / pos.volume)
              : undefined,
            target: pos.first.tp
              ? Math.abs(pos.first.tp - pos.entryCash / pos.volume)
              : undefined,
            move: Math.abs(pos.cash) / pos.volume,
            pnl: Math.round(pos.cash * points[root] * 100) / 100,
            minutes: (time - pos.start) / 60000,
          });
          positions.delete(symbol);
        }
      }
      if (q)
        positions.set(symbol, {
          qty: q,
          volume: Math.abs(q),
          samples: r.samples,
          cash: -q * r.price!,
          entryCash: Math.abs(q) * r.price!,
          first: {
            begin: stamp,
            key: id,
            orderType: r.orderType,
            sl: r.initialStop,
            tp: r.initialTarget,
          },
          start: time,
          side: q > 0 ? "Long" : "Short",
        });
    }
  }
  return {
    trades,
    undated: days.reduce((n, d) => n + (d.date ? 0 : d.rows.length), 0),
    skipped,
    open: positions.size,
    estimated: orders.size > 0,
    dated: sorted.filter((d) => Number.isFinite(d.pnl)),
  };
}
