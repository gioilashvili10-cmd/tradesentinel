import { forwardRef, memo, useMemo } from "react";
import { LOGO_PATH } from "@/lib/logo-path";
import { fmtMoney } from "@/lib/format";
import type { Trade } from "@/lib/trades";
import { runningPnl, type ChartData } from "@/lib/priceSeries";

export type ShareRatio = "9:16" | "4:5" | "1:1" | "16:9";
export type ShareTheme = "midnight" | "emerald" | "mono" | "sunset";

export interface TradeShareOptions {
  showPrices: boolean;
  showSize: boolean;
  showUsername: boolean;
  showLogo: boolean;
  showDate: boolean;
  showSetup: boolean;
  showChart: boolean;
  /** draw the real price line with entry / exit markers when price data is available */
  showPriceLine: boolean;
  blurChart: boolean;
  hideAmount: boolean;
  ratio: ShareRatio;
  theme: ShareTheme;
  dim: number; // 0..1 extra darkening of the background media
}

export const DEFAULT_SHARE_OPTIONS: TradeShareOptions = {
  showPrices: true,
  showSize: true,
  showUsername: true,
  showLogo: true,
  showDate: true,
  showSetup: true,
  showChart: true,
  showPriceLine: true,
  blurChart: false,
  hideAmount: false,
  ratio: "4:5",
  theme: "midnight",
  dim: 0.25,
};

export const RATIOS: Record<ShareRatio, { w: number; h: number }> = {
  "9:16": { w: 1080, h: 1920 },
  "4:5": { w: 1080, h: 1350 },
  "1:1": { w: 1080, h: 1080 },
  "16:9": { w: 1920, h: 1080 },
};

export const THEMES: Record<
  ShareTheme,
  { base: string; glow: string; pos: string; neg: string; pillPos: string; pillNeg: string; ink: string; aura: string }
> = {
  midnight: {
    base: "#080b0a",
    glow: "rgba(92,227,154,0.20)",
    pos: "#7CF6A8",
    neg: "#FF8B8B",
    pillPos: "#22E584",
    pillNeg: "#FF5F7E",
    ink: "#08130d",
    aura: "#5ce39a",
  },
  emerald: {
    base: "#04100b",
    glow: "rgba(52,211,153,0.30)",
    pos: "#6EE7B7",
    neg: "#FCA5A5",
    pillPos: "#10D97A",
    pillNeg: "#FB4D6D",
    ink: "#032218",
    aura: "#34d399",
  },
  mono: {
    base: "#0a0a0a",
    glow: "rgba(255,255,255,0.14)",
    pos: "#F5F5F5",
    neg: "#BDBDBD",
    pillPos: "#F5F5F5",
    pillNeg: "#8a8a8a",
    ink: "#0a0a0a",
    aura: "#e5e5e5",
  },
  sunset: {
    base: "#120806",
    glow: "rgba(251,146,60,0.26)",
    pos: "#FDBA74",
    neg: "#F87171",
    pillPos: "#FFAB4A",
    pillNeg: "#F8504F",
    ink: "#1c0b04",
    aura: "#fb923c",
  },
};

