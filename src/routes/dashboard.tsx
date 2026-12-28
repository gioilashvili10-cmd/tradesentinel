import { createFileRoute } from "@tanstack/react-router";
import { GroupPnLCard } from "@/components/dashboard/GroupPnLCard";
import { DashboardOverview } from "@/components/dashboard/overview/DashboardOverview";
import { TestIntroButton } from "@/components/dashboard/TestIntroButton";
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

/** The big P&L figure (all accounts), then the chosen account in cards. */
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
    <div className="dashboard-shell relative w-full overflow-x-clip">
      <div className="sd-wide relative mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <section className="mb-8 rise-in" style={{ animationDelay: "60ms" }}>
          <GroupPnLCard />
        </section>

        <section className="sd-stretch mx-auto mb-10 w-full max-w-[77.5rem]">
          <DashboardOverview trades={trades} />
        </section>
      </div>
      <TestIntroButton />
    </div>
  );
}
