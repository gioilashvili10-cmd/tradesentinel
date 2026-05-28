import { useMemo } from "react";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
} from "recharts";
import { Activity } from "lucide-react";
import { Card } from "@/components/ui/card";
import { computePerformanceScore } from "@/lib/performance";
import type { Trade } from "@/lib/trades";

export function PerformanceScore({ trades }: { trades: Trade[] }) {
  const { dimensions, score } = useMemo(() => computePerformanceScore(trades), [trades]);
  const data = dimensions.map((d) => ({ subject: d.label, value: Math.round(d.value) }));

  return (
    <Card className="relative overflow-hidden border-border/60 bg-card/80 p-6 backdrop-blur">
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/40 bg-primary/10 text-primary shadow-[0_0_24px_oklch(0.85_0.22_145/0.25)]">
          <Activity className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-lg font-semibold tracking-tight">Performance Score</h3>
          <p className="text-xs text-muted-foreground">Your trading metrics</p>
        </div>
      </div>

      <div className="rounded-lg border border-border/60 bg-background/40 p-3">
        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={data} outerRadius="72%">
              <PolarGrid stroke="oklch(0.85 0.22 145 / 0.25)" />
              <PolarAngleAxis
                dataKey="subject"
                tick={{ fill: "hsl(var(--foreground))", fontSize: 11 }}
              />
              <PolarRadiusAxis
                angle={90}
                domain={[0, 100]}
                tick={false}
                axisLine={false}
              />
              <Radar
                name="Score"
                dataKey="value"
                stroke="oklch(0.85 0.22 145)"
                fill="oklch(0.85 0.22 145)"
                fillOpacity={0.25}
                strokeWidth={2}
                dot={{ r: 3, fill: "oklch(0.85 0.22 145)" }}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="mt-5 rounded-lg border border-border/60 bg-background/40 p-5">
        <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Your Performance Score
        </div>
        <div className="mt-2 flex items-end justify-between gap-3">
          <div className="text-5xl font-semibold tracking-tight tabular-nums text-primary drop-shadow-[0_0_18px_oklch(0.85_0.22_145/0.45)]">
            {score.toFixed(2)}
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="h-3 w-6 rounded-full bg-primary shadow-[0_0_12px_oklch(0.85_0.22_145/0.6)]" />
            <span className="font-mono text-[10px] tracking-wider text-muted-foreground">
              0 · 25 · 50 · 75 · 100
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}
