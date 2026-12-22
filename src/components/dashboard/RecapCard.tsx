import { forwardRef } from "react";
import { fmtMoney } from "@/lib/format";

export interface RecapStats {
  periodLabel: string;
  rangeLabel: string;
  netPnl: number;
  winRate: number;
  trades: number;
  wins: number;
  losses: number;
  avgRR: number;
  bestDayLabel: string;
  bestDayPnl: number;
  dayStreak: number;
  /** Chronological buckets rendered as a bar strip. */
  bars: Array<{ label: string; value: number }>;
}

interface Props extends RecapStats {
  displayName: string;
  handle: string;
}

/**
 * 1080x1350 recap card for Twitter / Discord. Uses inline styles because
 * html-to-image rasterises this node outside the normal cascade.
 */
export const RecapCard = forwardRef<HTMLDivElement, Props>(function RecapCard(
  {
    displayName,
    handle,
    periodLabel,
    rangeLabel,
    netPnl,
    winRate,
    trades,
    wins,
    losses,
    avgRR,
    bestDayLabel,
    bestDayPnl,
    dayStreak,
    bars,
  },
  ref,
) {
  const positive = netPnl >= 0;
  const glow = positive ? "rgba(var(--theme-ui-rgb),0.55)" : "rgba(255,80,80,0.55)";
  const numColor = positive ? "#00ff88" : "#ff6262";
  const peak = Math.max(1, ...bars.map((b) => Math.abs(b.value)));

  return (
    <div
      ref={ref}
      style={{
        width: 1080,
        height: 1350,
        background: "#050708",
        position: "relative",
        overflow: "hidden",
        fontFamily: "'Space Grotesk','Plus Jakarta Sans','Inter',system-ui,sans-serif",
        color: "#f5fff8",
        padding: 72,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(60% 45% at 50% 40%, rgba(var(--theme-ui-rgb),0.20), transparent 70%), radial-gradient(30% 20% at 12% 10%, rgba(var(--theme-ui-rgb),0.08), transparent 70%)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "linear-gradient(rgba(var(--theme-ui-rgb),0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(var(--theme-ui-rgb),0.05) 1px, transparent 1px)",
          backgroundSize: "3.75rem 3.75rem",
          maskImage: "radial-gradient(closest-side, black, transparent 82%)",
          pointerEvents: "none",
        }}
        data-theme-grid
      />

      {/* Header */}
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 18 }}>
        <div
          style={{
            width: 60,
            height: 60,
            borderRadius: 16,
            background: "linear-gradient(135deg, var(--theme-ui-accent), #0d3d24)",
            display: "grid",
            placeItems: "center",
            boxShadow: `0 0 32px ${glow}`,
          }}
        >
          <svg width="30" height="30" viewBox="0 0 32 32" fill="none">
            <path d="M16 6 L26 11 V18 C26 23 21 27 16 28 C11 27 6 23 6 18 V11 Z" stroke="#050708" strokeWidth="3" strokeLinejoin="round" />
            <path d="M11 16 L15 20 L22 13" stroke="#050708" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </svg>
        </div>
        <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          <div style={{ fontSize: "1.875rem", fontWeight: 800, letterSpacing: "-0.02em" }}>Realm</div>
          <div style={{ fontSize: "0.9375rem", color: "#7ee8a8", fontWeight: 700, letterSpacing: "0.2em", textTransform: "uppercase" }}>
            {periodLabel} Recap
          </div>
        </div>
        <div style={{ marginLeft: "auto", textAlign: "right" }}>
          <div style={{ fontSize: "1.375rem", fontWeight: 800 }}>{displayName}</div>
          <div style={{ fontSize: "1rem", color: "#7ee8a8" }}>@{handle}</div>
        </div>
      </div>

      {/* Headline */}
      <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
        <div
          style={{
            fontSize: "1.25rem",
            fontWeight: 700,
            letterSpacing: "0.42em",
            textTransform: "uppercase",
            color: "#8b9a92",
          }}
        >
          Net P&amp;L · {rangeLabel}
        </div>
        <div
          style={{
            fontSize: "10.5rem",
            fontWeight: 800,
            letterSpacing: "-0.045em",
            color: numColor,
            textShadow: `0 0 60px ${glow}, 0 0 24px ${glow}`,
            lineHeight: 1.05,
          }}
        >
          {fmtMoney(netPnl)}
        </div>

        {/* Bar strip */}
        <div
          style={{
            marginTop: 18,
            display: "flex",
            alignItems: "flex-end",
            gap: 14,
            height: 170,
            width: "100%",
            justifyContent: "center",
          }}
        >
          {bars.map((b) => {
            const h = Math.max(6, (Math.abs(b.value) / peak) * 130);
            const up = b.value >= 0;
            return (
              <div key={b.label} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 54,
                    height: h,
                    borderRadius: 10,
                    background: up
                      ? "linear-gradient(180deg, #00ff88, rgba(0,255,136,0.25))"
                      : "linear-gradient(180deg, rgba(255,98,98,0.9), rgba(255,98,98,0.2))",
                    boxShadow: up ? `0 0 22px ${glow}` : "0 0 22px rgba(255,80,80,0.4)",
                  }}
                />
                <div style={{ fontSize: "0.9375rem", color: "#8b9a92", letterSpacing: "0.06em" }}>{b.label}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Stats grid */}
      <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 20 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 18 }}>
          <Stat label="Win rate" value={`${winRate.toFixed(0)}%`} />
          <Stat label="Trades" value={String(trades)} sub={`${wins}W · ${losses}L`} />
          <Stat label="Avg R" value={`${avgRR >= 0 ? "+" : ""}${avgRR.toFixed(2)}R`} />
          <Stat label="Clean days" value={`${dayStreak}d`} sub="rules followed" />
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "1.125rem 1.625rem",
            borderRadius: 18,
            border: "1px solid rgba(var(--theme-ui-rgb),0.22)",
            background: "rgba(var(--theme-ui-rgb),0.05)",
          }}
        >
          <div style={{ fontSize: "1.1875rem", color: "#8b9a92", letterSpacing: "0.16em", textTransform: "uppercase" }}>
            Best day · {bestDayLabel}
          </div>
          <div style={{ fontSize: "1.875rem", fontWeight: 800, color: bestDayPnl >= 0 ? "#00ff88" : "#ff6262" }}>
            {fmtMoney(bestDayPnl)}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "1.1875rem",
            color: "#8b9a92",
            borderTop: "1px solid rgba(255,255,255,0.06)",
            paddingTop: 22,
          }}
        >
          <div style={{ fontWeight: 700, color: "#e6ffee" }}>tradesentinel.co</div>
          <div>
            {new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
          </div>
        </div>
      </div>
    </div>
  );
});

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div
      style={{
        padding: "1.25rem 1.375rem",
        borderRadius: 18,
        border: "1px solid rgba(255,255,255,0.07)",
        background: "rgba(255,255,255,0.03)",
      }}
    >
      <div style={{ fontSize: "0.9375rem", color: "#8b9a92", letterSpacing: "0.16em", textTransform: "uppercase" }}>{label}</div>
      <div style={{ marginTop: 8, fontSize: "2.5rem", fontWeight: 800, letterSpacing: "-0.03em", color: "#f5fff8" }}>
        {value}
      </div>
      {sub && <div style={{ marginTop: 4, fontSize: "0.9375rem", color: "#7ee8a8" }}>{sub}</div>}
    </div>
  );
}
