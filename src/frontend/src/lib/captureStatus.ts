import type { Session } from "./sessions";

export function captureStatus(days: Session[]) {
  let last = "";
  let pending = 0;
  for (const day of days) {
    for (const item of day.rows) {
      if (
        item.row.kind === "order" &&
        /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(item.stamp) &&
        item.stamp > last
      )
        last = item.stamp;
    }
    pending +=
      day.note.match(/^VWAP \| [^\n]* · Pending reconciliation\s*$/gm)
        ?.length ?? 0;
  }
  const status = last
    ? `Last saved order · ${last} ET`
    : "No timestamped orders saved";
  return pending
    ? `${status} · ${pending} pending trade ${pending === 1 ? "note" : "notes"}. P&L may be incomplete.`
    : status;
}
