import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ClosedTrade, Side } from "@/lib/backtest/engine";
import type { SessionRec } from "@/lib/backtest/sessions";

/* ------------------------------------------------------------------ helpers */
const POS = "rgb(var(--theme-metric-rgb))";
const NEG = "rgb(var(--theme-neg-rgb))";
const money = (n: number, signed = false) =>
  `${n < 0 ? "-" : signed && n > 0 ? "+" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const compact = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(2)}M` : a >= 1e4 ? `${(a / 1e3).toFixed(1)}k` : a >= 1e3 ? a.toLocaleString("en-US", { maximumFractionDigits: 0 }) : a.toFixed(a < 100 ? 1 : 0);
  return `${n < 0 ? "-" : ""}$${s}`;
};
const dur = (ms: number) => {
  const m = Math.round(ms / 60_000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60 ? `${m % 60}m` : ""}`.trim();
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24 ? `${h % 24}h` : ""}`.trim();
};
const BE = 0.005;

const etHour = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" });
const etDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const etWeekday = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" });

/** One trade = every fill of a position (entry, scale-ins, partial exits) folded together. */
interface Tr {
  id: string;
  side: Side;
  sym?: string;
  entry: number;
  exit: number;
  size: number;
  openedAt: number;
  closedAt: number;
  net: number;
  fees: number;
  risk: number;
  r: number | null;
  reason: string;
  fills: number;
}
function fold(closed: ClosedTrade[]): Tr[] {
  const m = new Map<string, Tr>();
  for (const t of closed) {
    const k = t.posId ?? t.id;
    const g = m.get(k);
    if (!g) m.set(k, { id: k, side: t.side, sym: t.sym, entry: t.entry, exit: t.exit, size: t.size, openedAt: t.openedAt, closedAt: t.closedAt, net: t.net, fees: t.pnl - t.net, risk: t.risk ?? 0, r: null, reason: t.reason, fills: 1 });
    else {
      g.net += t.net; g.fees += t.pnl - t.net; g.risk += t.risk ?? 0; g.size += t.size; g.exit = t.exit; g.reason = t.reason; g.fills++;
      g.closedAt = Math.max(g.closedAt, t.closedAt);
    }
  }
  const out = [...m.values()].sort((a, b) => a.closedAt - b.closedAt);
  for (const g of out) g.r = g.risk > 0 ? g.net / g.risk : null;
  return out;
}

