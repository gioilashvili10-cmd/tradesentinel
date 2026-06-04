import { useMemo } from "react";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { Activity } from "lucide-react";
import { Card } from "@/components/ui/card";
import { computePerformanceScore } from "@/lib/performance";
import type { Trade } from "@/lib/trades";

interface TooltipPayload {
  payload: { subject: string; value: number };
}

function RadarTooltip({ active, payload }: { active?: boolean; payload?: TooltipPayload[] }) {
  if (!active || !payload?.length) return null;
  const { subject, value } = payload[0].payload;
  return (
    <div
      className="rounded-md border border-primary/30 bg-[#0d0f0e] px-3 py-2 shadow-[0_0_24px_rgba(0,255,102,0.15)] transition-opacity"
      style={{ animation: "page-fade-in 150ms ease-out both" }}
    >
      <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
        {subject}
      </div>
      <div
        className="mt-0.5 font-mono text-lg font-bold tabular-nums text-primary"
        style={{ textShadow: "0 0 10px rgba(0,255,102,0.6)" }}
      >
        {value}
        <span className="ml-0.5 text-xs text-primary/70">%</span>
      </div>
    </div>
  );
}

export function PerformanceScore({ trades }: { trades: Trade[] }) {
  const { dimensions, score } = useMemo(() => computePerformanceScore(trades), [trades]);
  const data = dimensions.map((d) => ({ subject: d.label, value: Math.round(d.value) }));

  return (
    <Card className="relative overflow-hidden border-border/60 bg-card/80 p-6 backdrop-blur">
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/40 bg-primary/10 text-primary shadow-[0_0_24px_rgba(0,255,102,0.25)]">
          <Activity className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-lg font-semibold tracking-tight">Performance Score</h3>
          <p className="text-xs text-muted-foreground">Your trading metrics</p>
        </div>
      </div>

      <div className="rounded-lg border border-border/60 bg-background/40 p-3">
        <div className="radar-pulse h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={data} outerRadius="72%">
              <defs>
                <radialGradient id="radarFill" cx="50%" cy="50%" r="65%">
                  <stop offset="0%" stopColor="oklch(0.85 0.22 145)" stopOpacity={0.55} />
                  <stop offset="100%" stopColor="oklch(0.85 0.22 145)" stopOpacity={0.12} />
                </radialGradient>
              </defs>
              <PolarGrid stroke="rgba(0,255,102,0.22)" />
              <PolarAngleAxis
                dataKey="subject"
                tick={{ fill: "#e2e8f0", fontSize: 11, fontWeight: 600 }}
              />
              <PolarRadiusAxis
                angle={90}
                domain={[0, 100]}
                tick={false}
                axisLine={false}
              />
              <Tooltip content={<RadarTooltip />} cursor={{ stroke: "rgba(0,255,102,0.3)", strokeWidth: 1 }} />
              <Radar
                name="Score"
                dataKey="value"
                stroke="oklch(0.85 0.22 145)"
                fill="url(#radarFill)"
                fillOpacity={1}
                strokeWidth={2}
                dot={{ r: 3, fill: "oklch(0.85 0.22 145)" }}
                activeDot={{ r: 6, fill: "#00ff66", stroke: "#fff", strokeWidth: 1.5 }}
                isAnimationActive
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
          <div className="text-5xl font-semibold tracking-tight tabular-nums text-primary drop-shadow-[0_0_18px_rgba(0,255,102,0.45)]">
            {score.toFixed(2)}
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="h-3 w-6 rounded-full bg-primary shadow-[0_0_12px_rgba(0,255,102,0.6)]" />
            <span className="font-mono text-[10px] tracking-wider text-muted-foreground">
              0 · 25 · 50 · 75 · 100
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}
