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
const sessions = use("lib/sessions.ts", {
  "./noteCharts": use("lib/noteCharts.ts"),
  "./journalCloud": cloud,
  "./performance": use("lib/performance.ts"),
});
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
const { SyncedJournal, ChallengeBalance } = use("components/Overview.tsx", {
  "../lib/restoreNotes": {},
  "./JournalReviews": use("components/JournalReviews.tsx", {
    "./JournalSync": { useJournal: () => state },
    "../lib/journalCloud": cloud,
    "./TradeReview": use("components/TradeReview.tsx", {
      "./review.css": {},
      "../lib/noteCharts": use("lib/noteCharts.ts"),
    }),
  }),
  "../lib/sessions": sessions,
  "../lib/performance": use("lib/performance.ts"),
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
assert.doesNotMatch(
  dash,
  /Extension history|Read-only|Session results|Manual entries stay/,
);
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

const other = {
  ...data,
  fields: {},
  trades: [
    [
      "py-tradovate-records/SECOND",
      [
        {
          id: "a",
          kind: "order",
          time: "2026-12-16 12:00:00",
          side: "Sell",
          qty: 3,
          symbol: "MNQZ6",
          price: 120,
          orderType: "Market",
          initialStop: 130,
          initialTarget: 100,
        },
        {
          id: "b",
          kind: "order",
          time: "2026-12-16 12:01:00",
          side: "Buy",
          qty: 3,
          symbol: "MNQZ6",
          price: 110,
        },
      ],
    ],
  ],
};
const first = JSON.parse(JSON.stringify(data));
first.trades[0][1].pop();
state.snapshots = [first, other];
assert.match(render("dashboard"), /Tradovate · SECOND/);
assert.match(render("journal"), /Sell 120 → Buy 110/);
assert.match(render("journal"), /\+\$60.00/);
assert.match(render("journal"), /Market · SL 130 · TP 100/);
global.sessionStorage.getItem = () => "Tradovate/TEST";
assert.doesNotMatch(render("journal"), /Sell 120/);
global.sessionStorage.getItem = () => "all";
assert.match(render("journal"), /Sell 120/);
assert.match(render("journal"), /Buy 100/);
const isolated = sessions.combined(sessions.sessions([first, other]));
const info = use("lib/performance.ts").performanceFor(isolated.days);
assert.deepEqual(
  info.trades.map((t) => t.pnl),
  [2, 60],
);
assert.equal(info.trades[1].qty, 3);
assert.equal(info.trades[1].entry, 120);
assert.equal(info.trades[1].exit, 110);
console.log(
  "Passed same-day auto, pinned, combined account isolation, pairing and prices",
);
const { restoreNotes } = use("lib/restoreNotes.ts", {
  "./journalCloud": cloud,
});
const contents = new Map();
const files = new Map();
const service = {
  pyList: async () => [...files.values()],
  pyChunk: async (_n, v, i, b) => contents.set(v + String(i), b),
  pyRead: async (_n, v, i) => contents.get(v + String(i)),
  pyCommit: async (n, v, p, count) => {
    assert.equal(p, "");
    assert(!files.has(n));
    files.set(n, [n, v, count]);
  },
};
async function verify(account, date, blob, n) {
  await assert.rejects(restoreNotes(service, "wrong", date, blob, () => {}));
  assert.equal(files.size, 0);
  for (let i = 0; i < 2; i++)
    await restoreNotes(service, account, date, blob, () => {});
  assert.equal(files.size, n + 1);
  console.log(
    "Verified private restore, account isolation and duplicate prevention",
    files.size,
  );
}
const demo = "Tradovate/LTE123456";
const date = "2025-02-03";
const entry = `py-day-note/${JSON.stringify([demo, date])}`;
const note = {
  fields: {
    [JSON.stringify([entry, ""])]: { device: "demo", time: 1, value: "Test" },
  },
};
verify(
  demo,
  date,
  new Blob([
    JSON.stringify({ note, charts: { example: { entry, bytes: "/9j/" } } }),
  ]),
  1,
);
const fixture = {
  trades: [
    [
      "py-tradovate-records/LTE123456",
      ["Buy", "Sell"].map((side, i) => ({
        kind: "order",
        symbol: "MGCG7",
        price: 100 - i,
        qty: 2,
        id: String(i),
        side,
        time: `${date} 11:0${i}:00`,
      })),
    ],
  ],
  fields: {},
  images: {},
};
const report = { value: 30, time: Date.parse(`${date}T14:00Z`), device: "a" };
fixture.fields[JSON.stringify(["py-lucid-daily/LTE123456", date])] = report;
fixture.fields[
  JSON.stringify([`py-journal-closed/${JSON.stringify(demo.split("/"))}`, date])
] = { value: -22, time: Date.parse(`${date}T17:00Z`), device: "b" };
const dayOf = () => sessions.sessions([fixture])[0].days[0];
assert.equal(dayOf().pnl, -22);
assert.equal(
  use("lib/performance.ts").performanceFor([dayOf()]).trades[0].pnl,
  -20,
);
report.time = Date.parse(`${date}T18:00Z`);
assert.equal(dayOf().pnl, 30);

const accountName = "Tradovate/LTE123456";
const card = (snapshots) =>
  renderToStaticMarkup(
    createElement(ChallengeBalance, { account: accountName, snapshots }),
  );
const modern = {
  challenges: {
    [accountName]: {
      balance: 50600,
      at: 1000,
      start: 50000,
      target: 3000,
      checked: 900,
      floor: 48400,
      floorAt: 950,
    },
  },
};
const older = {
  challenges: {
    [accountName]: { balance: 50100, at: 800, floor: 48300, floorAt: 800 },
  },
};
for (const markup of [card([modern, older]), card([older, modern])]) {
  for (const label of [
    "$50,600.00",
    "$50,000.00",
    "$3,000.00",
    "$2,400.00",
    "$48,400.00",
    "$2,200.00",
    "20.00%",
    "Last verified",
  ])
    assert(markup.includes(label), label);
}
assert(card([]).includes("Waiting for a saved balance"));
assert(
  !card([
    { challenges: { "Tradovate/LTE123457": modern.challenges[accountName] } },
  ]).includes("$50,600"),
);
console.log(
  "PASS all challenge metrics, missing data, older device, account isolation",
);

{
  const copy = structuredClone(other);
  const k = JSON.stringify([copy.trades[0][0], "a"]);
  const sample = {
    first: "2026-12-16 12:00:10",
    last: "2026-12-16 12:00:45",
    best: 90,
    worst: -30,
    count: 2,
  };
  const get = (a) =>
    use("lib/performance.ts").performanceFor(
      sessions.sessions([{ ...copy, excursions: { [k]: a } }])[0].days,
    ).trades[0];
  assert.equal(get([sample]).mfe, 15);
  assert.equal(get([sample]).mae, 5);
  assert.equal(
    get([{ ...sample, last: "2026-12-16 12:01:01" }]).mae,
    undefined,
  );
  assert.equal(get([]).mfe, undefined);
  assert.equal(get([{ ...sample, best: 3 }]).mfe, 10);
  console.log("PASS sampled short, fill boundary, missing observations");
}
