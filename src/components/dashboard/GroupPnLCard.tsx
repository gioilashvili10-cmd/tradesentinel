import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronDown, Share2 } from "lucide-react";
import { toPng } from "html-to-image";
import { toast } from "sonner";

import { accountEquity, loadAccounts } from "@/lib/accounts";
import { loadTrades, type Trade } from "@/lib/trades";
import { getSession } from "@/lib/auth";
import { ShareablePnLCard, type ShareVariant } from "./ShareablePnLCard";


function isToday(iso: string) {
  const d = new Date(iso);
  const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}


const reducedMotion = () => {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
};

/** Eased count-up so the hero figure glides to its new value. */
function useTween(target: number, ms = 800) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reducedMotion()) { from.current = target; setV(target); return; }
    const a = from.current;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const cur = a + (target - a) * (1 - Math.pow(1 - k, 3));
      from.current = cur;
      setV(cur);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

type Pt = { x: number; y: number };

/** Monotone cubic (Fritsch–Carlson): smooth, but never overshoots a real value. */
function monotonePath(pts: Pt[]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M${pts[0].x},${pts[0].y}`;
  if (n === 2) return `M${pts[0].x},${pts[0].y}L${pts[1].x},${pts[1].y}`;
  const dx: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x || 1e-6;
    m[i] = (pts[i + 1].y - pts[i].y) / dx[i];
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  t[n - 1] = m[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], q = a * a + b * b;
    if (q > 9) { const k = 3 / Math.sqrt(q); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${pts[i].x + h},${pts[i].y + t[i] * h},${pts[i + 1].x - h},${pts[i + 1].y - t[i + 1] * h},${pts[i + 1].x},${pts[i + 1].y}`;
  }
  return d;
}

const usd = (n: number, signed = false) => {
  const sign = n > 0 && signed ? "+" : n < 0 ? "−" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });

