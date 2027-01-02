import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { StatisticsOverview } from "@/components/dashboard/overview/StatisticsOverview";
import { onAccountsChange } from "@/lib/accounts";
import { loadTrades, type Trade } from "@/lib/trades";

export const Route = createFileRoute("/statistics")({
  head: () => ({
    meta: [
      { title: "Statistics — Realm" },
      { name: "description", content: "Your trading statistics." },
    ],
  }),
  component: StatisticsPage,
});

/** The chosen account's statistics. `dashboard-shell` gives the cards the dashboard's colours and corners. */
function StatisticsPage() {
  const [trades, setTrades] = useState<Trade[]>([]);
  useEffect(() => {
    const sync = () => setTrades(loadTrades(true)); // active-account scoped
    sync();
    window.addEventListener("ts-trades-change", sync);
    const offAcc = onAccountsChange(sync);
    return () => {
      window.removeEventListener("ts-trades-change", sync);
      offAcc();
    };
  }, []);

  return (
    <div className="dashboard-shell relative w-full overflow-x-clip">
      <div className="mx-auto w-full max-w-[80.5rem] px-4 py-6 sm:px-6 sm:py-8">
        <h1 className="mb-4 text-lg font-extrabold uppercase tracking-[0.01em]">Statistics</h1>
        <StatisticsOverview trades={trades} />
      </div>
    </div>
  );
}
