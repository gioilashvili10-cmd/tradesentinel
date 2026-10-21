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
import { Activity, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { computePerformanceScore } from "@/lib/performance";
import type { Trade } from "@/lib/trades";
import { useGlowK } from "@/lib/theme-preferences";

interface TooltipPayload {
  payload: { subject: string; value: number };
}

function RadarTooltip({ active, payload }: { active?: boolean; payload?: TooltipPayload[] }) {
  if (!active || !payload?.length) return null;
  const { subject, value } = payload[0].payload;
  return (
    <div
        className="rounded-md border border-primary/40 bg-card/95 px-3 py-2 shadow-[0_0_28px_rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))] backdrop-blur"
      style={{ animation: "page-fade-in 150ms ease-out both" }}
    >
      <div className="text-[10px] font-semibold uppercase tracking-widest text-primary/80">
        {subject}
      </div>
      <div
        className="metric-num neon-pos mt-0.5 font-mono text-lg font-bold tabular-nums"
      >
        {value}
        <span className="ml-0.5 text-xs">%</span>
      </div>
    </div>
  );
}

export function PerformanceScore({ trades }: { trades: Trade[] }) {
  const glowK = useGlowK();
  const { dimensions, score } = useMemo(() => computePerformanceScore(trades), [trades]);
  const data = dimensions.map((d) => ({ subject: d.label, value: Math.round(d.value) }));
  const pct = Math.max(0, Math.min(100, score));

  return (
    <Card className="dashboard-widget relative h-full overflow-hidden p-6">
      {/* Ambient auras */}
      <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-primary/15 blur-3xl goals-aura" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-primary/10 blur-3xl goals-aura-2" />
      {/* Scan line */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent goals-scan" />
      {/* Subtle grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(var(--theme-ui-rgb),0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(var(--theme-ui-rgb),0.4) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
          maskImage: "radial-gradient(ellipse at center, black 40%, transparent 80%)",
        }}
      data-theme-grid />

      <div className="relative mb-5 flex items-center gap-3">
        <div className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-primary/50 bg-primary/10 text-primary shadow-[0_0_28px_rgba(var(--theme-ui-rgb),calc(0.5*var(--glow)))] goals-icon-halo">
          <Activity className="h-5 w-5" />
          <span className="absolute inset-0 rounded-xl ring-1 ring-primary/40 goals-icon-pulse" />
        </div>
        <div>
          <h3 className="text-lg font-bold tracking-tight bg-gradient-to-r from-white via-primary/90 to-white bg-clip-text text-transparent">
            Performance Score
          </h3>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <Sparkles className="h-3 w-3 text-primary/70" />
            Your trading metrics
          </p>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-b from-background/40 to-primary/[0.04] p-3 shadow-[inset_0_0_30px_rgba(var(--theme-ui-rgb),calc(0.06*var(--glow)))]">
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-3xl goals-empty-glow" />
        <div className="radar-pulse relative h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={data} outerRadius="72%">
              <defs>
                <radialGradient id="radarFill" cx="50%" cy="50%" r="65%">
                  <stop offset="0%" stopColor="var(--theme-ui-accent)" stopOpacity={0.6} />
                  <stop offset="100%" stopColor="var(--theme-ui-accent)" stopOpacity={0.12} />
                </radialGradient>
                <filter id="radarGlow" x="-50%" y="-50%" width="200%" height="200%">
                  <feGaussianBlur stdDeviation="3" result="b" />
<feComponentTransfer in="b" result="bS"><feFuncA type="linear" slope={glowK} /></feComponentTransfer>
                  <feMerge>
                    <feMergeNode in="bS" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <PolarGrid stroke="rgba(var(--theme-ui-rgb),0.28)" />
              <PolarAngleAxis
                dataKey="subject"
                tick={{ fill: "var(--theme-text-accent, #e2e8f0)", fontSize: 11, fontWeight: 600 }}
              />
              <PolarRadiusAxis
                angle={90}
                domain={[0, 100]}
                tick={false}
                axisLine={false}
              />
              <Tooltip content={<RadarTooltip />} cursor={{ stroke: "rgba(var(--theme-ui-rgb),0.3)", strokeWidth: 1 }} />
              <Radar
                name="Score"
                dataKey="value"
                stroke="var(--theme-ui-accent)"
                fill="url(#radarFill)"
                fillOpacity={1}
                strokeWidth={2}
                dot={{ r: 3, fill: "var(--theme-ui-accent)" }}
                activeDot={{ r: 6, fill: "var(--theme-ui-accent)", stroke: "var(--theme-text-accent)", strokeWidth: 1.5 }}
                filter="url(#radarGlow)"
                isAnimationActive
              />

            </RadarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="relative mt-5 overflow-hidden rounded-xl border border-primary/25 bg-gradient-to-b from-background/40 to-primary/[0.04] p-5 shadow-[inset_0_0_30px_rgba(var(--theme-ui-rgb),calc(0.06*var(--glow)))]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent goals-scan" />
        <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary/80">
          Your Performance Score
        </div>
        <div className="mt-2 flex items-end justify-between gap-3">
          <div
            className="metric-num font-mono text-5xl font-extrabold tracking-tight tabular-nums text-primary"
            style={{ textShadow: "0 0 22px rgba(var(--theme-ui-rgb),calc(0.55*var(--glow)))" }}
          >
            {score.toFixed(2)}
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <div className="relative h-2 w-28 overflow-hidden rounded-full border border-primary/25 bg-background/60">
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-primary via-primary to-primary shadow-[0_0_14px_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]"
                style={{ width: `${pct}%` }}
              />
              <div
                className="pointer-events-none absolute inset-y-0 -left-full w-1/2 skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent"
                style={{ animation: "goalShine 2.4s ease-in-out infinite" }}
              />
            </div>
            <span className="font-mono text-[10px] tracking-[0.2em] text-muted-foreground">
              0 · 25 · 50 · 75 · 100
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}
