import { useEffect, useMemo, useState } from "react";
import { performanceFor } from "../lib/performance";
import { type Session, combined, sessions } from "../lib/sessions";
import { Screenshot, useJournal } from "./JournalSync";
import { Performance } from "./Performance";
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
// A reported zero alone cannot establish whether the user traded.
const isSummaryZero = (d: Session) => d.pnl === 0 && d.rows.length === 0;
function Metrics({ days, futures }: { days: Session[]; futures: boolean }) {
  const local = new Intl.DateTimeFormat("sv-SE", {
    timeZone: futures ? "America/New_York" : "UTC",
    dateStyle: "short",
    timeStyle: "short",
    hourCycle: "h23",
  }).format(new Date());
  const session = new Date(`${local.slice(0, 10)}T12:00:00Z`);
  if (futures) {
    if (Number(local.slice(11, 13)) >= 18)
      session.setUTCDate(session.getUTCDate() + 1);
    while ([0, 6].includes(session.getUTCDay()))
      session.setUTCDate(session.getUTCDate() + 1);
  }
  const date = session.toISOString().slice(0, 10);
  const today = days.find((d) => d.date === date);
  const known = days.filter((d) => d.pnl != null);
  const values = known.map((d) => d.pnl ?? 0);
  const sum = values.reduce((a, b) => a + b, 0);
  const wins = values.filter((v) => v > 0).length;
  const latest = known[0];

  return (
    <>
      <div className="py-metrics">
        <div>
          <span>Latest P&L</span>
          <strong className={tone(latest?.pnl)}>{money(latest?.pnl)}</strong>
          <small>{latest ? dateLabel(latest.date) : "Awaiting P&L"}</small>
        </div>
        <div>
          <span>Total P&L</span>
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
          <span>{futures ? "Trades this session" : "Closed today"}</span>
          <strong>{today?.openedTrades ?? today?.closed ?? "—"}</strong>
          <small>
            {dateLabel(date)} ·{" "}
            {today?.closed != null
              ? `${today.closed} closed`
              : futures
                ? "Waiting for fills"
                : "No saved trades"}
          </small>
        </div>
      </div>
    </>
  );
}
function SyncTime({ at }: { at: number }) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const seconds = Math.max(0, Math.floor((now - at) / 1000));
  return (
    <span title={new Date(at).toLocaleString()}>
      Synced · {seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m`}{" "}
      ago
    </span>
  );
}
const price = (n?: number) =>
  n?.toLocaleString("en-US", { maximumFractionDigits: 5 }) ?? "—";
function Trades({ d }: { d: Session }) {
  const pairs = d.pairs ?? [];
  const recent = [...pairs].reverse();
  if (!pairs.length)
    return d.rows.length ? (
      <small>No complete trades matched. Check the fills below.</small>
    ) : null;
  return (
    <section className="trade-pairs">
      <h3>
        Closed trades{" "}
        <small>
          {pairs.filter((t) => t.pnl > 0).length} wins ·{" "}
          {pairs.filter((t) => t.pnl < 0).length} losses ·{" "}
          {pairs.filter((t) => !t.pnl).length} flat
        </small>
      </h3>
      {pairs.some((t) => t.estimated) && (
        <small>
          Estimated from saved fills before fees. Missing fills can change the
          result.
        </small>
      )}
      {recent.map((t) => (
        <article key={JSON.stringify([t.account, t.key])}>
          <div>
            <b>
              {t.symbol} · {t.side} × {t.qty ?? "—"}
            </b>
            <strong className={tone(t.pnl)}>{money(t.pnl)}</strong>
          </div>
          {t.account && <small>{t.account.replace("/", " · ")}</small>}
          <div>
            <span>
              {t.side === "Short" ? "Sell" : "Buy"} {price(t.entry)} →{" "}
              {t.side === "Short" ? "Buy" : "Sell"} {price(t.exit)}
            </span>
            <small>
              {t.begin?.slice(11, 19)} {t.begin ? "→" : ""}{" "}
              {t.end?.slice(11, 19)}
            </small>
          </div>
          {(t.orderType || t.sl || t.tp) && (
            <small>
              {[
                t.orderType,
                t.sl && `SL ${price(t.sl)}`,
                t.tp && `TP ${price(t.tp)}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          )}
        </article>
      ))}
    </section>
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
          {d.openedTrades != null ? `${d.openedTrades} opened · ` : ""}
          {d.closed != null ? `${d.closed} closed · ` : ""}
          {fills
            ? `${fills} fills`
            : d.rows.length
              ? `${d.rows.length} records`
              : "No saved fills"}
          {d.note ? " · Note" : ""}
          {d.images.length ? " · Screenshot" : ""}
          {conflict ? " · Check totals" : ""}
        </small>
        <strong className={tone(d.pnl)}>{money(d.pnl)}</strong>
      </summary>
      <div className="py-body">
        {d.source && (
          <small>
            Source · {d.source}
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
        <Trades d={d} />
        {d.rows.length > 0 && (
          <details>
            <summary>Execution details · {d.rows.length}</summary>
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
                      "Order type",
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
                      <td>
                        {r.symbol || r.chart || "—"}
                        {d.parts && (
                          <small>
                            {" "}
                            ·{" "}
                            {
                              d.parts.find((x) =>
                                x.session.rows.some((y) => y.id === id),
                              )?.name
                            }
                          </small>
                        )}
                      </td>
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
                      <td>{r.orderType ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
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
function Calendar({ days }: { days: Session[] }) {
  const [chosen, setChosen] = useState("");
  const [selected, setSelected] = useState("");
  const month = chosen || days[0]?.date.slice(0, 7);
  if (!month) return <p>No dated sessions yet.</p>;
  const start = new Date(`${month}-01T12:00:00Z`);
  const move = (offset: number) => {
    const next = new Date(start);
    next.setUTCMonth(start.getUTCMonth() + offset);
    setChosen(next.toISOString().slice(0, 7));
    setSelected("");
  };
  const end = new Date(start);
  end.setUTCMonth(start.getUTCMonth() + 1, 0);
  const rows = days.filter((d) => d.date.startsWith(month));
  const reported = rows.filter((d) => d.pnl != null);
  const net = reported.reduce((total, d) => total + (d.pnl ?? 0), 0);
  const detail = rows.find((d) => d.date === selected);
  return (
    <section className="py-days py-calendar" aria-label="Session calendar">
      <h2>
        <span>
          {start.toLocaleDateString("en-US", {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          })}
        </span>
        <span className={tone(net)}>{reported.length ? money(net) : "—"}</span>
      </h2>
      <div className="month-tools">
        <small>
          {reported.length} reported {reported.length === 1 ? "day" : "days"}
        </small>
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => move(-1)}
        >
          ‹
        </button>
        <button
          type="button"
          onClick={() => {
            setChosen("");
            setSelected("");
          }}
        >
          Latest
        </button>
        <button type="button" aria-label="Next month" onClick={() => move(1)}>
          ›
        </button>
      </div>
      <div className="month-grid">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => (
          <small key={w}>{w}</small>
        ))}
        {Array.from({ length: end.getUTCDate() }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, "0")}`;
          const row = rows.find((d) => d.date === date);
          const value = row?.pnl;
          const label =
            dateLabel(date) +
            (row ? ` · ${value == null ? "Details" : money(value)}` : "");
          return (
            <button
              key={date}
              type="button"
              disabled={!row}
              aria-pressed={selected === date}
              title={label}
              aria-label={label}
              style={
                i === 0 ? { gridColumnStart: start.getUTCDay() + 1 } : undefined
              }
              className={tone(value)}
              onClick={() => setSelected(date === selected ? "" : date)}
            >
              <span>{i + 1}</span>
              {row && (
                <strong>{value == null ? "Details" : money(value)}</strong>
              )}
            </button>
          );
        })}
      </div>
      {detail && <Day key={detail.date} d={detail} expanded />}
    </section>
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

  const key = `py-mode-v2:${v.owner}`;
  const storage =
    typeof localStorage === "undefined" ? sessionStorage : localStorage;
  const choice = picked || storage.getItem(key) || "auto";
  const all = choice === "all" || choice === "all-paper";
  const matched = groups.find((g) => g.name === choice);
  const selected = all ? choice : matched ? choice : "auto";
  const account = useMemo(
    () =>
      all
        ? combined(
            groups.filter(
              (g) =>
                choice === "all-paper" || !g.name.startsWith("Paper Trading/"),
            ),
          )
        : (matched ?? groups[0]),
    [all, groups, choice, matched],
  );
  const days = useMemo(() => {
    const raw = account?.days ?? [];
    const pairs = performanceFor(raw).trades;
    return raw.map((d) => ({
      ...d,
      pairs: pairs.filter((t) => t.date === d.date),
    }));
  }, [account]);
  function choose(value: string) {
    storage.setItem(key, value);
    setPicked(value);
    setMonth("");
    setQuery("");
  }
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
  const activeDays = useMemo(
    () => days.filter((d) => !isSummaryZero(d)),
    [days],
  );
  const visible = journal ? match : activeDays.filter((d) => d.date);
  const firstDetail =
    visible.find(
      (d) => d.rows.length || d.note || d.images.length || d.tags.length,
    ) ?? visible[0];
  const list = visible;
  return (
    <section className="py-view" aria-label="Profit Yellow journal">
      <div className="py-tools">
        {groups.length > 0 && (
          <>
            <select
              aria-label="Account mode"
              value={all ? "all" : selected === "auto" ? "auto" : "pin"}
              onChange={(e) =>
                choose(
                  e.target.value === "pin"
                    ? (
                        groups.find((g) => g.name === account?.name) ??
                        groups[0]
                      ).name
                    : e.target.value,
                )
              }
            >
              <option value="auto">Auto · Last traded</option>
              <option value="pin">Pinned account</option>
              <option value="all">All accounts</option>
            </select>
            {all ? (
              <label>
                <input
                  type="checkbox"
                  checked={choice === "all-paper"}
                  onChange={(e) =>
                    choose(e.target.checked ? "all-paper" : "all")
                  }
                />{" "}
                Include paper
              </label>
            ) : selected === "auto" ? (
              <b>
                {account?.name.replace("/", " · ")}
                {!groups[0]?.last ? " · No timed fills" : ""}
              </b>
            ) : (
              <select
                aria-label="Account"
                value={selected}
                onChange={(e) => choose(e.target.value)}
              >
                {groups.map((g) => (
                  <option key={g.name} value={g.name}>
                    {g.name.replace("/", " · ")}
                  </option>
                ))}
              </select>
            )}
          </>
        )}
        <output
          className={
            v.issue ? "py-warning" : v.status === "Synced" ? "gain" : ""
          }
        >
          {v.issue ? (
            (account ? "Showing saved data · " : "") + v.issue
          ) : v.status === "Link this device" ? (
            <button type="button" onClick={v.link}>
              Link this device
            </button>
          ) : v.status === "Synced" && v.lastSync ? (
            <SyncTime at={v.lastSync} />
          ) : (
            v.status
          )}
        </output>
      </div>
      {account ? (
        <div className="py-stack" key={all ? selected : account.name}>
          {mode === "dashboard" && (
            <Metrics
              futures={all || account.name.startsWith("Tradovate/")}
              days={activeDays.filter((d) => d.date)}
            />
          )}
          {mode === "dashboard" && (
            <Calendar days={activeDays.filter((d) => d.date)} />
          )}
          {mode === "analytics" && <Performance days={activeDays} detail />}
          {journal && (
            <div className="py-days">
              <h2>
                Trading days{" "}
                <small>
                  {list.length} of {days.length} sessions · {count} total
                  records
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
              {list.map((d) => (
                <Day
                  key={d.date}
                  d={d}
                  expanded={d === firstDetail && journal}
                />
              ))}
              {!list.length && (
                <p>
                  {journal
                    ? "No matching sessions."
                    : "No dated activity yet. See Journal for all records."}
                </p>
              )}
            </div>
          )}
        </div>
      ) : v.issue ? null : (
        <div className="py-days">
          <h2>
            {v.owner
              ? "Waiting for saved sessions"
              : "Sign in to see your journal"}
          </h2>
          <p>
            {v.owner
              ? "Open Profit Yellow in Chrome and link this device when prompted."
              : "Use the same identity on each device to see your trading history."}
          </p>
        </div>
      )}
    </section>
  );
}