/** Country flag for a futures/CFD ticker root (best-effort; defaults to US). */
export function tickerFlag(ticker: string): string {
  const t = ticker.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const root = t.replace(/(U6|Z6|H6|M6|U5|Z5|H5|M5|[FGHJKMNQUVXZ]\d{1,2})$/i, "");
  const MAP: Record<string, string> = {
    // US indices / energy / metals / rates / softs
    ES: "🇺🇸", MES: "🇺🇸", NQ: "🇺🇸", MNQ: "🇺🇸", YM: "🇺🇸", MYM: "🇺🇸", RTY: "🇺🇸", M2K: "🇺🇸",
    SPX: "🇺🇸", NDX: "🇺🇸", DJI: "🇺🇸", RUT: "🇺🇸", VIX: "🇺🇸",
    CL: "🇺🇸", MCL: "🇺🇸", NG: "🇺🇸", GC: "🇺🇸", MGC: "🇺🇸", SI: "🇺🇸", SIL: "🇺🇸", HG: "🇺🇸",
    ZN: "🇺🇸", ZB: "🇺🇸", ZF: "🇺🇸", ZT: "🇺🇸", UB: "🇺🇸",
    ZC: "🇺🇸", ZW: "🇺🇸", ZS: "🇺🇸", KC: "🇺🇸", SB: "🇺🇸", CT: "🇺🇸", LE: "🇺🇸", HE: "🇺🇸",
    AAPL: "🇺🇸", MSFT: "🇺🇸", NVDA: "🇺🇸", TSLA: "🇺🇸", AMZN: "🇺🇸", GOOGL: "🇺🇸", META: "🇺🇸", AMD: "🇺🇸", NFLX: "🇺🇸", PLTR: "🇺🇸",
    // FX futures
    "6E": "🇪🇺", "6J": "🇯🇵", "6B": "🇬🇧", "6A": "🇦🇺", "6C": "🇨🇦", "6S": "🇨🇭", "6N": "🇳🇿",
    EURUSD: "🇪🇺", GBPUSD: "🇬🇧", USDJPY: "🇯🇵", AUDUSD: "🇦🇺", USDCAD: "🇨🇦", USDCHF: "🇨🇭", NZDUSD: "🇳🇿",
    // International indices
    DAX: "🇩🇪", FDAX: "🇩🇪", FESX: "🇪🇺", STOXX: "🇪🇺", FTSE: "🇬🇧", Z: "🇬🇧", CAC: "🇫🇷",
    N225: "🇯🇵", NK225: "🇯🇵", NKY: "🇯🇵", HSI: "🇭🇰", XAUUSD: "🌐", XAGUSD: "🌐",
    // Crypto
    BTC: "₿", MBT: "₿", ETH: "Ξ", SOL: "🌐", XRP: "🌐", DOGE: "🌐",
  };
  if (MAP[root]) return MAP[root];
  if (MAP[t]) return MAP[t];
  return "🇺🇸";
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
  /** real price action around the trade (never fabricated — omit when unavailable) */
  chart?: ChartData | null;
  /** custom backdrop: image URL, a video URL (live preview), or a pre-rendered video frame (export) */
  bgImage?: string;
  bgVideoUrl?: string;
  bgFrame?: string;
}

const fmtNum = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Where the price line lives on the card. In 16:9 the card is two halves: trade info on the left, the line on the
 * right. Other ratios keep the line in the band under the brand row.
 */
export function lineBox(ratio: ShareRatio, W: number, H: number): { left: number; top: number; w: number; h: number } {
  if (ratio === "16:9") {
    const left = Math.round(W * 0.5) + 24;
    const top = 150;
    return { left, top, w: W - 64 - left, h: H - top - 150 };
  }
  const padX = ratio === "1:1" ? 60 : 72;
  const band = { "9:16": [150, 440], "4:5": [132, 218], "1:1": [128, 360] }[ratio] as number[];
  return { left: padX, top: band[0], w: W - padX * 2, h: band[1] };
}

