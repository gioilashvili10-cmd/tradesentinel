import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { AddTradeForm } from "@/components/journal/AddTradeForm";
import { loadTrades, saveTrades, type Trade } from "@/lib/trades";
import { PencilLine } from "lucide-react";

export const Route = createFileRoute("/log")({
  head: () => ({
    meta: [
      { title: "Log Trade — Trade Sentinel" },
      { name: "description", content: "Log a new trade." },
    ],
  }),
  component: LogTradePage,
});

function LogTradePage() {
  const navigate = useNavigate();
  const [trades, setTrades] = useState<Trade[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [exiting, setExiting] = useState(false);

  useEffect(() => { setTrades(loadTrades()); setHydrated(true); }, []);
  useEffect(() => { if (hydrated) saveTrades(trades); }, [trades, hydrated]);

  function handleCreated(created: Trade[]) {
    // Persist synchronously so the detail route can find it after navigation.
    const next = [...created, ...trades];
    setTrades(next);
    saveTrades(next);
    const first = created[0];
    if (!first) return;
    setExiting(true);
    // brief fade-out before route transition
    window.setTimeout(() => {
      navigate({ to: "/trade/$id", params: { id: first.id }, replace: true });
    }, 220);

  }

  return (
    <div
      className={`relative mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 transition-all duration-300 ${
        exiting ? "opacity-0 -translate-y-2" : "animate-fade-in opacity-100 translate-y-0"
      }`}
    >
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-primary/40 bg-primary/10 text-primary shadow-[0_0_24px_rgba(0,255,102,0.3)]">
          <PencilLine className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Log Trade</h1>
          <p className="text-xs text-muted-foreground">Every entry sharpens your edge.</p>
        </div>
      </div>

      <Card className="border-border/60 bg-card/80 p-6 backdrop-blur">
        <AddTradeForm
          onAdd={(t) => handleCreated([t])}
          onAddMulti={(many) => handleCreated(many)}
        />
      </Card>
    </div>
  );
}
