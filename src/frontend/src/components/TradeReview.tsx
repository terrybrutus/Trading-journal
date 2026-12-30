import { useEffect, useRef, useState } from "react";
import { pairCharts } from "../lib/noteCharts";
import type { Trade } from "../lib/performance";
import "./review.css";
export type Review = {
  key: string;
  note: string;
  tags: string;
  feeling: string;
  links: Record<string, string>;
  at: number;
  id: string;
  parent: string;
};
export type Store = {
  locked?: boolean;
  namespace?: string;
  read: (name: string) => Promise<Blob>;
  add: (name: string, data: Blob) => Promise<void>;
  history: Review[];
  refresh: () => void;
};
const money = (n: number) =>
  n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    signDisplay: "exceptZero",
  });
function Photo({
  name,
  store,
  large = false,
}: { name: string; store: Store; large?: boolean }) {
  const [url, set] = useState("");
  const [error, fail] = useState(false);
  useEffect(() => {
    let active = true;
    let u = "";
    set("");
    fail(false);
    store
      .read(`${name}.image`)
      .then((b) => {
        if (active) {
          u = URL.createObjectURL(b);
          set(u);
        }
      })
      .catch(() => fail(true));
    return () => {
      active = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [name, store.read]);
  return error ? (
    <span>Image unavailable</span>
  ) : url ? (
    <img
      alt="Chart screenshot"
      loading={large ? "eager" : "lazy"}
      src={url}
      onLoad={(e) =>
        e.currentTarget.style.setProperty(
          "--native",
          `${e.currentTarget.naturalWidth}px`,
        )
      }
      onError={() => fail(true)}
    />
  ) : (
    <span>Loading…</span>
  );
}
function Viewer({
  names,
  first,
  store,
  close,
  select,
  active,
  trades,
}: {
  names: string[];
  first: string;
  store: Store;
  close: () => void;
  select: (k: string) => void;
  active: string;
  trades: Trade[];
}) {
  const [name, pick] = useState(first);
  const [zoom, set] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  const i = names.indexOf(name);
  const step = (delta: number) => {
    pick(names[(i + delta + names.length) % names.length]);
    set(0);
  };
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="yr-modal"
      ref={ref}
      onCancel={close}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLSelectElement) return;
        if (e.key === "ArrowLeft") step(-1);
        if (e.key === "ArrowRight") step(1);
      }}
    >
      <header>
        <button
          type="button"
          onClick={() => step(-1)}
          aria-label="Previous screenshot"
        >
          ←
        </button>{" "}
        {i + 1} / {names.length}{" "}
        <button
          type="button"
          onClick={() => step(1)}
          aria-label="Next screenshot"
        >
          →
        </button>
        <button type="button" onClick={() => set(0)}>
          Fit
        </button>
        <button type="button" onClick={() => set(1)}>
          100%
        </button>
        <button
          type="button"
          onClick={() => set(Math.min(5, (zoom || 1) + 0.5))}
        >
          Zoom +
        </button>
        <button
          type="button"
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : ref.current?.requestFullscreen?.()
          }
        >
          Full screen
        </button>
        <button type="button" onClick={close}>
          Close ×
        </button>
      </header>
      <div
        className="yr-canvas"
        style={{ "--zoom": zoom } as React.CSSProperties}
        data-fit={!zoom}
      >
        <Photo key={name} name={name} store={store} large />
      </div>
      {trades.length > 0 && (
        <footer>
          <select
            aria-label="Link screenshot to trade"
            value={active}
            onChange={(e) => select(e.target.value)}
          >
            {trades.map((t, j) => (
              <option key={t.key} value={t.key}>
                #{j + 1} · {t.symbol} {t.side} · {t.begin?.slice(11, 19)} ·{" "}
                {money(t.pnl)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              select(`${active}\n${name}`);
              close();
            }}
          >
            Link to trade
          </button>
        </footer>
      )}
    </dialog>
  );
}
export function TradeReview({
  trades,
  images,
  note = "",
  chartGroups,
  session = "",
  store,
}: {
  trades: Trade[];
  images: string[];
  note?: string;
  chartGroups?: Map<string, string[]>;
  session?: string;
  store: Store;
}) {
  const [active, choose] = useState("");
  const [split, layout] = useState(false);
  const [pick, show] = useState(false);
  const [view, open] = useState("");
  const [to, target] = useState("");
  const buffer = `py-review-buffer/${JSON.stringify([store.namespace, trades[0]?.date])}`;
  const [local, update] = useState<Review[]>([]);
  const [drafts, edit] = useState<Record<string, Review>>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(buffer) || "{}");
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(buffer, JSON.stringify(drafts));
    } catch {
      tell("Draft storage unavailable. Save before leaving.");
    }
  }, [drafts, buffer]);
  const [busy, working] = useState(false);
  const [notice, tell] = useState("");
  const [added, addImage] = useState<string[]>([]);
  const rows = trades.filter((t) => t.key);
  const [autoFailed, stopAuto] = useState(false);
  const versions = (key: string) =>
    [
      ...new Map(
        [...store.history, ...local]
          .filter((r) => r.key === key)
          .map((r) => [r.id, r]),
      ).values(),
    ].sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
  const latest = (key: string) => versions(key)[0];
  const pending = Object.values(drafts).find(
    (d) =>
      rows.some((t) => t.key === d.key) && d.id === (latest(d.key)?.id || ""),
  );
  const persist = useRef(save);
  persist.current = save;
  useEffect(() => {
    if (busy || autoFailed || store.locked || !pending) return;
    const timer = setTimeout(() => void persist.current(pending.key), 1800);
    return () => clearTimeout(timer);
  }, [pending, busy, autoFailed, store.locked]);
  const value = (key: string): Review =>
    drafts[key] ||
    latest(key) || {
      key,
      note: "",
      tags: "",
      feeling: "",
      links: {},
      at: 0,
      id: "",
      parent: "",
    };
  function change(key: string, patch: Partial<Review>) {
    stopAuto(false);
    edit((d) => ({ ...d, [key]: { ...(d[key] || value(key)), ...patch } }));
    tell("Unsaved changes");
  }
  function select(key: string) {
    choose(key);
    show(false);
    tell("");
  }
  function link(key: string, name: string) {
    const links = { ...value(key).links };
    links[name] ||= "During";
    change(key, { links });
  }
  const names = [
    ...new Set([
      ...images,
      ...added,
      ...rows.flatMap((t) => Object.keys(value(t.key!).links)),
    ]),
  ];
  const blocks = pairCharts(note, session, images, chartGroups);
  const linked = new Set(blocks.flatMap((b) => b.charts));
  const other = images.filter((n) => !linked.has(n));
  const [group, setGroup] = useState<string[]>([]);
  function thumb(name: string, index: number, scope?: string[]) {
    return (
      <button
        type="button"
        className="yr-photo"
        key={name}
        aria-label={`Enlarge chart ${index + 1}`}
        onClick={() => {
          setGroup(scope || []);
          target(active || rows[0]?.key || "");
          open(name);
        }}
      >
        <Photo name={name} store={store} />
        <b>{index + 1} ↗</b>
      </button>
    );
  }
  async function save(key: string) {
    const d = value(key);
    working(true);
    try {
      const r = {
        ...d,
        at: Math.max(Date.now(), (latest(key)?.at || 0) + 1),
        parent: d.id,
        id: crypto.randomUUID(),
      };
      await store.add(
        `review-${r.id}.json`,
        new Blob([JSON.stringify(r)], { type: "application/json" }),
      );
      update((a) => [...a, r]);
      edit((a) => {
        if (a[key] !== d)
          return a[key] ? { ...a, [key]: { ...a[key], id: r.id } } : a;
        const next = { ...a };
        delete next[key];
        return next;
      });
      tell(`Saved · ${new Date().toLocaleTimeString()}`);
      store.refresh();
    } catch {
      stopAuto(true);
      tell("Save failed. Your draft is still here.");
    } finally {
      working(false);
    }
  }
  async function upload(key: string, files: File[]) {
    working(true);
    let links = { ...value(key).links };
    try {
      for (const file of files) {
        if (
          !/^image\/(png|jpeg|webp|gif)$/.test(file.type) ||
          file.size > 16000000
        )
          throw Error();
        const uid = `review-${crypto.randomUUID()}`;
        await store.add(`${uid}.image`, file);
        addImage((a) => [...a, uid]);
        links[uid] = "During";
        change(key, { links: { ...links } });
      }
    } catch {
      tell("Upload failed. Use a PNG, JPEG, WebP or GIF under 16 MB.");
    } finally {
      working(false);
    }
  }
  function editor(key: string) {
    const r = value(key);
    const history = versions(key);
    return (
      <section
        className="yr-edit"
        onPaste={(e) => {
          const files = Array.from(e.clipboardData.files);
          if (files.length && !busy) {
            e.preventDefault();
            void upload(key, files);
          }
        }}
      >
        <label>
          Trade note
          <textarea
            rows={4}
            placeholder="What did I see? Did I follow my plan?"
            value={r.note}
            onChange={(e) => change(key, { note: e.target.value })}
          />
        </label>
        <div className="yr-two">
          <label>
            Tags
            <input
              value={r.tags}
              placeholder="Setup, execution"
              onChange={(e) => change(key, { tags: e.target.value })}
            />
          </label>
          <label>
            How I felt
            <input
              value={r.feeling}
              placeholder="Focused, rushed…"
              onChange={(e) => change(key, { feeling: e.target.value })}
            />
          </label>
        </div>
        <div className="yr-grid">
          {Object.entries(r.links).map(([n, phase]) => (
            <div key={n}>
              {thumb(n, names.indexOf(n))}
              <select
                aria-label="Trade phase"
                value={phase}
                onChange={(e) =>
                  change(key, { links: { ...r.links, [n]: e.target.value } })
                }
              >
                {["Before", "During", "After"].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const links = { ...r.links };
                  delete links[n];
                  change(key, { links });
                }}
              >
                Unlink
              </button>
            </div>
          ))}
        </div>
        <footer>
          <button
            type="button"
            onClick={() => show(!pick)}
            aria-expanded={pick}
          >
            Link screenshots
          </button>
          <label className="yr-file">
            ＋ Upload
            <input
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              multiple
              disabled={busy}
              onChange={(e) => {
                void upload(key, Array.from(e.target.files || []));
                e.target.value = "";
              }}
            />
          </label>
          <button
            type="button"
            className="yr-save"
            disabled={busy || !drafts[key]}
            onClick={() => save(key)}
          >
            Save note
          </button>
        </footer>
        <small>
          {busy
            ? "Saving…"
            : drafts[key] && drafts[key].id !== (latest(key)?.id || "")
              ? "Another edit arrived. Review saved versions before saving."
              : notice || "Paste a chart with Ctrl+V or ⌘V"}
        </small>
        {pick && (
          <section>
            <small>Link a chart · Originals stay in day notes</small>
            <div className="yr-grid">
              {names.map((n, i) => (
                <div key={n}>
                  {thumb(n, i)}
                  <button
                    type="button"
                    disabled={!!r.links[n]}
                    onClick={() => link(key, n)}
                  >
                    {r.links[n] ? "Linked ✓" : `Link #${i + 1}`}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
        {history.length > 1 ||
        (history.length && drafts[key] && drafts[key].id !== history[0].id) ? (
          <details>
            <summary>Saved versions ({history.length})</summary>
            {history.map((h) => (
              <div key={h.id}>
                <button
                  type="button"
                  onClick={() =>
                    change(key, {
                      note: h.note,
                      links: h.links,
                      feeling: h.feeling,
                      tags: h.tags,
                    })
                  }
                >
                  Load {new Date(h.at).toLocaleString()}
                </button>{" "}
                {h.note.slice(0, 60)}
              </div>
            ))}
          </details>
        ) : null}
      </section>
    );
  }
  const card = (t: Trade, j: number) => (
    <article key={t.key} data-active={active === t.key}>
      <button
        type="button"
        className="yr-row"
        disabled={store.locked}
        onClick={() => select(!split && active === t.key ? "" : t.key!)}
      >
        <b>
          #{j + 1}　{t.symbol} · {t.side} × {t.qty}
        </b>
        <strong style={{ color: t.pnl < 0 ? "#ff8590" : "#55dec1" }}>
          {money(t.pnl)}
        </strong>
        <small>
          {t.begin?.slice(11, 19)} → {t.end?.slice(11, 19)} ·{" "}
          {t.side === "Short" ? "Sell" : "Buy"} {t.entry ?? "—"} →{" "}
          {t.side === "Short" ? "Buy" : "Sell"} {t.exit ?? "—"}
        </small>
        <span>
          {drafts[t.key!] ? "Unsaved" : latest(t.key!) ? "Review" : "Add note"}{" "}
          ›
        </span>
        {t.sampled && (
          <small>
            Observed MFE {t.mfe?.toFixed(2)} pts · MAE {t.mae?.toFixed(2)} pts ·
            sampled
          </small>
        )}
        {(t.orderType || t.sl || t.tp) && (
          <small>
            {[t.orderType, t.sl && `SL ${t.sl}`, t.tp && `TP ${t.tp}`]
              .filter(Boolean)
              .join(" · ")}
          </small>
        )}
      </button>
      {!store.locked && !split && active === t.key && editor(t.key!)}
    </article>
  );
  return (
    <div className="yr">
      {blocks.length > 0 && <h3>Day notes</h3>}
      {blocks.map(({ text, charts }) => (
        <section className="yr-note" key={JSON.stringify([text, charts])}>
          <div>
            {text.split("\n")[0].length < 145 ? (
              <>
                <strong>{text.split("\n")[0]}</strong>
                <p>{text.split("\n").slice(1).join("\n").trim()}</p>
              </>
            ) : (
              <p>{text}</p>
            )}
          </div>
          {charts.length > 0 && (
            <div className="yr-attached">
              {charts.map((n, i) =>
                images.includes(n) ? (
                  thumb(
                    n,
                    Number(n.match(/^noon-\d{8}-(\d+)-/)?.[1] ?? i + 1) - 1,
                    charts.filter((c) => images.includes(c)),
                  )
                ) : (
                  <small key={n}>Chart pending sync</small>
                ),
              )}
            </div>
          )}
        </section>
      ))}
      {!!other.length && (
        <>
          <h3>
            {blocks.length ? "Other session charts" : "Session charts"} ·{" "}
            {other.length}
          </h3>
          <div className="yr-strip">
            {other.map((n) => thumb(n, names.indexOf(n)))}
          </div>
        </>
      )}
      {!!rows.length && (
        <>
          <header>
            <h3>Closed trades · {rows.length}</h3>
            <button
              type="button"
              aria-pressed={!split}
              onClick={() => layout(false)}
            >
              List
            </button>
            <button
              type="button"
              aria-pressed={split}
              onClick={() => {
                layout(true);
                select(active || rows[0].key!);
              }}
            >
              Split
            </button>
          </header>
          {rows.some((t) => t.estimated) && (
            <small>Matched fills · Estimated before fees</small>
          )}
          <div className={split ? "yr-split" : ""}>
            <div>{rows.map(card)}</div>
            {!store.locked &&
              split &&
              active &&
              rows.some((t) => t.key === active) && (
                <div>
                  <h3>Trade #{rows.findIndex((t) => t.key === active) + 1}</h3>
                  {editor(active)}
                </div>
              )}
          </div>
        </>
      )}
      {!store.locked && view && (
        <Viewer
          names={group.includes(view) ? group : names}
          first={view}
          store={store}
          close={() => open("")}
          active={to}
          trades={rows}
          select={(v) => {
            const [k, n] = v.split("\n");
            target(k);
            if (n) {
              select(k);
              link(k, n);
            }
          }}
        />
      )}
    </div>
  );
}
