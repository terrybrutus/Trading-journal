import { useMemo, useState } from "react";
import { type Session, sessions } from "../lib/sessions";
import { Screenshot, useJournal } from "./JournalSync";
const money = (x?: number) =>
  x == null
    ? "—"
    : x.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        signDisplay: "exceptZero",
      });
const tone = (x?: number) => (x ? (x > 0 ? "gain" : "loss") : "");
const dateLabel = (iso: string) =>
  iso
    ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
        timeZone: "UTC",
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Undated";
function Metrics({ days, mode }: { days: Session[]; mode: string }) {
  const known = days.filter((d) => d.pnl != null);
  const values = known.map((d) => d.pnl ?? 0);
  const sum = values.reduce((a, b) => a + b, 0);
  const wins = values.filter((v) => v > 0).length;
  const latest = days.find((d) => d.date);
  const analytics = mode === "analytics";
  const best = Math.max(...values);
  const worst = Math.min(...values);
  return (
    <>
      <div className="py-metrics">
        <div>
          <span>{analytics ? "Best day" : "Latest session"}</span>
          <strong className={tone(analytics ? best : latest?.pnl)}>
            {money(
              analytics ? (values.length ? best : undefined) : latest?.pnl,
            )}
          </strong>
          <small>
            {dateLabel(
              analytics
                ? (known.find((d) => d.pnl === best)?.date ?? "")
                : (latest?.date ?? ""),
            )}
          </small>
        </div>
        <div>
          <span>Recorded P&L</span>
          <strong className={tone(sum)}>
            {money(values.length ? sum : undefined)}
          </strong>
          <small>
            {values.length} of {days.length} days with P&L
          </small>
        </div>
        <div>
          <span>Profitable days</span>
          <strong>
            {values.length
              ? `${Math.round((100 * wins) / values.length)}%`
              : "—"}
          </strong>
          <small>
            {wins} of {values.length} reported days
          </small>
        </div>
        <div>
          <span>{analytics ? "Worst day" : "Closed trades"}</span>
          <strong className={analytics ? tone(worst) : ""}>
            {analytics
              ? money(values.length ? worst : undefined)
              : (latest?.closed ?? "—")}
          </strong>
          <small>
            {analytics
              ? dateLabel(known.find((d) => d.pnl === worst)?.date ?? "")
              : "Latest session · saved history"}
          </small>
        </div>
      </div>
      {known.length > 0 && (
        <div className="py-plot">
          <h2>
            Daily P&L{" "}
            <small>Last {Math.min(30, known.length)} reported sessions</small>
          </h2>
          <div className="py-bars">
            {known
              .slice(0, 30)
              .reverse()
              .map((d) => (
                <div
                  key={d.date}
                  title={`${dateLabel(d.date)} · ${money(d.pnl)}`}
                >
                  <i
                    className={tone(d.pnl)}
                    style={{
                      height: `${Math.max(
                        1,
                        (Math.abs(d.pnl ?? 0) /
                          Math.max(1, Math.abs(best), Math.abs(worst))) *
                          46,
                      )}%`,
                      [(d.pnl ?? 0) < 0 ? "top" : "bottom"]: "50%",
                    }}
                  />
                  <span>{d.date.slice(5).replace("-", "/")}</span>
                </div>
              ))}
          </div>
        </div>
      )}
    </>
  );
}
function Day({ d, expanded }: { d: Session; expanded: boolean }) {
  const v = useJournal();
  const fills = d.rows.filter((x) => x.row.kind === "order").length;
  const conflict =
    d.reported != null &&
    d.broker != null &&
    Math.abs(d.reported - d.broker) >= 0.005;
  return (
    <details className="py-day" open={expanded || undefined}>
      <summary>
        <b>{dateLabel(d.date)}</b>
        <small>
          {d.closed != null ? `${d.closed} closed · ` : ""}
          {fills ? `${fills} fills` : `${d.rows.length} records`}
          {d.note ? " · Note" : ""}
          {d.images.length ? " · Screenshot" : ""}
          {conflict ? " · Check totals" : ""}
        </small>
        <strong className={tone(d.pnl)}>{money(d.pnl)}</strong>
      </summary>
      <div className="py-body">
        {d.source && (
          <small>
            {d.source} P&L {money(d.pnl)}
            {conflict && (
              <em>
                {" "}
                · Broker reported {money(d.broker)}. Only Lucid is counted.
              </em>
            )}
          </small>
        )}
        {d.note && <p>{d.note}</p>}
        {d.tags.length > 0 && (
          <div>
            {[...new Set(d.tags)].map((t) => (
              <span key={t} className="py-tag">
                {t}
              </span>
            ))}
          </div>
        )}
        {d.images.map((uid) => {
          const file = v.listing.find(([n]) => n === `${uid}.image`);
          return file && v.files ? (
            <Screenshot key={uid} file={file} files={v.files} />
          ) : (
            <small key={uid}>Screenshot unavailable</small>
          );
        })}
        {d.rows.length > 0 && (
          <div className="py-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Time",
                    "Symbol",
                    "Side",
                    "Qty",
                    "Price / levels",
                    "P&L",
                  ].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.rows.map(({ id, row: r, stamp }) => (
                  <tr key={id}>
                    <td title={stamp}>
                      {stamp.slice(11) || "—"}
                      {r.timeSource ? "*" : ""}
                    </td>
                    <td>{r.symbol || r.chart || "—"}</td>
                    <td>
                      {r.kind === "pair"
                        ? "Matched"
                        : typeof r.side === "number"
                          ? r.side > 0
                            ? "Long"
                            : "Short"
                          : r.side || "—"}
                    </td>
                    <td>{r.qty ?? "—"}</td>
                    <td>
                      {r.kind === "pair"
                        ? `Buy ${r.buyPrice} / Sell ${r.sellPrice}`
                        : [r.entry ?? r.price, r.exit]
                            .filter((n) => n != null)
                            .join(" → ") || "—"}
                    </td>
                    <td className={tone(r.pnl)}>{money(r.pnl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {d.rows.some((x) => x.row.timeSource) && (
          <small>* Order update time</small>
        )}
        {!d.rows.length && !d.note && !d.images.length && (
          <small>Daily summary only. No fills saved.</small>
        )}
      </div>
    </details>
  );
}
export function SyncedJournal({
  mode = "journal",
}: { mode?: "dashboard" | "journal" | "analytics" }) {
  const v = useJournal();
  const groups = useMemo(() => sessions(v.snapshots), [v.snapshots]);
  const [picked, setPicked] = useState("");
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState("");
  const [all, setAll] = useState(false);
  const key = `py-account:${v.owner}`;
  const account =
    groups.find((g) => g.name === (picked || sessionStorage.getItem(key))) ??
    groups[0];
  const days = account?.days ?? [];
  const journal = mode === "journal";
  const q = query.toLowerCase().trim();
  const match = days.filter(
    (d) =>
      (!month || d.date.startsWith(month)) &&
      (!q ||
        [
          d.date,
          d.note,
          ...d.tags,
          ...d.rows.map((x) => x.row.chart || x.row.symbol || ""),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q)),
  );
  const count = days.reduce((n, d) => n + d.rows.length, 0);
  const list = journal || all ? match : match.slice(0, 5);
  return (
    <section className="py-view" aria-label="Profit Yellow journal">
      <div className="py-tools">
        {account && (
          <select
            aria-label="Account"
            value={account.name}
            onChange={(e) => {
              sessionStorage.setItem(key, e.target.value);
              setPicked(e.target.value);
              setMonth("");
              setQuery("");
              setAll(false);
            }}
          >
            {groups.map((g) => (
              <option key={g.name} value={g.name}>
                {g.name.replace("/", " · ")}
              </option>
            ))}
          </select>
        )}
        <output className={v.status === "Synced" ? "gain" : ""}>
          {v.status === "Link this device" ? (
            <button type="button" onClick={v.link}>
              Link this device to share saved PY history
            </button>
          ) : v.status === "Synced" && v.lastSync ? (
            <span title={new Date(v.lastSync).toLocaleString()}>
              Synced ·{" "}
              {v.exportOnly ? "PY  →  Website" : "Update PY for one-way sync"}
            </span>
          ) : (
            v.status
          )}
        </output>
      </div>
      {account ? (
        <div className="py-stack" key={account.name}>
          <div className="py-origin">
            <strong>Extension history</strong>
            <small>Read-only · Manual entries stay outside these totals.</small>
          </div>
          {!journal && (
            <Metrics days={days.filter((d) => d.date)} mode={mode} />
          )}
          <div className="py-days">
            <h2>
              {journal
                ? "Trading days"
                : mode === "analytics"
                  ? "Session breakdown"
                  : "Recent sessions"}{" "}
              <small>
                {count} journal {count === 1 ? "record" : "records"}
              </small>
            </h2>
            {journal && (
              <div className="py-tools">
                <input
                  type="search"
                  aria-label="Search journal"
                  placeholder="Search symbols, notes or tags"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <input
                  type="month"
                  aria-label="Month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                />
                {(query || month) && (
                  <button
                    type="button"
                    onClick={() => {
                      setMonth("");
                      setQuery("");
                    }}
                  >
                    Reset
                  </button>
                )}
              </div>
            )}
            {list.map((d, i) => (
              <Day
                key={d.date}
                d={d}
                expanded={i === 0 && mode !== "analytics"}
              />
            ))}
            {!list.length && <p>No matching sessions.</p>}
            {!journal && match.length > 5 && (
              <button type="button" onClick={() => setAll(!all)}>
                {all ? "Show fewer" : "Show all sessions"}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="py-days">
          <h2>
            {v.owner
              ? "Waiting for saved sessions"
              : "Sign in to see your journal"}
          </h2>
          <p>
            {v.owner
              ? "Open this site in Chrome with Profit Yellow enabled and link this device once."
              : "Use the same identity on each device to see your trading history."}
          </p>
        </div>
      )}
    </section>
  );
}
