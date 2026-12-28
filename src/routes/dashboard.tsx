import { createFileRoute } from "@tanstack/react-router";
import { DashboardBody } from "@/components/dashboard/DashboardBody";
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
    <>
      <DashboardBody trades={trades} />
      <TestIntroButton />
    </>
  );
}
