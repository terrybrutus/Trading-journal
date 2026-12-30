import { useMemo, useState } from "react";
import { average, performanceFor, stats } from "../lib/performance";
import type { Session } from "../lib/sessions";

const fmt = (v?: number) =>
  v == null
    ? "—"
    : v.toLocaleString("en-US", { style: "currency", currency: "USD" });
const color = (v?: number) => (v ? (v > 0 ? "gain" : "loss") : "");
const factor = (x?: number) =>
  x === Number.POSITIVE_INFINITY ? "No losses" : (x?.toFixed(2) ?? "—");
const pct = (w: number, n: number) =>
  n ? `${((100 * w) / n).toFixed(1)}%` : "—";
export function Performance({
  days,
  detail,
}: { days: Session[]; detail: boolean }) {
  const [range, setRange] = useState(0);
  const data = useMemo(() => performanceFor(days), [days]);
  const dates = Array.from(
    new Set([
      ...data.dated.map((d) => d.date),
      ...data.trades.map((t) => t.date),
    ]),
  )
    .sort()
    .slice(-range);
  const trades = data.trades.filter((t) => dates.includes(t.date));
  const reported = data.dated.filter((d) => dates.includes(d.date));
  const results = trades.map((t) => t.pnl);
  const s = stats(results);
  const daily = stats(reported.map((d) => d.pnl!));
  const fields = [
    ["stop", "Initial stop"],
    ["target", "Initial target"],
    ["mae", "MAE · adverse move"],
    ["mfe", "MFE · favorable move"],
  ] as const;
  const split = (by: "symbol" | "side" | "date") =>
    Array.from(new Set(trades.map((t) => t[by]))).map(
      (k) =>
        [
          k,
          stats(trades.filter((t) => t[by] === k).map((t) => t.pnl)),
        ] as const,
    );
  const minutes = trades.flatMap((t) => (t.minutes != null ? [t.minutes] : []));
  let cum = 0;
  const curve = [0];
  for (const d of reported) {
    cum += d.pnl!;
    curve.push(cum);
  }
  const hi = Math.max(...curve);
  const lo = Math.min(...curve);
  const y = (n: number) => 130 - (120 * (n - lo)) / (hi - lo || 1);
  return (
    <>
      <div className="py-tools">
        <h2>
          {detail ? "Trade performance" : "Trading edge"}{" "}
          <small>
            {s.n} closed ·{" "}
            {data.estimated ? "Estimated before fees" : "Saved results"}
          </small>
        </h2>
        {detail && (
          <select
            aria-label="Performance range"
            value={range}
            onChange={(e) => setRange(Number(e.target.value))}
          >
            <option value={0}>All sessions</option>
            <option value={5}>Last 5 sessions</option>
            <option value={20}>Last 20 sessions</option>
          </select>
        )}
      </div>
      <div className="py-metrics">
        <div>
          <span>Profit factor</span>
          <strong>{factor(s.pf)}</strong>
          <small>Gross wins ÷ gross losses</small>
        </div>
        <div>
          <span>Expectancy / trade</span>
          <strong className={color(s.expectancy)}>{fmt(s.expectancy)}</strong>
          <small>Average realized result</small>
        </div>
        <div>
          <span>Win rate</span>
          <strong>{pct(s.w, s.n)}</strong>
          <small>
            {s.w} wins · {s.l} losses · {s.n - s.w - s.l} flat
          </small>
        </div>
        <div>
          <span>Average win / loss</span>
          <strong style={{ fontSize: "1.2rem" }}>
            <b className="gain">{fmt(s.win)}</b> /{" "}
            <b className="loss">{fmt(s.loss)}</b>
          </strong>
          <small>
            {s.win && s.loss
              ? `${(s.win / -s.loss).toFixed(2)}× payoff`
              : "Payoff needs wins and losses"}
          </small>
        </div>
      </div>
      {(data.estimated ||
        data.skipped > 0 ||
        data.open > 0 ||
        data.undated > 0) && (
        <p>
          {data.estimated
            ? "Estimates assume a flat start and match saved fills to flat or reversal. Missing fills or order update times can skew results. Daily totals stay separate. "
            : ""}
          {data.open
            ? `Unmatched positions in saved history · ${data.open}. `
            : ""}
          {data.undated ? `Undated records excluded · ${data.undated}. ` : ""}
          {data.skipped
            ? `${data.skipped} unsupported or overlapping records excluded across history.`
            : ""}
        </p>
      )}
      {detail && (
        <>
          <div className="py-days">
            <h2>
              Running P&L{" "}
              <small>
                {reported.length} reported sessions · {dates[0]} –{" "}
                {dates.at(-1)}
              </small>
            </h2>
            {reported.length ? (
              <>
                <strong className={color(cum)}>{fmt(cum)}</strong>
                <svg
                  width="100%"
                  height="145"
                  viewBox="0 0 600 145"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label={`Cumulative session results ${curve.map(fmt).join(", ")}`}
                >
                  <title>Cumulative reported P&amp;L</title>
                  <path
                    d={`M0 ${y(0)} H600`}
                    stroke="#778090"
                    strokeDasharray="4 4"
                  />
                  <polyline
                    fill="none"
                    stroke="#ffd05a"
                    strokeWidth="3"
                    vectorEffect="non-scaling-stroke"
                    points={curve
                      .map((n, i) =>
                        [(i * 600) / (curve.length - 1), y(n)].join(","),
                      )
                      .join(" ")}
                  />
                </svg>
                <p>
                  Peak to close drawdown <b>{fmt(daily.dd)}</b> · Best day{" "}
                  {fmt(Math.max(...reported.map((d) => d.pnl!)))} · Worst day{" "}
                  {fmt(Math.min(...reported.map((d) => d.pnl!)))}
                </p>
              </>
            ) : (
              <p>No daily totals reported.</p>
            )}
          </div>
          <div className="py-days">
            <h2>
              Execution <small>Average distances in points</small>
            </h2>
            {trades.some((t) => t.sampled) && (
              <small>
                Includes sampled excursions. Prices between observations may be
                missed.
              </small>
            )}
            <div className="py-distance">
              {fields.map(([key, label]) => {
                const a = trades.flatMap((t) =>
                  Number.isFinite(t[key]) ? [Math.abs(t[key]!)] : [],
                );
                return (
                  <div key={key}>
                    <small>{label}</small>
                    <strong>{average(a)?.toFixed(2) ?? "—"}</strong>
                    <small>
                      {a.length} of {s.n} captured
                    </small>
                  </div>
                );
              })}
            </div>
            <details>
              <summary className="cursor-pointer text-primary">
                How these distances are measured
              </summary>
              <p>
                Stops and targets use the original bracket. For matched orders,
                observed excursions use saved open P&L samples and the exit,
                converted to points per contract. Moves between samples may be
                missed. A dash means no usable data.
              </p>
            </details>
            <p>
              Longest losing streak <b>{s.n ? s.maxLosses : "—"}</b> · Average
              hold{" "}
              <b>
                {minutes.length ? `${average(minutes)?.toFixed(1)} min` : "—"}
              </b>{" "}
              · Closed trade drawdown <b>{s.n ? fmt(s.dd) : "—"}</b>
            </p>
          </div>
          {(["side", "symbol", "date"] as const).map((by) => (
            <div className="py-days" key={by}>
              <h2>
                {
                  {
                    side: "By direction",
                    symbol: "By instrument",
                    date: "By trading day",
                  }[by]
                }
              </h2>
              {by === "date" && (
                <p>
                  Giveback measures the drop from a positive realized session
                  peak to the last close. Open P&amp;L is excluded.
                </p>
              )}
              {!s.n ? (
                <p>No completed trades in this range.</p>
              ) : (
                <div className="py-scroll">
                  <table>
                    <thead>
                      <tr>
                        {[
                          "Group",
                          "Closed",
                          "Win rate",
                          "Profit factor",
                          "Avg / trade",
                          "Trade P&L",
                          ...(by === "date"
                            ? ["Giveback"]
                            : by === "symbol"
                              ? ["Avg win pts", "Avg loss pts"]
                              : []),
                        ].map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {split(by).map(([k, x]) => (
                        <tr key={k}>
                          <td>{k}</td>
                          <td>{x.n}</td>
                          <td>{pct(x.w, x.n)}</td>
                          <td>{factor(x.pf)}</td>
                          <td>{fmt(x.expectancy)}</td>
                          <td className={color(x.net)}>{fmt(x.net)}</td>
                          {by === "date" && <td>{fmt(x.giveback)}</td>}
                          {by === "symbol" &&
                            [1, -1].map((sign) => (
                              <td key={sign}>
                                {average(
                                  trades.flatMap((t) =>
                                    t.symbol === k &&
                                    t.pnl * sign > 0 &&
                                    t.move != null
                                      ? [t.move]
                                      : [],
                                  ),
                                )?.toFixed(2) ?? "—"}
                              </td>
                            ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </>
      )}
    </>
  );
}
