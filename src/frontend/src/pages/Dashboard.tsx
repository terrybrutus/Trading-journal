import { SyncedJournal } from "@/components/Overview";
import { useListTrades } from "@/hooks";
import { Link } from "@tanstack/react-router";
export function Dashboard() {
  const { data } = useListTrades({ sortBy: "dateDesc" } as any, 5n, 0n);
  return (
    <>
      <SyncedJournal mode="dashboard" />
      {!!data?.items.length && (
        <details className="py-extra">
          <summary>Recent website entries</summary>
          {data.items.map((t) => (
            <Link
              className="block py-2"
              key={String(t.id)}
              to="/trades/$tradeId"
              params={{ tradeId: t.id.toString() }}
            >
              {t.symbol} ·{" "}
              {new Date(Number(t.entryAtNs) / 1e6).toLocaleDateString()}
            </Link>
          ))}
        </details>
      )}
    </>
  );
}
