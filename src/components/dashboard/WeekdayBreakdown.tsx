import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { weekdayBreakdown, type WeekdayStat } from "@/lib/performance";
import type { Trade } from "@/lib/trades";
import { useGlowK } from "@/lib/theme-preferences";

function fmt(n: number) {
  return `${n >= 0 ? "+" : "-"}$${Math.abs(n).toFixed(0)}`;
}

export function WeekdayBreakdown({ trades }: { trades: Trade[] }) {
  const glowK = useGlowK();
  const data = useMemo(() => weekdayBreakdown(trades), [trades]);
  const withData = data.filter((d) => d.count > 0);
  const best: WeekdayStat | null = withData.length
    ? withData.reduce((a, b) => (b.netPnL > a.netPnL ? b : a))
    : null;
  const worst: WeekdayStat | null = withData.length
    ? withData.reduce((a, b) => (b.netPnL < a.netPnL ? b : a))
    : null;

  return (
    <Card className="dashboard-widget weekday-breakdown-card group relative overflow-hidden p-5 sm:p-6">
      {/* ambient glow */}
      <div
        aria-hidden
        className="weekday-orb weekday-orb-a pointer-events-none absolute -top-28 left-1/4 h-80 w-80 rounded-full opacity-55 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(var(--theme-ui-rgb),0.45), rgba(var(--theme-ui-rgb),0.12) 36%, transparent 72%)" }}
      />
      <div
        aria-hidden
        className="weekday-orb weekday-orb-b pointer-events-none absolute -bottom-36 -right-20 h-80 w-80 rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(var(--theme-ui-rgb),0.34), rgba(var(--theme-ui-rgb),0.1) 38%, transparent 74%)" }}
      />
      <div
        aria-hidden
        className="weekday-scan pointer-events-none absolute inset-0 opacity-55"
        style={{
          background:
            "linear-gradient(115deg, transparent 0%, transparent 38%, rgba(var(--theme-ui-rgb),0.12) 48%, transparent 58%, transparent 100%)",
        }}
      />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent" />

      <div className="relative flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold tracking-tight">Weekday Breakdown</h3>
          <p className="text-[11px] text-muted-foreground">Net P/L and win rate by day</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <DayBadge
            tone="best"
            label="Best Trading Day"
            day={best ? best.day : "—"}
            pnl={best ? fmt(best.netPnL) : ""}
          />
          <DayBadge
            tone="worst"
            label="Worst Trading Day"
            day={worst ? worst.day : "—"}
            pnl={worst ? fmt(worst.netPnL) : ""}
            profitable={worst ? worst.netPnL >= 0 : false}
          />
        </div>
      </div>

      <div className="relative mt-4 grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="chart-shell h-[240px] rounded-lg border border-primary/25 bg-background/60 p-2 shadow-[inset_0_0_52px_rgba(var(--theme-ui-rgb),calc(0.07*var(--glow))),0_0_38px_rgba(var(--theme-ui-rgb),calc(0.05*var(--glow)))] transition-all duration-500 hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-[inset_0_0_80px_rgba(var(--theme-ui-rgb),calc(0.15*var(--glow))),0_0_46px_rgba(var(--theme-ui-rgb),calc(0.12*var(--glow)))]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 10, right: 8, left: -8, bottom: 4 }}>
              <defs>
                <linearGradient id="wbGreen" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="color-mix(in srgb, var(--theme-ui-accent) 45%, white)" stopOpacity={1} />
                  <stop offset="18%" stopColor="var(--theme-ui-accent)" stopOpacity={1} />
                  <stop offset="100%" stopColor="var(--theme-ui-accent)" stopOpacity={0.42} />
                </linearGradient>
                <linearGradient id="wbRed" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="color-mix(in srgb, var(--theme-neg-accent) 45%, white)" stopOpacity={1} />
                  <stop offset="22%" stopColor="var(--theme-neg-accent)" stopOpacity={1} />
                  <stop offset="100%" stopColor="var(--theme-neg-accent)" stopOpacity={0.38} />
                </linearGradient>
                <filter id="wbGlow" x="-50%" y="-50%" width="200%" height="200%">
                  <feGaussianBlur stdDeviation="5" result="blur" />
<feComponentTransfer in="blur" result="blurS"><feFuncA type="linear" slope={glowK} /></feComponentTransfer>
                  <feMerge>
                    <feMergeNode in="blurS" />
                    <feMergeNode in="blurS" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
                <filter id="wbHotGlow" x="-80%" y="-80%" width="260%" height="260%">
                  <feGaussianBlur stdDeviation="8" result="blur" />
