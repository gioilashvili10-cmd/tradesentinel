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

const W = 1080;
const H = 1920;

function fmtPrice(v: number | string | undefined): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  if (Number.isNaN(n)) return String(v);
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Deterministic pseudo-random walk so the same trade always renders the same path. */
function buildPath(seed: string, positive: boolean, w: number, h: number) {
  let s = 0;
  for (let i = 0; i < seed.length; i++) s = (s * 31 + seed.charCodeAt(i)) % 100000;
  const rand = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  const pts: Array<[number, number]> = [];
  const n = 46;
  let v = 0.5;
  for (let i = 0; i < n; i++) {
    const drift = (positive ? 0.012 : -0.012) * (i / n) * 2;
    v = Math.min(0.94, Math.max(0.06, v + (rand() - 0.5) * 0.13 - drift));
    pts.push([(i / (n - 1)) * w, v * h]);
  }
  const d = pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const entryIdx = Math.floor(n * 0.34);
  const exitIdx = Math.floor(n * 0.78);
  return { d, entry: pts[entryIdx], exit: pts[exitIdx] };
}

export const ShareableTradeCard = forwardRef<HTMLDivElement, Props>(function ShareableTradeCard(
  { trade, entryPrice, exitPrice, size, displayName, handle, options },
  ref,
) {
  const positive = trade.returned >= 0;
  const pill = positive ? "#7CF6A8" : "#FF8B8B";
  const accentText = positive ? "#0a1f12" : "#2a0c0c";
  const green = "#5ce39a";
  const red = "#ff7676";

  const rr = trade.risked > 0 ? trade.returned / trade.risked : 0;
  const entry = fmtPrice(entryPrice);
  const exit = fmtPrice(exitPrice);
  const bg = trade.chartImages?.[0] || trade.chartImage;

  const chart = buildPath(trade.id + trade.ticker, positive, 860, 380);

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
        backgroundColor: "#0a0d0c",
        fontFamily: "'Plus Jakarta Sans','Inter',system-ui,sans-serif",
        color: "#ffffff",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "84px 72px 72px",
      }}
    >
      {/* Background media / gradient */}
      {bg ? (
        <img
          src={bg}
          alt=""
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(70% 45% at 50% 22%, rgba(var(--theme-ui-rgb),0.22), transparent 70%), linear-gradient(180deg,#101615 0%,#0a0d0c 55%,#050706 100%)",
          }}
        />
      )}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.25) 38%, rgba(0,0,0,0.72) 74%, rgba(0,0,0,0.92) 100%)",
        }}
      />

      {/* Brand row */}
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 22 }}>
        {options.showLogo && (
          <>
            <svg width="52" height="52" viewBox="0 0 32 32" fill="none">
              <path
                d="M16 3 L28 9 V17 C28 24 22 29 16 30.5 C10 29 4 24 4 17 V9 Z"
                fill="#ffffff"
              />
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

      {/* Chart sketch */}
      <div style={{ position: "relative", marginTop: -60 }}>
        <svg width={860} height={380} viewBox="0 0 860 380" fill="none">
          <path
            d={chart.d}
            stroke="rgba(255,255,255,0.92)"
            strokeWidth={5}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <g>
            <circle cx={chart.entry[0]} cy={chart.entry[1]} r={19} fill={green} />
            <text
              x={chart.entry[0]}
              y={chart.entry[1] + 8}
              textAnchor="middle"
              fontSize="22"
              fontWeight="800"
              fill="#08150e"
            >
              {trade.direction === "Long" ? "B" : "S"}
            </text>
          </g>
          <g>
            <circle cx={chart.exit[0]} cy={chart.exit[1]} r={19} fill={red} />
            <text
              x={chart.exit[0]}
              y={chart.exit[1] + 8}
              textAnchor="middle"
              fontSize="22"
              fontWeight="800"
              fill="#1a0606"
            >
              {trade.direction === "Long" ? "S" : "B"}
            </text>
          </g>
        </svg>
      </div>

      {/* Main block */}
      <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 26 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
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
          <div style={{ fontSize: 64, fontWeight: 700, letterSpacing: "-0.02em" }}>
            {trade.ticker.toUpperCase()}
          </div>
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
          }}
        >
          {fmtMoney(trade.returned)}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 18 }}>
          {rows.map(([label, value, color]) => (
            <div
              key={label}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 0",
              }}
            >
              <div style={{ fontSize: 40, fontWeight: 600, color: "rgba(255,255,255,0.55)" }}>{label}</div>
              <div
                style={{
                  fontSize: 42,
                  fontWeight: 800,
                  letterSpacing: "-0.02em",
                  color: color ?? "#ffffff",
                }}
              >
                {value}
              </div>
            </div>
          ))}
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
