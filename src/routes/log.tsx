import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { AddTradeForm } from "@/components/journal/AddTradeForm";
import { loadTrades, saveTrades, type Trade } from "@/lib/trades";
import { getActiveAccountId } from "@/lib/accounts";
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
  const [trades, setTrades] = useState<Trade[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => { setTrades(loadTrades()); setHydrated(true); }, []);
  useEffect(() => { if (hydrated) saveTrades(trades); }, [trades, hydrated]);

  return (
    <div className="relative mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-primary/40 bg-primary/10 text-primary shadow-[0_0_24px_rgba(0,255,102,0.3)]">
          <PencilLine className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Log Trade</h1>
          <p className="text-xs text-muted-foreground">Every entry sharpens your edge.</p>
        </div>
      </div>

      <Card className="border-border/60 bg-card/80 p-6 backdrop-blur">
        <AddTradeForm
          onAdd={(t) => {
            const withAcc: Trade = { ...t, accountId: getActiveAccountId() ?? undefined };
            setTrades((prev) => [withAcc, ...prev]);
          }}
        />
      </Card>
    </div>
  );
}
