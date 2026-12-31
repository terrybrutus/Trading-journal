import { loadConfig } from "@caffeineai/core-infrastructure";
import { Actor, HttpAgent, type Identity } from "@icp-sdk/core/agent";

export type Listing = [string, string, bigint][];
interface Files {
  pyList(): Promise<Listing>;
  pyRead(n: string, v: string, i: bigint): Promise<Uint8Array>;
  pyChunk(n: string, v: string, i: bigint, b: Uint8Array): Promise<void>;
  pyCommit(n: string, v: string, p: string, c: bigint): Promise<void>;
  pyRemoveImage(n: string, p: string): Promise<void>;
}
export async function journalFiles(identity: Identity) {
  const config = await loadConfig();
  const agent = HttpAgent.createSync({ identity, host: config.backend_host });
  return Actor.createActor<Files>(
    ({ IDL }) => {
      const t = IDL.Text;
      const n = IDL.Nat;
      const b = IDL.Vec(IDL.Nat8);
      return IDL.Service({
        pyList: IDL.Func([], [IDL.Vec(IDL.Tuple(t, t, n))], ["query"]),
        pyRead: IDL.Func([t, t, n], [b], ["query"]),
        pyChunk: IDL.Func([t, t, n, b], [], []),
        pyCommit: IDL.Func([t, t, t, n], [], []),
        pyRemoveImage: IDL.Func([t, t], [], []),
      });
    },
    { agent, canisterId: config.backend_canister_id },
  );
}
export async function loadFile(
  files: Files,
  [name, version, count]: Listing[number],
) {
  const parts: ArrayBuffer[] = [];
  for (let i = 0; i < Number(count); i++)
    parts.push(
      Uint8Array.from(await files.pyRead(name, version, BigInt(i))).buffer,
    );
  return new Blob(parts);
}
export async function fileRequest(
  files: Files,
  op: string,
  args: (string | number)[],
) {
  const [name, version, index, data] = args.map(String);
  if (op === "list")
    return (await files.pyList()).map(([n, v, c]) => [n, v, Number(c)]);
  if (
    !/^(review-[a-f0-9-]{36}\.json|device-[a-zA-Z0-9-]+\.json|[a-zA-Z0-9-]+\.image)$/.test(
      name,
    )
  )
    throw Error("Invalid journal file");
  switch (op) {
    case "read": {
      const bytes = await files.pyRead(name, version, BigInt(index));
      let raw = "";
      for (let i = 0; i < bytes.length; i += 8192)
        raw += String.fromCharCode(...bytes.slice(i, i + 8192));
      return btoa(raw);
    }
    case "chunk":
      return files.pyChunk(
        name,
        version,
        BigInt(index),
        Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
      );
    case "commit":
      return files.pyCommit(name, version, index, BigInt(data));
    case "remove":
      return files.pyRemoveImage(name, version);
    default:
      throw Error("Unknown journal operation");
  }
}
export type Sample = {
  first: string;
  last: string;
  best: number;
  worst: number;
  count: number;
};
export type Snapshot = {
  excursions?: Record<string, Sample[]>;
  challenges?: Record<
    string,
    {
      balance?: number;
      at?: number;
      session?: string;
      start?: number;
      target?: number;
      checked?: number;
      floor?: number;
      floorAt?: number;
    }
  >;
  fields: Record<
    string,
    { time: number; device: string; value: string | number }
  >;
  images: Record<string, { entry: string; deleted: boolean; type?: string }>;
  trades: [string, Record<string, Row> | Row[]][];
};
export type Row = {
  executionIds?: string[];
  commission?: number;
  samples?: Sample[];
  kind?: string;
  timeSource?: string;
  key?: string;
  id?: string;
  chart?: string;
  symbol?: string;
  qty?: number;
  side?: number | string;
  entry?: number;
  exit?: number;
  price?: number;
  buyPrice?: number;
  sellPrice?: number;
  pnl?: number;
  closed?: number;
  opened?: number;
  orderType?: string;
  initialStop?: number;
  initialTarget?: number;
  maePoints?: number;
  mfePoints?: number;
  time?: string;
  bought?: string;
  sold?: string;
};
export function renderEntries(snapshots: Snapshot[]) {
  const records = new Map<string, { account: string; row: Row }>();
  const fields = new Map<string, Snapshot["fields"][string]>();
  const images = new Map<string, Snapshot["images"][string]>();
  for (const s of snapshots) {
    for (const [account, rows] of s.trades) {
      if (account.startsWith("py-connections/")) continue;
      for (const r of Object.values(rows)) {
        if (r && (r.key || r.id)) {
          const id = JSON.stringify([account, r.key ?? r.id]);
          const old = records.get(id)?.row;
          // A second device may still have the rounded TradingView order.
          // Preserve the weighted Tradovate fills regardless of arrival order.
          const keepFills =
            account.startsWith("py-tradovate-records/") &&
            old?.kind === "order" && r.kind === "order" &&
            old.symbol === r.symbol && old.side === r.side && old.qty === r.qty &&
            Array.isArray(old.executionIds) && old.executionIds.length > 0 &&
            Number.isFinite(old.price) && !r.executionIds?.length;
          records.set(id, {
            account: account.slice(account.indexOf("/") + 1),
            row: {
              ...old,
              ...r,
              ...(keepFills ? {
                price: old.price,
                executionIds: old.executionIds,
                commission: old.commission,
                time: old.time,
                timeSource: old.timeSource,
              } : {}),
              samples: [
                ...(old?.samples ?? []),
                ...(Array.isArray(s.excursions?.[id]) ? s.excursions[id] : []),
              ],
            },
          });
        }
      }
    }
    for (const [key, row] of Object.entries(s.fields)) {
      const old = fields.get(key);
      if (
        !old ||
        row.time > old.time ||
        (row.time === old.time && row.device > old.device)
      )
        fields.set(key, row);
    }
    for (const [uid, row] of Object.entries(s.images))
      if (!images.get(uid)?.deleted) images.set(uid, row);
  }
  return { records, fields, images };
}
