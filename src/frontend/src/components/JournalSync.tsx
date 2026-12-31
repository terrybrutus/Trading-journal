import {
  type Listing,
  type Snapshot,
  fileRequest,
  journalFiles,
  loadFile,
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
  issue?: string;
  exportOnly?: boolean;
  lastSync?: number;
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
    let queued = false;
    let heartbeat = Date.now();
    let transferring = false;
    let cloud: ReturnType<typeof journalFiles> | undefined;
    const connect = () => {
      cloud ??= journalFiles(identity);
      return cloud;
    };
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
      if (loading) {
        queued = true;
        return;
      }
      loading = true;
      try {
        const files = await connect();
        const listing = await files.pyList();
        const snapshots: Snapshot[] = [];
        for (const file of listing.filter(([name]) =>
          /^device-[a-z0-9-]+\.json$/i.test(name),
        )) {
          const [name, version] = file;
          if (cache.get(name)?.version !== version)
            cache.set(name, {
              version,
              snapshot: JSON.parse(await (await loadFile(files, file)).text()),
            });
          snapshots.push(cache.get(name)!.snapshot);
        }
        update({ files, listing, snapshots, issue: undefined });
      } catch (e) {
        cloud = undefined;
        update({
          issue: /no query method|IC0536|method not found/i.test(String(e))
            ? "This site needs the journal service update."
            : "Journal refresh failed. Retrying automatically.",
        });
      } finally {
        loading = false;
        if (active && queued) {
          queued = false;
          void refresh();
        }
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
      if (!m || (m.owner && m.owner !== owner)) return;
      if (m.type === "status") {
        heartbeat = Date.now();
        transferring = false;
        update({
          status:
            typeof m.state === "string" &&
            m.state.length <= 84 &&
            !/reject|error|request id|canister|principal/i.test(m.state)
              ? m.state
              : "Extension sync paused",
          exportOnly: m.direction === "export",
          lastSync: m.state === "Synced" ? heartbeat : undefined,
        });
        if (m.state === "Synced") void refresh();
      } else if (m.type === "call" && m.owner === owner) {
        // Large uploads can take minutes before the final status message.
        heartbeat = Date.now();
        transferring = true;
        if (["chunk", "commit"].includes(m.op))
          update({ status: "Syncing journal files…" });
        try {
          const value = await fileRequest(await connect(), m.op, m.args);
          send({ type: "reply", id: m.id, value });
        } catch (e) {
          send({ type: "reply", id: m.id, error: String(e) });
        }
      }
    }
    window.addEventListener("message", receive);
    function poll() {
      if (Date.now() - heartbeat > (transferring ? 65000 : 30000))
        update({
          status: transferring
            ? "Transfer stalled · Retrying"
            : "No response from PY · Showing saved data",
          lastSync: undefined,
        });
      send({ type: "sync", owner });
    }
    function resume() {
      if (document.visibilityState === "visible") {
        poll();
        void refresh();
      }
    }
    window.addEventListener("py-review-refresh", refresh);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    poll();
    void refresh();
    const timer = setInterval(poll, 5000);
    const reload = setInterval(refresh, 20000);
    const notice = setTimeout(() => {
      if (active)
        setView((v) =>
          v.status === "Checking extension connection" && !transferring
            ? {
                ...v,
                status: "No response from PY · Showing saved data",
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
      window.removeEventListener("py-review-refresh", refresh);
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [identity, owner]);
  return (
    <JournalContext.Provider value={view.owner === owner ? view : initial}>
      {children}
    </JournalContext.Provider>
  );
}
export function Screenshot({
  file,
  files,
}: { file: Listing[number]; files: Cloud }) {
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
export function useJournal() {
  return useContext(JournalContext);
}
