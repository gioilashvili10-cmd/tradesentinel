import { forwardRef } from "react";
import { fmtMoney } from "@/lib/format";
import type { Trade } from "@/lib/trades";

export interface TradeShareOptions {
  showPrices: boolean;
  showSize: boolean;
  showUsername: boolean;
  showLogo: boolean;
}

interface Props {
  trade: Trade;
  entryPrice?: number | string;
  exitPrice?: number | string;
  size?: number | string;
  displayName: string;
  handle: string;
  options: TradeShareOptions;
}

export const ShareableTradeCard = forwardRef<HTMLDivElement, Props>(function ShareableTradeCard(
  { trade, entryPrice, exitPrice, size, displayName, handle, options },
  ref,
) {
  const positive = trade.returned >= 0;
  const glow = positive ? "rgba(var(--theme-ui-rgb),0.55)" : "rgba(255,80,80,0.55)";
  const numColor = positive ? "#00ff88" : "#ff6262";
  const dirLabel = trade.direction === "Long" ? "BUY" : "SELL";
  const dirColors = positive
    ? { bg: "rgba(var(--theme-ui-rgb),0.14)", border: "rgba(var(--theme-ui-rgb),0.5)", text: "#7fffb0" }
    : trade.direction === "Short"
      ? { bg: "rgba(255,80,80,0.14)", border: "rgba(255,80,80,0.5)", text: "#ff9a9a" }
      : { bg: "rgba(var(--theme-ui-rgb),0.14)", border: "rgba(var(--theme-ui-rgb),0.5)", text: "#7fffb0" };

  const rr = trade.risked > 0 && trade.status !== "Break-Even" ? trade.returned / trade.risked : 0;

  const rows: Array<[string, string]> = [];
  if (options.showSize && size !== undefined && size !== "")
    rows.push(["Size", String(size)]);
  if (options.showPrices) {
    if (entryPrice !== undefined && entryPrice !== "")
      rows.push(["Entry", typeof entryPrice === "number" ? `$${entryPrice.toLocaleString()}` : String(entryPrice)]);
    if (exitPrice !== undefined && exitPrice !== "")
      rows.push(["Exit", typeof exitPrice === "number" ? `$${exitPrice.toLocaleString()}` : String(exitPrice)]);
  }
  if (rr) rows.push(["R:R", `${rr > 0 ? "+" : ""}${rr.toFixed(2)}R`]);
  if (trade.session) rows.push(["Session", trade.session]);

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
            "radial-gradient(60% 45% at 50% 55%, rgba(var(--theme-ui-rgb),0.20), transparent 70%), radial-gradient(30% 20% at 15% 15%, rgba(var(--theme-ui-rgb),0.08), transparent 70%)",
          pointerEvents: "none",
        }}
      />
      {/* Grid */}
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

      {/* Header: Trade Sentinel logo */}
      {options.showLogo ? (
        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 60,
              height: 60,
              borderRadius: 14,
              background: "linear-gradient(135deg, var(--theme-ui-accent), #0d3d24)",
              display: "grid",
              placeItems: "center",
              boxShadow: `0 0 28px ${glow}`,
            }}
          >
            <svg width="30" height="30" viewBox="0 0 32 32" fill="none">
              <path d="M16 6 L26 11 V18 C26 23 21 27 16 28 C11 27 6 23 6 18 V11 Z" stroke="#050708" strokeWidth="3" strokeLinejoin="round" />
              <path d="M11 16 L15 20 L22 13" stroke="#050708" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </svg>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.02em" }}>Trade Sentinel</div>
            <div style={{ fontSize: 14, color: "#7ee8a8", fontWeight: 600, letterSpacing: "0.24em", textTransform: "uppercase" }}>
              Made for disciplined traders
            </div>
          </div>
        </div>
      ) : (
        <div />
      )}

      {/* Middle */}
      <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
        {/* Ticker + direction badge */}
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ fontSize: 92, fontWeight: 800, letterSpacing: "-0.04em", color: "#ffffff" }}>
            {trade.ticker.toUpperCase()}
          </div>
          <div
            style={{
              padding: "10px 22px",
              borderRadius: 12,
              background: dirColors.bg,
              border: `1.5px solid ${dirColors.border}`,
              color: dirColors.text,
              fontWeight: 800,
              fontSize: 22,
              letterSpacing: "0.14em",
              boxShadow: `0 0 22px ${dirColors.border}`,
            }}
          >
            {dirLabel}
          </div>
        </div>

        {options.showUsername && (
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 4 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: "50%",
                background: "#0f1a13",
                border: "2px solid rgba(var(--theme-ui-rgb),0.4)",
                display: "grid",
                placeItems: "center",
                color: "#7ee8a8",
                fontWeight: 800,
                fontSize: 16,
              }}
            >
              {displayName.slice(0, 1)}
            </div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{displayName}</div>
            <div style={{ fontSize: 18, color: "#7ee8a8", fontFamily: "'JetBrains Mono',monospace" }}>
              @{handle}
            </div>
          </div>
        )}

        <div
          style={{
            fontSize: 20,
            fontWeight: 700,
            letterSpacing: "0.4em",
            textTransform: "uppercase",
            color: "#8b9a92",
            marginTop: 18,
          }}
        >
          Trade P&amp;L
        </div>

        <div
          style={{
            fontFamily: "'Plus Jakarta Sans','JetBrains Mono',monospace",
            fontSize: 156,
            fontWeight: 800,
            letterSpacing: "-0.04em",
            color: numColor,
            textShadow: `0 0 60px ${glow}, 0 0 24px ${glow}`,
            lineHeight: 1,
          }}
        >
          {fmtMoney(trade.returned)}
        </div>

        {/* Detail rows */}
        {rows.length > 0 && (
          <div
            style={{
              marginTop: 16,
              padding: "20px 28px",
              borderRadius: 18,
              border: "1px solid rgba(var(--theme-ui-rgb),0.22)",
              background: "rgba(10,18,14,0.55)",
              display: "grid",
              gridTemplateColumns: `repeat(${Math.min(rows.length, 4)}, minmax(0,1fr))`,
              gap: 28,
              minWidth: 560,
            }}
          >
            {rows.map(([k, v]) => (
              <div key={k} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
                <div
                  style={{
                    fontSize: 13,
                    letterSpacing: "0.28em",
                    textTransform: "uppercase",
                    color: "#8b9a92",
                    fontWeight: 700,
                  }}
                >
                  {k}
                </div>
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    color: "#f5fff8",
                    fontFamily: "'Plus Jakarta Sans','JetBrains Mono',monospace",
                    letterSpacing: "-0.02em",
                  }}
                >
                  {v}
                </div>
              </div>
            ))}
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
          paddingTop: 22,
        }}
      >
        <div style={{ fontWeight: 700, color: "#e6ffee" }}>tradesentinel.app</div>
        <div style={{ fontFamily: "'JetBrains Mono',monospace" }}>
          {new Date(trade.datetime).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
        </div>
      </div>
    </div>
  );
});
