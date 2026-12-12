import { forwardRef, memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CHECK_PATH, LOGO_PATH, SEAL_PATH } from "@/lib/logo-path";
import { fmtMoney } from "@/lib/format";
import type { Trade } from "@/lib/trades";
import { MARK_COLORS, clipX, lineFrac, markPop, pointsToPath, projectLine, visiblePoints, type TradeLine } from "@/lib/tradeLine";

export type ShareRatio = "9:16" | "4:5" | "1:1" | "16:9";
export type ShareTheme = "midnight" | "emerald" | "mono" | "sunset";

export interface TradeShareOptions {
  /** recap = the video-style recap (default); classic = the original glass-panel card */
  style: "recap" | "classic";
  showPrices: boolean;
  showSize: boolean;
  showUsername: boolean;
  showLogo: boolean;
  showDate: boolean;
  showSetup: boolean;
  showChart: boolean;
  /** thin price line with the entry / exit markers */
  showLine: boolean;
  blurChart: boolean;
  hideAmount: boolean;
  ratio: ShareRatio;
  theme: ShareTheme;
  dim: number; // 0..1 extra darkening of the background media
}

export const DEFAULT_SHARE_OPTIONS: TradeShareOptions = {
  style: "recap",
  showPrices: true,
  showSize: true,
  showUsername: true,
  showLogo: true,
  showDate: true,
  showSetup: true,
  showChart: true,
  showLine: true,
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
  /** profile photo as a data URL (so it can be exported); falls back to the initial */
  avatarUrl?: string | null;
  /** the trade's chart screenshot as a data URL (survives the PNG export on every browser) */
  chartSrc?: string | null;
  options: TradeShareOptions;
  /** 0 → 1 animation progress. 1 = fully settled (used for static export). */
  progress?: number;
  /** custom backdrop: image URL, a video URL (live preview), or a pre-rendered video frame (export) */
  bgImage?: string;
  bgVideoUrl?: string;
  bgFrame?: string;
  /** price line + entry/exit markers (real candles, or the labelled illustrative entry → exit line) */
  line?: TradeLine | null;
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
    { trade, entryPrice, exitPrice, size, displayName, handle, avatarUrl, chartSrc, options, progress = 1, bgImage, bgVideoUrl, bgFrame, line },
    ref,
  ) {
    const p = clamp01(progress);
    const th = THEMES[options.theme] ?? THEMES.midnight;
    const { w: W, h: H } = RATIOS[options.ratio] ?? RATIOS["9:16"];
    const landscape = options.ratio === "16:9";
    const square = options.ratio === "1:1";
    const compact = landscape || square;

    const positive = trade.returned >= 0;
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
      // The big number above already shows the result, so it is not repeated as a cell.
      if (rr) out.push(["R multiple", `${rr > 0 ? "+" : ""}${rr.toFixed(2)}R`, rr > 0 ? th.pos : th.neg]);
      if (options.showSetup && trade.confluences?.length) {
        const setup = trade.confluences.slice(0, 2).join(" · ");
        out.push(["Setup", setup.length > 38 ? `${setup.slice(0, 37)}…` : setup]);
      }
      return out;
    }, [
      entryPrice,
      exitPrice,
      size,
      options.showSize,
      options.showPrices,
      options.showSetup,
      trade.session,
      trade.confluences,
      rr,
      th.pos,
      th.neg,
    ]);

    // Animation phases
    const brand = phase(p, 0, 0.18);
    const chart_ = phase(p, 0, 0.35);
    const pnl = phase(p, 0.16, 0.66);
    const heroPop = pop(p, 0.18, 0.5);
    const head = phase(p, 0.42, 0.68);
    const statsBase = 0.55;

    const counted = trade.returned * pnl;
    const countedPct = pct * pnl;
    const heroFinal = options.hideAmount ? `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%` : fmtMoney(trade.returned);
    const heroSize = (compact ? 118 : 138) * (heroFinal.length > 11 ? 0.78 : heroFinal.length > 9 ? 0.88 : 1);

    // A screenshot of the trader's own chart would fight the price line, so the line replaces it as the backdrop.
    const useLine = options.showLine && !!line;
    const bg = bgFrame ?? bgImage ?? (options.showChart && !useLine ? chartSrc || trade.chartImages?.[0] || trade.chartImage : undefined);
    const density = landscape ? 0.82 : square ? 0.8 : 1;
    const px = (n: number) => Math.round(n * density);

    // The price line lives in the free space between the brand row and the result block.
    const zoneRef = useRef<HTMLDivElement>(null);
    const [zone, setZone] = useState({ w: 0, h: 0 });
    useLayoutEffect(() => {
      const el = zoneRef.current;
      if (!el) return;
      const read = () => setZone((z) => (z.w === el.offsetWidth && z.h === el.offsetHeight ? z : { w: el.offsetWidth, h: el.offsetHeight }));
      read();
      const ro = new ResizeObserver(read);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);
    const markR = px(21);
    const lineW = Math.max(2, px(3.2));
    const boxH = Math.min(zone.h, landscape ? px(560) : Math.round(zone.w * 0.8));
    // keep the line's proportions the same in every format: when the zone is wide and short the line gets narrower and centred, never stretched
    const boxW = Math.min(zone.w, Math.round(boxH / (landscape ? 0.34 : 0.7)));
    const boxX = Math.round((zone.w - boxW) / 2);
    const showLineBox = useLine && boxW > 200 && boxH > 150;
    const geom = useMemo(
      () => (showLineBox && line ? projectLine(line, boxW, boxH, markR) : null),
      [showLineBox, line, boxW, boxH, markR],
    );
    const lf = lineFrac(p);
    const vis = geom ? visiblePoints(geom, lf) : [];
    const lineAlpha = phase(p, 0.03, 0.12);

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
          padding: landscape ? "56px 80px 52px" : square ? "56px 64px 52px" : "84px 72px 72px",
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

        {/* Deep premium fade — dark enough that a bright (white) chart screenshot never washes out the numbers */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(180deg, rgba(6,9,8,0.82) 0%, rgba(6,9,8,0.50) 14%, rgba(6,9,8,0.30) 30%, rgba(6,9,8,0.46) 48%, rgba(6,9,8,0.80) 62%, rgba(5,7,6,0.92) 74%, rgba(4,6,5,0.97) 86%, #030504 100%)",
          }}
        />
        {/* Brand row */}
        <div
          data-g="brand"
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: `${px(14)}px ${px(22)}px`,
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
                ESSENCE
              </div>
            </>
          )}
          {options.showLogo && options.showUsername && (
            <div style={{ fontSize: px(40), fontWeight: 500, color: "rgba(255,255,255,0.6)" }}>×</div>
          )}
          {options.showUsername && (
            <div style={{ display: "flex", alignItems: "center", gap: px(16) }}>
              <div
                style={{
                  width: px(68),
                  height: px(68),
                  borderRadius: "50%",
                  overflow: "hidden",
                  border: `${px(2.5)}px solid rgba(255,255,255,0.3)`,
                  background: "rgba(255,255,255,0.1)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: px(32),
                  fontWeight: 800,
                  color: "#ffffff",
                  flexShrink: 0,
                }}
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                ) : (
                  displayName.slice(0, 1).toUpperCase()
                )}
              </div>
              <div style={{ fontSize: px(44), fontWeight: 700, letterSpacing: "-0.01em" }}>
                {displayName.toLowerCase()}
              </div>
              <svg data-kind="check" width={px(40)} height={px(40)} viewBox="0 0 24 24" style={{ filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.45))" }}>
                <path d={SEAL_PATH} fill="#ffffff" />
                <path d={CHECK_PATH} fill="none" stroke="#0a0a0a" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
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

        {/* Price line zone */}
        <div ref={zoneRef} style={{ position: "relative", flex: 1, minHeight: 0, margin: `${px(18)}px 0` }}>
          {geom && line && (
            <>
              <div
                data-g="line"
                data-kind="chart"
                data-r={markR}
                data-sw={lineW}
                style={{ position: "absolute", left: boxX, width: boxW, top: (zone.h - boxH) / 2, height: boxH, opacity: lineAlpha }}
              >
                <svg width={boxW} height={boxH} viewBox={`0 0 ${boxW} ${boxH}`} style={{ display: "block", overflow: "visible" }}>
                  {vis.length > 1 && (
                    <>
                      <path d={pointsToPath(vis)} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={lineW * 3.2} strokeLinecap="round" strokeLinejoin="round" />
                      <path d={pointsToPath(vis)} fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth={lineW} strokeLinecap="round" strokeLinejoin="round" />
                      {clipX(vis, geom.entry.x, geom.exit.x).length > 1 && (
                        <>
                          <path d={pointsToPath(clipX(vis, geom.entry.x, geom.exit.x))} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={lineW * 5} strokeLinecap="round" strokeLinejoin="round" />
                          <path d={pointsToPath(clipX(vis, geom.entry.x, geom.exit.x))} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth={lineW * 2.4} strokeLinecap="round" strokeLinejoin="round" />
                          <path d={pointsToPath(clipX(vis, geom.entry.x, geom.exit.x))} fill="none" stroke="#ffffff" strokeWidth={lineW * 1.15} strokeLinecap="round" strokeLinejoin="round" />
                        </>
                      )}
                    </>
                  )}
                  {(
                    [
                      ["entry", geom.entry, MARK_COLORS.entry, MARK_COLORS.entryInk],
                      ["exit", geom.exit, MARK_COLORS.exit, MARK_COLORS.exitInk],
                    ] as const
                  ).map(([k, m, col, ink]) => {
                    const mp = markPop(p, m.f);
                    if (mp <= 0.01) return null;
                    return (
                      <g key={k} transform={`translate(${m.x} ${m.y}) scale(${0.4 + 0.6 * mp})`} opacity={mp}>
                        <circle r={markR + px(7)} fill={col} opacity={0.16} />
                        <circle r={markR} fill={col} stroke="rgba(255,255,255,0.85)" strokeWidth={Math.max(1.5, px(2))} />
                        <text textAnchor="middle" dominantBaseline="central" y={px(1)} fill={ink} fontSize={px(24)} fontWeight={800} fontFamily="'Plus Jakarta Sans','Inter',system-ui,sans-serif">
                          {m.side}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
              {line.kind !== "market" && (
                <div
                  data-g="line-note"
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    textAlign: "center",
                    bottom: (zone.h - boxH) / 2 + px(2),
                    fontSize: px(19),
                    fontWeight: 700,
                    letterSpacing: "0.2em",
                    textTransform: "uppercase",
                    color: "rgba(255,255,255,0.42)",
                    opacity: phase(p, 0.5, 0.62),
                  }}
                >
                  {line.kind === "traced" ? "Traced from your chart" : "Illustrative path"}
                </div>
              )}
            </>
          )}
        </div>

        {/* Result on the left/top, every stat on ONE dark glass panel. Pinned to the bottom so the chart stays visible above. */}
        <div
          style={{
            position: "relative",
            marginTop: "auto",
            display: landscape ? "grid" : "flex",
            gridTemplateColumns: landscape ? (rows.length ? "minmax(0, 1fr) minmax(0, 0.95fr)" : "1fr") : undefined,
            flexDirection: landscape ? undefined : "column",
            alignItems: landscape ? "end" : undefined,
            columnGap: px(72),
            rowGap: px(36),
            marginBottom: px(landscape ? 130 : 150),
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: px(30), minWidth: 0 }}>
            <div
              data-g="head"
              style={{
                display: "flex",
                alignItems: "center",
                gap: px(20),
                opacity: head,
                transform: `translateY(${(1 - head) * 36}px)`,
                willChange: "transform, opacity",
              }}
            >
              <div
                style={{
                  width: px(58),
                  height: px(58),
                  borderRadius: "50%",
                  border: `${Math.max(2, px(2))}px solid rgba(255,255,255,0.4)`,
                  display: "grid",
                  placeItems: "center",
                  fontSize: px(24),
                  fontWeight: 800,
                  color: "#ffffff",
                }}
              >
                {trade.direction === "Long" ? "▲" : "▼"}
              </div>
              <div style={{ fontSize: px(62), fontWeight: 700, letterSpacing: "-0.02em" }}>{trade.ticker.toUpperCase()}</div>
              <div
                style={{
                  fontSize: px(26),
                  fontWeight: 700,
                  letterSpacing: "0.16em",
                  textTransform: "uppercase",
                  color: "rgba(255,255,255,0.62)",
                  border: "1px solid rgba(255,255,255,0.2)",
                  borderRadius: 999,
                  padding: `${px(8)}px ${px(20)}px`,
                }}
              >
                {trade.direction}
              </div>
              <div
                style={{
                  fontSize: px(26),
                  fontWeight: 800,
                  letterSpacing: "0.16em",
                  textTransform: "uppercase",
                  color: accentColor,
                  border: `1px solid ${accentColor}66`,
                  borderRadius: 999,
                  padding: `${px(8)}px ${px(20)}px`,
                }}
              >
                {trade.returned > 0 ? "Win" : trade.returned < 0 ? "Loss" : "Even"}
              </div>
            </div>

            <div style={{ position: "relative", padding: `${px(76)}px ${px(56)}px ${px(34)}px` }}>
              <div
                data-g="frame"
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: px(38),
                  backgroundColor: "rgba(7,9,9,0.58)",
                  border: `${Math.max(2, px(2))}px solid ${accentColor}59`,
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.09)",
                  opacity: 0.15 + 0.85 * clamp01(pnl * 6),
                }}
              >
                <div style={{ position: "absolute", top: 0, left: px(56), width: px(120), height: px(5), borderRadius: `0 0 ${px(5)}px ${px(5)}px`, backgroundColor: accentColor }} />
                <div style={{ position: "absolute", top: px(26), left: px(56), fontSize: px(22), fontWeight: 700, letterSpacing: "0.24em", textTransform: "uppercase", color: "rgba(255,255,255,0.58)" }}>
                  {options.hideAmount ? "Return" : "Total P&L"}
                </div>
              </div>
              <div
                data-g="pill"
                data-dyn="pnl"
                style={{
                  position: "relative",
                  color: "#ffffff",
                  fontSize: px(heroSize),
                  fontWeight: 700,
                  letterSpacing: "-0.05em",
                  lineHeight: 1,
                  fontVariantNumeric: "tabular-nums",
                  opacity: 0.15 + 0.85 * clamp01(pnl * 6),
                  transform: `scale(${0.96 + 0.04 * clamp01(heroPop)})`,
                  transformOrigin: "left center",
                  willChange: "transform, opacity",
                }}
              >
                {options.hideAmount ? `${countedPct > 0 ? "+" : ""}${countedPct.toFixed(1)}%` : fmtMoney(counted)}
              </div>
            </div>
          </div>

          {rows.length > 0 && (
            <div
              style={{
                position: "relative",
                transform: `translateY(${(1 - phase(p, 0.5, 0.74)) * 42}px)`,
                opacity: phase(p, 0.5, 0.74),
              }}
            >
              <div
                style={{
                  position: "relative",
                  display: "grid",
                  gridTemplateColumns: `repeat(${landscape ? 2 : 3}, minmax(0, 1fr))`,
                  columnGap: px(28),
                  rowGap: px(30),
                  padding: `${px(8)}px ${px(8)}px`,
                  textShadow: "0 2px 22px rgba(0,0,0,0.7)",
                }}
              >
                {rows.map(([label, value, color], i) => {
                  const sPh = phase(p, statsBase + i * 0.05, statsBase + i * 0.05 + 0.2);
                  return (
                    <div
                      key={label}
                      data-g={`row-${i}`}
                      style={{
                        gridColumn: label === "Setup" ? "1 / -1" : undefined,
                        minWidth: 0,
                        opacity: sPh,
                        transform: `translateY(${(1 - sPh) * 30}px)`,
                        willChange: "transform, opacity",
                      }}
                    >
                      <div
                        style={{
                          fontSize: px(22),
                          fontWeight: 700,
                          letterSpacing: "0.14em",
                          textTransform: "uppercase",
                          color: "rgba(255,255,255,0.5)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {label}
                      </div>
                      <div
                        style={{
                          marginTop: px(8),
                          fontSize: px(40),
                          fontWeight: 800,
                          letterSpacing: "-0.02em",
                          fontVariantNumeric: "tabular-nums",
                          color: color ?? "#ffffff",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {value}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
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
