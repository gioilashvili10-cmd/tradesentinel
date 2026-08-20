import { createFileRoute } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BreathingExercise } from "@/components/zen/BreathingExercise";
import { startTiltLock, useTiltLock, formatRemaining } from "@/lib/tilt";
import { Leaf, ShieldAlert, Sparkles } from "lucide-react";

export const Route = createFileRoute("/zen")({
  head: () => ({
    meta: [
      { title: "Zen Zone — Trade Sentinel" },
      {
        name: "description",
        content:
          "Box breathing, calm-down rituals, and an emergency tilt circuit breaker for traders.",
      },
    ],
  }),
  component: ZenPage,
});

function ZenPage() {
  const { locked, remainingMs } = useTiltLock();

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
            style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),0.28)" }}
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

        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <Card
            className="zen-card-in border-border/60 bg-card/70 p-8 backdrop-blur transition-shadow duration-500 hover:shadow-[0_0_60px_-20px_rgba(var(--theme-ui-rgb),0.45)]"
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

          <Card
            className="zen-card-in flex flex-col justify-between border-destructive/30 bg-card/70 p-8 backdrop-blur"
            style={{ animationDelay: "180ms" }}
          >
            <div>
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-destructive" />
                <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
                  Circuit Breaker
                </h2>
              </div>
              <h3 className="mt-4 text-xl font-semibold tracking-tight">
                Feeling tilted or chasing the market?
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                One click locks the trading journal for{" "}
                <span className="font-semibold text-foreground">5 minutes</span>. Use the time to
                breathe, walk away, and let the impulse pass. Your edge depends on patience, not
                on the next trade.
              </p>
              <ul className="mt-5 space-y-2 text-xs text-muted-foreground">
                <li>· Blocks new trade entries instantly</li>
                <li>· Displays calming affirmations</li>
                <li>· Cannot be bypassed by refresh</li>
              </ul>
            </div>

            <div className="mt-8">
              {locked ? (
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-center">
                  <div className="text-[11px] uppercase tracking-widest text-muted-foreground">
                    Lock active
                  </div>
                  <div className="mt-1 font-mono text-3xl font-semibold tabular-nums text-primary">
                    {formatRemaining(remainingMs)}
                  </div>
                </div>
              ) : (
                <Button
                  onClick={() => startTiltLock()}
                  size="lg"
                  variant="destructive"
                  className="w-full gap-2 font-semibold transition-transform hover:scale-[1.02] active:scale-95"
                >
                  <ShieldAlert className="h-4 w-4" />
                  I Feel Tilted / FOMO
                </Button>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
