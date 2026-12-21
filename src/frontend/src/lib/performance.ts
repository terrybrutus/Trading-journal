import type { Session } from "./sessions";
type Trade = {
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
};
const points: Record<string, number> = {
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
  const sorted = days
    .filter((d) => d.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  const trades: Trade[] = [];
  const positions = new Map<
    string,
    { qty: number; volume: number; cash: number; start: number; side: string }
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
    for (const { row: r, stamp } of d.rows) {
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
          r.side === 1 ? "Long" : r.side === -1 ? "Short" : "Matched";
        const delta = (level?: number) =>
          Number.isFinite(level) && Number.isFinite(r.entry)
            ? Math.abs(level! - r.entry!)
            : undefined;
        trades.push({
          symbol,
          date: d.date,
          side,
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
          /^(MNQ|NQ|MES|ES|MYM|YM|M2K|RTY)(?:[FGHJKMNQUVXZ]\d{1,4}|1!)?$/,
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
        if (pos.qty * part > 0) pos.volume += Math.abs(part);
        pos.qty += part;
        pos.cash -= part * r.price!;
        q -= part;
        if (!pos.qty) {
          trades.push({
            symbol,
            date: d.date,
            side: pos.side,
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
          cash: -q * r.price!,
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