/** The animated price line with exact entry / exit markers. */
function PriceLine({
  chart, p, W, H, ratio, up, accent, px, long,
}: {
  chart: ChartData; p: number; W: number; H: number; ratio: ShareRatio; up: boolean; accent: string;
  px: (n: number) => number; long: boolean;
}) {
  const box = lineBox(ratio, W, H);
  const padX = box.left, w = box.w, top = box.top, h = box.h;
  const padY = Math.min(px(78), h * 0.27);
  const t0 = chart.pts[0].t;
  const t1 = chart.pts[chart.pts.length - 1].t;
  const span = Math.max(1, t1 - t0);
  const X = (t: number) => ((t - t0) / span) * w;
  const range = Math.max(1e-9, chart.max - chart.min);
  const Y = (v: number) => h - padY - ((v - chart.min) / range) * (h - padY * 2);

  // decimate for a light SVG
  const step = Math.max(1, Math.floor(chart.pts.length / 420));
  const pts = chart.pts.filter((_, i) => i % step === 0 || i === chart.pts.length - 1);
  const d = pts.map((q, i) => `${i ? "L" : "M"}${X(q.t).toFixed(1)} ${Y(q.p).toFixed(1)}`).join(" ");
  const seg = pts.filter((q) => q.t >= chart.entry.t && q.t <= chart.exit.t);
  const dSeg = [
    `M${X(chart.entry.t).toFixed(1)} ${Y(chart.entry.p).toFixed(1)}`,
    ...seg.map((q) => `L${X(q.t).toFixed(1)} ${Y(q.p).toFixed(1)}`),
    `L${X(chart.exit.t).toFixed(1)} ${Y(chart.exit.p).toFixed(1)}`,
  ].join(" ");

  const f = clamp01((p - 0.03) / 0.5); // linear draw 3% → 53%
  const cx = f * w;
  // head position
  let hy = Y(pts[0].p);
  for (let i = 1; i < pts.length; i++) {
    const ax = X(pts[i - 1].t), bx = X(pts[i].t);
    if (cx <= bx) {
      const k = bx === ax ? 0 : (cx - ax) / (bx - ax);
      hy = Y(pts[i - 1].p) + (Y(pts[i].p) - Y(pts[i - 1].p)) * clamp01(k);
      break;
    }
    hy = Y(pts[i].p);
  }

  const buy = "#34d399";
  const sell = "#f87171";
  const fs = px(30);
  const marker = (kind: "Entry" | "Exit", t: number, price: number, isBuy: boolean, below: boolean) => {
    const shift = kind === "Entry" ? -1 : 1;
    const x = X(t);
    const y = Y(price);
    const shown = clamp01((cx - x) / (w * 0.02) + (cx >= x ? 0.001 : 0));
    if (cx < x) return null;
    const label = `${kind}  ${fmtNum(price)}`;
    const bw = label.length * fs * 0.58 + px(36);
    const bh = fs * 1.9;
    const bx = Math.min(w - bw / 2, Math.max(bw / 2, x + shift * bw * 0.22));
    const by = below ? y + px(26) : y - px(26) - bh;
    const col = isBuy ? buy : sell;
    const dark = kind === "Exit";
    return (
      <g key={kind} opacity={shown} style={{ transformOrigin: `${x}px ${y}px` }}>
        <line x1={x} x2={bx} y1={y} y2={below ? by : by + bh} stroke="rgba(255,255,255,0.35)" strokeWidth={px(2)} />
        <circle cx={x} cy={y} r={px(17)} fill={col} opacity={0.28} />
        <circle cx={x} cy={y} r={px(9)} fill={col} stroke="#fff" strokeWidth={px(3)} />
        <rect x={bx - bw / 2} y={by} width={bw} height={bh} rx={bh / 2} fill={dark ? "rgba(40,40,44,0.92)" : "rgba(255,255,255,0.96)"} />
        <text x={bx} y={by + bh / 2} textAnchor="middle" dominantBaseline="central" fontSize={fs} fontWeight={800} fill={dark ? "#fff" : "#0b0b0d"} style={{ fontVariantNumeric: "tabular-nums", letterSpacing: "-0.01em" }}>
          {label}
        </text>
      </g>
    );
  };

  // B / S badges for every fill between the first and the last (multi-execution trades)
  const badge = (e: { t: number; p: number; side: "B" | "S" }, i: number) => {
    const x = X(e.t);
    if (cx < x) return null;
    const y = Y(e.p);
    const col = e.side === "B" ? buy : sell;
    const r = px(21);
    const shown = clamp01((cx - x) / (w * 0.02) + 0.001);
    return (
      <g key={`b${i}`} opacity={shown}>
        <circle cx={x} cy={y} r={r + px(8)} fill={col} opacity={0.25} />
        <circle cx={x} cy={y} r={r} fill={col} stroke="#fff" strokeWidth={px(3)} />
        <text x={x} y={y + 1} textAnchor="middle" dominantBaseline="central" fontSize={px(24)} fontWeight={800} fill="#fff">
          {e.side}
        </text>
      </g>
    );
  };

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      style={{ position: "absolute", left: padX, top, overflow: "visible", pointerEvents: "none" }}
    >
      <defs>
        <clipPath id="ts-line-clip">
          <rect x={-10} y={-40} width={cx + 10} height={h + 80} />
        </clipPath>
        <linearGradient id="ts-line-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g clipPath="url(#ts-line-clip)">
        <path d={`${d} L${w} ${h - padY / 2} L0 ${h - padY / 2} Z`} fill="url(#ts-line-fill)" />
        <path d={d} fill="none" stroke="rgba(255,255,255,0.92)" strokeWidth={px(5)} strokeLinejoin="round" strokeLinecap="round" />
        <path d={dSeg} fill="none" stroke={up ? buy : sell} strokeWidth={px(8)} strokeLinejoin="round" strokeLinecap="round" opacity={0.95} style={{ filter: `drop-shadow(0 0 ${px(10)}px ${accent})` }} />
      </g>
      {f < 1 && f > 0 && <circle cx={cx} cy={hy} r={px(9)} fill="#fff" style={{ filter: "drop-shadow(0 0 10px #fff)" }} />}
      {/* the higher price gets its label above the line, the lower one below — they never collide */}
      {chart.execs?.map(badge)}
      {!chart.execs && marker("Entry", chart.entry.t, chart.entry.p, long, chart.entry.p < chart.exit.p)}
      {!chart.execs && marker("Exit", chart.exit.t, chart.exit.p, !long, chart.exit.p <= chart.entry.p)}
    </svg>
  );
}

