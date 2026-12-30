import { useEffect, useMemo, useState } from "react";
import { performanceFor } from "../lib/performance";
import { restoreNotes } from "../lib/restoreNotes";
import { type Session, combined, sessions } from "../lib/sessions";
import { JournalReviews } from "./JournalReviews";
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
export function ChallengeBalance({
  account,
  snapshots,
}: { account: string; snapshots: import("../lib/journalCloud").Snapshot[] }) {
  if (!/^Tradovate\/LTE\d{6,}$/.test(account)) return null;
  const rows = snapshots.flatMap((s) =>
    s.challenges?.[account] ? [s.challenges[account]] : [],
  );
  const valid = (v?: number): v is number =>
    typeof v === "number" && Number.isFinite(v) && v > 0;
  const time = (v?: number) => valid(v) && v <= Date.now() + 60000;
  const b = rows
    .filter((r) => valid(r.balance) && time(r.at))
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))[0];
  const f = rows
    .filter((r) => valid(r.floor) && time(r.floorAt))
    .sort(
      (a, b) =>
        (b.floor ?? 0) - (a.floor ?? 0) || (b.floorAt ?? 0) - (a.floorAt ?? 0),
    )[0];
  const rule = rows
    .filter((r) => valid(r.start) && valid(r.target) && time(r.checked))
    .sort((a, b) => (b.checked ?? 0) - (a.checked ?? 0))[0];
  const balance = b?.balance;
  const start = rule?.start;
  const target = rule?.target;
  const floor = f?.floor;
  const gain = balance != null && start != null ? balance - start : undefined;
  const pct = gain != null && target ? (gain / target) * 100 : undefined;
  const price = (x?: number) => money(x).replace(/^\+/, "");
  const date = (t?: number) =>
    t
      ? new Date(t).toLocaleString("en-US", {
          timeZone: "America/New_York",
          timeZoneName: "short",
        })
      : "Awaiting verification";
  return (
    <section aria-label="Challenge balance">
      <h3>Challenge · {b?.session ?? "Awaiting snapshot"}</h3>
      <div className="py-metrics">
        <div>
          <span>Challenge balance</span>
          <strong>{price(balance)}</strong>
          <small>Starting balance {price(start)}</small>
        </div>
        <div>
          <span>Profit target</span>
          <strong>{price(target)}</strong>
          <small>
            {gain != null && target ? price(Math.max(0, target - gain)) : "—"}{" "}
            remaining
          </small>
        </div>
        <div>
          <span>Trailing floor</span>
          <strong>{price(floor)}</strong>
          <small>
            Remaining drawdown{" "}
            {balance != null && floor != null ? price(balance - floor) : "—"}
          </small>
        </div>
        <div>
          <span>Challenge progress</span>
          <strong>{pct != null ? `${pct.toFixed(2)}%` : "—"}</strong>
          {pct != null && (
            <progress
              aria-label="Challenge progress"
              value={Math.max(0, Math.min(pct, 100))}
              max="100"
              style={{ width: "100%", accentColor: "#ffd446" }}
            />
          )}
          <small>{money(gain)} from start</small>
        </div>
      </div>
      <small>
        Settled balance · Last verified {date(b?.at)} · Floor verified{" "}
        {date(f?.floorAt)} · Excludes open P&amp;L
      </small>
      {!b && (
        <p>
          Waiting for a saved balance from PY 1.8.72 or newer. Journal totals
          cannot verify your balance.
        </p>
      )}
    </section>
  );
}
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
function Restore({ account }: { account: string }) {
  const journal = useJournal();
  const [message, report] = useState("");
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState("");
  return (
    <>
      {" "}
      {account && journal.files && (
        <details>
          <summary>Restore day notes and charts</summary>
          <p>
            Choose a .pyjournal backup for this account and date. Selecting a
            file uploads its notes and screenshots to your private journal.
            Fills and P&amp;L stay unchanged.
          </p>
          <label>
            Session date{" "}
            <input
              type="date"
              value={date}
              disabled={busy}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>{" "}
          <input
            disabled={busy || !date}
            type="file"
            accept=".pyjournal"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file || !journal.files) return;
              setBusy(true);
              try {
                await restoreNotes(journal.files, account, date, file, report);
                report("Notes and charts verified");
                window.dispatchEvent(new Event("py-review-refresh"));
              } catch {
                report(
                  "Restore paused. Check account, date and conflicting notes or charts. Existing files are preserved.",
                );
              } finally {
                setBusy(false);
              }
            }}
          />
          <output>{message}</output>
        </details>
      )}
    </>
  );
}
function Day({ d, expanded }: { d: Session; expanded: boolean }) {
  const journal = useJournal();

  const vOwner = journal.owner;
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
                · Lucid {money(d.reported)} · Broker {money(d.broker)}. Counting{" "}
                {d.source} only.{" "}
                {d.source === "Broker" &&
                  "The newer broker report covers the last saved fill."}
              </em>
            )}
          </small>
        )}
        {d.note && (
          <section>
            <h3>Day notes</h3>
            {d.note
              .split(
                /(?=^[A-Za-z]+ \d+ \| \d{1,2}:\d{2} [ap]\.m\. ET \| [^\n]+ \| (?:PASS|Observation only))/m,
              )
              .map((part) => {
                const match = part.match(
                  /^[A-Za-z]+ \d+ \| (\d{1,2}):(\d{2}) ([ap])\.m\. ET/,
                );
                const time = match
                  ? String(
                      (Number(match[1]) % 12) + (match[3] === "p" ? 12 : 0),
                    ).padStart(2, "0") + match[2]
                  : "";
                const charts = time
                  ? d.images.filter((uid) =>
                      ["pass", "observation"].some((kind) =>
                        uid.startsWith(
                          [kind, d.date.replaceAll("-", ""), time, ""].join(
                            "-",
                          ),
                        ),
                      ),
                    )
                  : [];
                const key = String(part.length) + part.slice(0, 95);
                return (
                  <section key={key}>
                    {time && <h4>Observation · No execution</h4>}
                    <p style={{ whiteSpace: "pre-wrap" }}>{part.trim()}</p>
                    {charts.map((uid) => {
                      const file = journal.listing.find(
                        ([n]) => n === `${uid}.image`,
                      );
                      return file && journal.files ? (
                        <Screenshot
                          key={uid}
                          file={file}
                          files={journal.files}
                        />
                      ) : (
                        <small key={uid}>Chart pending sync</small>
                      );
                    })}
                  </section>
                );
              })}
          </section>
        )}
        {d.tags.length > 0 && (
          <div>
            {[...new Set(d.tags)].map((t) => (
              <span key={t} className="py-tag">
                {t}
              </span>
            ))}
          </div>
        )}
        {d.parts ? (
          d.parts.map(({ name, session }) => (
            <section key={name}>
              <h3>{name}</h3>
              <JournalReviews
                key={vOwner + name + d.date}
                day={{
                  ...session,
                  pairs: d.pairs?.filter((t) => t.account === name),
                }}
              />
            </section>
          ))
        ) : (
          <JournalReviews key={vOwner + d.date} day={d} />
        )}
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
                      "Saved order ID",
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
                      <td>
                        {r.kind === "order"
                          ? (r.key?.match(/^\["order","(\d+)"\]$/)?.[1] ?? "—")
                          : "—"}
                      </td>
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
      {journal && account && !all && v.files && (
        <Restore key={account.name} account={account.name} />
      )}
      {account ? (
        <div className="py-stack" key={all ? selected : account.name}>
          {mode === "dashboard" && (
            <>
              {!all && (
                <ChallengeBalance
                  account={account.name}
                  snapshots={v.snapshots}
                />
              )}
              <Metrics
                futures={all || account.name.startsWith("Tradovate/")}
                days={activeDays.filter((d) => d.date)}
              />
            </>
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
