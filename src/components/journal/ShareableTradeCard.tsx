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

function fmtPrice(v: number | string | undefined): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  if (Number.isNaN(n)) return String(v);
  const decimals = Math.abs(n) >= 1000 ? 2 : Math.abs(n) >= 10 ? 2 : 4;
  return n.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export const ShareableTradeCard = forwardRef<HTMLDivElement, Props>(function ShareableTradeCard(
  { trade, entryPrice, exitPrice, size, displayName, handle, options },
  ref,
) {
  const positive = trade.returned >= 0;
  const accent = positive ? "rgba(var(--theme-ui-rgb),1)" : "rgba(255,90,90,1)";
  const glow = positive ? "rgba(var(--theme-ui-rgb),0.55)" : "rgba(255,80,80,0.5)";
  const soft = positive ? "rgba(var(--theme-ui-rgb),0.12)" : "rgba(255,80,80,0.12)";
  const numColor = positive ? "#00ff88" : "#ff6262";
  const dirLabel = trade.direction === "Long" ? "LONG" : "SHORT";

  const rr = trade.risked > 0 ? trade.returned / trade.risked : 0;
  const entry = fmtPrice(entryPrice);
  const exit = fmtPrice(exitPrice);
  const hasPriceFlow = options.showPrices && (entry || exit);

  const statusLabel = trade.status.toUpperCase();

  const chips: Array<[string, string]> = [];
  if (rr) chips.push(["R MULTIPLE", `${rr > 0 ? "+" : ""}${rr.toFixed(2)}R`]);
  if (options.showSize && size !== undefined && size !== "") chips.push(["SIZE", String(size)]);
  if (trade.session) chips.push(["SESSION", trade.session]);
  if (trade.entryTime && trade.exitTime) chips.push(["DURATION", `${trade.entryTime} → ${trade.exitTime}`]);
  else if (trade.confluences?.[0]) chips.push(["SETUP", trade.confluences[0]]);

  return (
    <div
      ref={ref}
      style={{
        width: 1080,
        height: 1350,
        background: "#04060700",
        backgroundColor: "#040607",
        position: "relative",
        overflow: "hidden",
        fontFamily: "'Plus Jakarta Sans','Inter',system-ui,sans-serif",
        color: "#f5fff8",
        padding: 68,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      {/* Ambient aura */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: positive
            ? "radial-gradient(58% 42% at 50% 48%, rgba(var(--theme-ui-rgb),0.20), transparent 72%), radial-gradient(40% 26% at 88% 6%, rgba(var(--theme-ui-rgb),0.10), transparent 70%)"
            : "radial-gradient(58% 42% at 50% 48%, rgba(255,80,80,0.16), transparent 72%), radial-gradient(40% 26% at 88% 6%, rgba(255,80,80,0.08), transparent 70%)",
          pointerEvents: "none",
        }}
      />
      {/* Grid */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)",
          backgroundSize: "72px 72px",
          maskImage: "radial-gradient(closest-side, black, transparent 82%)",
          pointerEvents: "none",
        }}
        data-theme-grid
      />
      {/* Outer frame */}
      <div
        style={{
          position: "absolute",
          inset: 30,
          borderRadius: 34,
          border: `1px solid ${soft}`,
          boxShadow: `inset 0 0 120px ${soft}`,
          pointerEvents: "none",
        }}
      />
      {/* Top accent line */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 4,
          background: `linear-gradient(90deg, transparent, ${accent}, transparent)`,
          opacity: 0.85,
        }}
      />

      {/* Header */}
      <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        {options.showLogo ? (
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div
              style={{
                width: 58,
                height: 58,
                borderRadius: 16,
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
              <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: "-0.02em" }}>Trade Sentinel</div>
              <div style={{ fontSize: 13, color: "#7ee8a8", fontWeight: 700, letterSpacing: "0.26em", textTransform: "uppercase" }}>
                Made for disciplined traders
              </div>
            </div>
          </div>
        ) : (
          <div />
        )}

        {/* Status pill */}
        <div
          style={{
            padding: "10px 22px",
            borderRadius: 999,
            border: `1.5px solid ${accent}`,
            background: soft,
            color: positive ? "#9dffc6" : "#ffb3b3",
            fontSize: 16,
            fontWeight: 800,
            letterSpacing: "0.22em",
            boxShadow: `0 0 24px ${glow}`,
          }}
        >
          {statusLabel}
        </div>
      </div>

      {/* Middle */}
      <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 18 }}>
        {/* Ticker + direction */}
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ fontSize: 86, fontWeight: 800, letterSpacing: "-0.045em", color: "#ffffff", lineHeight: 1 }}>
            {trade.ticker.toUpperCase()}
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 20px",
              borderRadius: 12,
              background: soft,
              border: `1.5px solid ${accent}`,
              color: positive ? "#7fffb0" : "#ff9a9a",
              fontWeight: 800,
              fontSize: 20,
              letterSpacing: "0.14em",
            }}
          >
            <span style={{ fontSize: 18 }}>{trade.direction === "Long" ? "▲" : "▼"}</span>
            {dirLabel}
          </div>
        </div>

        {options.showUsername && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 2 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: "50%",
                background: "#0f1a13",
                border: `2px solid ${accent}`,
                display: "grid",
                placeItems: "center",
                color: "#7ee8a8",
                fontWeight: 800,
                fontSize: 16,
              }}
            >
              {displayName.slice(0, 1)}
            </div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{displayName}</div>
            <div style={{ fontSize: 17, color: "#7ee8a8", fontFamily: "'JetBrains Mono',monospace" }}>@{handle}</div>
          </div>
        )}

        <div
          style={{
            fontSize: 18,
            fontWeight: 800,
            letterSpacing: "0.42em",
            textTransform: "uppercase",
            color: "#8b9a92",
            marginTop: 14,
          }}
        >
          Net Trade P&amp;L
        </div>

        <div
          style={{
            fontFamily: "'Plus Jakarta Sans','JetBrains Mono',monospace",
            fontSize: 148,
            fontWeight: 800,
            letterSpacing: "-0.045em",
            color: numColor,
            textShadow: `0 0 70px ${glow}, 0 0 26px ${glow}`,
            lineHeight: 1,
          }}
        >
          {fmtMoney(trade.returned)}
        </div>

        {/* Entry → Exit flow */}
        {hasPriceFlow && (
          <div
            style={{
              marginTop: 22,
              display: "flex",
              alignItems: "stretch",
              gap: 0,
              borderRadius: 20,
              overflow: "hidden",
              border: `1px solid ${soft}`,
              background: "linear-gradient(180deg, rgba(12,20,16,0.85), rgba(6,10,8,0.85))",
              minWidth: 720,
            }}
          >
            <PriceCell label="Entry" value={entry ?? "—"} color="#eafff2" />
            <div
              style={{
                width: 108,
                display: "grid",
                placeItems: "center",
                background: soft,
                borderLeft: `1px solid ${soft}`,
                borderRight: `1px solid ${soft}`,
                color: accent,
                fontSize: 34,
                fontWeight: 800,
              }}
            >
              →
            </div>
            <PriceCell label="Exit" value={exit ?? "—"} color={numColor} />
          </div>
        )}

        {/* Chips */}
        {chips.length > 0 && (
          <div style={{ marginTop: 18, display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 14 }}>
            {chips.map(([k, v]) => (
              <div
                key={k}
                style={{
                  padding: "12px 22px",
                  borderRadius: 14,
                  border: "1px solid rgba(255,255,255,0.08)",
                  background: "rgba(255,255,255,0.03)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 5,
                  minWidth: 150,
                }}
              >
                <div style={{ fontSize: 12, letterSpacing: "0.28em", color: "#8b9a92", fontWeight: 800 }}>{k}</div>
                <div
                  style={{
                    fontSize: 24,
                    fontWeight: 800,
                    color: "#f5fff8",
                    letterSpacing: "-0.02em",
                    fontFamily: "'Plus Jakarta Sans','JetBrains Mono',monospace",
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
          fontSize: 19,
          color: "#8b9a92",
          borderTop: "1px solid rgba(255,255,255,0.06)",
          paddingTop: 22,
        }}
      >
        <div style={{ fontWeight: 800, color: "#e6ffee" }}>tradesentinel.app</div>
        <div style={{ fontFamily: "'JetBrains Mono',monospace" }}>
          {new Date(trade.datetime).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
        </div>
      </div>
    </div>
  );
});

function PriceCell({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div style={{ flex: 1, padding: "24px 34px", display: "flex", flexDirection: "column", gap: 8, alignItems: "center" }}>
      <div style={{ fontSize: 13, letterSpacing: "0.3em", textTransform: "uppercase", color: "#8b9a92", fontWeight: 800 }}>
        {label}
      </div>
      <div
        style={{
          fontSize: 42,
          fontWeight: 800,
          color,
          letterSpacing: "-0.03em",
          fontFamily: "'Plus Jakarta Sans','JetBrains Mono',monospace",
        }}
      >
        {value}
      </div>
    </div>
  );
}
