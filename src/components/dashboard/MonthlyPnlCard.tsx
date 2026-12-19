import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronDown, Star } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Trade } from "@/lib/trades";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Range = "7m" | "12m" | "ytd";
const RANGES: Array<{ id: Range; label: string; title: string }> = [
  { id: "7m", label: "Last 7 months", title: "P&L, last 7 months" },
  { id: "12m", label: "Last 12 months", title: "P&L, last 12 months" },
  { id: "ytd", label: "This year", title: "P&L this year" },
];

const reducedMotion = () => {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
};

/** Eased count-up so the headline figure glides up like the bars do. */
function useCountUp(target: number, delay = 380, ms = 1100) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (reducedMotion()) { from.current = target; setV(target); return; }
    const a = from.current;
    let raf = 0;
    let t0 = 0;
    const timer = window.setTimeout(() => {
      t0 = performance.now();
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / ms);
        const cur = a + (target - a) * (1 - Math.pow(1 - k, 4));
        from.current = cur;
        setV(cur);
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, delay);
    return () => { window.clearTimeout(timer); cancelAnimationFrame(raf); };
  }, [target, delay, ms]);
  return v;
}

const monthKey = (y: number, m: number) => y * 12 + m;

function buildMonths(range: Range, now: Date) {
  const endKey = monthKey(now.getFullYear(), now.getMonth());
  const n = range === "7m" ? 7 : range === "12m" ? 12 : now.getMonth() + 1;
  return Array.from({ length: n }, (_, i) => {
    const key = endKey - (n - 1 - i);
    return { key, month: ((key % 12) + 12) % 12, year: Math.floor(key / 12) };
  });
}

export function MonthlyPnlCard({ trades }: { trades: Trade[] }) {
  const [range, setRange] = useState<Range>(() => {
    try {
      const v = localStorage.getItem("ts-monthly-range");
      return v === "12m" || v === "ytd" ? v : "7m";
    } catch {
      return "7m";
    }
  });

  const data = useMemo(() => {
    const now = new Date();
    const months = buildMonths(range, now);
    const byKey = new Map<number, { pnl: number; n: number }>();
    for (const t of trades) {
      const d = new Date(t.datetime);
      if (Number.isNaN(d.getTime())) continue;
      const k = monthKey(d.getFullYear(), d.getMonth());
      const cur = byKey.get(k) ?? { pnl: 0, n: 0 };
      cur.pnl += t.returned;
      cur.n += 1;
      byKey.set(k, cur);
    }
    const rows = months.map((m) => {
      const r = byKey.get(m.key);
      return { ...m, pnl: Math.round((r?.pnl ?? 0) * 100) / 100, n: r?.n ?? 0 };
    });
    const total = Math.round(rows.reduce((s, r) => s + r.pnl, 0) * 100) / 100;
    // the same number of months immediately before, for the "vs previous" pill
    const firstKey = months[0].key;
    let prev = 0;
    let prevTrades = 0;
    for (let i = 1; i <= months.length; i++) {
      const r = byKey.get(firstKey - i);
      if (r) { prev += r.pnl; prevTrades += r.n; }
    }
    const traded = rows.filter((r) => r.n > 0);
    let change: number | null = prevTrades > 0 && prev !== 0 ? ((total - prev) / Math.abs(prev)) * 100 : null;
    let versus = `vs previous ${months.length === 7 ? "7 months" : months.length === 12 ? "12 months" : "period"}`;
    if (change === null && traded.length >= 2) {
      // nothing earlier to compare with: the latest traded month against the average of the others
      const last = traded[traded.length - 1];
      const others = traded.slice(0, -1);
      const avg = others.reduce((s2, r) => s2 + r.pnl, 0) / others.length;
      if (avg !== 0) {
        change = ((last.pnl - avg) / Math.abs(avg)) * 100;
        versus = `${MONTHS[last.month]} vs your monthly average`;
      }
    }
    const best = traded.length ? traded.reduce((a, b) => (b.pnl > a.pnl ? b : a)) : null;
    const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.pnl)));
    return { rows, total, change, versus, best, maxAbs, multiYear: rows[0].year !== rows[rows.length - 1].year };
  }, [trades, range]);

  const shown = useCountUp(data.total);
  const [int, dec] = Math.abs(shown).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(".");
  const sign = shown < -0.004 ? "−" : "";
  const meta = RANGES.find((r) => r.id === range)!;
  const up = (data.change ?? 0) >= 0;

  const pick = (r: Range) => {
    setRange(r);
    try { localStorage.setItem("ts-monthly-range", r); } catch { /* ignore */ }
  };

  return (
    <section className="premium-card mp-card" aria-label={meta.title}>
      <div className="mp-head">
        <div className="mp-title">{meta.title}</div>
        <div className="mp-num" aria-label={`${data.total}`}>
          {sign}${int}
          <span className="mp-dec">.{dec}</span>
        </div>
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger className="mp-chev" aria-label="Change range">
          <ChevronDown className="h-4 w-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {RANGES.map((r) => (
            <DropdownMenuItem key={r.id} onSelect={() => pick(r.id)} className={r.id === range ? "font-semibold" : ""}>
              {r.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="mp-bars" data-n={data.rows.length} key={range} style={{ gridTemplateColumns: `repeat(${data.rows.length}, minmax(0, 1fr))` }}>
        {data.rows.map((r, i) => {
          const frac = r.n === 0 ? 0.05 : Math.max(0.12, Math.abs(r.pnl) / data.maxAbs);
          const isBest = data.best?.key === r.key;
          return (
            <div
              key={r.key}
              className="mp-col"
              data-neg={r.pnl < 0 ? "1" : undefined}
              data-empty={r.n === 0 ? "1" : undefined}
              data-best={isBest ? "1" : undefined}
              style={{ ["--i" as string]: i }}
              title={`${MONTHS[r.month]} ${r.year}: ${r.pnl < 0 ? "−" : ""}$${Math.abs(r.pnl).toLocaleString("en-US", { minimumFractionDigits: 2 })} · ${r.n} trade${r.n === 1 ? "" : "s"}`}
            >
              <div className="mp-track">
                <div className="mp-fill" style={{ ["--h" as string]: `${(frac * 100).toFixed(1)}%` }} />
              </div>
              <div className="mp-label"><span className="mp-l-full">{MONTHS[r.month]}</span><span className="mp-l-short">{MONTHS[r.month][0]}</span></div>
            </div>
          );
        })}
      </div>

      <div className="mp-foot">
        {data.change !== null ? (
          <>
            <span className="mp-pill" data-dir={up ? "up" : "down"}>
              {up ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
              {up ? "+" : "−"}
              {Math.abs(data.change).toFixed(1)}%
            </span>
            <span className="mp-muted">{data.versus}</span>
          </>
        ) : (
          <span className="mp-muted">Trade in two or more months to see a comparison</span>
        )}
        {data.best && (
          <span className="mp-best">
            <span className="mp-star"><Star className="h-4 w-4" fill="currentColor" strokeWidth={0} /></span>
            <span className="mp-muted">Best month:</span>
            <b>{MONTHS[data.best.month]}{data.multiYear ? ` ’${String(data.best.year).slice(2)}` : ""}</b>
          </span>
        )}
      </div>
    </section>
  );
}
