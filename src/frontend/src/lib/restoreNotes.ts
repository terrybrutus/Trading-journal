import {
  type Snapshot,
  type journalFiles,
  loadFile,
  renderEntries,
} from "./journalCloud";
type Files = Awaited<ReturnType<typeof journalFiles>>;
const digest = async (b: Blob) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", await b.arrayBuffer()),
    ),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
export async function restoreNotes(
  files: Files,
  account: string,
  day: string,
  backup: Blob,
  progress: (s: string) => void,
) {
  if (backup.size > 32000000) throw Error("Backup too large");
  const { note, charts } = JSON.parse(await backup.text()) as {
    note: Snapshot;
    charts: Record<string, { entry: string; bytes: string }>;
  };
  const entry = `py-day-note/${JSON.stringify([account, day])}`;
  const key = JSON.stringify([entry, ""]);
  const tags = JSON.stringify([`${entry}/tags`, ""]);
  if (
    !note.fields[key] ||
    !Object.entries(note.fields).every(
      ([k, r]) =>
        (k === key || k === tags) &&
        Number.isSafeInteger(r.time) &&
        typeof r.device === "string" &&
        typeof r.value === "string",
    )
  )
    throw Error("Wrong day or account");
  const list = await files.pyList();
  const current = renderEntries(
    await Promise.all(
      list
        .filter(([n]) => /^device-[a-z0-9-]+\.json$/i.test(n))
        .map(async (f) => JSON.parse(await (await loadFile(files, f)).text())),
    ),
  );
  for (const [k, r] of Object.entries(note.fields)) {
    const prior = current.fields.get(k);
    if (
      prior &&
      prior.value !== r.value &&
      (prior.time >= r.time ||
        (k === key && !String(r.value).includes(String(prior.value).trim())))
    )
      throw Error("Review conflicting notes before restoring");
  }
  const body: Snapshot & { version: number } = {
    version: 1,
    trades: [],
    fields: note.fields,
    images: {},
  };
  const pending = new Map<string, Blob>();
  for (const [id, item] of Object.entries(charts)) {
    const old = current.images.get(id);
    if (
      !/^[a-z0-9-]{1,112}$/i.test(id) ||
      item.entry !== entry ||
      (old && (old.deleted || old.entry !== entry))
    )
      throw Error("Image conflict");
    const bytes = Uint8Array.from(atob(item.bytes), (c) => c.charCodeAt(0));
    const type =
      bytes[0] === 255 && bytes[1] === 216
        ? "image/jpeg"
        : bytes[0] === 137 && bytes[1] === 80
          ? "image/png"
          : "";
    if (!type) throw Error("Unsupported chart");
    body.images[id] = { entry, deleted: false, type };
    pending.set(`${id}.image`, new Blob([bytes], { type }));
  }
  const manifest = new Blob([JSON.stringify(body)]);
  pending.set(`device-restore-${await digest(manifest)}.json`, manifest);
  let done = 0;
  for (const [name, b] of pending) {
    progress(`Verifying journal files · ${++done}/${pending.size}`);
    const known = list.find(([n]) => n === name);
    const version = crypto.randomUUID();
    const count = Math.ceil(b.size / 262144);
    if (!known) {
      for (let i = 0; i < count; i++)
        await files.pyChunk(
          name,
          version,
          BigInt(i),
          new Uint8Array(
            await b.slice(i * 262144, (i + 1) * 262144).arrayBuffer(),
          ),
        );
      await files.pyCommit(name, version, "", BigInt(count));
    }
    if (
      (await digest(
        await loadFile(files, known ?? [name, version, BigInt(count)]),
      )) !== (await digest(b))
    )
      throw Error("Verification failed");
  }
}
