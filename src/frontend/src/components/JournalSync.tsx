import {
  type Listing,
  type Snapshot,
  fileRequest,
  journalFiles,
  loadFile,
  renderEntries,
} from "@/lib/journalCloud";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";

type Cloud = Awaited<ReturnType<typeof journalFiles>>;
type View = {
  owner: string;
  status: string;
  snapshots: Snapshot[];
  files?: Cloud;
  listing: Listing;
  link: () => void;
};
const initial: View = {
  owner: "",
  status: "Sign in to sync",
  snapshots: [],
  listing: [],
  link: () => {},
};
const JournalContext = createContext<View>(initial);
export function JournalSync({ children }: { children: ReactNode }) {
  const { identity } = useInternetIdentity();
  const owner = identity?.getPrincipal().toText() ?? "";
  const [view, setView] = useState<View>(initial);
  useEffect(() => {
    if (!identity || owner === "2vxsx-fae") return;
    let active = true;
    let loading = false;
    const cloud = journalFiles(identity);
    const cache = new Map<string, { version: string; snapshot: Snapshot }>();
    function send(message: unknown) {
      if (active)
        window.postMessage({ source: "py-website", message }, location.origin);
    }
    function update(changes: Partial<View>) {
      if (active) setView((v) => ({ ...v, ...changes }));
    }
    setView({
      ...initial,
      owner,
      status: "Checking extension connection",
      link: () => send({ type: "sync", link: true, owner }),
    });
    async function refresh() {
      if (loading) return;
      loading = true;
      try {
        const files = await cloud;
        const listing = await files.pyList();
        const snapshots: Snapshot[] = [];
        for (const file of listing.filter(([name]) => name.endsWith(".json"))) {
          const [name, version] = file;
          if (cache.get(name)?.version !== version)
            cache.set(name, {
              version,
              snapshot: JSON.parse(await (await loadFile(files, file)).text()),
            });
          snapshots.push(cache.get(name)!.snapshot);
        }
        update({ files, listing, snapshots });
      } catch (e) {
        update({ status: `Journal unavailable · ${String(e)}` });
      } finally {
        loading = false;
      }
    }
    async function receive(event: MessageEvent) {
      if (
        !active ||
        event.origin !== location.origin ||
        event.source !== window ||
        event.data?.source !== "py-extension"
      )
        return;
      const m = event.data.message;
      if (m.type === "status") {
        update({ status: m.state });
        if (m.state === "Synced") void refresh();
      } else if (m.type === "call" && m.owner === owner) {
        try {
          const value = await fileRequest(await cloud, m.op, m.args);
          send({ type: "reply", id: m.id, value });
        } catch (e) {
          send({ type: "reply", id: m.id, error: String(e) });
        }
      }
    }
    window.addEventListener("message", receive);
    function poll() {
      send({ type: "sync", owner });
    }
    poll();
    void refresh();
    const timer = setInterval(poll, 5000);
    const reload = setInterval(refresh, 20000);
    const notice = setTimeout(() => {
      if (active)
        setView((v) =>
          v.status === "Checking extension connection"
            ? {
                ...v,
                status:
                  "No sync response yet. Check that Profit Yellow is enabled for this site.",
              }
            : v,
        );
    }, 15000);
    return () => {
      active = false;
      clearTimeout(notice);
      clearInterval(timer);
      clearInterval(reload);
      window.removeEventListener("message", receive);
    };
  }, [identity, owner]);
  return (
    <JournalContext.Provider value={view.owner === owner ? view : initial}>
      {children}
    </JournalContext.Provider>
  );
}
function Screenshot({ file, files }: { file: Listing[number]; files: Cloud }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return url ? (
    <img
      src={url}
      alt="Trading journal screenshot"
      className="max-h-80 rounded"
    />
  ) : (
    <button
      type="button"
      onClick={async () => {
        try {
          setUrl(URL.createObjectURL(await loadFile(files, file)));
        } catch {
          setError("Could not load screenshot");
        }
      }}
    >
      {error || "View screenshot"}
    </button>
  );
}
export function SyncedJournal() {
  const v = useContext(JournalContext);
  const { records, fields, images } = renderEntries(v.snapshots);
  return (
    <section
      className="space-y-2 rounded border p-4"
      aria-label="Synced Profit Yellow journal"
    >
      <h3 className="font-semibold">Profit Yellow sync</h3>
      <output>{v.status}</output>
      {v.status === "Link this device" && (
        <button type="button" className="underline" onClick={v.link}>
          Link this device and sync its saved journal
        </button>
      )}
      {!!records.size && (
        <details open>
          <summary>
            {records.size}{" "}
            {records.size === 1 ? "journal record" : "journal records"}
          </summary>
          {Array.from(records, ([key, { account, row: r }]) => (
            <p key={key}>
              {account} ·{" "}
              {r.time ||
                r.sold ||
                (r.closed ? new Date(r.closed).toLocaleString() : "")}{" "}
              · {r.chart || r.symbol} ·{" "}
              {typeof r.side === "number"
                ? r.side > 0
                  ? "Long"
                  : "Short"
                : r.side}{" "}
              {r.qty} ·{" "}
              {[r.entry ?? r.price ?? r.buyPrice, r.exit ?? r.sellPrice]
                .filter((x) => x != null)
                .join(" → ")}{" "}
              {r.pnl != null ? ` · P&L $${r.pnl}` : ""}
            </p>
          ))}
        </details>
      )}
      {Array.from(fields, ([key, row]) => {
        const [path, date] = JSON.parse(key);
        const [prefix, ...parts] = path.split("/");
        const body = parts.join("/").replace(/\/tags$/, "");
        let label = body;
        try {
          const value = JSON.parse(body);
          label = Array.isArray(value) ? value.join(" · ") : body;
        } catch {
          /* Plain account name. */
        }
        return (
          <p key={key}>
            {label} {date} ·{" "}
            {prefix === "py-day-note"
              ? path.endsWith("/tags")
                ? "Tags"
                : "Note"
              : "Daily P&L"}{" "}
            · {row.value}
          </p>
        );
      })}
      {Array.from(images, ([uid, image]) => {
        const file = v.listing.find(([name]) => name === `${uid}.image`);
        return !image.deleted && file && v.files ? (
          <div key={uid}>
            {image.entry.slice("py-day-note/".length)} ·{" "}
            <Screenshot files={v.files} file={file} />
          </div>
        ) : null;
      })}
    </section>
  );
}
