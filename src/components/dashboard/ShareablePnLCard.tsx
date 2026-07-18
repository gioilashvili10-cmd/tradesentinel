import { forwardRef } from "react";
import { fmtMoney } from "@/lib/format";

interface Props {
  displayName: string;
  handle: string;
  todayPnl: number;
  totalBalance: number;
  showBalance?: boolean;
}

export const ShareablePnLCard = forwardRef<HTMLDivElement, Props>(function ShareablePnLCard(
  { displayName, handle, todayPnl, totalBalance, showBalance = true },
  ref,
) {
  const positive = todayPnl >= 0;
  const glow = positive ? "rgba(var(--theme-ui-rgb),0.55)" : "rgba(255,80,80,0.55)";
  const numColor = positive ? "#00ff88" : "#ff6262";

  return (
    <div
      ref={ref}
      style={{
        width: 1080,
        height: 1350,
        background: "#050708",
        position: "relative",
        overflow: "hidden",
        fontFamily: "'Plus Jakarta Sans','Inter',system-ui,sans-serif",
        color: "#f5fff8",
        padding: 72,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      {/* Neon aura */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(60% 45% at 50% 55%, rgba(var(--theme-ui-rgb),0.22), transparent 70%), radial-gradient(30% 20% at 15% 15%, rgba(var(--theme-ui-rgb),0.08), transparent 70%)",
          pointerEvents: "none",
        }}
      />
      {/* Subtle grid */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "linear-gradient(rgba(var(--theme-ui-rgb),0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(var(--theme-ui-rgb),0.06) 1px, transparent 1px)",
          backgroundSize: "60px 60px",
          maskImage: "radial-gradient(closest-side, black, transparent 80%)",
          pointerEvents: "none",
        }}
      data-theme-grid />

      {/* Header */}
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 18 }}>
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: 16,
            background: "linear-gradient(135deg, var(--theme-ui-accent), #0d3d24)",
            display: "grid",
            placeItems: "center",
            boxShadow: `0 0 32px ${glow}`,
          }}
        >
          <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
            <path d="M16 6 L26 11 V18 C26 23 21 27 16 28 C11 27 6 23 6 18 V11 Z" stroke="#050708" strokeWidth="3" strokeLinejoin="round" />
            <path d="M11 16 L15 20 L22 13" stroke="#050708" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </svg>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: "-0.02em" }}>Trade Sentinel</div>
          <div style={{ fontSize: 16, color: "#7ee8a8", fontWeight: 600, letterSpacing: "0.2em", textTransform: "uppercase" }}>
            Made for disciplined traders
          </div>
        </div>
      </div>

      {/* Middle P&L */}
      <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: "50%",
              background: "#0f1a13",
              border: "2px solid rgba(var(--theme-ui-rgb),0.4)",
              display: "grid",
              placeItems: "center",
              color: "#7ee8a8",
              fontWeight: 800,
              fontSize: 22,
            }}
          >
            {displayName.slice(0, 1)}
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 32, fontWeight: 800, letterSpacing: "-0.02em" }}>{displayName}</div>
            <div style={{ fontSize: 18, color: "#7ee8a8", fontFamily: "'JetBrains Mono',monospace" }}>@{handle}</div>
          </div>
        </div>

        <div
          style={{
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: "0.4em",
            textTransform: "uppercase",
            color: "#8b9a92",
            marginTop: 24,
          }}
        >
          Today's Group P&amp;L
        </div>

        <div
          style={{
            fontFamily: "'Plus Jakarta Sans','JetBrains Mono',monospace",
            fontSize: 180,
            fontWeight: 800,
            letterSpacing: "-0.04em",
            color: numColor,
            textShadow: `0 0 60px ${glow}, 0 0 24px ${glow}`,
            lineHeight: 1,
          }}
        >
          {fmtMoney(todayPnl)}
        </div>

        {showBalance && (
          <div
            style={{
              marginTop: 12,
              padding: "12px 28px",
              borderRadius: 999,
              border: "1px solid rgba(var(--theme-ui-rgb),0.25)",
              background: "rgba(var(--theme-ui-rgb),0.05)",
              fontSize: 22,
              fontWeight: 700,
              color: "#c8ffd8",
              letterSpacing: "0.02em",
            }}
          >
            Total Balance{"  "}
            <span style={{ color: "#00ff88", fontFamily: "'JetBrains Mono',monospace" }}>
              ${totalBalance.toLocaleString()}
            </span>
          </div>
        )}
      </div>

      {/* Footer */}
      <div
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 20,
          color: "#8b9a92",
          borderTop: "1px solid rgba(255,255,255,0.06)",
          paddingTop: 24,
        }}
      >
        <div style={{ fontWeight: 700, color: "#e6ffee" }}>tradesentinel.app</div>
        <div style={{ fontFamily: "'JetBrains Mono',monospace" }}>
          {new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
        </div>
      </div>
    </div>
  );
});
