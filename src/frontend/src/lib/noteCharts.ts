export type NoteBlock = { text: string; charts: string[] };
type Revision = { time: number; value: string; ids: string[] };

// Only trust an append with a unique surviving heading. A full-device
// snapshot may carry every chart ever seen, so subtract previous IDs.
export function chartHistory(revisions: Revision[], note: string) {
  const seen = new Set<string>();
  const result = new Map<string, string[]>();
  let prior = "";
  for (const { value, ids } of [...revisions].sort((a, b) => a.time - b.time)) {
    const fresh = ids.filter((id) => !seen.has(id));
    for (const id of ids) seen.add(id);
    const extra = value.startsWith(prior)
      ? value.slice(prior.length).trim()
      : "";
    prior = value;
    if (!extra || !fresh.length) continue;
    if (
      extra.split(/\r?\n/).filter((l) => /^\d{2}:\d{2} ET · /.test(l)).length >
      1
    )
      continue;
    const heading = extra.split(/\r?\n/)[0].trim();
    if (
      !heading ||
      !/[·|]/.test(heading) ||
      note.split(/\r?\n/).filter((s) => s.trim() === heading).length !== 1
    )
      continue;
    const families = new Set(
      fresh.map((id) => id.match(/^(.+?-\d{8}-)(?:\d{4}-)?/)?.[0] || id),
    );
    if (families.size !== 1) continue;
    result.set(
      heading,
      fresh.sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
    );
  }
  return result;
}

export function pairCharts(
  note: string,
  session: string,
  images: string[],
  history?: Map<string, string[]>,
) {
  const date = session.replaceAll("-", "");
  const blocks: NoteBlock[] = [];
  const linked = new Set<string>();
  let batch: string[] = [];
  const lines = note.split(/\r?\n/);
  // The site may receive a single consolidated snapshot without Drive history.
  // Keep the label separate from the original text so mobile packets still match.
  let pinned = false;
  for (const raw of lines) {
    const ref = raw.match(
      /^Chart set · ([a-z]+(?:-[a-z]+)*) · (\d{2}:\d{2}(?:–\d{2}:\d{2})?|video)$/i,
    );
    if (ref) {
      const kind = ref[1].toLowerCase();
      const [start, end] = ref[2].replaceAll(":", "").split("–");
      const prefix =
        kind === "mobile" ? `mobile-${session}-` : `${kind}-${date}-`;
      const charts = images
        .filter((id) => {
          if (linked.has(id) || !id.startsWith(prefix)) return false;
          const code = id.slice(prefix.length).split("-")[0];
          if (start === "video") return /^chart\d+$/.test(code);
          return (
            /^\d{4}$/.test(code) && code >= start && code <= (end || start)
          );
        })
        .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
      for (const id of charts) linked.add(id);
      blocks.push({ text: "", charts });
      pinned = true;
      batch = [];
      continue;
    }
    if (pinned) {
      if (!raw.trim()) continue;
      pinned = false;
      blocks[blocks.length - 1].text += `${raw}\n`;
      continue;
    }
    const line = raw.trim();
    const group = history?.get(line);
    const clock = line.match(/^([01]\d|2[0-3]):([0-5]\d) ET · /);
    const old = line.match(
      /^[A-Za-z]+ \d+ \| (\d{1,2}):(\d{2}) ([ap])\.m\. ET \| [^\n]+ \| (?:PASS|Observation only)/,
    );
    const time = clock
      ? clock[1] + clock[2]
      : old
        ? String((Number(old[1]) % 12) + (old[3] === "p" ? 12 : 0)).padStart(
            2,
            "0",
          ) + old[2]
        : "";
    const range = line.match(/ · Charts? (\d+)(?:[–-](\d+))?(?: · |$)/i);
    let ids = group || [];
    if (group) {
      batch = group;
      if (group.every((id) => id.startsWith(`noon-${date}-`))) ids = [];
    } else if (range) {
      const start = Number(range[1]);
      const end = Number(range[2] || range[1]);
      ids = (
        batch.length
          ? batch
          : images.filter((id) => id.startsWith(`noon-${date}-`))
      )
        .filter((id) => {
          const n = Number(id.match(/^noon-\d{8}-(\d+)-/)?.[1]);
          return n >= start && n <= end;
        })
        .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    } else if (time) {
      batch = [];
      const matches = images.filter((id) =>
        ["mnq-pass", "pass", "observation", "mnq"].some((kind) =>
          id.startsWith(`${kind}-${date}-${time}-`),
        ),
      );
      if (
        new Set(matches.map((id) => id.split(`-${date}-`)[0])).size === 1 &&
        lines.filter((s) =>
          s
            .trim()
            .startsWith(
              old
                ? `${old[0].split(" ET |")[0]} ET |`
                : `${time.slice(0, 2)}:${time.slice(2)} ET · `,
            ),
        ).length === 1
      )
        ids = matches;
    }
    if (
      !blocks.length ||
      group ||
      time ||
      range ||
      /^VWAP \| .+reconciliation|^[A-Za-z]+ \d+ · [A-Z0-9]+ · VWAP/.test(line)
    ) {
      const charts = ids.filter((id) => images.includes(id) && !linked.has(id));
      for (const id of charts) linked.add(id);
      blocks.push({ text: "", charts });
    }
    blocks[blocks.length - 1].text += `${raw}\n`;
  }
  return blocks
    .map((b) => ({ ...b, text: b.text.trim() }))
    .filter((b) => b.text || b.charts.length);
}