/** Intraday equity curve: cumulative P&L trade by trade, green above the zero line, red below. */
function SessionCurve({ trades }: { trades: Trade[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  const PT = 16, PB = 16, PX = 2;
  const H = trades.length > 0 ? 220 : 110;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(200, Math.round(el.clientWidth))));
    ro.observe(el);
    setW(Math.max(200, Math.round(el.clientWidth)));
    return () => ro.disconnect();
  }, []);

  const model = useMemo(() => {
    const sorted = [...trades].sort((a, b) => +new Date(a.datetime) - +new Date(b.datetime));
    let run = 0;
    const cum = [0, ...sorted.map((t) => (run += t.returned))];
    let lo = Math.min(0, ...cum), hi = Math.max(0, ...cum);
    if (hi === lo) { hi = 1; lo = -1; }
    const span = hi - lo;
    const pad = span * 0.14;
    const padT = hi === 0 ? 0 : pad;
    const padB = lo === 0 ? 0 : pad;
    const y = (v: number) => PT + ((hi + padT - v) / (span + padT + padB)) * (H - PT - PB);
    const x = (i: number) => (cum.length === 1 ? PX : PX + (i / (cum.length - 1)) * (w - PX * 2));
    const pts = cum.map((v, i) => ({ x: x(i), y: y(v) }));
    return { sorted, cum, pts, y0: y(0), hi, lo };
  }, [trades, w]);

  const { sorted, cum, pts, y0 } = model;
  const has = sorted.length > 0;
  const line = has ? monotonePath(pts) : `M${PX},${y0}L${w - PX},${y0}`;
  const area = has ? `${line}L${pts[pts.length - 1].x},${y0}L${pts[0].x},${y0}Z` : "";
  const last = pts[pts.length - 1];
  const hp = hover != null ? pts[hover] : null;

  const onMove = (e: React.PointerEvent) => {
    if (!has || !wrap.current) return;
    const r = wrap.current.getBoundingClientRect();
    const px = e.clientX - r.left;
    let best = 0, bd = Infinity;
    pts.forEach((p, i) => { const d = Math.abs(p.x - px); if (d < bd) { bd = d; best = i; } });
    setHover(best);
  };

  return (
    <div className="gp-curve">
      <div className="gp-curve-head">
        <span className="gp-curve-read" aria-live="polite">
          {hover != null && hover > 0 && (
            <>
              <span className="gp-dim">#{hover} · {hhmm(sorted[hover - 1].datetime)} · {sorted[hover - 1].ticker}</span>
              <span className={`metric-num ${cum[hover] >= 0 ? "neon-pos" : "neon-neg"}`}>{usd(cum[hover], true)}</span>
            </>
          )}
        </span>
      </div>

      <div
        ref={wrap}
        className="gp-curve-plot"
        style={{ height: H }}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} className="gp-svg" role="img" aria-label="Today's cumulative profit and loss by trade">
          <defs>
            <linearGradient id="gp-fill-pos" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: "rgba(var(--theme-metric-rgb),0.34)" }} />
              <stop offset="100%" style={{ stopColor: "rgba(var(--theme-metric-rgb),0)" }} />
            </linearGradient>
            <linearGradient id="gp-fill-neg" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" style={{ stopColor: "rgba(var(--theme-neg-rgb),0.34)" }} />
              <stop offset="100%" style={{ stopColor: "rgba(var(--theme-neg-rgb),0)" }} />
            </linearGradient>
            <clipPath id="gp-clip-pos"><rect x="0" y="0" width={w} height={Math.max(0, y0)} /></clipPath>
            <clipPath id="gp-clip-neg"><rect x="0" y={y0 + 1.2} width={w} height={Math.max(0, H - y0 - 1.2)} /></clipPath>
          </defs>

          {/* faint horizontal rails */}
          {has && [0.25, 0.5, 0.75].map((k) => (
            <line key={k} x1="0" x2={w} y1={PT + k * (H - PT - PB)} y2={PT + k * (H - PT - PB)} className="gp-rail" />
          ))}
          <line x1="0" x2={w} y1={y0} y2={y0} className="gp-zero" />

          {has ? (
            <>
              {pts.slice(1).map((p, i) => {
                const bw = Math.max(3, Math.min(14, (w / pts.length) * 0.3));
                return (
                  <rect
                    key={`bar-${i}`}
                    x={p.x - bw / 2}
                    y={Math.min(p.y, y0)}
                    width={bw}
                    height={Math.max(1, Math.abs(p.y - y0))}
                    rx={1.5}
                    className={cum[i + 1] >= 0 ? "gp-bar gp-bar-pos" : "gp-bar gp-bar-neg"}
                  />
                );
              })}
              <g clipPath="url(#gp-clip-pos)">
                <path d={area} fill="url(#gp-fill-pos)" />
                <path d={line} className="gp-line gp-line-pos" pathLength={1} />
              </g>
              <g clipPath="url(#gp-clip-neg)">
                <path d={area} fill="url(#gp-fill-neg)" />
                <path d={line} className="gp-line gp-line-neg" pathLength={1} />
              </g>
              {pts.slice(1).map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r={hover === i + 1 ? 4 : 2.2} className={sorted[i].returned >= 0 ? "gp-node gp-node-pos" : "gp-node gp-node-neg"} />
              ))}
              <g transform={`translate(${last.x} ${last.y})`}>
                <circle r="5" className={cum[cum.length - 1] >= 0 ? "gp-ping gp-ping-pos" : "gp-ping gp-ping-neg"} />
                <circle r="3.6" className={cum[cum.length - 1] >= 0 ? "gp-head-dot gp-head-pos" : "gp-head-dot gp-head-neg"} />
              </g>
            </>
          ) : (
            <>
              <defs>
                <linearGradient id="gp-ghost" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" style={{ stopColor: "rgba(var(--tint-rgb),0)" }} />
                  <stop offset="45%" style={{ stopColor: "rgba(var(--tint-rgb),0.22)" }} />
                  <stop offset="100%" style={{ stopColor: "rgba(var(--tint-rgb),0)" }} />
                </linearGradient>
              </defs>
              <path
                d={monotonePath([0, 0.18, 0.1, 0.42, 0.34, 0.72, 0.6, 1].map((k, i, a) => ({ x: PX + (i / (a.length - 1)) * (w - PX * 2), y: H - PB - k * (H - PT - PB) * 0.7 })))}
                className="gp-line-idle"
                style={{ stroke: "url(#gp-ghost)" }}
              />
            </>
          )}

          {hp && (
            <line x1={hp.x} x2={hp.x} y1={PT - 6} y2={H - PB + 6} className="gp-cross" />
          )}
        </svg>
        {!has && <div className="gp-idle-note">Your curve draws itself as you trade.</div>}
      </div>
    </div>
  );
}

