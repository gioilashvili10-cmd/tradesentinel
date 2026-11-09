import { createFileRoute } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { BreathingExercise } from "@/components/zen/BreathingExercise";
import { CooldownTimer, PreTradeChecklist } from "@/components/zen/ZenTools";
import { Leaf, Sparkles } from "lucide-react";

export const Route = createFileRoute("/zen")({
  head: () => ({
    meta: [
      { title: "Zen Zone — Trade Sentinel" },
      {
        name: "description",
        content:
          "Guided 4-7-8 breathing and calm-down rituals for traders.",
      },
    ],
  }),
  component: ZenPage,
});

function ZenPage() {
  return (
    <div className="relative">
      <div
        className="zen-glow pointer-events-none absolute inset-x-0 top-0 h-[460px]"
        style={{
          background:
            "radial-gradient(ellipse 60% 60% at 50% 0%, rgba(var(--theme-ui-rgb),0.12), transparent 70%)",
        }}
      />

      <div className="relative mx-auto max-w-6xl px-6 py-10">
        <div className="zen-card-in mb-10 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 sm:flex sm:gap-3">
          <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-primary/40 bg-primary/10 text-primary"
            style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),calc(0.28*var(--glow)))" }}
          >
            <Leaf className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight">Zen Zone</h1>
            <p className="text-xs text-muted-foreground">
              Regulate your nervous system before you regulate the market.
            </p>
          </div>
          </div>
        </div>

        <div className="grid gap-6">
          <div className="grid gap-6 md:grid-cols-2">
            <Card className="dashboard-widget zen-card-in border-border/60 bg-card/70 p-6 backdrop-blur" style={{ animationDelay: "40ms" }}>
              <PreTradeChecklist />
            </Card>
            <Card className="dashboard-widget zen-card-in border-border/60 bg-card/70 p-6 backdrop-blur" style={{ animationDelay: "60ms" }}>
              <CooldownTimer />
            </Card>
          </div>
          <Card
            className="zen-card-in border-border/60 bg-card/70 p-8 backdrop-blur transition-shadow duration-500 hover:shadow-[0_0_60px_-20px_rgba(var(--theme-ui-rgb),calc(0.45*var(--glow)))]"
            style={{ animationDelay: "80ms" }}
          >
            <div className="mb-6 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
                Relaxation Breathing · 4 · 7 · 8
              </h2>
            </div>
            <BreathingExercise />
          </Card>
        </div>

      </div>
    </div>
  );
}
