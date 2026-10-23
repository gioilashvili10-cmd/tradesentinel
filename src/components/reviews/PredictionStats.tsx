import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Flame, Target, TrendingDown, TrendingUp, Minus } from "lucide-react";
import { accuracy, addDays, toKey, weekStart, type Bias, type ReviewEntry } from "@/lib/reviews";

type Range = "30d" | "all";

const ACCENT = { good: "#34d399", mid: "#fbbf24", bad: "#ff2d1a" };
const tone = (pct: number | null) => (pct === null ? "#64748b" : pct >= 60 ? ACCENT.good : pct >= 40 ? ACCENT.mid : ACCENT.bad);

/** 270° dial with the percentage in the middle — success-rate tracker. */
function Gauge({ pct, decided }: { pct: number | null; decided: number }) {
  const size = 220;
  const c = size / 2;
  const r = 84;
  const stroke = 18;
  const start = 135; // degrees, measured clockwise from 3 o'clock
  const sweep = 270;
  const pt = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return [c + r * Math.cos(a), c + r * Math.sin(a)] as const;
  };
  const arc = (from: number, to: number) => {
    const [x1, y1] = pt(from);
    const [x2, y2] = pt(to);
    return `M ${x1} ${y1} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
  };
  const value = pct ?? 0;
  const color = tone(pct);
  const end = start + (sweep * Math.min(100, Math.max(0, value))) / 100;
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full">
        <circle cx={c} cy={c} r={c - 2} fill="rgba(0,0,0,0.38)" stroke="rgba(255,255,255,0.06)" />
        <path d={arc(start, start + sweep)} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
        {pct !== null && value > 0 && (
          <path
            d={arc(start, Math.max(end, start + 1))}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            style={{ filter: `drop-shadow(0 0 calc(10px * var(--glow, 0.55)) ${color})`, transition: "all .5s ease" }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="text-5xl font-black tabular-nums leading-none" style={{ color: pct === null ? undefined : color }}>
          {pct === null ? "—" : Math.round(pct)}
          {pct !== null && <span className="text-xl font-bold opacity-70">%</span>}
        </div>
        <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] opacity-60">Success rate</div>
        <div className="mt-0.5 text-[11px] opacity-50">{decided} decided</div>
      </div>
    </div>
  );
}

const OUT_COLOR = { correct: "#34d399", partial: "#fbbf24", wrong: "#f87171", pending: "#64748b" } as const;

export function PredictionStats({ entries }: { entries: ReviewEntry[] }) {
  const [range, setRange] = useState<Range>("all");

  const scoped = useMemo(() => {
    if (range === "all") return entries;
    const cutoff = toKey(addDays(new Date(), -30));
    return entries.filter((e) => e.start >= cutoff);
  }, [entries, range]);

  const acc = accuracy(scoped);
  const counts = {
    correct: scoped.filter((e) => e.outcome === "correct").length,
    partial: scoped.filter((e) => e.outcome === "partial").length,
    wrong: scoped.filter((e) => e.outcome === "wrong").length,
    pending: scoped.filter((e) => e.outcome === "pending").length,
  };
  const total = Math.max(1, scoped.length);

  // Chronological (oldest → newest) decided entries drive streaks + recent form.
  const decided = useMemo(
    () =>
      [...scoped]
        .filter((e) => e.outcome !== "pending")
        .sort((a, b) => (a.start === b.start ? (a.createdAt < b.createdAt ? -1 : 1) : a.start < b.start ? -1 : 1)),
    [scoped],
  );
  const { current, best } = useMemo(() => {
    let cur = 0;
    let bst = 0;
    for (const e of decided) {
      if (e.outcome === "correct") {
        cur += 1;
        bst = Math.max(bst, cur);
      } else cur = 0;
    }
    return { current: cur, best: bst };
  }, [decided]);
  const recent = decided.slice(-14);

  const byBias = (["Bullish", "Bearish", "Range"] as Bias[]).map((b) => {
    const list = scoped.filter((e) => e.bias === b);
    return { bias: b, n: list.length, ...accuracy(list) };
  });

  // Accuracy per week, last 8 weeks.
  const weeks = useMemo(() => {
    const thisWeek = weekStart(new Date());
    return Array.from({ length: 8 }, (_, i) => {
      const from = addDays(thisWeek, -7 * (7 - i));
      const a = toKey(from);
      const b = toKey(addDays(from, 7));
      const list = entries.filter((e) => e.start >= a && e.start < b);
      return { from, ...accuracy(list), n: list.length };
    });
  }, [entries]);

  const BiasIcon = { Bullish: TrendingUp, Bearish: TrendingDown, Range: Minus };

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Target className="h-4 w-4" /> Prediction stats
        </div>
        <div className="flex rounded-full border border-white/10 bg-white/5 p-0.5 text-xs">
          {([["30d", "30 days"], ["all", "All-time"]] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setRange(id)}
              className={`rounded-full px-3 py-1 transition ${range === id ? "bg-white/15 font-semibold" : "opacity-60 hover:opacity-100"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-[240px_1fr]">
        <div className="flex flex-col items-center gap-3">
          <Gauge pct={acc.pct} decided={acc.decided} />
          <div className="flex gap-2 text-[11px]">
            <span className="flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1">
              <Flame className="h-3.5 w-3.5 text-amber-400" /> Streak <b>{current}</b>
            </span>
            <span className="rounded-full bg-white/5 px-2.5 py-1">
              Best <b>{best}</b>
            </span>
          </div>
        </div>

        <div className="space-y-5">
          {/* outcome split */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold">Outcomes · {scoped.length} charts</span>
              <span className="flex gap-3 opacity-80">
                {(["correct", "partial", "wrong", "pending"] as const).map((k) => (
                  <span key={k} className="flex items-center gap-1 capitalize">
                    <i className="inline-block h-2 w-2 rounded-full" style={{ background: OUT_COLOR[k] }} />
                    {counts[k]} {k}
                  </span>
                ))}
              </span>
            </div>
            <div className="flex h-3 overflow-hidden rounded-full bg-white/8">
              {(["correct", "partial", "wrong", "pending"] as const).map((k) => (
                <div key={k} style={{ width: `${(counts[k] / total) * 100}%`, background: OUT_COLOR[k] }} />
              ))}
            </div>
          </div>

          {/* recent form */}
          <div>
            <div className="mb-2 text-xs font-semibold">Recent form</div>
            {recent.length === 0 ? (
              <p className="text-xs opacity-50">Tag a few predictions Correct / Partial / Wrong to see your form.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {recent.map((e) => (
                  <span
                    key={e.id}
                    title={`${e.title || "Chart"} · ${e.start} · ${e.outcome}`}
                    className="h-5 w-5 rounded-md"
                    style={{
                      background: OUT_COLOR[e.outcome],
                      boxShadow: `0 0 calc(8px * var(--glow, 0.55)) ${OUT_COLOR[e.outcome]}88`,
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            {/* by bias */}
            <div>
              <div className="mb-2 text-xs font-semibold">By bias</div>
              <div className="space-y-2.5">
                {byBias.map((b) => {
                  const Icon = BiasIcon[b.bias];
                  return (
                    <div key={b.bias}>
                      <div className="mb-1 flex items-center justify-between text-[11px]">
                        <span className="flex items-center gap-1.5">
                          <Icon className="h-3.5 w-3.5 opacity-70" /> {b.bias}
                        </span>
                        <span className="opacity-70">
                          {b.pct === null ? `${b.n} · —` : `${Math.round(b.pct)}% · ${b.n}`}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/8">
                        <div className="h-full rounded-full" style={{ width: `${b.pct ?? 0}%`, background: tone(b.pct) }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* weekly trend */}
            <div>
              <div className="mb-2 text-xs font-semibold">Weekly accuracy</div>
              <div className="flex h-20 items-end gap-1.5">
                {weeks.map((w) => (
                  <div key={toKey(w.from)} className="flex flex-1 flex-col items-center gap-1" title={w.pct === null ? "No data" : `${Math.round(w.pct)}%`}>
                    <div className="flex h-16 w-full items-end">
                      <div
                        className="w-full rounded-t-md"
                        style={{
                          height: w.pct === null ? "4%" : `${Math.max(6, w.pct)}%`,
                          background: w.pct === null ? "rgba(255,255,255,0.1)" : tone(w.pct),
                          opacity: w.pct === null ? 1 : 0.9,
                        }}
                      />
                    </div>
                    <span className="text-[9px] opacity-50">{fromKeyLabel(w.from)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

function fromKeyLabel(d: Date) {
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

