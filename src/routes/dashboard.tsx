import { createFileRoute } from "@tanstack/react-router";
import { GroupPnLCard } from "@/components/dashboard/GroupPnLCard";
import { MonthlyPnlCard } from "@/components/dashboard/MonthlyPnlCard";
import { useEffect, useState } from "react";
import { loadTrades, type Trade } from "@/lib/trades";
import { onAccountsChange } from "@/lib/accounts";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Realm" },
      { name: "description", content: "Institutional trading analytics dashboard." },
    ],
  }),
  component: Index,
});

/** The dashboard is being rebuilt from a clean slate: the Daily P&L figure and the monthly P&L card. */
function Index() {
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
    <div className="dashboard-shell relative w-full overflow-x-hidden">
      <div className="sd-wide relative mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <section className="mb-8 rise-in" style={{ animationDelay: "60ms" }}>
          <GroupPnLCard />
        </section>

        <section aria-label="Monthly P&L" className="sd-stretch mx-auto mb-10 w-full max-w-[37.5rem] rise-in" style={{ animationDelay: "100ms" }}>
          <MonthlyPnlCard trades={trades} />
        </section>
      </div>
    </div>
  );
}