function analyse(trs: Tr[], start: number) {
  const n = trs.length;
  const eq = [start];
  for (const t of trs) eq.push(eq[eq.length - 1] + t.net);
  const peak: number[] = [];
  const dd: number[] = [];
  let pk = start, maxDD = 0, maxDDpct = 0;
  eq.forEach((v, i) => {
    pk = Math.max(pk, v);
    peak[i] = pk;
    dd[i] = v - pk;
    maxDD = Math.min(maxDD, dd[i]);
    if (pk > 0) maxDDpct = Math.max(maxDDpct, (pk - v) / pk);
  });
  const wins = trs.filter((t) => t.net > BE), losses = trs.filter((t) => t.net < -BE);
  const be = n - wins.length - losses.length;
  const gw = wins.reduce((a, t) => a + t.net, 0), gl = Math.abs(losses.reduce((a, t) => a + t.net, 0));
  const net = eq[n] - start;
  const avgWin = wins.length ? gw / wins.length : 0, avgLoss = losses.length ? gl / losses.length : 0;
  const rs = trs.map((t) => t.r).filter((x): x is number => x != null);
  let mw = 0, ml = 0, cw = 0, cl = 0;
  for (const t of trs) {
    if (t.net > BE) { cw++; cl = 0; } else if (t.net < -BE) { cl++; cw = 0; } else { cw = 0; cl = 0; }
    mw = Math.max(mw, cw); ml = Math.max(ml, cl);
  }
  const last = trs[n - 1];
  const cur = last ? (last.net > BE ? `${cw}W` : last.net < -BE ? `${cl}L` : "flat") : "—";
  const holds = trs.map((t) => Math.max(0, t.closedAt - t.openedAt));
  const days = new Map<string, number>();
  for (const t of trs) { const k = etDay.format(t.closedAt); days.set(k, (days.get(k) ?? 0) + t.net); }
  const dayVals = [...days.values()];
  const greenDays = dayVals.filter((v) => v > BE).length;

  const wk = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((k) => ({ k, v: 0, n: 0 }));
  const hr = Array.from({ length: 24 }, (_, h) => ({ k: `${h}`, v: 0, n: 0 }));
  for (const t of trs) {
    const w = wk.find((x) => x.k === etWeekday.format(t.openedAt));
    if (w) { w.v += t.net; w.n++; }
    const h = Number(etHour.format(t.openedAt)) % 24;
    hr[h].v += t.net; hr[h].n++;
  }
  const side = (s: Side) => {
    const a = trs.filter((t) => t.side === s);
    return { n: a.length, wins: a.filter((t) => t.net > BE).length, net: a.reduce((x, t) => x + t.net, 0) };
  };
  const reasons = new Map<string, { n: number; net: number }>();
  for (const t of trs) { const r = reasons.get(t.reason) ?? { n: 0, net: 0 }; r.n++; r.net += t.net; reasons.set(t.reason, r); }
  const syms = new Map<string, { n: number; net: number; wins: number }>();
  for (const t of trs) { const k = t.sym ?? "_main"; const r = syms.get(k) ?? { n: 0, net: 0, wins: 0 }; r.n++; r.net += t.net; if (t.net > BE) r.wins++; syms.set(k, r); }

  return {
    n, eq, peak, dd, maxDD, maxDDpct, wins: wins.length, losses: losses.length, be, gw, gl, net,
    fees: trs.reduce((a, t) => a + t.fees, 0),
    winRate: n ? (wins.length / n) * 100 : 0,
    pf: gl > 0 ? gw / gl : gw > 0 ? Infinity : null,
    avgWin, avgLoss, payoff: avgLoss > 0 ? avgWin / avgLoss : null,
    expectancy: n ? net / n : 0, expR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
    best: n ? Math.max(...trs.map((t) => t.net)) : 0, worst: n ? Math.min(...trs.map((t) => t.net)) : 0,
    recovery: maxDD < 0 ? net / Math.abs(maxDD) : null,
    mw, ml, cur,
    avgHold: holds.length ? holds.reduce((a, b) => a + b, 0) / holds.length : 0, maxHold: holds.length ? Math.max(...holds) : 0,
    days: dayVals.length, greenDays,
    wk, hr, long: side("long"), short: side("short"),
    reasons: [...reasons.entries()].sort((a, b) => b[1].n - a[1].n),
    syms: [...syms.entries()].sort((a, b) => b[1].n - a[1].n),
  };
}

/* ------------------------------------------------------------------- pieces */
function Label({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <div className="text-[10.5px] font-medium uppercase tracking-[0.16em] text-muted-foreground">{children}</div>
      {right ? <div className="text-[11.5px] text-muted-foreground">{right}</div> : null}
    </div>
  );
}
const Panel = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn("rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 sm:p-5", className)}>{children}</div>
);

