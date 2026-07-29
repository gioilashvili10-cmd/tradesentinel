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
  /** 0 → 1 animation progress. 1 = fully settled (used for static export). */
  progress?: number;
}

const W = 1080;
const H = 1920;

function fmtPrice(v: number | string | undefined): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  if (Number.isNaN(n)) return String(v);
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
/** Map global progress onto a sub-range, with ease-out cubic. */
function phase(p: number, start: number, end: number) {
  const t = clamp01((p - start) / (end - start));
  return 1 - Math.pow(1 - t, 3);
}

export const ShareableTradeCard = forwardRef<HTMLDivElement, Props>(function ShareableTradeCard(
  { trade, entryPrice, exitPrice, size, displayName, handle, options, progress = 1 },
  ref,
) {
  const p = clamp01(progress);
  const positive = trade.returned >= 0;
  const pill = positive ? "#7CF6A8" : "#FF8B8B";
  const accentText = positive ? "#0a1f12" : "#2a0c0c";
  const green = "#5ce39a";
  const red = "#ff7676";

  const rr = trade.risked > 0 ? trade.returned / trade.risked : 0;
  const entry = fmtPrice(entryPrice);
  const exit = fmtPrice(exitPrice);
  const bg = trade.chartImages?.[0] || trade.chartImage;

  // Animation phases
  const brand = phase(p, 0, 0.18);
  const chart = phase(p, 0, 0.35);
  const pnl = phase(p, 0.16, 0.66);
  const head = phase(p, 0.42, 0.68);
  const statsBase = 0.55;

  const counted = trade.returned * pnl;

  const rows: Array<[string, string, string?]> = [];
  if (options.showSize && size !== undefined && size !== "") rows.push(["Contracts", String(size)]);
  if (options.showPrices && entry) rows.push(["Entry Price", entry]);
  if (options.showPrices && exit) rows.push(["Exit Price", exit]);
  if (trade.session) rows.push(["Session", trade.session]);
  if (rr) rows.push(["R Multiple", `${rr > 0 ? "+" : ""}${rr.toFixed(2)}R`, positive ? green : red]);
  rows.push(["Total PnL", fmtMoney(trade.returned), positive ? green : red]);

  return (
    <div
      ref={ref}
      style={{
        width: W,
        height: H,
        position: "relative",
        overflow: "hidden",
        backgroundColor: "#080b0a",
        fontFamily: "'Plus Jakarta Sans','Inter',system-ui,sans-serif",
        color: "#ffffff",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "84px 72px 72px",
      }}
    >
      {/* Background media / gradient — subtle zoom-in */}
      <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        {bg ? (
          <img
            src={bg}
            alt=""
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${1.14 - 0.14 * chart})`,
              opacity: 0.25 + 0.75 * chart,
            }}
          />
        ) : (
          <div
            style={{
              position: "absolute",
              inset: 0,
              transform: `scale(${1.1 - 0.1 * chart})`,
              background:
                "radial-gradient(70% 45% at 50% 22%, rgba(var(--theme-ui-rgb),0.22), transparent 70%), linear-gradient(180deg,#101615 0%,#0a0d0c 55%,#050706 100%)",
            }}
          />
        )}
      </div>

      {/* Deep premium fade — smooth glassmorphic base */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, rgba(6,9,8,0.78) 0%, rgba(6,9,8,0.34) 14%, rgba(6,9,8,0.06) 30%, rgba(6,9,8,0.30) 48%, rgba(6,9,8,0.68) 62%, rgba(5,7,6,0.88) 74%, rgba(4,6,5,0.96) 86%, #030504 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: "48%",
          background: "linear-gradient(180deg, rgba(255,255,255,0.02), rgba(255,255,255,0.05))",
          borderTop: "1px solid rgba(255,255,255,0.05)",
        }}
      />

      {/* Brand row */}
      <div
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          gap: 22,
          opacity: brand,
          transform: `translateY(${(1 - brand) * -28}px)`,
        }}
      >
        {options.showLogo && (
          <>
            <svg width="52" height="52" viewBox="0 0 32 32" fill="none">
              <path d="M16 3 L28 9 V17 C28 24 22 29 16 30.5 C10 29 4 24 4 17 V9 Z" fill="#ffffff" />
              <path
                d="M11 16 L15 20 L22 12.5"
                stroke="#0a0d0c"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </svg>
            <div style={{ fontSize: 46, fontWeight: 800, letterSpacing: "-0.02em" }}>TRADE SENTINEL</div>
          </>
        )}
        {options.showLogo && options.showUsername && (
          <div style={{ fontSize: 40, fontWeight: 500, color: "rgba(255,255,255,0.6)" }}>×</div>
        )}
        {options.showUsername && (
          <div style={{ fontSize: 44, fontWeight: 700, letterSpacing: "-0.01em" }}>{displayName.toLowerCase()}</div>
        )}
      </div>

      {/* Main block */}
      <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 26 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 22,
            opacity: head,
            transform: `translateY(${(1 - head) * 36}px)`,
          }}
        >
          <div
            style={{
              width: 62,
              height: 62,
              borderRadius: "50%",
              background: positive ? green : red,
              display: "grid",
              placeItems: "center",
              fontSize: 30,
              fontWeight: 800,
              color: "#07120c",
            }}
          >
            {trade.direction === "Long" ? "▲" : "▼"}
          </div>
          <div style={{ fontSize: 64, fontWeight: 700, letterSpacing: "-0.02em" }}>{trade.ticker.toUpperCase()}</div>
        </div>

        <div
          style={{
            alignSelf: "flex-start",
            background: pill,
            color: accentText,
            borderRadius: 24,
            padding: "18px 40px",
            fontSize: 116,
            fontWeight: 800,
            letterSpacing: "-0.045em",
            lineHeight: 1.05,
            fontVariantNumeric: "tabular-nums",
            opacity: 0.15 + 0.85 * clamp01(pnl * 6),
            transform: `scale(${0.94 + 0.06 * clamp01(pnl * 4)})`,
            transformOrigin: "left center",
            boxShadow: `0 30px 90px -30px ${pill}`,
          }}
        >
          {fmtMoney(counted)}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 18 }}>
          {rows.map(([label, value, color], i) => {
            const s = phase(p, statsBase + i * 0.055, statsBase + i * 0.055 + 0.22);
            return (
              <div
                key={label}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "14px 0",
                  opacity: s,
                  transform: `translateY(${(1 - s) * 42}px)`,
                }}
              >
                <div style={{ fontSize: 40, fontWeight: 600, color: "rgba(255,255,255,0.55)" }}>{label}</div>
                <div
                  style={{
                    fontSize: 42,
                    fontWeight: 800,
                    letterSpacing: "-0.02em",
                    fontVariantNumeric: "tabular-nums",
                    color: color ?? "#ffffff",
                  }}
                >
                  {value}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer */}
      <div
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          gap: 22,
          fontSize: 32,
          fontWeight: 700,
          color: "rgba(255,255,255,0.85)",
          opacity: phase(p, 0.8, 1),
        }}
      >
        {options.showUsername && (
          <>
            <span style={{ fontWeight: 800 }}>𝕏</span>
            <span>{handle}</span>
            <span style={{ color: "rgba(255,255,255,0.3)" }}>|</span>
          </>
        )}
        <span>🌐</span>
        <span>tradesentinel.app</span>
      </div>
    </div>
  );
});
