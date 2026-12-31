import { useCallback, useEffect, useRef, useState } from "react";
import { type Feed, reconcile, reports, session } from "../lib/challenge";
import type { Session } from "../lib/sessions";
import { useJournal } from "./JournalSync";
export function ChallengeReader({
  name,
  days,
}: { name: string; days: Session[] }) {
  const journal = useJournal();
  const account = name.slice("Tradovate/".length);
  const [date, setDate] = useState(() => session(new Date().toISOString()));
  const [message, msg] = useState("");
  const [preview, set] = useState<{ data: Feed; day: string }>();
  const [link, connect] = useState<{ url: string; key: string }>();
  const busy = useRef(false);
  const latest = useRef({ days, journal });
  latest.current = { days, journal };
  const calculate = useCallback(
    (data: Feed, day: string) => {
      return reconcile(
        data,
        account,
        day,
        latest.current.days
          .find((d) => d.date === day)
          ?.rows.map((x) => x.row) ?? [],
      );
    },
    [account],
  );
  const save = useCallback(
    async (data: Feed, day: string) => {
      const result = calculate(data, day);
      const { files, listing, issue } = latest.current.journal;
      if (!files || issue) throw Error("Refresh the journal before importing.");
      const filename = `device-${result.device}.json`;
      const prev = listing.find(([n]) => n === filename)?.[1] ?? "";
      const bytes = new TextEncoder().encode(JSON.stringify(result.snapshot));
      if (bytes.length > 262144)
        throw Error("Session too large for a single report.");
      const version = crypto.randomUUID();
      await files.pyChunk(filename, version, 0n, bytes);
      await files.pyCommit(filename, version, prev, 1n);
      window.dispatchEvent(new Event("py-review-refresh"));
    },
    [calculate],
  );
  useEffect(() => {
    if (!link) return;
    let active = true;
    let previous = "";
    let controller: AbortController | undefined;
    async function update() {
      if (!link || busy.current || document.hidden || !active) return;
      busy.current = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 15000);
      try {
        const response = await fetch(link.url, {
          headers: { Authorization: `Bearer ${link.key}` },
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok)
          throw Error("Reader offline or authorization expired.");
        const data = await response.json();
        if (!active) return;
        if (
          !Number.isSafeInteger(data.checked) ||
          Math.abs(Date.now() - data.checked) > 180000
        )
          throw Error("Reader data is stale.");
        const day = session(new Date().toISOString());
        const result = calculate(data, day);
        const body = JSON.stringify(result.snapshot);
        if (previous !== body) {
          await save(data, day);
          previous = body;
        }
        if (active)
          msg(
            `Checked ${day} · ${result.closed} closed · net $${result.pnl.toFixed(2)} · ${new Date(data.checked).toLocaleTimeString()}`,
          );
      } catch (e) {
        if (active)
          msg(`No update. ${e instanceof Error ? e.message : "Check reader."}`);
      } finally {
        clearTimeout(timeout);
        busy.current = false;
      }
    }
    void update();
    const id = setInterval(update, 60000);
    document.addEventListener("visibilitychange", update);
    return () => {
      active = false;
      controller?.abort();
      clearInterval(id);
      document.removeEventListener("visibilitychange", update);
    };
  }, [link, calculate, save]);
  function clear() {
    set(undefined);
    msg("");
  }
  return (
    <details>
      <summary>Challenge sync and report import</summary>
      <div className="py-stack">
        <p>
          Only {account}. Use complete Tradovate Fills and Cash History CSVs for
          a flat session, including the prior evening. Only matched orders and
          session P&amp;L are saved to your private website journal.
        </p>
        <form
          className="py-stack"
          onChange={clear}
          onSubmit={async (e) => {
            e.preventDefault();
            clear();
            if (busy.current || link) return;
            const form = new FormData(e.currentTarget);
            busy.current = true;
            try {
              const a = form.get("fills");
              const b = form.get("cash");
              if (
                !(a instanceof File && b instanceof File && a.size && b.size) ||
                a.size + b.size > 10000000
              )
                throw Error("Select both CSV reports (10 MB total maximum).");
              const data = reports(account, await a.text(), await b.text());
              const r = calculate(data, date);
              msg(
                `${date} · ${r.count} fills · ${r.closed} closed · gross $${r.gross.toFixed(2)} · fees $${r.fees.toFixed(2)} · net $${r.pnl.toFixed(2)}`,
              );
              set({ data, day: date });
            } catch (e) {
              msg(e instanceof Error ? e.message : "Cannot read reports.");
            } finally {
              busy.current = false;
            }
          }}
        >
          <label>
            Session date{" "}
            <input
              type="date"
              disabled={!!link}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            Fills <input name="fills" type="file" accept=".csv" />
          </label>
          <label>
            Cash History <input name="cash" type="file" accept=".csv" />
          </label>
          <button type="submit" disabled={!!link}>
            Check reports
          </button>
          {preview && preview.day === date && !link && (
            <button
              type="button"
              onClick={async () => {
                if (busy.current) return;
                busy.current = true;
                try {
                  await save(preview.data, date);
                  clear();
                  msg(`Saved ${date}`);
                } catch {
                  msg("Refresh and recheck both reports before retrying.");
                } finally {
                  busy.current = false;
                }
              }}
            >
              Save checked session
            </button>
          )}
        </form>
        <details>
          <summary>Connect a configured read-only server</summary>
          <p>
            Only use your private HTTPS server. Never enter broker credentials.
            The reader key stays in memory until disconnect or reload. While
            this page is open, PY checks the current session every minute and
            saves reconciled results automatically.
          </p>
          {link ? (
            <button
              type="button"
              onClick={() => {
                connect(undefined);
                clear();
              }}
            >
              Disconnect reader
            </button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const host = String(f.get("host")).trim();
                const key = String(f.get("key")).trim();
                if (
                  !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(host) ||
                  !/^pyro_[A-Za-z0-9_-]{43,}$/.test(key)
                ) {
                  msg("Check the reader hostname and pairing key.");
                  return;
                }
                clear();
                connect({ url: `https://${host}/challenge`, key });
              }}
            >
              <label>
                Reader hostname{" "}
                <input name="host" placeholder="reader.example.com" />
              </label>
              <label>
                Reader pairing key{" "}
                <input name="key" type="password" autoComplete="off" />
              </label>
              <button type="submit">Connect and sync</button>
            </form>
          )}
        </details>
        <output>{message}</output>
      </div>
    </details>
  );
}
