import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, Loader2, RefreshCw } from "lucide-react";
import { toast } from "@/lib/island-toast";
import { adminRevenue, type RevenueDay, type RevenueResult } from "@/lib/admin-revenue.functions";

const DAY = 86_400_000;
const RANGES = [
  { id: "7d", label: "7D", days: 7 },
  { id: "30d", label: "30D", days: 30 },
  { id: "90d", label: "90D", days: 90 },
  { id: "1y", label: "1Y", days: 365 },
  { id: "all", label: "All", days: 0 },
] as const;
type RangeId = (typeof RANGES)[number]["id"];

const usd = (n: number, dec = 2) => `$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);
const dayLabel = (k: string) => new Date(`${k}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

const reduced = () => {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
};
/** Eased count-up so the hero figure glides to its new value. */
function useTween(target: number, ms = 700) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reduced()) { from.current = target; setV(target); return; }
    const a = from.current, t0 = performance.now();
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
/** Monotone cubic (Fritsch–Carlson): smooth, never overshoots a real value. */
function monotonePath(pts: Pt[]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M${pts[0].x},${pts[0].y}`;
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

type Slot = { d: string; v: number };

/** Cumulative revenue as a line, the money of each day as quiet columns under it. */
function RevenueCurve({ slots }: { slots: Slot[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  const PT = 14, PB = 10, PX = 2, H = 168;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(200, Math.round(el.clientWidth))));
    ro.observe(el);
    setW(Math.max(200, Math.round(el.clientWidth)));
    return () => ro.disconnect();
  }, []);

  const model = useMemo(() => {
    let run = 0;
    const cum = slots.map((s) => (run += s.v));
    const hi = Math.max(1, run);
    const maxDay = Math.max(1, ...slots.map((s) => s.v));
    const n = slots.length;
    const x = (i: number) => (n <= 1 ? PX : PX + (i / (n - 1)) * (w - PX * 2));
    const y = (v: number) => PT + ((hi - v) / hi) * (H - PT - PB);
    const pts = cum.map((v, i) => ({ x: x(i), y: y(v) }));
    const bw = Math.max(1.5, Math.min(18, ((w - PX * 2) / Math.max(1, n)) * 0.62));
    return { cum, pts, maxDay, bw, y0: y(0) };
  }, [slots, w]);

  const { cum, pts, maxDay, bw, y0 } = model;
  const line = monotonePath(pts);
  const area = pts.length ? `${line}L${pts[pts.length - 1].x},${y0}L${pts[0].x},${y0}Z` : "";
  const last = pts[pts.length - 1];
  const hp = hover != null ? pts[hover] : null;
  const barH = (v: number) => (v / maxDay) * (H - PT - PB) * 0.3;

  const onMove = (e: React.PointerEvent) => {
    if (!wrap.current || pts.length === 0) return;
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
          {hover != null && (
            <>
              <span className="gp-dim">{dayLabel(slots[hover].d)}</span>
              <span className="gp-dim">{slots[hover].v > 0 ? `+${usd(slots[hover].v)}` : "no sales"}</span>
              <span className="metric-num neon-pos">{usd(cum[hover])}</span>
            </>
          )}
        </span>
      </div>
      <div ref={wrap} className="gp-curve-plot" style={{ height: H }} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} className="gp-svg" role="img" aria-label="Cumulative revenue">
          <defs>
            <linearGradient id="rv-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: "rgba(var(--theme-metric-rgb),0.34)" }} />
              <stop offset="100%" style={{ stopColor: "rgba(var(--theme-metric-rgb),0)" }} />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((k) => (
            <line key={k} x1="0" x2={w} y1={PT + k * (H - PT - PB)} y2={PT + k * (H - PT - PB)} className="gp-rail" />
          ))}
          <line x1="0" x2={w} y1={y0} y2={y0} className="gp-zero" />
          {pts.map((p, i) =>
            slots[i].v > 0 ? (
              <rect
                key={slots[i].d}
                x={p.x - bw / 2}
                y={y0 - barH(slots[i].v)}
                width={bw}
                height={barH(slots[i].v)}
                rx={Math.min(2, bw / 2)}
                style={{ fill: `rgba(var(--theme-metric-rgb),${hover === i ? 0.55 : 0.2})` }}
              />
            ) : null,
          )}
          <path d={area} fill="url(#rv-fill)" />
          <path d={line} className="gp-line gp-line-pos" pathLength={1} />
          {last && (
            <g transform={`translate(${last.x} ${last.y})`}>
              <circle r="5" className="gp-ping gp-ping-pos" />
              <circle r="3.6" className="gp-head-dot gp-head-pos" />
            </g>
          )}
          {hp && (
            <>
              <line x1={hp.x} x2={hp.x} y1={PT - 6} y2={H - PB + 6} className="gp-cross" />
              <circle cx={hp.x} cy={hp.y} r="4" className="gp-node gp-node-pos" />
            </>
          )}
        </svg>
      </div>
      <div className="flex justify-between text-[10px] font-medium opacity-50">
        <span>{slots.length ? dayLabel(slots[0].d) : ""}</span>
        <span>{slots.length ? dayLabel(slots[slots.length - 1].d) : ""}</span>
      </div>
    </div>
  );
}

function Cell({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="min-w-0 px-5 py-4" style={{ borderColor: "rgba(var(--tint-rgb),0.06)" }}>
      <div className="metric-label">{label}</div>
      <div className="metric-num mt-1.5 text-[1.25rem] font-extrabold leading-none tabular-nums">{value}</div>
      {sub && <div className="metric-sub mt-1.5">{sub}</div>}
    </div>
  );
}

/** Revenue, laid out like the dashboard's profit & loss card: one big figure, a range switch and a curve you can read by hovering. */
export function RevenueCard() {
  const fn = useServerFn(adminRevenue);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-revenue"], queryFn: () => fn({ data: {} }), staleTime: 5 * 60_000 });
  const [range, setRange] = useState<RangeId>("30d");
  const [busy, setBusy] = useState(false);

  const data: RevenueResult | undefined = q.data;
  const pay = data?.payments.ok ? data.payments : null;

  const calc = useMemo(() => {
    if (!pay) return null;
    const map = new Map<string, RevenueDay>(pay.days.map((d) => [d.d, d]));
    const today = Date.parse(`${dayKey(Date.now())}T00:00:00Z`);
    const first = pay.days.length ? Date.parse(`${pay.days[0].d}T00:00:00Z`) : today;
    const sel = RANGES.find((r) => r.id === range)!;
    const len = sel.days || Math.max(30, Math.round((today - first) / DAY) + 1);
    const window = (end: number, n: number) =>
      Array.from({ length: n }, (_, i) => {
        const k = dayKey(end - (n - 1 - i) * DAY);
        const r = map.get(k);
        return { d: k, v: r ? r.gross - r.refunded : 0, gross: r?.gross ?? 0, net: r ? r.net - (r.gross ? r.refunded * (r.net / r.gross) : 0) : 0, refunded: r?.refunded ?? 0, n: r?.n ?? 0 };
      });
    const cur = window(today, len);
    const prev = window(today - len * DAY, len);
    const sum = (a: typeof cur, k: "v" | "gross" | "net" | "refunded" | "n") => a.reduce((s, x) => s + x[k], 0);
    const covered = today - (2 * len - 1) * DAY >= Date.parse(`${pay.from}T00:00:00Z`) && sel.days > 0;
    const revenue = sum(cur, "v");
    const before = sum(prev, "v");
    return {
      slots: cur.map((x) => ({ d: x.d, v: x.v })),
      revenue,
      net: sum(cur, "net"),
      refunded: sum(cur, "refunded"),
      count: sum(cur, "n"),
      delta: covered && before > 0 ? ((revenue - before) / before) * 100 : null,
    };
  }, [pay, range]);

  const hero = useTween(calc ? calc.revenue : data?.mrr.mrr ?? 0);
  const [heroInt, heroDec] = hero.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(".");
  const mrr = data?.mrr;
  const selLabel = range === "all" ? "All time" : RANGES.find((r) => r.id === range)!.label;
  const idx = RANGES.findIndex((r) => r.id === range);

  async function refresh() {
    setBusy(true);
    try {
      qc.setQueryData(["admin-revenue"], await fn({ data: { force: true } }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not refresh revenue.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="premium-card dashboard-widget gp-card overflow-hidden p-0" data-tone="pos">
      <div className="gp-glow" aria-hidden />

      <div className="gp-head">
        <div className="gp-title">
          <span className="signal-dot h-3 w-3 shrink-0"><span className="signal-core h-1.5 w-1.5" /></span>
          <span className="gp-eyebrow">Revenue</span>
          <span className="gp-sep" aria-hidden />
          <span className="gp-date">{pay ? `${selLabel} · USD · via Whop` : "Estimate from live subscriptions"}</span>
        </div>
        <div className="gp-controls">
          {pay && (
            <div className="gp-seg" role="group" aria-label="Range" style={{ gridTemplateColumns: `repeat(${RANGES.length}, 1fr)`, ["--i" as string]: idx } as React.CSSProperties}>
              <span className="gp-seg-thumb" style={{ width: `calc((100% - 4px) / ${RANGES.length})` }} aria-hidden />
              {RANGES.map((r) => (
                <button key={r.id} type="button" className="gp-seg-btn" aria-pressed={range === r.id} onClick={() => setRange(r.id)}>
                  {r.label}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="gp-btn" onClick={() => void refresh()} disabled={busy || q.isFetching} aria-label="Refresh revenue" title="Refresh">
            <RefreshCw className={`h-3.5 w-3.5 ${busy || q.isFetching ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {q.isLoading ? (
        <div className="flex h-56 items-center justify-center gap-2 text-sm opacity-60"><Loader2 className="h-4 w-4 animate-spin" /> Loading revenue…</div>
      ) : q.error ? (
        <div className="gp-main"><p className="text-sm text-destructive">{q.error instanceof Error ? q.error.message : "Could not load revenue."}</p></div>
      ) : (
        <>
          <section className="gp-main" aria-label="Revenue">
            <div className="gp-figure-row">
              <div className="metric-num gp-hero-num neon-pos" aria-label={usd(calc ? calc.revenue : mrr?.mrr ?? 0)}>
                <span className="gp-cur">$</span>
                {heroInt}
                <span className="gp-dec">.{heroDec}</span>
              </div>
              {calc && calc.delta !== null && (
                <span className={`gp-chip gp-chip-${calc.delta >= 0 ? "pos" : "neg"}`} style={calc.delta < 0 ? ({ ["--gp-rgb" as string]: "var(--theme-neg-rgb)" } as React.CSSProperties) : undefined} title="Against the period just before">
                  {calc.delta >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                  {`${calc.delta >= 0 ? "+" : "−"}${Math.abs(calc.delta).toFixed(1)}%`}
                </span>
              )}
              {!pay && <span className="gp-chip gp-chip-flat">per month · estimate</span>}
            </div>

            {pay && calc ? (
              <RevenueCurve slots={calc.slots} />
            ) : (
              <div className="mt-2 rounded-xl border p-4 text-sm" style={{ borderColor: "rgba(var(--tint-rgb),0.1)", background: "rgba(var(--tint-rgb),0.03)" }}>
                <div className="font-semibold">Live payments are not available yet</div>
                <p className="mt-1 text-[13px] opacity-70">{data && !data.payments.ok ? data.payments.error : "No answer from Whop."}</p>
                <p className="mt-1 text-[13px] opacity-70">The monthly figure above is counted from your live memberships at list price. Once the key can read payments, the real revenue and its curve appear here.</p>
              </div>
            )}
          </section>

          <div className="grid grid-cols-2 border-t sm:grid-cols-3 lg:grid-cols-6 lg:[&>*:not(:first-child)]:border-l" style={{ borderColor: "rgba(var(--tint-rgb),0.06)", ["--cell-line" as string]: "rgba(var(--tint-rgb),0.06)" } as React.CSSProperties}>
            {calc && (
              <>
                <Cell label="After Whop fees" value={usd(calc.net)} sub={`${selLabel}`} />
                <Cell label="Refunded" value={calc.refunded > 0 ? `−${usd(calc.refunded)}` : "$0.00"} sub="already taken off" />
                <Cell label="Payments" value={calc.count} sub={calc.count ? `avg ${usd(calc.revenue / calc.count)}` : "—"} />
              </>
            )}
            <Cell label="MRR · estimate" value={usd(mrr?.mrr ?? 0)} sub="live plans at list price" />
            <Cell label="ARR · estimate" value={usd((mrr?.mrr ?? 0) * 12, 0)} sub="MRR × 12" />
            <Cell label="Paying plans" value={(mrr?.monthly ?? 0) + (mrr?.yearly ?? 0)} sub={`${mrr?.monthly ?? 0} monthly · ${mrr?.yearly ?? 0} yearly${mrr?.trialing ? ` · ${mrr.trialing} trialing` : ""}`} />
          </div>

          {pay && pay.recent.length > 0 && (
            <div className="border-t px-5 pb-4 pt-3 sm:px-7" style={{ borderColor: "rgba(var(--tint-rgb),0.06)" }}>
              <div className="gp-eyebrow mb-2">Latest payments</div>
              <ul className="divide-y" style={{ borderColor: "rgba(var(--tint-rgb),0.06)" }}>
                {pay.recent.slice(0, 5).map((p, i) => (
                  <li key={i} className="flex items-center gap-3 py-2 text-[12px]" style={{ borderColor: "rgba(var(--tint-rgb),0.06)" }}>
                    <span className="w-20 shrink-0 tabular-nums opacity-55">{new Date(p.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                    <span className="min-w-0 flex-1 truncate opacity-80">{p.email ?? "—"}</span>
                    <span className="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider opacity-70" style={{ borderColor: "rgba(var(--tint-rgb),0.14)" }}>
                      {p.refunded ? "refunded" : p.kind === "new" ? "new" : p.kind === "renewal" ? "renewal" : "payment"}
                    </span>
                    <span className={`metric-num w-20 shrink-0 text-right tabular-nums ${p.refunded ? "neon-neg" : "neon-pos"}`}>{usd(p.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {pay && (pay.truncated || pay.skipped > 0) && (
            <div className="border-t px-5 py-2.5 text-[11px] opacity-55 sm:px-7" style={{ borderColor: "rgba(var(--tint-rgb),0.06)" }}>
              {pay.truncated && "Showing the most recent payments only (the list was cut at the limit). "}
              {pay.skipped > 0 && `${pay.skipped} payment${pay.skipped === 1 ? "" : "s"} in another currency without a dollar value were left out.`}
            </div>
          )}
        </>
      )}
    </div>
  );
}