export function GroupPnLCard() {
  const [todayPnl, setTodayPnl] = useState(0);
  const [todayTrades, setTodayTrades] = useState<Trade[]>([]);
  const [totalBalance, setTotalBalance] = useState(0);
  const showBalance = true;
  const showUsername = true;
  const [variant] = useState<ShareVariant>(() => {
    try {
      const v = localStorage.getItem("ts-sharecard-variant");
      return v === "chill" || v === "paper" || v === "neon" ? v : "chill";
    } catch { return "chill"; }
  });

  useEffect(() => {
    const sync = () => {
      const accs = loadAccounts();
      const validIds = new Set(accs.map((a) => a.id));
      // Only trades belonging to existing accounts count toward balances;
      // trades from deleted accounts must not inflate totals.
      const trades = loadTrades().filter((t) => !!t.accountId && validIds.has(t.accountId));
      const todays = trades.filter((t) => isToday(t.datetime));
      setTodayPnl(todays.reduce((s, t) => s + t.returned, 0));
      setTodayTrades(todays);
      setTotalBalance(
        accs.reduce((sum, a) => {
          const net = trades.filter((t) => t.accountId === a.id).reduce((s, t) => s + t.returned, 0);
          return sum + accountEquity(a, net);
        }, 0),
      );
    };
    sync();
    const evt = () => sync();
    window.addEventListener("ts-trades-change", evt);
    window.addEventListener("ts-accounts-change", evt);
    window.addEventListener("storage", evt);
    return () => {
      window.removeEventListener("ts-trades-change", evt);
      window.removeEventListener("ts-accounts-change", evt);
      window.removeEventListener("storage", evt);
    };
  }, []);

  const sess = getSession();
  const username = sess?.fullName || "Username";
  const handle = username.toLowerCase().replace(/\s+/g, "");
  const displayName = username.toUpperCase();
  const shown = useTween(todayPnl);
  const tone = todayPnl > 0 ? "pos" : todayPnl < 0 ? "neg" : "flat";
  const startBal = totalBalance - todayPnl;
  const pct = startBal > 0 ? (todayPnl / startBal) * 100 : 0;
  const [heroInt, heroDec] = Math.abs(shown).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(".");
  const heroSign = shown > 0.004 ? "+" : shown < -0.004 ? "−" : "";
  const dateLabel = new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

  const shareRef = useRef<HTMLDivElement>(null);

  /** Brings the statistics section (the block right after this card's section) to the top of the screen. */
  const scrollToStats = () => {
    const behavior = reducedMotion() ? "auto" : "smooth";
    const next = shareRef.current?.closest("section")?.nextElementSibling;
    if (next) next.scrollIntoView({ behavior, block: "start" });
    else window.scrollBy({ top: Math.round(window.innerHeight * 0.8), behavior });
  };
  const [sharing, setSharing] = useState(false);

  const handleShare = async () => {
    if (!shareRef.current || sharing) return;
    setSharing(true);
    try {
      const dataUrl = await toPng(shareRef.current, {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: variant === "paper" ? "#f6f3ec" : variant === "chill" ? "#080909" : "#050708",
      });
      const blob = await (await fetch(dataUrl)).blob();
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success("Copied to clipboard!", { description: "Paste it anywhere to share." });
      } catch {
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `velocity-pnl-${Date.now()}.png`;
        a.click();
        toast.success("Downloaded share card");
      }
    } catch (err) {
      console.error(err);
      toast.error("Couldn't generate image");
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="gp-card gp-hero" data-tone={tone}>
      {/* Off-screen shareable card */}
      <div aria-hidden style={{ position: "fixed", left: -99999, top: 0, pointerEvents: "none", opacity: 0 }}>
        <ShareablePnLCard
          ref={shareRef}
          displayName={displayName}
          handle={handle}
          todayPnl={todayPnl}
          totalBalance={totalBalance}
          showBalance={showBalance}
          showUsername={showUsername}
          variant={variant}
        />
      </div>

      <div className="gp-glow" aria-hidden />

      <div className="gp-head">
        <div className="gp-title">
          <span className="gp-eyebrow">Daily P&amp;L</span>
          <span className="gp-sep" aria-hidden />
          <span className="gp-date">{dateLabel}</span>
        </div>

        <div className="gp-controls">
          <PillButton
            label={sharing ? "Generating…" : "Share card"}
            icon={<Share2 className="h-3.5 w-3.5" />}
            onClick={handleShare}
            highlight
          />
        </div>
      </div>

      <section className="gp-main" aria-label="Today's profit and loss">
        <div className="gp-figure">
          <div className={`metric-num gp-hero-num ${todayPnl > 0 ? "neon-pos" : todayPnl < 0 ? "neon-neg" : "gp-flat"}`} aria-label={usd(todayPnl, true)}>
            <span className="gp-sign">{heroSign}</span>
            <span className="gp-cur">$</span>
            {heroInt}
            <span className="gp-dec">.{heroDec}</span>
          </div>
          <div className="gp-sub">
            <span className="gp-caption">Today's P&amp;L</span>
            {showBalance && (
              <span className={`gp-chip gp-chip-${tone}`}>
                {todayPnl < 0 ? <ArrowDownRight className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                {`${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct).toFixed(2)}%`}
              </span>
            )}
          </div>
        </div>
        <SessionCurve trades={todayTrades} />
      </section>

      <button type="button" className="gp-scroll" onClick={scrollToStats} aria-label="Scroll to statistics">
        <span>Statistics</span>
        <ChevronDown className="h-4 w-4" />
      </button>
    </div>
  );
}

function PillButton({ label, icon, onClick, highlight }: { label: string; icon?: React.ReactNode; onClick?: () => void; highlight?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={`gp-btn${highlight ? " gp-btn-hi" : ""}`}>
      {icon}
      <span>{label}</span>
    </button>
  );
}