function EquityChart({ eq, dd, trs, start, maxDD }: { eq: number[]; dd: number[]; trs: Tr[]; start: number; maxDD: number }) {
  const uid = useId().replace(/:/g, "");
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(760);
  const [hov, setHov] = useState<number | null>(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const set = () => setW(Math.max(300, el.clientWidth));
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 214, GAP = 16, DDH = 56, PL = 6, PR = 56, PT = 12, PB = 8;
  const n = eq.length;
  const lo0 = Math.min(...eq, start), hi0 = Math.max(...eq, start);
  const pad = (hi0 - lo0 || Math.abs(start) * 0.01 || 1) * 0.12;
  const lo = lo0 - pad, hi = hi0 + pad;
  const x = (i: number) => PL + (n <= 1 ? 0 : (i / (n - 1)) * (w - PL - PR));
  const y = (v: number) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB);
  const dTop = H + GAP;
  const dy = (v: number) => dTop + (maxDD < 0 ? (v / maxDD) * (DDH - 6) : 0);
  const line = eq.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const up = eq[n - 1] >= start;
  const col = up ? POS : NEG;
  const ddLine = dd.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${dy(v).toFixed(1)}`).join(" ");
  const ticks = [hi0, (hi0 + lo0) / 2, lo0];
  const move = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    setHov(Math.max(0, Math.min(n - 1, Math.round(((px - PL) / (w - PL - PR)) * (n - 1)))));
  };
  const hv = hov != null ? hov : null;
  const tr = hv != null && hv > 0 ? trs[hv - 1] : null;
  const tipLeft = hv != null ? Math.max(8, Math.min(w - 196, x(hv) - 92)) : 0;
  return (
    <div ref={wrap} className="relative" onPointerMove={move} onPointerLeave={() => setHov(null)} style={{ height: H + GAP + DDH }}>
      <svg width={w} height={H + GAP + DDH} role="img" aria-label="Equity curve and drawdown" style={{ display: "block", overflow: "visible" }}>
        <defs>
          <linearGradient id={`${uid}f`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={col} stopOpacity="0.26" />
            <stop offset="100%" stopColor={col} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${uid}d`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={NEG} stopOpacity="0" />
            <stop offset="100%" stopColor={NEG} stopOpacity="0.34" />
          </linearGradient>
        </defs>
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={PL} x2={w - PR + 6} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,.06)" />
            <text x={w - 2} y={y(v) + 3.5} textAnchor="end" fontSize="10.5" fill="rgba(255,255,255,.42)">{compact(v)}</text>
          </g>
        ))}
        <line x1={PL} x2={w - PR + 6} y1={y(start)} y2={y(start)} stroke="rgba(255,255,255,.28)" strokeDasharray="3 5" />
        <path d={`${line} L${x(n - 1)},${H - PB} L${x(0)},${H - PB} Z`} fill={`url(#${uid}f)`} />
        <path d={line} fill="none" stroke={col} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {n <= 60 && eq.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={i === n - 1 ? 3.6 : 2.2} fill={i === n - 1 ? col : "rgb(var(--bg-rgb))"} stroke={col} strokeWidth="1.4" />)}

        <text x={PL} y={dTop - 4} fontSize="10" letterSpacing="0.14em" fill="rgba(255,255,255,.38)">DRAWDOWN</text>
        <line x1={PL} x2={w - PR + 6} y1={dTop} y2={dTop} stroke="rgba(255,255,255,.1)" />
        <path d={`${ddLine} L${x(n - 1)},${dTop} L${x(0)},${dTop} Z`} fill={`url(#${uid}d)`} />
        <path d={ddLine} fill="none" stroke={NEG} strokeWidth="1.4" strokeLinejoin="round" opacity="0.9" />
        <text x={w - 2} y={dTop + DDH - 2} textAnchor="end" fontSize="10.5" fill="rgba(255,255,255,.42)">{maxDD < 0 ? compact(maxDD) : "$0"}</text>

        {hv != null && (
          <g pointerEvents="none">
            <line x1={x(hv)} x2={x(hv)} y1={PT} y2={H + GAP + DDH} stroke="rgba(255,255,255,.22)" />
            <circle cx={x(hv)} cy={y(eq[hv])} r="5" fill="rgb(var(--bg-rgb))" stroke={col} strokeWidth="2" />
          </g>
        )}
      </svg>
      {hv != null && (
        <div className="pointer-events-none absolute z-10 rounded-xl border border-white/10 bg-[#0e0e11]/95 px-3 py-2 text-[12px] shadow-2xl backdrop-blur" style={{ left: tipLeft, top: 4, width: 184 }}>
          <div className="text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">{hv === 0 ? "Start" : `Trade #${hv}`}</div>
          <div className="mt-1 flex items-baseline justify-between"><span className="text-muted-foreground">Balance</span><span className="tabular-nums font-semibold">{money(eq[hv])}</span></div>
          {tr && (
            <>
              <div className="flex items-baseline justify-between"><span className="text-muted-foreground">{tr.side === "long" ? "Long" : "Short"} · net</span><span className={cn("tabular-nums font-semibold", tr.net >= 0 ? "text-primary" : "text-destructive")}>{money(tr.net, true)}</span></div>
              <div className="flex items-baseline justify-between"><span className="text-muted-foreground">Closed</span><span className="tabular-nums">{new Date(tr.closedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span></div>
            </>
          )}
          <div className="flex items-baseline justify-between"><span className="text-muted-foreground">Drawdown</span><span className="tabular-nums">{dd[hv] < 0 ? money(dd[hv]) : "—"}</span></div>
        </div>
      )}
    </div>
  );
}

