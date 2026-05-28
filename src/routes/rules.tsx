import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { ListChecks, RotateCcw } from "lucide-react";
import { recordRulesCompletedToday } from "@/lib/stats";

export const Route = createFileRoute("/rules")({
  head: () => ({
    meta: [
      { title: "Pre-Market Rules — Trade Sentinel" },
      {
        name: "description",
        content: "Daily-resetting trading discipline checklist for pre-market preparation.",
      },
    ],
  }),
  component: RulesPage,
});

const RULES = [
  {
    id: "calendar",
    title: "Checked high-impact economic calendar events for the day?",
    desc: "FOMC, CPI, NFP, earnings — know what could move your market.",
  },
  {
    id: "bias",
    title: "Defined daily bias and key liquidity levels?",
    desc: "Direction, HTF structure, draw on liquidity, killzones.",
  },
  {
    id: "risk",
    title: "Accepted maximum dollar loss risk for the day?",
    desc: "A specific number. Hit it and you stop. No exceptions.",
  },
  {
    id: "patience",
    title: "Committed to waiting for a valid setup?",
    desc: "No A+ confluence, no execution. Boredom is not a setup.",
  },
] as const;

const KEY = "trading-journal-rules-v1";

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

interface Stored {
  date: string;
  checked: Record<string, boolean>;
}

function load(): Stored {
  if (typeof window === "undefined") return { date: todayKey(), checked: {} };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { date: todayKey(), checked: {} };
    const parsed = JSON.parse(raw) as Stored;
    if (parsed.date !== todayKey()) return { date: todayKey(), checked: {} };
    return parsed;
  } catch {
    return { date: todayKey(), checked: {} };
  }
}

function RulesPage() {
  const [state, setState] = useState<Stored>({ date: todayKey(), checked: {} });
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setState(load());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) localStorage.setItem(KEY, JSON.stringify(state));
  }, [state, hydrated]);

  const completed = useMemo(
    () => RULES.filter((r) => state.checked[r.id]).length,
    [state],
  );
  const pct = Math.round((completed / RULES.length) * 100);

  useEffect(() => {
    if (hydrated && completed === RULES.length) {
      recordRulesCompletedToday();
    }
  }, [hydrated, completed]);

  function toggle(id: string) {
    setState((s) => ({
      date: todayKey(),
      checked: { ...s.checked, [id]: !s.checked[id] },
    }));
  }

  function reset() {
    setState({ date: todayKey(), checked: {} });
  }

  return (
    <div className="relative">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-50"
        style={{
          background:
            "radial-gradient(ellipse 60% 60% at 50% 0%, oklch(0.85 0.22 145 / 0.10), transparent 70%)",
        }}
      />

      <div className="relative mx-auto max-w-3xl px-6 py-10">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md border border-primary/40 bg-primary/10 text-primary">
            <ListChecks className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Pre-Market Rules</h1>
            <p className="text-xs text-muted-foreground">
              Resets every day. The market rewards repetition of the right things.
            </p>
          </div>
        </div>

        <Card className="border-border/60 bg-card/70 p-6 backdrop-blur">
          <div className="mb-6">
            <div className="mb-2 flex items-baseline justify-between">
              <div className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground">
                Daily Progress
              </div>
              <div className="font-mono text-sm tabular-nums">
                <span className="font-semibold text-foreground">{completed}</span>
                <span className="text-muted-foreground"> / {RULES.length}</span>
                <span className="ml-2 text-primary">{pct}%</span>
              </div>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted/50">
              <div
                className="h-full rounded-full bg-primary transition-all duration-500"
                style={{
                  width: `${pct}%`,
                  boxShadow: "0 0 16px oklch(0.85 0.22 145 / 0.5)",
                }}
              />
            </div>
          </div>

          <ul className="space-y-3">
            {RULES.map((r) => {
              const checked = !!state.checked[r.id];
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => toggle(r.id)}
                    className={`flex w-full items-start gap-4 rounded-lg border p-4 text-left transition-all ${
                      checked
                        ? "border-primary/40 bg-primary/5"
                        : "border-border/60 bg-muted/20 hover:border-primary/30 hover:bg-muted/30"
                    }`}
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => toggle(r.id)}
                      className="mt-0.5"
                    />
                    <div className="flex-1">
                      <div
                        className={`text-sm font-medium ${
                          checked ? "text-foreground" : "text-foreground"
                        }`}
                      >
                        {r.title}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">{r.desc}</div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-6 flex items-center justify-between text-xs text-muted-foreground">
            <span>Auto-resets at midnight local time.</span>
            <Button variant="ghost" size="sm" onClick={reset} className="gap-2">
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
