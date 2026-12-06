import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ClosedTrade, Side } from "@/lib/backtest/engine";
import type { SessionRec } from "@/lib/backtest/sessions";

/* ------------------------------------------------------------------ helpers */
const INK = (a: number) => `rgba(var(--tint-rgb), ${a})`;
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
/**
 * Break-even is judged against the risk and the account, never against zero. A result is flat when it is within 10% of what was risked,
 * or within 0.02% of the account (on a $150,000 account that is $30), whichever is larger.
 */
const BE_RISK = 0.1;
const BE_ACCOUNT = 0.0002;
const judge = (start: number) => {
  const band = (t: { risk: number }) => Math.max(BE, t.risk > 0 ? t.risk * BE_RISK : 0, start > 0 ? start * BE_ACCOUNT : 0);
  return {
    isWin: (t: { net: number; risk: number }) => t.net > band(t),
    isLoss: (t: { net: number; risk: number }) => t.net < -band(t),
  };
};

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
  const { isWin, isLoss } = judge(start);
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
  const wins = trs.filter(isWin), losses = trs.filter(isLoss);
  const be = n - wins.length - losses.length;
  const gw = wins.reduce((a, t) => a + t.net, 0), gl = Math.abs(losses.reduce((a, t) => a + t.net, 0));
  const net = eq[n] - start;
  const avgWin = wins.length ? gw / wins.length : 0, avgLoss = losses.length ? gl / losses.length : 0;
  const rs = trs.map((t) => t.r).filter((x): x is number => x != null);
  let mw = 0, ml = 0, cw = 0, cl = 0;
  for (const t of trs) {
    if (isWin(t)) { cw++; cl = 0; } else if (isLoss(t)) { cl++; cw = 0; } else { cw = 0; cl = 0; }
    mw = Math.max(mw, cw); ml = Math.max(ml, cl);
  }
  const last = trs[n - 1];
  const cur = last ? (isWin(last) ? `${cw}W` : isLoss(last) ? `${cl}L` : "flat") : "—";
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
    return { n: a.length, wins: a.filter(isWin).length, net: a.reduce((x, t) => x + t.net, 0) };
  };
  const reasons = new Map<string, { n: number; net: number }>();
  for (const t of trs) { const r = reasons.get(t.reason) ?? { n: 0, net: 0 }; r.n++; r.net += t.net; reasons.set(t.reason, r); }
  const syms = new Map<string, { n: number; net: number; wins: number }>();
  for (const t of trs) { const k = t.sym ?? "_main"; const r = syms.get(k) ?? { n: 0, net: 0, wins: 0 }; r.n++; r.net += t.net; if (isWin(t)) r.wins++; syms.set(k, r); }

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
const Eyebrow = ({ children }: { children: React.ReactNode }) => (
  <div className="text-[10.5px] font-medium uppercase tracking-[0.18em] text-muted-foreground">{children}</div>
);
const dayLabel = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function EquityChart({ eq, dd, trs, start, maxDD, hov, setHov }: { eq: number[]; dd: number[]; trs: Tr[]; start: number; maxDD: number; hov: number | null; setHov: (i: number | null) => void }) {
  const uid = useId().replace(/:/g, "");
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(760);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const set = () => setW(Math.max(280, el.clientWidth));
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 250, GAP = 22, DDH = 38, PL = 2, PR = 58, PT = 10, PB = 6, XL = 22;
  const n = eq.length;
  const lo0 = Math.min(...eq, start), hi0 = Math.max(...eq, start);
  const pad = (hi0 - lo0 || Math.abs(start) * 0.01 || 1) * 0.14;
  const lo = lo0 - pad, hi = hi0 + pad;
  const x = (i: number) => PL + (n <= 1 ? 0 : (i / (n - 1)) * (w - PL - PR));
  const y = (v: number) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB);
  const dTop = H + GAP;
  const dy = (v: number) => dTop + (maxDD < 0 ? (v / maxDD) * (DDH - 4) : 0);
  const line = eq.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const ddLine = dd.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${dy(v).toFixed(1)}`).join(" ");
  // axis labels: top, bottom and the starting balance — dropping any that would sit on top of another
  const ticks: number[] = [];
  for (const v of [hi0, lo0, start]) if (ticks.every((t) => Math.abs(y(t) - y(v)) > 16)) ticks.push(v);
  const move = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHov(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left - PL) / (w - PL - PR)) * (n - 1)))));
  };
  const total = H + GAP + DDH + XL;
  return (
    <div ref={wrap} onPointerMove={move} onPointerLeave={() => setHov(null)} style={{ height: total, touchAction: "pan-y" }}>
      <svg width={w} height={total} role="img" aria-label="Equity curve and drawdown" style={{ display: "block", overflow: "visible" }}>
        <defs>
          <linearGradient id={`${uid}f`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={INK(0.16)} />
            <stop offset="100%" stopColor={INK(0)} />
          </linearGradient>
          <linearGradient id={`${uid}d`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={NEG} stopOpacity="0" />
            <stop offset="100%" stopColor={NEG} stopOpacity="0.28" />
          </linearGradient>
        </defs>
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={PL} x2={w - PR + 10} y1={y(v)} y2={y(v)} stroke={INK(v === start ? 0.0 : 0.05)} />
            <text x={w} y={y(v) + 3.5} textAnchor="end" fontSize="10.5" fill={INK(0.4)}>{compact(v)}</text>
          </g>
        ))}
        <line x1={PL} x2={w - PR + 10} y1={y(start)} y2={y(start)} stroke={INK(0.2)} strokeDasharray="2 6" />
        <path d={`${line} L${x(n - 1)},${H - PB} L${x(0)},${H - PB} Z`} fill={`url(#${uid}f)`} />
        <path d={line} fill="none" stroke={INK(0.92)} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(n - 1)} cy={y(eq[n - 1])} r="7" fill={INK(0.12)} />
        <circle cx={x(n - 1)} cy={y(eq[n - 1])} r="3" fill={INK(1)} />

        <line x1={PL} x2={w - PR + 10} y1={dTop} y2={dTop} stroke={INK(0.07)} />
        <path d={`${ddLine} L${x(n - 1)},${dTop} L${x(0)},${dTop} Z`} fill={`url(#${uid}d)`} />
        <path d={ddLine} fill="none" stroke={NEG} strokeWidth="1.2" strokeLinejoin="round" opacity="0.8" />
        <text x={w} y={dTop + DDH - 4} textAnchor="end" fontSize="10.5" fill={INK(0.4)}>{maxDD < 0 ? compact(maxDD) : "$0"}</text>
        <text x={PL} y={dTop - 7} fontSize="9.5" letterSpacing="0.16em" fill={INK(0.32)}>DRAWDOWN</text>

        <text x={PL} y={total - 4} fontSize="10.5" fill={INK(0.4)}>{trs[0] ? dayLabel(trs[0].openedAt) : ""}</text>
        <text x={w - PR + 10} y={total - 4} textAnchor="end" fontSize="10.5" fill={INK(0.4)}>{trs[n - 2] ? dayLabel(trs[n - 2].closedAt) : ""}</text>

        {hov != null && (
          <g pointerEvents="none">
            <line x1={x(hov)} x2={x(hov)} y1={PT} y2={dTop + DDH} stroke={INK(0.2)} />
            <circle cx={x(hov)} cy={y(eq[hov])} r="4.5" fill="rgb(var(--bg-rgb))" stroke={INK(0.95)} strokeWidth="1.6" />
          </g>
        )}
      </svg>
    </div>
  );
}