<feComponentTransfer in="blur" result="blurS"><feFuncA type="linear" slope={glowK} /></feComponentTransfer>
                  <feMerge>
                    <feMergeNode in="blurS" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.065)" vertical={false} strokeDasharray="3 8" />
              <XAxis dataKey="day" tick={{ fill: "var(--foreground)", fontSize: 12, fontWeight: 700 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 11, fontWeight: 700 }} axisLine={false} tickLine={false} width={42} />
              <Tooltip
                content={<PnlTooltip />}
                cursor={{ fill: "rgba(var(--theme-ui-rgb),0.12)" }}
              />
              <Bar dataKey="netPnL" radius={[8, 8, 0, 0]} fill="rgba(var(--theme-ui-rgb),0.12)" filter="url(#wbHotGlow)" animationDuration={1050} animationEasing="ease-out" barSize={42}>
                {data.map((d, i) => (
                  <Cell key={`glow-${i}`} fill={d.netPnL >= 0 ? "rgba(var(--theme-ui-rgb),0.22)" : "rgba(var(--theme-neg-rgb),0.2)"} />
                ))}
              </Bar>
              <Bar dataKey="netPnL" radius={[6, 6, 0, 0]} filter="url(#wbGlow)" animationDuration={900} animationEasing="ease-out">
                {data.map((d, i) => (
                  <Cell key={i} fill={d.netPnL >= 0 ? "url(#wbGreen)" : "url(#wbRed)"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="chart-shell rounded-lg border border-primary/25 bg-background/60 p-3 shadow-[inset_0_0_52px_rgba(var(--theme-ui-rgb),calc(0.07*var(--glow))),0_0_38px_rgba(var(--theme-ui-rgb),calc(0.05*var(--glow)))] transition-all duration-500 hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-[inset_0_0_80px_rgba(var(--theme-ui-rgb),calc(0.15*var(--glow))),0_0_46px_rgba(var(--theme-ui-rgb),calc(0.12*var(--glow)))]">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            <span>Win Rate %</span>
            <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-primary shadow-[0_0_16px_rgba(var(--theme-ui-rgb),calc(0.18*var(--glow)))]">Live</span>
          </div>
          <div className="h-[180px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 12, right: 8, left: -16, bottom: 4 }}>
                <defs>
                  <linearGradient id="wbLine" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="var(--theme-ui-accent)" stopOpacity={0.6} />
                    <stop offset="50%" stopColor="var(--theme-ui-accent)" stopOpacity={1} />
                    <stop offset="100%" stopColor="var(--theme-ui-accent)" stopOpacity={0.6} />
                  </linearGradient>
                  <filter id="wbLineGlow" x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="4" result="blur" />
<feComponentTransfer in="blur" result="blurS"><feFuncA type="linear" slope={glowK} /></feComponentTransfer>
                    <feMerge>
                      <feMergeNode in="blurS" />
                      <feMergeNode in="blurS" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.065)" vertical={false} strokeDasharray="3 8" />
                <XAxis dataKey="day" tick={{ fill: "var(--foreground)", fontSize: 10, fontWeight: 700 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fill: "var(--muted-foreground)", fontSize: 10, fontWeight: 700 }} axisLine={false} tickLine={false} width={28} />
                <Tooltip
                  content={<WinRateTooltip />}
                  cursor={{ stroke: "rgba(var(--theme-ui-rgb),0.3)", strokeWidth: 1 }}
                />
                <Line
                  type="monotone"
                  dataKey="winRate"
                  stroke="url(#wbLine)"
                  strokeWidth={3.2}
                  filter="url(#wbLineGlow)"
                  dot={{ r: 4, fill: "var(--theme-ui-accent)", stroke: "var(--background)", strokeWidth: 2 }}
                  activeDot={{ r: 7, fill: "color-mix(in srgb, var(--theme-ui-accent) 45%, white)", stroke: "rgba(var(--theme-ui-rgb),0.45)", strokeWidth: 6 }}
                  animationDuration={1100}
                  animationEasing="ease-out"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      <style>{`
        .weekday-breakdown-card::before {
          content: "";
          position: absolute;
          inset: 0;
          pointer-events: none;
          background-image: linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.028) 1px, transparent 1px);
          background-size: 42px 42px;
          mask-image: radial-gradient(circle at 65% 18%, black, transparent 74%);
        }
        :where(html.no-grid) .weekday-breakdown-card::before { background-image: none; }

        .weekday-orb-a { animation: weekdayFloatA 6.5s ease-in-out infinite; }
        .weekday-orb-b { animation: weekdayFloatB 7.5s ease-in-out infinite; }
        .weekday-scan { animation: weekdayScan 5.5s ease-in-out infinite; transform: translateX(-55%); }
        .chart-shell { position: relative; overflow: hidden; }
        .chart-shell::after {
          content: "";
          position: absolute;
          inset: 0;
          pointer-events: none;
          background: radial-gradient(circle at var(--x, 70%) var(--y, 18%), rgba(var(--theme-ui-rgb),0.18), transparent 34%);
          opacity: 0;
          transition: opacity 450ms ease;
        }
        .chart-shell:hover::after { opacity: 1; }
        @keyframes weekdayFloatA {
          0%, 100% { transform: translate3d(0, 0, 0) scale(1); opacity: .42; }
          50% { transform: translate3d(34px, 12px, 0) scale(1.12); opacity: .68; }
        }
        @keyframes weekdayFloatB {
          0%, 100% { transform: translate3d(0, 0, 0) scale(1); opacity: .34; }
          50% { transform: translate3d(-28px, -18px, 0) scale(1.1); opacity: .58; }
        }
        @keyframes weekdayScan {
          0%, 22% { transform: translateX(-68%); opacity: 0; }
          44% { opacity: .62; }
          72%, 100% { transform: translateX(68%); opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .weekday-orb-a, .weekday-orb-b, .weekday-scan { animation: none; }
        }
      `}</style>
    </Card>
  );
}

type TooltipPayload = Array<{ value?: number | string; payload?: WeekdayStat }>;

function PnlTooltip({ active, payload, label }: { active?: boolean; payload?: TooltipPayload; label?: string }) {
  if (!active || !payload?.length) return null;
  const value = Number(payload[0]?.value ?? 0);
  const stat = payload[0]?.payload;
  const isProfit = value >= 0;

  return (
    <div className="rounded-lg border border-primary/45 bg-background/95 px-4 py-3 text-foreground shadow-[0_0_34px_rgba(var(--theme-ui-rgb),calc(0.28*var(--glow)))] backdrop-blur-xl">
      <div className="mb-2 flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-primary shadow-[0_0_14px_rgba(var(--theme-ui-rgb),calc(0.9*var(--glow)))]" />
        <span className="text-sm font-extrabold text-foreground">{label}</span>
      </div>
      <div className="text-[10px] font-bold uppercase tracking-widest text-primary/80">Net P/L</div>
      <div className={`font-mono text-xl font-extrabold tracking-tight ${isProfit ? "text-primary" : "text-destructive"}`}>
        {fmt(value)}
      </div>
      {stat ? <div className="mt-1 text-[11px] font-semibold text-muted-foreground">{stat.count} trades • {stat.winRate.toFixed(0)}% WR</div> : null}
    </div>
  );
}

function WinRateTooltip({ active, payload, label }: { active?: boolean; payload?: TooltipPayload; label?: string }) {
  if (!active || !payload?.length) return null;
  const value = Number(payload[0]?.value ?? 0);
  const stat = payload[0]?.payload;

  return (
    <div className="rounded-lg border border-primary/45 bg-background/95 px-4 py-3 text-foreground shadow-[0_0_34px_rgba(var(--theme-ui-rgb),calc(0.28*var(--glow)))] backdrop-blur-xl">
      <div className="mb-2 flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-primary shadow-[0_0_14px_rgba(var(--theme-ui-rgb),calc(0.9*var(--glow)))]" />
        <span className="text-sm font-extrabold text-foreground">{label}</span>
      </div>
      <div className="text-[10px] font-bold uppercase tracking-widest text-primary/80">Win Rate</div>
      <div className="font-mono text-xl font-extrabold tracking-tight text-primary">{value.toFixed(0)}%</div>
      {stat ? <div className="mt-1 text-[11px] font-semibold text-muted-foreground">{stat.count} trades • {fmt(stat.netPnL)} net</div> : null}
    </div>
  );
}

function DayBadge({
  tone,
  label,
  day,
  pnl,
  profitable = false,
}: {
  tone: "best" | "worst";
  label: string;
  day: string;
  pnl: string;
  /** Worst day that still made money: weakest, but not a loss — shown amber instead of red. */
  profitable?: boolean;
}) {
  const isBest = tone === "best";
  const isAmber = !isBest && profitable;
  const box = isBest
    ? "border-primary/50 bg-primary/10 shadow-[0_0_18px_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))]"
    : isAmber
      ? "border-amber-400/45 bg-amber-400/10 shadow-[0_0_16px_rgba(251,191,36,calc(0.22*var(--glow)))]"
      : "border-destructive/50 bg-destructive/10 shadow-[0_0_14px_rgba(var(--theme-neg-rgb),calc(0.25*var(--glow)))]";
  const iconCls = isBest ? "text-primary" : isAmber ? "text-amber-400" : "text-destructive";
  const labelCls = isBest ? "text-primary/80" : isAmber ? "text-amber-400/90" : "text-destructive/80";
  return (
    <div className={`flex items-center gap-2 rounded-md border px-3 py-1.5 ${box}`}>
      {isBest ? <ArrowUpRight className={`h-4 w-4 ${iconCls}`} /> : <ArrowDownRight className={`h-4 w-4 ${iconCls}`} />}
      <div>
        <div className={`text-[9px] font-semibold uppercase tracking-widest ${labelCls}`}>{label}</div>
        <div className="text-sm font-bold text-foreground">
          {day} <span className="font-mono text-xs text-foreground/70">{pnl}</span>
        </div>
      </div>
    </div>
  );
}
