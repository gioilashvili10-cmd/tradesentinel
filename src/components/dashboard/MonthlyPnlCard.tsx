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

const money = (n: number) =>
  `${n > 0 ? "+" : n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function buildMonths(range: Range, now: Date) {
  const endKey = monthKey(now.getFullYear(), now.getMonth());
  const n = range === "7m" ? 7 : range === "12m" ? 12 : now.getMonth() + 1;
  return Array.from({ length: n }, (_, i) => {
    const key = endKey - (n - 1 - i);
    return { key, month: ((key % 12) + 12) % 12, year: Math.floor(key / 12) };
  });
}

/** The hover card's figure counts up from zero each time the card appears. */
function CountMoney({ value, active }: { value: number; active: boolean }) {
  const target = Math.abs(value);
  const [p, setP] = useState(1); // 0 → 1 progress of the count; the fade-in rides on it so it works even with CSS motion disabled
  useEffect(() => {
    if (!active) return;
    if (reducedMotion()) { setP(1); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 800);
      setP(k);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    setP(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, value]);
  const ease = 1 - Math.pow(1 - p, 3);
  const fade = Math.min(1, p * 3);
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  const shown = Math.round(target * ease * 100) / 100;
  return (
    <span style={{ display: "inline-block", opacity: fade, transform: `translateY(${((1 - fade) * 6).toFixed(2)}px)`, filter: fade < 1 ? `blur(${((1 - fade) * 5).toFixed(2)}px)` : undefined }}>
      {`${sign}$${shown.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
    </span>
  );
}

export function MonthlyPnlCard({ trades }: { trades: Trade[] }) {
  const [hot, setHot] = useState<number | null>(null);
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
    const traded = rows.filter((r) => r.n > 0);
    // the pill: the latest traded month against the month right before it
    let change: number | null = null;
    let curPnl = 0;
    let versus = traded.length ? "No previous month to compare" : "No trades in this range yet";
    const endKey = months[months.length - 1].key;
    const lastKey = [...byKey.keys()].filter((k) => k <= endKey).sort((x, y) => y - x)[0];
    if (lastKey !== undefined) {
      const cur = byKey.get(lastKey)!;
      curPnl = cur.pnl;
      const before = byKey.get(lastKey - 1);
      const name = (k: number) => MONTHS[((k % 12) + 12) % 12];
      if (before && before.pnl !== 0) {
        change = ((cur.pnl - before.pnl) / Math.abs(before.pnl)) * 100;
        versus = `${name(lastKey)} vs ${name(lastKey - 1)}`;
      }
    }
    const best = traded.length ? traded.reduce((a, b) => (b.pnl > a.pnl ? b : a)) : null;
    const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.pnl)));
    return { rows, total, change, curPnl, versus, best, maxAbs, multiYear: rows[0].year !== rows[rows.length - 1].year };
  }, [trades, range]);

  const shown = useCountUp(data.total);
  const [int, dec] = Math.abs(shown).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(".");
  const sign = shown < -0.004 ? "−" : "";
  const meta = RANGES.find((r) => r.id === range)!;
  const up = (data.change ?? 0) >= 0;

  const pick = (r: Range) => {
    setHot(null);
    setRange(r);
    try { localStorage.setItem("ts-monthly-range", r); } catch { /* ignore */ }
  };

  return (
    <section className="premium-card mp-card" aria-label={meta.title}>
      <div className="mp-head">
        <div className="mp-title">{meta.title}</div>
        <div className="mp-num" aria-label={money(data.total)}>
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
              tabIndex={0}
              onMouseEnter={() => setHot(i)}
              onMouseLeave={() => setHot((h) => (h === i ? null : h))}
              onFocus={() => setHot(i)}
              onBlur={() => setHot((h) => (h === i ? null : h))}
              aria-label={`${MONTHS[r.month]} ${r.year}: ${money(r.pnl)}, ${r.n} trade${r.n === 1 ? "" : "s"}`}
              data-neg={r.pnl < 0 ? "1" : undefined}
              data-empty={r.n === 0 ? "1" : undefined}
              data-best={isBest ? "1" : undefined}
              style={{ ["--i" as string]: i, ["--frac" as string]: frac.toFixed(3) }}
            >
              <div className="mp-tip" data-tone={r.pnl > 0 ? "pos" : r.pnl < 0 ? "neg" : "zero"} role="tooltip">
                <b>{r.n === 0 ? <span>$0.00</span> : <CountMoney value={r.pnl} active={hot === i} />}</b>
                <small>
                  {MONTHS[r.month]} {r.year} · {r.n === 0 ? "no trades" : `${r.n} trade${r.n === 1 ? "" : "s"}`}
                </small>
              </div>
              <div className="mp-track">
                {r.n === 0 ? <div className="mp-dot" /> : <div className="mp-fill" style={{ ["--h" as string]: `${(frac * 100).toFixed(1)}%` }} />}
              </div>
              <div className="mp-label"><span className="mp-l-full">{MONTHS[r.month]}</span><span className="mp-l-short">{MONTHS[r.month][0]}</span></div>
            </div>
          );
        })}
      </div>

      <div className="mp-foot">
        {data.change !== null ? (
          <>
            <span className="mp-pill" data-dir={up ? "up" : "down"} data-loss={data.curPnl < 0 ? "1" : undefined}>
              {up ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
              {up ? "+" : "−"}
              {Math.abs(data.change) >= 1000 ? "999+" : Math.abs(data.change).toFixed(1)}%
            </span>
            <span className="mp-muted">{data.versus}</span>
          </>
        ) : (
          <span className="mp-muted">{data.versus}</span>
        )}
        {data.best && (
          <span className="mp-best" data-neg={data.best.pnl <= 0 ? "1" : undefined}>
            <span className="mp-star"><Star className="h-4 w-4" fill="currentColor" strokeWidth={0} /></span>
            <span className="mp-muted">Best month:</span>
            <b>{MONTHS[data.best.month]}{data.multiYear ? ` ’${String(data.best.year).slice(2)}` : ""}</b>
          </span>
        )}
      </div>
    </section>
  );
}