function fmtPrice(v: number | string | undefined): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  if (Number.isNaN(n)) return String(v);
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);
/** Map global progress onto a sub-range with ease-out cubic. */
export function phase(p: number, start: number, end: number) {
  const t = clamp01((p - start) / (end - start));
  return 1 - Math.pow(1 - t, 3);
}
/** Slight overshoot for hero elements. */
export function pop(p: number, start: number, end: number) {
  const t = clamp01((p - start) / (end - start));
  const e = 1 - Math.pow(1 - t, 3);
  return e + Math.sin(t * Math.PI) * 0.06 * (1 - t);
}

export const ShareableTradeCard = memo(
  forwardRef<HTMLDivElement, Props>(function ShareableTradeCard(
    { trade, entryPrice, exitPrice, size, displayName, handle, options, progress = 1, chart, bgImage, bgVideoUrl, bgFrame },
    ref,
  ) {
    const p = clamp01(progress);
    const th = THEMES[options.theme] ?? THEMES.midnight;
    const { w: W, h: H } = RATIOS[options.ratio] ?? RATIOS["9:16"];
    const landscape = options.ratio === "16:9";
    const square = options.ratio === "1:1";
    const compact = landscape || square;

    const positive = trade.returned >= 0;
    const pillBase = positive ? th.pos : th.neg;
    const accentColor = positive ? th.pos : th.neg;

    const rr = trade.risked > 0 ? trade.returned / trade.risked : 0;
    const pct = trade.risked > 0 ? (trade.returned / trade.risked) * 100 : 0;

    const rows = useMemo(() => {
      const entry = fmtPrice(entryPrice);
      const exit = fmtPrice(exitPrice);
      const out: Array<[string, string, string?]> = [];
      if (options.showSize && size !== undefined && size !== "") out.push(["Contracts", String(size)]);
      if (options.showPrices && entry) out.push(["Entry Price", entry]);
      if (options.showPrices && exit) out.push(["Exit Price", exit]);
      if (trade.session) out.push(["Session", trade.session]);
      if (options.showSetup && trade.confluences?.length)
        out.push(["Setup", trade.confluences.slice(0, 2).join(" · ")]);
      if (rr) out.push(["R Multiple", `${rr > 0 ? "+" : ""}${rr.toFixed(2)}R`, accentColor]);
      out.push([
        options.hideAmount ? "Return on Risk" : "Total PnL",
        options.hideAmount
          ? `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`
          : fmtMoney(trade.returned),
        accentColor,
      ]);
      return out;
    }, [
      entryPrice,
      exitPrice,
      size,
      options.showSize,
      options.showPrices,
      options.showSetup,
      options.hideAmount,
      trade.session,
      trade.confluences,
      trade.returned,
      rr,
      pct,
      accentColor,
      compact,
    ]);

    // Animation phases
    const brand = phase(p, 0, 0.18);
    const chart_ = phase(p, 0, 0.35);
    const pnl = phase(p, 0.16, 0.66);
    const heroPop = pop(p, 0.18, 0.5);
    const head = phase(p, 0.42, 0.68);
    const statsBase = 0.55;
    const sweep = clamp01((p - 0.3) / 0.35); // shimmer across the hero pill

    // Multi-execution trades: the counter follows the open + closed P&L as the line is drawn.
    const multi = !!(options.showPriceLine && chart?.execs);
    const lineF = clamp01((p - 0.03) / 0.5);
    let counted = trade.returned * pnl;
    if (multi && chart) {
      const t0 = chart.pts[0].t;
      const t1 = chart.pts[chart.pts.length - 1].t;
      counted = lineF >= 1 ? trade.returned : (runningPnl(chart, t0 + lineF * (t1 - t0)) ?? 0);
    }
    const pill = multi ? (counted >= 0 ? th.pos : th.neg) : pillBase;
    const countedPct = multi ? (trade.risked > 0 ? (counted / trade.risked) * 100 : 0) : pct * pnl;

    const bg = bgFrame ?? bgImage ?? (options.showChart ? trade.chartImages?.[0] || trade.chartImage : undefined);
    const density = landscape ? 0.72 : square ? 0.76 : 1;
    const px = (n: number) => Math.round(n * density);

    const dateLabel = options.showDate
      ? new Date(trade.datetime).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : null;

    return (
      <div
        ref={ref}
        style={{
          width: W,
          height: H,
          position: "relative",
          overflow: "hidden",
          backgroundColor: th.base,
          fontFamily: "'Plus Jakarta Sans','Inter',system-ui,sans-serif",
          color: "#ffffff",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: landscape ? "52px 64px 48px" : square ? "56px 60px 52px" : "84px 72px 72px",
          contain: "paint",
        }}
      >
        {/* Background media / gradient — subtle zoom-in */}
        <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
          {!bgFrame && bgVideoUrl ? (
            <video
              src={bgVideoUrl}
              autoPlay
              muted
              loop
              playsInline
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: `scale(${1.14 - 0.14 * chart_})`,
                opacity: (0.25 + 0.75 * chart_) * (1 - options.dim),
                filter: options.blurChart ? "blur(14px)" : undefined,
              }}
            />
          ) : bg ? (
            <img
              src={bg}
              alt=""
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: `scale(${1.14 - 0.14 * chart_})`,
                opacity: (0.25 + 0.75 * chart_) * (1 - options.dim),
                filter: options.blurChart ? "blur(14px)" : undefined,
                willChange: "transform, opacity",
              }}
            />
          ) : (
            <div
              style={{
                position: "absolute",
                inset: 0,
                transform: `scale(${1.1 - 0.1 * chart_})`,
                background: `radial-gradient(70% 45% at 50% 22%, ${th.glow}, transparent 70%), linear-gradient(180deg,#101615 0%,#0a0d0c 55%,#050706 100%)`,
              }}
            />
          )}
        </div>

        {/* Deep premium fade */}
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
        {/* Accent aura behind the hero */}
        <div
          style={{
            position: "absolute",
            left: "-10%",
            bottom: "18%",
            width: "80%",
            height: "34%",
            background: `radial-gradient(closest-side, ${accentColor}22, transparent 72%)`,
            opacity: pnl,
          }}
        />

        {options.showPriceLine && chart && (
          <PriceLine
            chart={chart}
            p={p}
            W={W}
            H={H}
            ratio={options.ratio}
            up={positive}
            accent={accentColor}
            px={px}
            long={trade.direction === "Long"}
          />
        )}

        {/* Brand row */}
        <div
          data-g="brand"
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            gap: px(22),
            opacity: brand,
            transform: `translateY(${(1 - brand) * -28}px)`,
            willChange: "transform, opacity",
          }}
        >
          {options.showLogo && (
            <>
              <svg width={px(56)} height={px(56)} viewBox="0 0 100 100" fill="#ffffff">
                <path fillRule="evenodd" d={LOGO_PATH} />
              </svg>
              <div style={{ fontSize: px(46), fontWeight: 800, letterSpacing: "-0.02em" }}>
                TRADE SENTINEL
              </div>
            </>
          )}
          {options.showLogo && options.showUsername && (
            <div style={{ fontSize: px(40), fontWeight: 500, color: "rgba(255,255,255,0.6)" }}>×</div>
          )}
          {options.showUsername && (
            <div style={{ fontSize: px(44), fontWeight: 700, letterSpacing: "-0.01em" }}>
              {displayName.toLowerCase()}
            </div>
          )}
          {dateLabel && (
            <div
              style={{
                marginLeft: "auto",
                fontSize: px(32),
                fontWeight: 600,
                color: "rgba(255,255,255,0.55)",
              }}
            >
              {dateLabel}
            </div>
          )}
        </div>

        {/* Main block — compact ratios use a true two-column composition so
            every enabled field remains visible instead of being silently cut. */}
        <div
          style={{
            position: "relative",
            display: compact ? "grid" : "flex",
            gridTemplateColumns: compact ? (landscape ? "minmax(0, 1fr) minmax(0, 1fr)" : "1fr 1fr") : undefined,
            gridTemplateRows: compact ? "auto auto" : undefined,
            flexDirection: compact ? undefined : "column",
            columnGap: compact ? px(64) : undefined,
            rowGap: px(26),
          }}
        >
          <div
            data-g="head"
            style={{
              display: "flex",
              alignItems: "center",
              gap: px(22),
              opacity: head,
              transform: `translateY(${(1 - head) * 36}px)`,
              willChange: "transform, opacity",
              gridColumn: compact ? "1" : undefined,
            }}
          >
            <div
              style={{
                width: px(62),
                height: px(62),
                borderRadius: "50%",
                background: accentColor,
                display: "grid",
                placeItems: "center",
                fontSize: px(30),
                fontWeight: 800,
                color: th.ink,
              }}
            >
              {trade.direction === "Long" ? "▲" : "▼"}
            </div>
            <div style={{ fontSize: px(64), fontWeight: 700, letterSpacing: "-0.02em" }}>
              {trade.ticker.toUpperCase()}
            </div>
            <div
              style={{
                fontSize: px(28),
                fontWeight: 700,
                letterSpacing: "0.16em",
                textTransform: "uppercase",
                color: "rgba(255,255,255,0.5)",
                border: "1px solid rgba(255,255,255,0.16)",
                borderRadius: 999,
                padding: `${px(8)}px ${px(20)}px`,
              }}
            >
              {trade.direction}
            </div>
          </div>

          <div
            data-g="pill"
            data-dyn="pnl"
            style={{
              position: "relative",
              alignSelf: "flex-start",
              overflow: "hidden",
              background: pill,
              color: th.ink,
              borderRadius: px(24),
              padding: `${px(18)}px ${px(40)}px`,
              fontSize: px(compact ? 96 : 116),
              fontWeight: 800,
              letterSpacing: "-0.045em",
              lineHeight: 1.05,
              fontVariantNumeric: "tabular-nums",
              opacity: 0.15 + 0.85 * clamp01(pnl * 6),
              transform: `scale(${0.94 + 0.06 * clamp01(heroPop)})`,
              transformOrigin: "left center",
              boxShadow: `0 30px 90px -30px ${pill}`,
              willChange: "transform, opacity",
              gridColumn: compact ? "1" : undefined,
            }}
          >
            {options.hideAmount
              ? `${countedPct > 0 ? "+" : ""}${countedPct.toFixed(1)}%`
              : fmtMoney(counted)}
            {/* shimmer sweep */}
            <div
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                width: "45%",
                left: `${-45 + sweep * 145}%`,
                background:
                  "linear-gradient(100deg, transparent, rgba(255,255,255,0.55), transparent)",
                opacity: sweep > 0 && sweep < 1 ? 0.8 : 0,
              }}
            />
          </div>

          <div
            style={{
              display: compact && !landscape ? "grid" : "flex",
              gridTemplateColumns: compact && !landscape ? "repeat(2, minmax(0, 1fr))" : undefined,
              flexDirection: compact && !landscape ? undefined : "column",
              columnGap: compact ? px(38) : undefined,
              gap: compact ? px(landscape ? 2 : 8) : 6,
              marginTop: compact ? 0 : px(18),
              gridColumn: compact ? (landscape ? "1" : "2") : undefined,
              gridRow: compact ? (landscape ? "3" : "1 / span 2") : undefined,
              alignSelf: compact ? "center" : undefined,
            }}
          >
            {rows.map(([label, value, color], i) => {
              const s = phase(p, statsBase + i * 0.055, statsBase + i * 0.055 + 0.22);
              return (
                <div
                  key={label}
                  data-g={`row-${i}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: `${px(14)}px 0`,
                    borderBottom: "1px solid rgba(255,255,255,0.05)",
                    opacity: s,
                    transform: `translateY(${(1 - s) * 42}px)`,
                    willChange: "transform, opacity",
                  }}
                >
                  <div
                    style={{
                      minWidth: 0,
                      fontSize: px(compact ? 32 : 40),
                      fontWeight: 600,
                      color: "rgba(255,255,255,0.55)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {label}
                  </div>
                  <div
                    style={{
                      fontSize: px(compact ? 34 : 42),
                      fontWeight: 800,
                      letterSpacing: "-0.02em",
                      fontVariantNumeric: "tabular-nums",
                      color: color ?? "#ffffff",
                      whiteSpace: "nowrap",
                      marginLeft: px(12),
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
          data-g="footer"
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            gap: px(22),
            fontSize: px(32),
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
          <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" style={{ verticalAlign: "-0.12em" }}><circle cx="12" cy="12" r="8.8" /><ellipse cx="12" cy="12" rx="3.8" ry="8.8" /><path d="M3.2 12h17.6" /></svg>
          <span>tradesentinel.co</span>
        </div>
      </div>
    );
  }),
);
