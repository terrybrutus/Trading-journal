import type { Row, Snapshot } from "./journalCloud";
export type Feed = {
  account: string;
  fills: {
    id: string;
    order: string;
    at: string;
    date: string;
    symbol: string;
    side: string;
    qty: number;
    price: number;
    commission?: number;
  }[];
  cash: {
    id: string;
    date: string;
    kind: string;
    delta: number;
    amount: number;
  }[];
};
function check(x: unknown, why: string): asserts x {
  if (!x) throw Error(why);
}
const et = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/New_York",
  dateStyle: "short",
  timeStyle: "medium",
  hourCycle: "h23",
});
export function session(at: string) {
  const t = et.format(new Date(at));
  const d = new Date(`${t.slice(0, 10)}T12:00Z`);
  if (Number(t.slice(11, 13)) >= 18) d.setUTCDate(d.getUTCDate() + 1);
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
function table(text: string) {
  const rows = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const values: string[] = [];
      let field = "";
      let quote = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') {
          if (quote && line[i + 1] === '"') {
            field += c;
            i++;
          } else quote = !quote;
        } else if (c === "," && !quote) {
          values.push(field.trim());
          field = "";
        } else field += c;
      }
      check(!quote, "Malformed report");
      return [...values, field.trim()];
    });
  const header = rows.shift()!;
  check(
    rows.length && new Set(header).size === header.length,
    "Empty or malformed report",
  );
  return rows.map((values) => {
    check(header.length === values.length, "Incomplete CSV row");
    return Object.fromEntries(header.map((h, i) => [h, values[i]]));
  });
}
export function reports(account: string, fills: string, cash: string): Feed {
  const trades = table(fills);
  const ledger = table(cash);
  check(
    [...trades, ...ledger].every((x) => x.Account === account),
    "Use only the selected challenge account.",
  );
  const number = (v: string) =>
    v?.trim() ? Number(v.replaceAll(",", "")) : Number.NaN;
  return {
    account,
    fills: trades.map((x) => {
      check(
        x._active === "true",
        "Inactive or unsupported fill. Review the report.",
      );
      return {
        id: x._id,
        order: x._orderId,
        at: x._timestamp.replace(" ", "T"),
        date: x._tradeDate,
        symbol: x.Contract,
        side: x["B/S"],
        qty: number(x._qty),
        price: number(x._price),
        commission: number(x.commission),
      };
    }),
    cash: ledger.map((x) => {
      check(x.Currency === "USD", "USD cash history required.");
      return {
        id: x["Transaction ID"],
        date: x.Date,
        kind: x["Cash Change Type"].replaceAll(" ", ""),
        delta: number(x.Delta),
        amount: number(x.Amount),
      };
    }),
  };
}
const points: Record<string, number> = {
  MNQ: 2,
  MES: 5,
  MGC: 10,
  MYM: 0.5,
  M2K: 5,
  NQ: 20,
  ES: 50,
};
function cents(n: number) {
  check(
    Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) < 0.00001,
    "Invalid cash amount",
  );
  return Math.round(n * 100);
}
export function reconcile(
  feed: Feed,
  account: string,
  date: string,
  previous: Row[],
) {
  check(
    /^LTE\d{6,}$/.test(account) &&
      account === feed.account &&
      /^\d{4}-\d\d-\d\d$/.test(date),
    "Challenge or date mismatch",
  );
  const cash = feed.cash.filter(
    (x) => x.date === date && x.kind !== "FundTransaction",
  );
  const fills = feed.fills.filter((x) => x.date === date);
  check(
    fills.length && cash.length,
    "Missing session data. Include the prior evening and the entire session.",
  );
  const ids = new Set<string>();
  const positions = new Map<string, number>();
  const orders = new Map<string, Row>();
  let gross = 0;
  let commission = 0;
  let feeRows = 0;
  let paired = 0;
  let fees = 0;
  let closed = 0;
  let ending: number | undefined;
  function unique(id: string) {
    check(/^\d+$/.test(id) && !ids.has(id), "Invalid or repeated transaction");
    ids.add(id);
  }
  for (const x of cash.sort((a, b) => Number(a.id) - Number(b.id))) {
    unique(x.id);
    const delta = cents(x.delta);
    if (x.kind === "Commission") {
      commission -= delta;
      feeRows++;
    }
    check(
      ending === undefined || ending + delta === cents(x.amount),
      "Cash history has a gap.",
    );
    ending = cents(x.amount);
    if (x.kind === "TradePaired") paired += delta;
    else if (
      [
        "Commission",
        "BrokerageFee",
        "ClearingFee",
        "ExchangeFee",
        "NFAFee",
      ].includes(x.kind) &&
      delta <= 0
    )
      fees -= delta;
    else throw Error("Cash adjustment needs manual review.");
  }
  let last = "";
  for (const f of fills.sort(
    (a, b) =>
      Date.parse(a.at) - Date.parse(b.at) || Number(a.id) - Number(b.id),
  )) {
    unique(f.id);
    const root = f.symbol?.match(/^([A-Z0-9]+)[FGHJKMNQUVXZ]\d{1,4}$/)?.[1];
    check(
      root &&
        points[root] &&
        /^\d+$/.test(f.order) &&
        ["Buy", "Sell"].includes(f.side) &&
        Number.isSafeInteger(f.qty) &&
        f.qty > 0 &&
        Number.isFinite(f.price) &&
        f.price > 0 &&
        /Z$/.test(f.at) &&
        session(f.at) === date,
      "Invalid fill, symbol or trade date.",
    );
    const change = f.qty * (f.side === "Buy" ? 1 : -1);
    const pos = positions.get(f.symbol) || 0;
    if (pos && Math.sign(pos) !== Math.sign(pos + change)) closed++;
    positions.set(f.symbol, pos + change);
    gross -= change * f.price * points[root];
    const key = JSON.stringify(["order", f.order]);
    const old = orders.get(key);
    check(
      !old || (last === key && old.side === f.side && old.symbol === f.symbol),
      "Interleaved or conflicting fills need review.",
    );
    const qty = (old?.qty ?? 0) + f.qty;
    orders.set(key, {
      key,
      kind: "order",
      symbol: f.symbol,
      side: f.side,
      qty,
      price: ((old?.price ?? 0) * (old?.qty ?? 0) + f.price * f.qty) / qty,
      time: old?.time ?? f.at,
      timeSource: "Challenge fills",
      executionIds: [...(old?.executionIds ?? []), f.id],
    });
    last = key;
  }
  check(
    ![...positions.values()].some(Boolean) && closed > 0,
    "Position open or incomplete fills. Waiting for flat.",
  );
  check(
    cents(gross) === paired && fees > 0,
    "Cash and fills do not reconcile. Check fees and session coverage.",
  );
  for (const old of previous.filter((x) => x.kind === "order")) {
    const row = orders.get(old.key ?? "");
    check(
      row &&
        row.side === old.side &&
        row.qty === old.qty &&
        row.symbol === old.symbol &&
        Math.abs((row.price ?? 0) - (old.price ?? 0)) < 0.011 &&
        (!old.executionIds?.length ||
          old.executionIds.every((id) => row.executionIds?.includes(id))),
      "Missing or conflicting saved orders. Refresh the full reports.",
    );
  }
  if (fills.some((f) => f.commission !== undefined)) {
    check(
      fills.reduce((s, f) => s + cents(f.commission ?? Number.NaN), 0) ===
        commission,
      "Commission totals differ.",
    );
    for (const f of fills) {
      const order = orders.get(f.order);
      if (order)
        order.commission =
          (cents(order.commission ?? 0) + cents(f.commission ?? 0)) / 100;
    }
  } else
    check(
      feeRows === fills.length,
      "Waiting for commission records for every fill.",
    );
  const pnl = (paired - fees) / 100;
  const device = `challenge-${account.toLowerCase()}-${date}`;
  const time = Date.parse(fills[fills.length - 1].at);
  const snapshot: Snapshot = {
    fields: {
      [JSON.stringify([`py-challenge-cash/${account}`, date])]: {
        time,
        device,
        value: pnl,
      },
    },
    images: {},
    trades: [[`py-tradovate-records/${account}`, [...orders.values()]]],
  };
  return {
    device,
    snapshot,
    pnl,
    gross: paired / 100,
    fees: fees / 100,
    closed,
    count: fills.length,
  };
}
