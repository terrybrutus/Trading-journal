// Run with node journal-view.test.cjs. No network or account required.
const ts = require("typescript");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { renderToStaticMarkup } = require("react-dom/server");
const { createElement } = require("react");
const use = (path, imports = {}) => {
  const js = ts.transpileModule(
    fs.readFileSync(`${__dirname}/src/${path}`, "utf8"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
  const out = {};
  new Function("require", "exports", js)(
    (key) => imports[key] ?? require(key),
    out,
  );
  return out;
};
const cloud = use("lib/journalCloud.ts", {
  "@caffeineai/core-infrastructure": {},
  "@icp-sdk/core/agent": {},
});
const sessions = use("lib/sessions.ts", { "./journalCloud": cloud });
const perf = use("components/Performance.tsx", {
  "../lib/performance": use("lib/performance.ts"),
});
global.sessionStorage = { getItem: () => null };
const data = {
  trades: [
    [
      "py-tradovate-records/TEST",
      ["Buy", "Sell"].map((side, i) => ({
        id: String(i),
        side,
        kind: "order",
        symbol: "MNQZ6",
        qty: 1,
        time: `2026-12-16 09:3${i}:00`,
        price: 100 + i,
      })),
    ],
  ],
  fields: {},
  images: {},
};
for (const [date, value] of [
  ["16", 22],
  ["17", -100],
  ["18", 0],
])
  data.fields[JSON.stringify(["py-lucid-daily/TEST", `2026-12-${date}`])] = {
    value,
    time: 1,
    device: "demo",
  };
const state = {
  owner: "demo",
  snapshots: [data, data],
  listing: [],
  status: "Synced",
  lastSync: 9,
  exportOnly: true,
};
const { SyncedJournal } = use("components/Overview.tsx", {
  "../lib/sessions": sessions,
  "./Performance": perf,
  "./JournalSync": { useJournal: () => state },
});
const render = (mode) =>
  renderToStaticMarkup(createElement(SyncedJournal, { mode }));
const dash = render("dashboard");
const journal = render("journal");
const analytics = render("analytics");
assert.match(dash, /-\$78.00/);
assert.match(dash, /\+\$22.00/);
assert.match(journal, /\$0.00/);
assert.match(dash, /Session calendar/);
assert.match(dash, /class="gain"><span>16<\/span>/);
assert.match(dash, /class="loss"><span>17<\/span>/);
assert.doesNotMatch(dash, /Extension history|Read-only|Session results|Manual entries stay/);
assert.match(dash, /disabled=""[^>]*title="Dec 18/);
assert.match(dash, /50%/);
assert.doesNotMatch(dash, /py-bars|Profit factor|Search journal/);
assert.match(journal, /Search journal/);
assert.match(journal, /2 fills/);
assert.match(journal, /2 total records/);
assert.match(analytics, /Profit factor/);
assert.doesNotMatch(analytics, /Session results/);
state.issue = "This site needs the journal service update.";
state.status = "RejectError: principal request id";
assert.match(render("journal"), /Showing saved data/);
state.snapshots = [];
assert.doesNotMatch(
  render("journal"),
  /RejectError|Waiting for saved sessions|Link this device/,
);
assert.match(render("journal"), /journal service update/);
state.snapshots = [data];
state.issue = undefined;
data.trades[0][1].push({
  id: "flat",
  kind: "pair",
  time: "2026-12-18 11:00:00",
  symbol: "MNQZ6",
  pnl: 0,
});
assert.match(render("dashboard"), /Dec 18/);
assert.match(render("dashboard"), /33%/);
console.log(
  "Passed dashboard, deduplication, journal, analytics and error screens",
);

const sample = {
  ...data,
  trades: [
    [
      "py-tradovate-records/LTE123456",
      [-1, 3, -2, -1, 3].map((q, i) => ({
        id: String(i),
        kind: "order",
        symbol: "MNQH7",
        side: q > 0 ? "Buy" : "Sell",
        qty: Math.abs(q),
        time: `2026-12-${i ? 17 : 16} 10:0${i}:00`,
      })),
    ],
  ],
  fields: {},
};
const today = sessions.sessions([sample])[0].days[0];
assert.equal(today.closed, 1);
assert.equal(today.openedTrades, 2);
