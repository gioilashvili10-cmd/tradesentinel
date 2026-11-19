import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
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
  // Full-screen: rendered on <body>, just beneath the little island (z-10 shell); the rest of the chrome is hidden via html.galaxy-on.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.classList.add("galaxy-on");
    return () => { document.body.style.overflow = prev; document.documentElement.classList.remove("galaxy-on"); };
  }, []);
  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-[9] bg-black" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <TradeGalaxy trades={trades} onOpenTrade={(id) => navigate({ to: "/trade/$id", params: { id } })} onExit={() => navigate({ to: "/dashboard" })} />
    </div>,
    document.body,
  );
}
