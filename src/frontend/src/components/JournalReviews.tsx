import { useCallback, useEffect, useRef, useState } from "react";
import { loadFile } from "../lib/journalCloud";
import type { Session } from "../lib/sessions";
import { useJournal } from "./JournalSync";
import { type Review, TradeReview } from "./TradeReview";
export function JournalReviews({ day }: { day: Session }) {
  const journal = useJournal();
  const files = journal.files;
  const cache = useRef(new Map<string, Blob>());
  const listing = useRef(journal.listing);
  listing.current = journal.listing;
  const [history, set] = useState<Review[]>([]);
  const [error, fail] = useState(false);
  const read = useCallback(
    async (name: string) => {
      const b = cache.current.get(name);
      if (b) return b;
      const file = listing.current.find(([n]) => n === name);
      if (!file || !files) throw Error("File unavailable");
      const blob = await loadFile(files, file);
      if (name.endsWith(".json")) cache.current.set(name, blob);
      return blob;
    },
    [files],
  );
  const [ready, loaded] = useState(false);
  const [visible, show] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!.closest("details");
    const sync = () => show(!!el?.open);
    sync();
    el?.addEventListener("toggle", sync);
    return () => el?.removeEventListener("toggle", sync);
  }, []);
  useEffect(() => {
    if (!visible || !files) return;
    let active = true;
    const keys = new Set(day.pairs?.map((t) => t.key));
    Promise.all(
      journal.listing
        .filter(([n]) => /^review-[a-f0-9-]{36}\.json$/.test(n))
        .map(async ([n]) => JSON.parse(await (await read(n)).text()) as Review),
    )
      .then((rows) => {
        if (active) {
          set(rows.filter((r) => keys.has(r.key)));
          loaded(true);
          fail(false);
        }
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [visible, files, journal.listing, day.pairs, read]);
  async function add(name: string, blob: Blob) {
    if (
      !files ||
      !/^review-[a-f0-9-]{36}\.(image|json)$/.test(name) ||
      listing.current.some(([n]) => n === name)
    )
      throw Error("Invalid new file");
    const version = crypto.randomUUID();
    const count = Math.ceil(blob.size / 262144);
    for (let i = 0; i < count; i++)
      await files.pyChunk(
        name,
        version,
        BigInt(i),
        new Uint8Array(
          await blob.slice(i * 262144, (i + 1) * 262144).arrayBuffer(),
        ),
      );
    await files.pyCommit(name, version, "", BigInt(count));
    const check = await loadFile(files, [name, version, BigInt(count)]);
    const digest = async (b: Blob) =>
      String(
        new Uint8Array(
          await crypto.subtle.digest("SHA-256", await b.arrayBuffer()),
        ),
      );
    if ((await digest(check)) !== (await digest(blob)))
      throw Error("Upload verification failed");
    cache.current.set(name, blob);
  }
  return (
    <div ref={ref}>
      {error && (
        <p>Could not load saved versions. Reopen the journal before editing.</p>
      )}
      {
        <TradeReview
          key={JSON.stringify([
            journal.owner,
            day.date,
            day.pairs?.[0]?.key && JSON.parse(day.pairs[0].key)[0],
          ])}
          note={day.note}
          chartGroups={day.chartGroups}
          session={day.date}
          trades={day.pairs || []}
          images={visible ? day.images : []}
          store={{
            locked: !ready || !files || error || !visible,
            namespace: JSON.stringify([
              journal.owner,
              day.date,
              day.pairs?.[0]?.key && JSON.parse(day.pairs[0].key)[0],
            ]),
            read,
            add,
            history,
            refresh: () => window.dispatchEvent(new Event("py-review-refresh")),
          }}
        />
      }
    </div>
  );
}
