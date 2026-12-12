import { forwardRef, memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LOGO_PATH } from "@/lib/logo-path";
import type { Trade } from "@/lib/trades";
import { SignalGem } from "@/components/journal/SignalGem";
import { MARK_COLORS, clipX, fmtRecap, lineFrac, lineWarp, liveResult, markPop, pointsToPath, projectLine, tint, visiblePoints, withAlpha, type TradeLine } from "@/lib/tradeLine";
import { RATIOS, THEMES, clamp01, phase, tickerFlag, type TradeShareOptions } from "./ShareableTradeCard";

/** The recap schedule (card progress 0..1): the line draws while the result counts along it, the rest is already in place. */
export const RECAP = { lineA: 0.08, lineB: 0.78 } as const;

/** Result text for the badge: dollars (with thousands separators) or % of the risk. */
export const recapText = (v: number, risk: number, asPct: boolean) => {
  if (!asPct) return fmtRecap(v);
  const pc = risk > 0 ? (v / risk) * 100 : 0;
  const r = Math.round(pc * 10) / 10;
  return `${r > 0 ? "+" : ""}${r.toFixed(1)}%`;
};

const fmtPrice = (v: number | string | undefined): string | undefined => {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  if (Number.isNaN(n)) return String(v);
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/** Small US flag as vector art (flag emoji are plain letters on Windows). */
export function UsFlag({ w, h }: { w: number; h: number }) {
  return (
    <svg data-kind="flag" width={w} height={h} viewBox="0 0 38 26" style={{ display: "block", flexShrink: 0 }}>
      <defs>
        <clipPath id="usf">
          <rect width="38" height="26" rx="5" />
        </clipPath>
      </defs>
      <g clipPath="url(#usf)">
        <rect width="38" height="26" fill="#ffffff" />
        {[0, 2, 4, 6, 8, 10, 12].map((i) => (
          <rect key={i} y={(i * 26) / 13} width="38" height={26 / 13} fill="#d9373f" />
        ))}
        <rect width="17" height={(26 * 7) / 13} fill="#2f3f86" />
      </g>
    </svg>
  );
}

interface Props {
  trade: Trade;
  entryPrice?: number | string;
  exitPrice?: number | string;
  size?: number | string;
  displayName: string;
  handle: string;
  options: TradeShareOptions;
  progress?: number;
  chartSrc?: string | null;
  bgImage?: string;
  bgVideoUrl?: string;
  bgFrame?: string;
  line?: TradeLine | null;
}

export const RecapTradeCard = memo(
  forwardRef<HTMLDivElement, Props>(function RecapTradeCard(
    { trade, entryPrice, exitPrice, size, displayName, handle, options, progress = 1, chartSrc, bgImage, bgVideoUrl, bgFrame, line },
    ref,
  ) {
    const p = clamp01(progress);
    const th = THEMES[options.theme] ?? THEMES.midnight;
    const { w: W, h: H } = RATIOS[options.ratio] ?? RATIOS["9:16"];
    const landscape = options.ratio === "16:9";
    const square = options.ratio === "1:1";
    const density = landscape ? 0.82 : square ? 0.8 : 1;
    const px = (n: number) => Math.round(n * density);
    const long = trade.direction === "Long";
    const risk = trade.risked > 0 ? trade.risked : 0;

    const useLine = options.showLine && !!line;
    const bg = bgFrame ?? bgImage ?? (options.showChart && !useLine ? chartSrc || trade.chartImages?.[0] || trade.chartImage : undefined);
    const bgA = phase(p, 0, 0.18);

    // the price line zone (free space between the brand row and the result block)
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
    const markR = px(20);
    const lineW = Math.max(2.5, px(4));
    const boxH = Math.min(zone.h, landscape ? px(640) : Math.round(zone.w * 0.95));
    // keep the line's proportions the same in every format: when the zone is wide and short the line gets narrower and centred, never stretched
    const boxW = Math.min(zone.w, Math.round(boxH / (landscape ? 0.34 : 0.7)));
    const boxX = Math.round((zone.w - boxW) / 2);
    const showLineBox = useLine && boxW > 200 && boxH > 150;
    const geom = useMemo(() => (showLineBox && line ? projectLine(line, boxW, boxH, markR) : null), [showLineBox, line, boxW, boxH, markR]);
    const warp = lineWarp(line);
    const lf = lineFrac(p, RECAP.lineA, RECAP.lineB, warp);
    const vis = geom ? visiblePoints(geom, lf) : [];

    // the result counts along the line (real candles) or simply ramps up when there is no line
    const live = geom && line ? liveResult(line, lf, trade.returned, long) : trade.returned * phase(p, RECAP.lineA, RECAP.lineB);
    const positive = live >= 0;
    const badgeFill = positive ? th.pillPos : th.pillNeg;
    const finalPositive = trade.returned >= 0;
    const liveText = recapText(live, risk, options.hideAmount);

    const rows = useMemo(() => {
      const out: Array<[string, string, string?]> = [];
      const e = fmtPrice(entryPrice);
      const x = fmtPrice(exitPrice);
      if (options.showSize && size !== undefined && size !== "") out.push(["Contracts", String(size)]);
      if (options.showPrices && e) out.push(["Entry Price", e]);
      if (options.showPrices && x) out.push(["Exit Price", x]);
      out.push(["Total P&L", recapText(trade.returned, risk, options.hideAmount), finalPositive ? th.pillPos : th.pillNeg]);
      return out;
    }, [entryPrice, exitPrice, size, options.showSize, options.showPrices, options.hideAmount, trade.returned, risk, finalPositive, th.pillPos, th.pillNeg]);

    const dateLabel = options.showDate ? new Date(trade.datetime).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : null;
    const flag = tickerFlag(trade.ticker);
    const flagIsUs = flag === "🇺🇸";

    const brand = phase(p, 0, 0.12);
    const head = phase(p, 0.03, 0.16);
    const badge = phase(p, 0.05, 0.18);
    const rowA = (i: number) => phase(p, 0.09 + i * 0.03, 0.22 + i * 0.03);
    const footer = phase(p, 0.14, 0.28);
    const lineAlpha = phase(p, 0.06, 0.14);
    const shadow = "0 2px 18px rgba(0,0,0,0.65)";
    const ticker = trade.ticker.toUpperCase();

    const statBlock = (
      <div style={{ display: "grid", rowGap: px(22), textShadow: shadow }}>
        {rows.map(([label, value, color], i) => (
          <div
            key={label}
            data-g={`row-${i}`}
            style={{ display: "grid", gridTemplateColumns: `${px(landscape ? 300 : 360)}px auto`, alignItems: "baseline", opacity: rowA(i), transform: `translateY(${(1 - rowA(i)) * 24}px)` }}
          >
            <span style={{ fontSize: px(38), fontWeight: 500, color: "rgba(255,255,255,0.6)", whiteSpace: "nowrap" }}>{label}</span>
            <span style={{ fontSize: px(40), fontWeight: 600, color: color ?? "#ffffff", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{value}</span>
          </div>
        ))}
      </div>
    );

    const headBlock = (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: px(26), minWidth: 0 }}>
        <div
          data-g="head"
          style={{ display: "flex", alignItems: "center", gap: px(22), opacity: head, transform: `translateY(${(1 - head) * 24}px)`, textShadow: shadow }}
        >
          {flagIsUs ? <UsFlag w={px(68)} h={px(46)} /> : <span style={{ fontSize: px(50), lineHeight: 1 }}>{flag}</span>}
          <span style={{ fontSize: px(66), fontWeight: 600, letterSpacing: "-0.01em" }}>{ticker}</span>
        </div>
        <div
          data-g="badge"
          data-dyn="pnl"
          style={{
            display: "inline-block",
            // a graphite plate with an outcome-coloured signal stripe on the left edge, a hairline rim, a soft glow and a tinted number
            backgroundColor: "rgba(10,11,13,0.84)",
            color: tint(badgeFill, 0.35),
            borderRadius: px(26),
            padding: `${px(10)}px ${px(36)}px ${px(14)}px ${px(46)}px`,
            fontSize: px(landscape ? 118 : 124),
            fontWeight: 700,
            letterSpacing: "-0.025em",
            lineHeight: 1.1,
            fontVariantNumeric: "tabular-nums",
            whiteSpace: "nowrap",
            boxShadow: [
              `inset ${px(6)}px 0 0 ${badgeFill}`,
              `inset 0 0 0 ${Math.max(1, px(1.5))}px rgba(255,255,255,0.12)`,
              `inset 0 ${Math.max(1, px(1.5))}px 0 rgba(255,255,255,0.2)`,
              `0 ${px(16)}px ${px(44)}px rgba(0,0,0,0.55)`,
              `0 0 ${px(52)}px ${withAlpha(badgeFill, 0.22)}`,
            ].join(", "),
            textShadow: `0 0 ${px(30)}px ${withAlpha(badgeFill, 0.3)}`,
            opacity: badge,
            transform: `translateY(${(1 - badge) * 24}px)`,
          }}
        >
          {liveText}
        </div>
      </div>
    );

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
          padding: landscape ? "56px 80px 52px" : square ? "56px 64px 52px" : "84px 72px 72px",
          contain: "paint",
        }}
      >
        {/* backdrop: the trader's own photo / video, their chart, or Essence black */}
        <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
          {!bgFrame && bgVideoUrl ? (
            <video
              src={bgVideoUrl}
              autoPlay
              muted
              loop
              playsInline
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: (0.3 + 0.7 * bgA) * (1 - options.dim), filter: options.blurChart ? "blur(14px)" : undefined }}
            />
          ) : bg ? (
            <img
              src={bg}
              alt=""
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: (0.3 + 0.7 * bgA) * (1 - options.dim), filter: options.blurChart ? "blur(14px)" : undefined }}
            />
          ) : (
            <div style={{ position: "absolute", inset: 0, background: `radial-gradient(75% 40% at 50% 24%, ${th.glow}, transparent 70%), linear-gradient(180deg,#0e1312 0%,#090c0b 55%,#050706 100%)` }} />
          )}
        </div>
        {/* light overlay: only enough to keep the text readable */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "linear-gradient(180deg, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.12) 20%, rgba(0,0,0,0.1) 46%, rgba(0,0,0,0.42) 66%, rgba(0,0,0,0.74) 86%, rgba(0,0,0,0.86) 100%)",
          }}
        />

        {/* brand */}
        <div
          data-g="brand"
          style={{ position: "relative", display: "flex", alignItems: "center", gap: px(20), opacity: brand, transform: `translateY(${(1 - brand) * -24}px)`, textShadow: shadow }}
        >
          {options.showLogo && (
            <>
              <svg width={px(50)} height={px(50)} viewBox="0 0 100 100" fill="#ffffff">
                <path fillRule="evenodd" d={LOGO_PATH} />
              </svg>
              <span style={{ fontSize: px(44), fontWeight: 800, letterSpacing: "-0.02em" }}>ESSENCE</span>
            </>
          )}
          {options.showLogo && options.showUsername && <span style={{ fontSize: px(40), fontWeight: 500, color: "rgba(255,255,255,0.7)" }}>×</span>}
          {options.showUsername && <span style={{ fontSize: px(44), fontWeight: 600 }}>{displayName.toLowerCase()}</span>}
          {dateLabel && <span style={{ marginLeft: "auto", fontSize: px(30), fontWeight: 600, color: "rgba(255,255,255,0.6)" }}>{dateLabel}</span>}
        </div>

        {/* price line */}
        <div ref={zoneRef} style={{ position: "relative", flex: 1, minHeight: 0, margin: `${px(16)}px 0` }}>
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
                      <path d={pointsToPath(vis)} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth={lineW * 2.6} strokeLinecap="round" strokeLinejoin="round" />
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
                    const mp = markPop(p, m.f, RECAP.lineA, RECAP.lineB, warp);
                    if (mp <= 0.01) return null;
                    return (
                      <g key={k} transform={`translate(${m.x} ${m.y}) scale(${0.4 + 0.6 * mp})`} opacity={mp}>
                        <SignalGem id={`rg-${k}`} r={markR} col={col} ink={ink} side={m.side} px={px} />
                      </g>
                    );
                  })}
                </svg>
              </div>
              {line.kind !== "market" && (
                <div
                  data-g="line-note"
                  style={{ position: "absolute", left: 0, right: 0, textAlign: "center", bottom: (zone.h - boxH) / 2 + px(2), fontSize: px(19), fontWeight: 700, letterSpacing: "0.2em", textTransform: "uppercase", color: "rgba(255,255,255,0.5)", opacity: phase(p, 0.5, 0.62), textShadow: shadow }}
                >
                  {line.kind === "traced" ? "Traced from your chart" : "Illustrative path"}
                </div>
              )}
            </>
          )}
        </div>

        {/* instrument + result + stats */}
        <div
          style={{
            position: "relative",
            display: landscape ? "grid" : "flex",
            gridTemplateColumns: landscape ? "minmax(0, 1fr) minmax(0, 1fr)" : undefined,
            flexDirection: landscape ? undefined : "column",
            alignItems: landscape ? "end" : undefined,
            columnGap: px(72),
            rowGap: px(44),
            marginBottom: px(landscape ? 46 : 52),
          }}
        >
          {headBlock}
          {statBlock}
        </div>

        {/* footer */}
        <div
          data-g="footer"
          style={{ position: "relative", display: "flex", alignItems: "center", gap: px(20), fontSize: px(30), fontWeight: 600, color: "rgba(255,255,255,0.85)", opacity: footer, textShadow: shadow }}
        >
          {options.showUsername && (
            <>
              <span style={{ fontWeight: 800 }}>𝕏</span>
              <span>{handle}</span>
              <span style={{ color: "rgba(255,255,255,0.35)" }}>|</span>
            </>
          )}
          <svg data-kind="globe" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" style={{ verticalAlign: "-0.12em" }}>
            <circle cx="12" cy="12" r="8.8" />
            <ellipse cx="12" cy="12" rx="3.8" ry="8.8" />
            <path d="M3.2 12h17.6" />
          </svg>
          <span>tradesentinel.co</span>
        </div>
      </div>
    );
  }),
);
