import { forwardRef } from "react";
import { fmtMoney } from "@/lib/format";

export type ShareVariant = "neon" | "chill" | "paper";
export const SHARE_VARIANTS: { id: ShareVariant; label: string }[] = [
  { id: "neon", label: "Neon" },
  { id: "chill", label: "Chill" },
  { id: "paper", label: "Paper" },
];

interface Props {
  displayName: string;
  handle: string;
  todayPnl: number;
  totalBalance: number;
  showBalance?: boolean;
  /** false hides the name and @handle in the exported image too. */
  showUsername?: boolean;
  variant?: ShareVariant;
}

const money = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const FONT = "'Plus Jakarta Sans','Inter',system-ui,sans-serif";
const MONO = "'JetBrains Mono',ui-monospace,monospace";

/** Calm, minimal share cards: lots of air, one big light number, no grid and no glow. */
function ChillCard({ dark, displayName, handle, todayPnl, totalBalance, showBalance, showUsername }: Required<Omit<Props, "variant">> & { dark: boolean }) {
  const positive = todayPnl >= 0;
  const rgb = positive ? "var(--theme-ui-rgb)" : "var(--theme-neg-rgb)";
  const tone = dark ? `rgb(${rgb})` : `color-mix(in srgb, rgb(${rgb}) 55%, #000)`;
  const ink = dark ? "245,247,246" : "24,26,25";
  const dim = (a: number) => `rgba(${ink},${a})`;
  const text = fmtMoney(todayPnl);
  const size = Math.min(190, Math.floor(860 / (text.length * 0.56))); // keeps long figures inside the card
  return (
    <div
      style={{
        boxSizing: "border-box",
        width: 1080,
        height: 1350,
        position: "relative",
        overflow: "hidden",
        fontFamily: FONT,
        color: dim(0.92),
        padding: "6rem 6rem 5rem",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: dark
          ? `radial-gradient(70% 38% at 50% 108%, rgba(${rgb},0.10), transparent 70%), linear-gradient(180deg,#0d0f10,#080909)`
          : "linear-gradient(180deg,#f6f3ec,#efebe2)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <span style={{ width: 14, height: 14, borderRadius: 99, background: tone, opacity: 0.9 }} />
        <span style={{ fontSize: "1.75rem", fontWeight: 600, letterSpacing: "0.01em", color: dim(0.62) }}>Realm</span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
        <div style={{ fontSize: "1.5rem", fontWeight: 600, letterSpacing: "0.34em", textTransform: "uppercase", color: dim(0.42) }}>Today</div>
        <div style={{ marginTop: 36, fontSize: size, fontWeight: 300, letterSpacing: "-0.05em", lineHeight: 1, color: tone, whiteSpace: "nowrap" }}>
          {text}
        </div>
        <div style={{ marginTop: 52, width: 96, height: 2, borderRadius: 2, background: dim(0.16) }} />
        <div style={{ marginTop: 40, fontSize: "1.75rem", fontWeight: 500, color: dim(0.5) }}>Group P&amp;L</div>
        {showBalance && (
          <div style={{ marginTop: 18, fontSize: "1.75rem", fontWeight: 500, color: dim(0.42) }}>
            Balance <span style={{ fontFamily: MONO, color: dim(0.7) }}>{money(totalBalance)}</span>
          </div>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", fontSize: "1.5rem", color: dim(0.42) }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {showUsername && <span style={{ fontWeight: 600, color: dim(0.7), letterSpacing: "0.02em" }}>{displayName}</span>}
          {showUsername && <span style={{ fontFamily: MONO, fontSize: "1.25rem" }}>@{handle}</span>}
          {!showUsername && <span style={{ fontWeight: 600, color: dim(0.6) }}>tradesentinel.co</span>}
        </div>
        <div style={{ fontFamily: MONO, fontSize: "1.25rem" }}>
          {new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
        </div>
      </div>
    </div>
  );
}

export const ShareablePnLCard = forwardRef<HTMLDivElement, Props>(function ShareablePnLCard(
  { displayName, handle, todayPnl, totalBalance, showBalance = true, showUsername = true, variant = "neon" },
  ref,
) {
  const positive = todayPnl >= 0;
  const glow = positive ? "rgba(var(--theme-ui-rgb),0.55)" : "rgba(var(--theme-neg-rgb),0.55)";
  const numColor = positive ? "var(--theme-ui-accent)" : "var(--theme-neg-accent)";

  if (variant !== "neon") {
    return (
      <div ref={ref} style={{ width: 1080, height: 1350 }}>
        <ChillCard dark={variant === "chill"} displayName={displayName} handle={handle} todayPnl={todayPnl} totalBalance={totalBalance} showBalance={showBalance} showUsername={showUsername} />
      </div>
    );
  }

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
          backgroundSize: "3.75rem 3.75rem",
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
          <div style={{ fontSize: "2.125rem", fontWeight: 800, letterSpacing: "-0.02em" }}>Realm</div>
          <div style={{ fontSize: "1rem", color: "#7ee8a8", fontWeight: 600, letterSpacing: "0.2em", textTransform: "uppercase" }}>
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
              fontSize: "1.375rem",
            }}
          >
            {showUsername ? displayName.slice(0, 1) : "•"}
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: "2rem", fontWeight: 800, letterSpacing: "-0.02em" }}>{showUsername ? displayName : "Trader"}</div>
            {showUsername && <div style={{ fontSize: "1.125rem", color: "#7ee8a8", fontFamily: "'JetBrains Mono',monospace" }}>@{handle}</div>}
          </div>
        </div>

        <div
          style={{
            fontSize: "1.375rem",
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
            fontSize: "11.25rem",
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
              padding: "0.75rem 1.75rem",
              borderRadius: 999,
              border: "1px solid rgba(var(--theme-ui-rgb),0.25)",
              background: "rgba(var(--theme-ui-rgb),0.05)",
              fontSize: "1.375rem",
              fontWeight: 700,
              color: "#c8ffd8",
              letterSpacing: "0.02em",
            }}
          >
            Total Balance{"  "}
            <span style={{ color: "var(--theme-ui-accent)", fontFamily: "'JetBrains Mono',monospace" }}>
              {money(totalBalance)}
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
          fontSize: "1.25rem",
          color: "#8b9a92",
          borderTop: "1px solid rgba(255,255,255,0.06)",
          paddingTop: 24,
        }}
      >
        <div style={{ fontWeight: 700, color: "#e6ffee" }}>tradesentinel.co</div>
        <div style={{ fontFamily: "'JetBrains Mono',monospace" }}>
          {new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
        </div>
      </div>
    </div>
  );
});
