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
  const [mounted, setMounted] = useState(false);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    setTrades(loadTrades());
    setHydrated(true);
    // trigger entry animation on next frame
    const raf = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (hydrated) saveTrades(trades);
  }, [trades, hydrated]);

  function handleCreated(created: Trade[]) {
    const next = [...created, ...trades];
    setTrades(next);
    saveTrades(next);
    const first = created[0];
    if (!first) return;
    setExiting(true);
    // brief fade-out, then replace so Back never returns to the form
    window.setTimeout(() => {
      navigate({ to: "/trade/$id", params: { id: first.id }, replace: true });
    }, 260);
  }

  const stateClasses = exiting
    ? "opacity-0 -translate-y-3 scale-[0.985]"
    : mounted
    ? "opacity-100 translate-y-0 scale-100"
    : "opacity-0 translate-y-4 scale-[0.985]";

  return (
    <div className="relative min-h-screen">
      {/* Ambient neon glow backdrop */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] opacity-70"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, rgba(0,255,102,0.10) 0%, rgba(0,255,102,0.03) 40%, transparent 70%)",
        }}
      />

      <div
        className={`relative mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 transition-all duration-500 ease-out ${stateClasses}`}
      >
        <div className="mb-8 flex items-center gap-3">
          <div className="relative flex h-12 w-12 items-center justify-center rounded-[14px] border border-primary/40 bg-primary/10 text-primary shadow-[0_0_28px_rgba(0,255,102,0.35)]">
            <span
              aria-hidden
              className="absolute inset-0 rounded-[14px] bg-primary/10 blur-md"
            />
            <PencilLine className="relative h-5 w-5 drop-shadow-[0_0_6px_rgba(0,255,102,0.7)]" />
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">
              Log Trade
            </h1>
            <p className="text-xs text-muted-foreground">
              Every entry sharpens your edge.
            </p>
          </div>
        </div>

        <Card
          className="relative overflow-hidden border-border/60 bg-card/70 p-6 backdrop-blur-xl sm:p-8"
          style={{
            boxShadow:
              "0 20px 60px -20px rgba(0,0,0,0.6), 0 0 40px -20px rgba(0,255,102,0.25)",
          }}
        >
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent"
          />
          <AddTradeForm
            onAdd={(t) => handleCreated([t])}
            onAddMulti={(many) => handleCreated(many)}
          />
        </Card>
      </div>
    </div>
  );
}
