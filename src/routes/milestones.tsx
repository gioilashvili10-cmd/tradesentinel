import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { computeStats, type Achievement, type LevelInfo } from "@/lib/stats";
import { Lock, Sparkles, Trophy } from "lucide-react";

export const Route = createFileRoute("/milestones")({
  head: () => ({
    meta: [
      { title: "Milestones — Trade Sentinel" },
      {
        name: "description",
        content: "Trader level, XP, and unlockable achievements based on your journaling consistency.",
      },
    ],
  }),
  component: MilestonesPage,
});

function MilestonesPage() {
  const [stats, setStats] = useState<{ achievements: Achievement[]; levelInfo: LevelInfo } | null>(
    null,
  );

  useEffect(() => {
    const refresh = () => setStats(computeStats());
    refresh();
    window.addEventListener("stats-change", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("stats-change", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  if (!stats) return null;
  const { levelInfo, achievements } = stats;

  return (
    <div className="relative">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-50"
        style={{
          background:
            "radial-gradient(ellipse 60% 60% at 50% 0%, rgba(var(--theme-ui-rgb),0.12), transparent 70%)",
        }}
      />

      <div className="relative mx-auto max-w-5xl px-6 py-10">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md border border-primary/40 bg-primary/10 text-primary">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Milestones</h1>
            <p className="text-xs text-muted-foreground">
              Consistency compounds. Every entry earns you ground.
            </p>
          </div>
        </div>

        <Card className="border-border/60 bg-card/70 p-8 backdrop-blur">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-[0.3em] text-primary">
                Current Level · {levelInfo.level}
              </div>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight">{levelInfo.title}</h2>
            </div>
            <div className="text-right font-mono text-sm tabular-nums text-muted-foreground">
              <span className="font-semibold text-foreground">{levelInfo.xp}</span>
              <span> / {levelInfo.nextLevelAt} XP</span>
            </div>
          </div>
          <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-muted/50">
            <div
              className="h-full rounded-full bg-gradient-to-r from-primary to-primary/70 transition-all duration-700"
              style={{
                width: `${Math.max(4, levelInfo.progress * 100)}%`,
                boxShadow: "0 0 18px rgba(var(--theme-ui-rgb),0.55)",
              }}
            />
          </div>
        </Card>

        <div className="mt-10 mb-3 flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
            Achievements
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {achievements.map((a) => (
            <Card
              key={a.id}
              className={`relative overflow-hidden border p-5 backdrop-blur transition-colors ${
                a.unlocked
                  ? "border-primary/40 bg-primary/[0.04]"
                  : "border-border/60 bg-card/60"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border ${
                    a.unlocked
                      ? "border-primary/40 bg-primary/15 text-primary shadow-[0_0_24px_oklch(0.85_0.22_145/0.35)]"
                      : "border-border bg-muted/30 text-muted-foreground"
                  }`}
                >
                  {a.unlocked ? <Trophy className="h-5 w-5" /> : <Lock className="h-4 w-4" />}
                </div>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                    a.unlocked
                      ? "border-primary/40 bg-primary/15 text-primary"
                      : "border-border bg-muted/40 text-muted-foreground"
                  }`}
                >
                  {a.unlocked ? "Unlocked" : "Locked"}
                </span>
              </div>
              <div className="mt-4">
                <div className="text-base font-semibold tracking-tight">{a.title}</div>
                <div className="mt-1 text-xs text-muted-foreground">{a.description}</div>
              </div>
              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>Progress</span>
                  <span>
                    {a.current} / {a.target}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted/50">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      a.unlocked ? "bg-primary" : "bg-primary/50"
                    }`}
                    style={{ width: `${a.progress * 100}%` }}
                  />
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