/** Slim bars around a centre line; light for profit, red for loss. */
function NetBars({ items, h = 110, labelEvery = 1, fmtLabel, gap = 4 }: { items: { k: string; v: number; n: number }[]; h?: number; labelEvery?: number; fmtLabel?: (k: string) => string; gap?: number }) {
  const max = Math.max(1, ...items.map((i) => Math.abs(i.v)));
  return (
    <div>
      <div className="relative flex" style={{ height: h, gap }}>
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px" style={{ background: INK(0.1) }} />
        {items.map((it) => {
          const pct = (Math.abs(it.v) / max) * 50;
          const lab = fmtLabel ? fmtLabel(it.k) : it.k;
          return (
            <div key={it.k} className="group relative flex-1" title={`${lab}: ${it.n ? `${money(it.v, true)} · ${it.n} trade${it.n === 1 ? "" : "s"}` : "no trades"}`}>
              {it.n > 0 ? (
                <div className="absolute inset-x-[12%] rounded-[2px] opacity-80 transition-opacity duration-150 group-hover:opacity-100"
                  style={it.v >= 0 ? { bottom: "50%", height: `${Math.max(pct, 1.5)}%`, background: INK(0.9) } : { top: "50%", height: `${Math.max(pct, 1.5)}%`, background: NEG }} />
              ) : (
                <div className="absolute left-1/2 top-1/2 h-[2px] w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: INK(0.2) }} />
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-2.5 flex text-[10.5px] text-muted-foreground" style={{ gap }}>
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
    const nb = Math.max(6, Math.min(16, Math.round(Math.sqrt(values.length) * 2)));
    const step = (hi - lo) / nb || 1;
    const out = Array.from({ length: nb }, (_, i) => ({ a: lo + i * step, b: lo + (i + 1) * step, n: 0 }));
    for (const v of values) out[Math.min(nb - 1, Math.floor((v - lo) / step))].n++;
    return out;
  }, [values]);
  const max = Math.max(1, ...bins.map((b) => b.n));
  return (
    <div>
      <div className="flex items-end gap-[4px]" style={{ height: 110 }}>
        {bins.map((b, i) => (
          <div key={i} className="flex-1 rounded-t-[2px] opacity-80 transition-opacity duration-150 hover:opacity-100" title={`${money(b.a, true)} → ${money(b.b, true)}: ${b.n} trade${b.n === 1 ? "" : "s"}`}
            style={{ height: b.n ? `${Math.max(5, (b.n / max) * 100)}%` : 2, background: b.n ? ((b.a + b.b) / 2 >= 0 ? INK(0.9) : NEG) : INK(0.1) }} />
        ))}
      </div>
      <div className="mt-2.5 flex justify-between text-[10.5px] tabular-nums text-muted-foreground">
        <span>{bins.length ? compact(bins[0].a) : ""}</span>
        <span>{bins.length ? compact(bins[bins.length - 1].b) : ""}</span>
      </div>
    </div>
  );
}

function Rows({ rows }: { rows: { k: string; n: number; net: number; wr?: number }[] }) {
  const tot = Math.max(1, ...rows.map((r) => r.n));
  return (
    <div className="space-y-5">
      {rows.map((r) => (
        <div key={r.k}>
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="capitalize">{r.k}</span>
            <span className={cn("tabular-nums", r.net >= 0 ? "text-primary" : "text-destructive")}>{money(r.net, true)}</span>
          </div>
          <div className="mt-2 h-[2px] overflow-hidden rounded-full" style={{ background: INK(0.08) }}>
            <div className="h-full rounded-full" style={{ width: `${(r.n / tot) * 100}%`, background: r.net >= 0 ? INK(0.75) : NEG }} />
          </div>
          <div className="mt-1.5 text-[11.5px] text-muted-foreground">{r.n} trade{r.n === 1 ? "" : "s"}{r.wr != null ? ` · ${r.wr.toFixed(0)}% win rate` : ""}</div>
        </div>
      ))}
    </div>
  );
}

function Block({ title, note, children, className }: { title: string; note?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={className}>
      <Eyebrow>{title}</Eyebrow>
      <div className="mb-5 mt-1.5 min-h-[18px] text-[12.5px] text-muted-foreground">{note}</div>
      {children}
    </section>
  );
}

function Stat({ label, value, sub, meter }: { label: string; value: string; sub?: string; meter?: number }) {
  return (
    <div>
      <Eyebrow>{label}</Eyebrow>
      <div className="mt-2.5 text-[28px] font-medium leading-none tracking-tight tabular-nums">{value}</div>
      {meter != null && (
        <div className="mt-3.5 h-[2px] overflow-hidden rounded-full" style={{ background: INK(0.08) }}>
          <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, meter))}%`, background: INK(0.8) }} />
        </div>
      )}
      {sub ? <div className="mt-3 text-[12px] leading-snug text-muted-foreground">{sub}</div> : null}
    </div>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3" style={{ borderBottom: `1px solid ${INK(0.06)}` }}>
      <span className="text-[13px] text-muted-foreground">{k}</span>
      <span className="text-[13.5px] tabular-nums">{v}</span>
    </div>
  );
}

const REASON: Record<string, string> = { sl: "Stop", tp: "Target", manual: "Manual", order: "Order", rule: "Prop rule", end: "Session end" };
type Tab = "overview" | "patterns" | "trades";

/* --------------------------------------------------------------------- main */
export function SessionAnalytics({ rec, nameOf }: { rec: SessionRec; nameOf: (rec: SessionRec, symbol: string) => string }) {
  const trs = useMemo(() => fold(rec.state.closed), [rec.state.closed]);
  const a = useMemo(() => analyse(trs, rec.startBalance), [trs, rec.startBalance]);
  const [tab, setTab] = useState<Tab>("overview");
  const [hov, setHov] = useState<number | null>(null);
  const retPct = rec.startBalance ? (a.net / rec.startBalance) * 100 : 0;
  const multiSym = a.syms.length > 1;
  const symName = (k: string) => (k === "_main" ? nameOf(rec, rec.symbols[0]) : nameOf(rec, k));
  const fills = rec.state.closed.length;

  // hero readout: the whole session at rest, the point under the pointer on hover
  const hv = hov != null && hov < a.eq.length ? hov : null;
  const hvTrade = hv != null && hv > 0 ? trs[hv - 1] : null;
  const heroNet = hv != null ? a.eq[hv] - rec.startBalance : a.net;
  const heroPct = rec.startBalance ? (heroNet / rec.startBalance) * 100 : 0;

  // plain-language reads for the Patterns tab
  const dayBest = [...a.wk.slice(0, 5)].filter((d) => d.n).sort((x, y) => y.v - x.v)[0];
  const dayWorst = [...a.wk.slice(0, 5)].filter((d) => d.n).sort((x, y) => x.v - y.v)[0];
  const hrTraded = a.hr.filter((h) => h.n);
  const hrBest = [...hrTraded].sort((x, y) => y.v - x.v)[0];
  const hrWorst = [...hrTraded].sort((x, y) => x.v - y.v)[0];
  const hMin = hrTraded.length ? Math.min(...hrTraded.map((h) => Number(h.k))) : 8, hMax = hrTraded.length ? Math.max(...hrTraded.map((h) => Number(h.k))) : 16;
  let h0 = Math.max(0, hMin - 1), h1 = Math.min(23, hMax + 1);
  while (h1 - h0 < 7) { if (h0 > 0) h0--; if (h1 - h0 < 7 && h1 < 23) h1++; }
  const hourItems = a.hr.slice(h0, h1 + 1);
  const lastN = trs.slice(-40);
  const firstNo = trs.length - lastN.length;
  const hh = (k: string) => `${Number(k) % 12 || 12}${Number(k) < 12 ? "a" : "p"}`;

  const tabs: [Tab, string][] = [["overview", "Overview"], ["patterns", "Patterns"], ["trades", `Trades · ${a.n}`]];

  return (
    <Card className="dashboard-widget mt-4 p-6 sm:p-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[15px] font-medium tracking-tight">Analytics</div>
          <div className="mt-1 text-[12px] text-muted-foreground">{rec.name}{a.n ? ` · ${a.n} trade${a.n === 1 ? "" : "s"}${fills !== a.n ? ` · ${fills} fills` : ""} · ${a.days} trading day${a.days === 1 ? "" : "s"}` : ""}</div>
        </div>
        {a.n > 0 && (
          <div role="tablist" aria-label="Analytics sections" className="flex gap-6">
            {tabs.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={cn("relative pb-2 text-[13px] transition-colors", tab === k ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
                {label}
                <span className="absolute inset-x-0 bottom-0 h-px transition-opacity" style={{ background: INK(0.9), opacity: tab === k ? 1 : 0 }} />
              </button>
            ))}
          </div>
        )}
      </div>

      {a.n === 0 ? (
        <p className="py-16 text-center text-[13px] text-muted-foreground">No closed trades yet. Open the chart and take a few.</p>
      ) : tab === "overview" ? (
        <div className="mt-10 sm:mt-12">
          <Eyebrow>{hv == null ? "Net P&L" : hv === 0 ? "Start" : `Trade ${hv} · ${dayLabel(trs[hv - 1].closedAt)}`}</Eyebrow>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <div className="text-[44px] font-medium leading-none tracking-tight tabular-nums sm:text-[54px]">{money(heroNet, true)}</div>
            <div className="text-[14px] tabular-nums text-muted-foreground">{heroPct >= 0 ? "+" : ""}{heroPct.toFixed(2)}%</div>
          </div>
          <div className="mt-3 h-[18px] text-[12.5px] tabular-nums text-muted-foreground">
            {hv == null ? `Balance ${money(a.eq[a.eq.length - 1])} · started at ${money(rec.startBalance)}` : `Balance ${money(a.eq[hv])}${hvTrade ? ` · this trade ${money(hvTrade.net, true)}` : ""}${a.dd[hv] < 0 ? ` · ${money(a.dd[hv])} from peak` : ""}`}
          </div>

          <div className="mt-8">
            <EquityChart eq={a.eq} dd={a.dd} trs={trs} start={rec.startBalance} maxDD={a.maxDD} hov={hov} setHov={setHov} />
          </div>

          <div className="mt-12 grid grid-cols-2 gap-x-8 gap-y-10 pt-10 lg:grid-cols-4" style={{ borderTop: `1px solid ${INK(0.07)}` }}>
            <Stat label="Win rate" value={`${a.winRate.toFixed(1)}%`} meter={a.winRate} sub={`${a.wins} won · ${a.losses} lost${a.be ? ` · ${a.be} even` : ""}`} />
            <Stat label="Profit factor" value={a.pf == null ? "—" : a.pf === Infinity ? "∞" : a.pf.toFixed(2)} sub={`${money(a.gw)} won, ${money(a.gl)} lost`} />
            <Stat label="Expectancy" value={money(a.expectancy, true)} sub={a.expR != null ? `${a.expR >= 0 ? "+" : ""}${a.expR.toFixed(2)}R per trade` : "per trade"} />
            <Stat label="Max drawdown" value={a.maxDD < 0 ? money(a.maxDD) : "$0.00"} sub={`${(a.maxDDpct * 100).toFixed(2)}% from the peak`} />
          </div>

          <div className="mt-12 grid gap-x-14 sm:grid-cols-2">
            <div>
              <Line k="Average win" v={money(a.avgWin)} />
              <Line k="Average loss" v={a.avgLoss ? money(-a.avgLoss) : "—"} />
              <Line k="Payoff ratio" v={a.payoff != null ? a.payoff.toFixed(2) : "—"} />
              <Line k="Recovery factor" v={a.recovery != null ? a.recovery.toFixed(2) : "—"} />
              <Line k="Fees paid" v={money(a.fees)} />
            </div>
            <div>
              <Line k="Best trade" v={money(a.best, true)} />
              <Line k="Worst trade" v={money(a.worst, true)} />
              <Line k="Longest streak" v={`${a.mw} wins · ${a.ml} losses`} />
              <Line k="Average hold" v={`${dur(a.avgHold)} (longest ${dur(a.maxHold)})`} />
              <Line k="Winning days" v={a.days ? `${a.greenDays} of ${a.days} · ${Math.round((a.greenDays / a.days) * 100)}%` : "—"} />
            </div>
          </div>
        </div>
      ) : tab === "patterns" ? (
        <div className="mt-10 grid gap-x-16 gap-y-14 sm:mt-12 lg:grid-cols-2">
          <Block title="By weekday" note={dayBest && dayWorst && dayBest.k !== dayWorst.k ? <>Strongest <span className="text-foreground">{dayBest.k}</span> {money(dayBest.v, true)} · weakest <span className="text-foreground">{dayWorst.k}</span> {money(dayWorst.v, true)}</> : "New York time"}>
            <NetBars items={a.wk.slice(0, 5)} h={120} gap={14} />
          </Block>
          <Block title="By entry hour" note={hrBest && hrWorst && hrBest.k !== hrWorst.k ? <>Best <span className="text-foreground">{hh(hrBest.k)}</span> {money(hrBest.v, true)} · weakest <span className="text-foreground">{hh(hrWorst.k)}</span> {money(hrWorst.v, true)} · New York</> : "New York time"}>
            <NetBars items={hourItems} h={120} labelEvery={hourItems.length > 12 ? 2 : 1} fmtLabel={hh} />
          </Block>
          <Block title="Trade by trade" note={`Last ${lastN.length} · net result of each`}>
            <NetBars items={lastN.map((t, i) => ({ k: `#${firstNo + i + 1}`, v: t.net, n: 1 }))} h={120} gap={3} labelEvery={Math.max(1, Math.ceil(lastN.length / 8))} />
          </Block>
          <Block title="Result distribution" note={`${a.n} trade${a.n === 1 ? "" : "s"} grouped by net P&L`}>
            <Histogram values={trs.map((t) => t.net)} />
          </Block>
          <Block title="Long vs short">
            <Rows rows={[
              { k: "long", n: a.long.n, net: a.long.net, wr: a.long.n ? (a.long.wins / a.long.n) * 100 : undefined },
              { k: "short", n: a.short.n, net: a.short.net, wr: a.short.n ? (a.short.wins / a.short.n) * 100 : undefined },
            ]} />
          </Block>
          <Block title="How trades ended">
            <Rows rows={a.reasons.map(([k, v]) => ({ k: REASON[k]?.toLowerCase() ?? k, n: v.n, net: v.net }))} />
          </Block>
          {multiSym && (
            <Block title="By instrument" className="lg:col-span-2">
              <div className="grid gap-x-16 gap-y-6 sm:grid-cols-2">
                <Rows rows={a.syms.map(([k, v]) => ({ k: symName(k), n: v.n, net: v.net, wr: (v.wins / v.n) * 100 }))} />
              </div>
            </Block>
          )}
        </div>
      ) : (
        <div className="mt-8 max-h-[640px] overflow-auto sm:mt-10">
          <table className="w-full min-w-[620px] text-[13px]">
            <thead className="sticky top-0 z-[1] text-left text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground" style={{ background: "rgba(var(--bg-rgb), 0.86)", backdropFilter: "blur(10px)" }}>
              <tr style={{ borderBottom: `1px solid ${INK(0.08)}` }}>
                <th className="py-3 pr-3 font-medium">#</th><th className="px-3 py-3 font-medium">Closed</th><th className="px-3 py-3 font-medium">Side</th>
                {multiSym && <th className="px-3 py-3 font-medium">Symbol</th>}
                <th className="px-3 py-3 font-medium">Size</th><th className="px-3 py-3 font-medium">Entry → Exit</th><th className="px-3 py-3 font-medium">Held</th><th className="whitespace-nowrap px-3 py-3 font-medium">Ended by</th>
                <th className="px-3 py-3 text-right font-medium">R</th><th className="py-3 pl-3 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody>
              {[...trs].reverse().map((t, i) => (
                <tr key={t.id} className="transition-colors hover:bg-white/[0.025]" style={{ borderBottom: `1px solid ${INK(0.05)}` }}>
                  <td className="py-3.5 pr-3 tabular-nums text-muted-foreground">{trs.length - i}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-muted-foreground">{new Date(t.closedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}</td>
                  <td className="px-3 py-3.5">{t.side === "long" ? "Long" : "Short"}</td>
                  {multiSym && <td className="whitespace-nowrap px-3 py-3.5 text-muted-foreground">{symName(t.sym ?? "_main")}</td>}
                  <td className="px-3 py-3.5 tabular-nums">{Math.round(t.size * 100) / 100}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 tabular-nums">{t.entry.toFixed(rec.decimals)} → {t.exit.toFixed(rec.decimals)}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 tabular-nums text-muted-foreground">{dur(t.closedAt - t.openedAt)}</td>
                  <td className="px-3 py-3.5 text-muted-foreground">{REASON[t.reason] ?? t.reason}</td>
                  <td className="px-3 py-3.5 text-right tabular-nums">{t.r != null ? `${t.r >= 0 ? "+" : ""}${t.r.toFixed(2)}R` : "—"}</td>
                  <td className={cn("py-3.5 pl-3 text-right tabular-nums", t.net >= 0 ? "text-primary" : "text-destructive")}>{money(t.net, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