/** Bars around a centre line: green up for profit, red down for loss. */
function NetBars({ items, h = 96, labelEvery = 1, fmtLabel }: { items: { k: string; v: number; n: number }[]; h?: number; labelEvery?: number; fmtLabel?: (k: string) => string }) {
  const max = Math.max(1, ...items.map((i) => Math.abs(i.v)));
  return (
    <div>
      <div className="relative flex gap-[3px]" style={{ height: h }}>
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/[0.12]" />
        {items.map((it) => {
          const pct = (Math.abs(it.v) / max) * 50;
          return (
            <div key={it.k} className="group relative flex-1" title={`${fmtLabel ? fmtLabel(it.k) : it.k}: ${it.n ? money(it.v, true) : "no trades"}${it.n ? ` · ${it.n} trade${it.n === 1 ? "" : "s"}` : ""}`}>
              {it.n > 0 && (
                <div
                  className="absolute inset-x-0 rounded-[3px] transition-opacity group-hover:opacity-100"
                  style={it.v >= 0
                    ? { bottom: "50%", height: `${Math.max(pct, 2)}%`, background: `linear-gradient(0deg, color-mix(in srgb, ${POS} 25%, transparent), ${POS})`, opacity: 0.85 }
                    : { top: "50%", height: `${Math.max(pct, 2)}%`, background: `linear-gradient(180deg, color-mix(in srgb, ${NEG} 25%, transparent), ${NEG})`, opacity: 0.85 }}
                />
              )}
              {it.n === 0 && <div className="absolute left-1/2 top-1/2 h-[3px] w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/[0.18]" />}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-[3px] text-[10.5px] text-muted-foreground">
        {items.map((it, i) => (
          <div key={it.k} className="flex-1 text-center">{i % labelEvery === 0 ? (fmtLabel ? fmtLabel(it.k) : it.k) : ""}</div>
        ))}
      </div>
    </div>
  );
}

function Histogram({ values }: { values: number[] }) {
  const bins = useMemo(() => {
    if (!values.length) return [];
    const lo = Math.min(...values), hi = Math.max(...values);
    const nb = Math.max(5, Math.min(14, Math.round(Math.sqrt(values.length) * 2)));
    const step = (hi - lo) / nb || 1;
    const out = Array.from({ length: nb }, (_, i) => ({ a: lo + i * step, b: lo + (i + 1) * step, n: 0 }));
    for (const v of values) out[Math.min(nb - 1, Math.floor((v - lo) / step))].n++;
    return out;
  }, [values]);
  const max = Math.max(1, ...bins.map((b) => b.n));
  return (
    <div>
      <div className="flex items-end gap-[3px]" style={{ height: 96 }}>
        {bins.map((b, i) => {
          const mid = (b.a + b.b) / 2;
          const c = mid >= 0 ? POS : NEG;
          return (
            <div key={i} className="flex-1 rounded-t-[3px]" title={`${money(b.a, true)} → ${money(b.b, true)}: ${b.n} trade${b.n === 1 ? "" : "s"}`}
              style={{ height: b.n ? `${Math.max(6, (b.n / max) * 100)}%` : 2, background: b.n ? `linear-gradient(180deg, ${c}, color-mix(in srgb, ${c} 25%, transparent))` : "rgba(255,255,255,.1)", opacity: b.n ? 0.85 : 1 }} />
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[10.5px] tabular-nums text-muted-foreground">
        <span>{bins.length ? compact(bins[0].a) : ""}</span>
        <span>{bins.length ? compact(bins[bins.length - 1].b) : ""}</span>
      </div>
    </div>
  );
}

function Split({ rows }: { rows: { k: string; n: number; net: number; wr?: number }[] }) {
  const tot = Math.max(1, ...rows.map((r) => r.n));
  return (
    <div className="space-y-3.5">
      {rows.map((r) => (
        <div key={r.k}>
          <div className="mb-1.5 flex items-baseline justify-between text-[12.5px]">
            <span className="font-medium capitalize">{r.k}</span>
            <span className="flex items-baseline gap-3">
              <span className="text-muted-foreground">{r.n} trade{r.n === 1 ? "" : "s"}{r.wr != null ? ` · ${r.wr.toFixed(0)}% win` : ""}</span>
              <span className={cn("tabular-nums font-semibold", r.net >= 0 ? "text-primary" : "text-destructive")}>{money(r.net, true)}</span>
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
            <div className="h-full rounded-full" style={{ width: `${(r.n / tot) * 100}%`, background: r.net >= 0 ? POS : NEG, opacity: 0.8 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="border-b border-r border-white/[0.06] px-4 py-4">
      <div className="text-[10.5px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      <div className="mt-1.5 text-[20px] font-semibold leading-tight tabular-nums">{value}</div>
      {sub ? <div className="mt-1 text-[11.5px] leading-snug text-muted-foreground">{sub}</div> : null}
    </div>
  );
}

/* --------------------------------------------------------------------- main */
export function SessionAnalytics({ rec, nameOf }: { rec: SessionRec; nameOf: (rec: SessionRec, symbol: string) => string }) {
  const trs = useMemo(() => fold(rec.state.closed), [rec.state.closed]);
  const a = useMemo(() => analyse(trs, rec.startBalance), [trs, rec.startBalance]);
  const retPct = rec.startBalance ? (a.net / rec.startBalance) * 100 : 0;
  const multiSym = a.syms.length > 1;
  const symName = (k: string) => (k === "_main" ? nameOf(rec, rec.symbols[0]) : nameOf(rec, k));
  const fills = rec.state.closed.length;

  return (
    <Card className="dashboard-widget mt-4 p-5 sm:p-7">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[16px] font-semibold tracking-tight">Analytics</div>
          <div className="mt-0.5 text-[12px] text-muted-foreground">{rec.name} · {a.n} trade{a.n === 1 ? "" : "s"}{fills !== a.n ? ` · ${fills} fills` : ""}{a.days ? ` · ${a.days} trading day${a.days === 1 ? "" : "s"}` : ""}</div>
        </div>
        {a.n > 0 && (
          <div className="text-right">
            <div className="text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">Return</div>
            <div className="text-[22px] font-semibold leading-tight tabular-nums">{retPct >= 0 ? "+" : ""}{retPct.toFixed(2)}%</div>
          </div>
        )}
      </div>

      {a.n === 0 ? (
        <p className="py-10 text-center text-[13px] text-muted-foreground">No closed trades yet. Open the chart and take a few.</p>
      ) : (
        <div className="space-y-5">
          <Panel>
            <Label right={`Start ${money(rec.startBalance)}`}>Equity · by trade</Label>
            <EquityChart eq={a.eq} dd={a.dd} trs={trs} start={rec.startBalance} maxDD={a.maxDD} />
          </Panel>

          <div className="overflow-hidden rounded-2xl border border-white/[0.07]">
            <div className="-mb-px -mr-px grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
              <Kpi label="Net P&L" value={money(a.net, true)} sub={`${retPct >= 0 ? "+" : ""}${retPct.toFixed(2)}% return · fees ${money(a.fees)}`} />
              <Kpi label="Win rate" value={`${a.winRate.toFixed(1)}%`} sub={`${a.wins}W · ${a.losses}L${a.be ? ` · ${a.be} BE` : ""}`} />
              <Kpi label="Profit factor" value={a.pf == null ? "—" : a.pf === Infinity ? "∞" : a.pf.toFixed(2)} sub={`${money(a.gw)} won / ${money(a.gl)} lost`} />
              <Kpi label="Expectancy" value={money(a.expectancy, true)} sub={a.expR != null ? `${a.expR >= 0 ? "+" : ""}${a.expR.toFixed(2)}R average per trade` : "per trade (set a stop for R)"} />
              <Kpi label="Average win" value={money(a.avgWin)} sub={`Best ${money(a.best, true)}`} />
              <Kpi label="Average loss" value={a.avgLoss ? money(-a.avgLoss) : "—"} sub={`Worst ${money(a.worst, true)}`} />
              <Kpi label="Payoff ratio" value={a.payoff != null ? a.payoff.toFixed(2) : "—"} sub="average win ÷ average loss" />
              <Kpi label="Max drawdown" value={a.maxDD < 0 ? money(a.maxDD) : "$0.00"} sub={`${(a.maxDDpct * 100).toFixed(2)}% from peak`} />
              <Kpi label="Recovery factor" value={a.recovery != null ? a.recovery.toFixed(2) : "—"} sub="net profit ÷ max drawdown" />
              <Kpi label="Streaks" value={`${a.mw}W · ${a.ml}L`} sub={`longest run · now ${a.cur}`} />
              <Kpi label="Avg hold time" value={dur(a.avgHold)} sub={`longest ${dur(a.maxHold)}`} />
              <Kpi label="Winning days" value={a.days ? `${Math.round((a.greenDays / a.days) * 100)}%` : "—"} sub={`${a.greenDays} of ${a.days} trading day${a.days === 1 ? "" : "s"}`} />
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel>
              <Label right="New York time">By weekday</Label>
              <NetBars items={a.wk.slice(0, 5)} h={104} />
            </Panel>
            <Panel>
              <Label right="entry hour · New York time">By hour</Label>
              <NetBars items={a.hr} h={104} labelEvery={3} fmtLabel={(k) => `${k}h`} />
            </Panel>
            <Panel>
              <Label right="net per trade">Trade by trade</Label>
              <NetBars items={trs.slice(-40).map((t, i) => ({ k: `#${trs.length - Math.min(40, trs.length) + i + 1}`, v: t.net, n: 1 }))} h={104} labelEvery={Math.max(1, Math.ceil(Math.min(40, trs.length) / 8))} />
            </Panel>
            <Panel>
              <Label right={`${a.n} trade${a.n === 1 ? "" : "s"}`}>P&amp;L distribution</Label>
              <Histogram values={trs.map((t) => t.net)} />
            </Panel>
            <Panel>
              <Label>Long vs short</Label>
              <Split rows={[
                { k: "long", n: a.long.n, net: a.long.net, wr: a.long.n ? (a.long.wins / a.long.n) * 100 : undefined },
                { k: "short", n: a.short.n, net: a.short.net, wr: a.short.n ? (a.short.wins / a.short.n) * 100 : undefined },
              ]} />
            </Panel>
            <Panel>
              <Label>How trades ended</Label>
              <Split rows={a.reasons.map(([k, v]) => ({ k: k === "sl" ? "stop loss" : k === "tp" ? "take profit" : k === "order" ? "pending order" : k === "rule" ? "prop rule" : k === "end" ? "session end" : "closed manually", n: v.n, net: v.net }))} />
            </Panel>
            {multiSym && (
              <Panel className="lg:col-span-2">
                <Label>By instrument</Label>
                <Split rows={a.syms.map(([k, v]) => ({ k: symName(k), n: v.n, net: v.net, wr: (v.wins / v.n) * 100 }))} />
              </Panel>
            )}
          </div>

          <Panel className="!p-0 overflow-hidden">
            <div className="flex items-center justify-between px-4 pt-4 sm:px-5">
              <div className="text-[10.5px] font-medium uppercase tracking-[0.16em] text-muted-foreground">All trades</div>
              <div className="text-[11.5px] text-muted-foreground">newest first</div>
            </div>
            <div className="mt-3 max-h-[380px] overflow-auto">
              <table className="w-full min-w-[640px] text-[12.5px]">
                <thead className="sticky top-0 bg-[#0e0e11] text-left text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">#</th><th className="px-3 py-2 font-medium">Closed</th><th className="px-3 py-2 font-medium">Side</th>
                    {multiSym && <th className="px-3 py-2 font-medium">Symbol</th>}
                    <th className="px-3 py-2 font-medium">Size</th><th className="px-3 py-2 font-medium">Entry → Exit</th><th className="px-3 py-2 font-medium">Held</th><th className="px-3 py-2 font-medium">Exit</th>
                    <th className="px-3 py-2 text-right font-medium">R</th><th className="px-4 py-2 text-right font-medium">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {[...trs].reverse().map((t, i) => (
                    <tr key={t.id} className="border-t border-white/[0.05] transition-colors hover:bg-white/[0.03]">
                      <td className="px-4 py-2 tabular-nums text-muted-foreground">{trs.length - i}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{new Date(t.closedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}</td>
                      <td className="px-3 py-2"><span className="text-[10.5px] font-semibold uppercase tracking-[0.1em]">{t.side === "long" ? "Long" : "Short"}</span></td>
                      {multiSym && <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{symName(t.sym ?? "_main")}</td>}
                      <td className="px-3 py-2 tabular-nums">{Math.round(t.size * 100) / 100}</td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">{t.entry.toFixed(rec.decimals)} → {t.exit.toFixed(rec.decimals)}</td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">{dur(t.closedAt - t.openedAt)}</td>
                      <td className="px-3 py-2 text-[11px] uppercase tracking-[0.08em] text-muted-foreground">{t.reason}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{t.r != null ? `${t.r >= 0 ? "+" : ""}${t.r.toFixed(2)}R` : "—"}</td>
                      <td className={cn("px-4 py-2 text-right font-semibold tabular-nums", t.net >= 0 ? "text-primary" : "text-destructive")}>{money(t.net, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}
    </Card>
  );
}
