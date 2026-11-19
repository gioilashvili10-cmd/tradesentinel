import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { TradeGalaxy } from "@/components/galaxy/TradeGalaxy";
import { loadTrades, type Trade } from "@/lib/trades";
import { onAccountsChange } from "@/lib/accounts";

export const Route = createFileRoute("/galaxy")({
  head: () => ({
    meta: [
      { title: "Galaxy — Velocity" },
      { name: "description", content: "Your trades as a galaxy: every trade a star, every cluster an orbit around your account." },
    ],
  }),
  component: GalaxyPage,
});

function GalaxyPage() {
  const navigate = useNavigate();
  const [trades, setTrades] = useState<Trade[]>([]);
  useEffect(() => {
    const sync = () => setTrades(loadTrades(true));
    sync();
    window.addEventListener("ts-trades-change", sync);
    const off = onAccountsChange(sync);
    return () => { window.removeEventListener("ts-trades-change", sync); off(); };
  }, []);
  return (
    <div className="mx-auto max-w-[1500px] px-3 py-4 sm:px-6 sm:py-6">
      <div className="relative h-[calc(100dvh-7.5rem)] min-h-[520px] overflow-hidden rounded-3xl border border-white/[.07] bg-black">
        <TradeGalaxy trades={trades} onOpenTrade={(id) => navigate({ to: "/trade/$id", params: { id } })} />
      </div>
    </div>
  );
}
