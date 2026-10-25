import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Flame, Minus, Target, TrendingDown, TrendingUp } from "lucide-react";
import { addDays, toKey, weekStart } from "@/lib/reviews";
import { easeInOutCubic, easeOutExpo, stage, useReveal } from "@/lib/use-reveal";
import { accuracyOf, type Analysis, type Bias } from "@/lib/analyses";

type OutKeyT = "correct" | "partial" | "wrong" | "pending";
interface E {
  id: string;
  title: string;
  start: string;
  createdAt: string;
  bias: Bias | null;
  outcome: OutKeyT;
}
const toE = (a: Analysis): E => ({
  id: a.id,
  title: a.name,
  start: a.day,
  createdAt: a.createdAt,
  bias: a.bias,
  outcome: a.status === "correct" ? "correct" : a.status === "incorrect" ? "wrong" : a.status === "partial" ? "partial" : "pending",
});
const accuracy = (list: E[]) => accuracyOf(list.map((e) => ({ status: e.outcome === "correct" ? "correct" : e.outcome === "wrong" ? "incorrect" : e.outcome === "partial" ? "partial" : "in_progress" })) as { status: Analysis["status"] }[]);

type Range = "30d" | "all";

const GOOD = "var(--theme-metric-accent, #34d399)";
const BAD = "var(--theme-neg-accent, #ff453a)";
const MID = "#fbbf24";
const IDLE = "#64748b";
const glow = (c: string, px: number) => `0 0 calc(${px}px * var(--glow, 0.55)) ${c}`;
const tone = (pct: number | null) => (pct === null ? IDLE : pct >= 60 ? GOOD : pct >= 40 ? MID : BAD);

const OUT = { correct: GOOD, partial: MID, wrong: BAD, pending: IDLE } as const;
type OutKey = keyof typeof OUT;
const OUT_KEYS: OutKey[] = ["correct", "partial", "wrong", "pending"];

/** 270° dial with the percentage in the middle — the success-rate tracker. */
function Gauge({ pct, decided, reveal }: { pct: number | null; decided: number; reveal: number }) {
  const size = 200;
  const c = size / 2;
  const r = 78;
  const stroke = 16;
  const start = 135;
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
  const shown = value * easeInOutCubic(reveal);
  const end = start + (sweep * Math.min(100, Math.max(0, shown))) / 100;
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full">
        <circle cx={c} cy={c} r={c - 2} fill="rgba(0,0,0,0.32)" stroke="rgba(255,255,255,0.06)" />
        <path d={arc(start, start + sweep)} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} strokeLinecap="round" />
        {pct !== null && shown > 0.2 && (
          <path
            d={arc(start, Math.max(end, start + 1))}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            style={{ filter: `drop-shadow(${glow(color, 10)})` }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="text-[46px] font-black tabular-nums leading-none" style={pct === null ? { opacity: 0.4 } : { color, textShadow: glow(color, 16) }}>
          {pct === null ? "—" : Math.round(pct * easeInOutCubic(reveal))}
          {pct !== null && <span className="ml-0.5 text-lg font-bold opacity-70">%</span>}
        </div>
        <div className="mt-2 text-[10px] font-semibold uppercase tracking-[0.2em] opacity-60">Success rate</div>
        <div className="mt-0.5 text-[11px] opacity-45">{decided} decided</div>
      </div>
    </div>
  );
}

function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-[10px] font-semibold uppercase tracking-[0.16em] opacity-55">{title}</div>
        {aside}
      </div>
      {children}
    </div>
  );
}

export function PredictionStats({ analyses }: { analyses: Analysis[] }) {
  const entries = useMemo(() => analyses.filter((a) => a.status !== "no_prediction").map(toE), [analyses]);
  const [range, setRange] = useState<Range>("all");

  const scoped = useMemo(() => {
    if (range === "all") return entries;
    const cutoff = toKey(addDays(new Date(), -30));
    return entries.filter((e) => e.start >= cutoff);
  }, [entries, range]);

  const acc = accuracy(scoped);
  const reveal = useReveal(range + ":" + scoped.length, 1200);
  const counts: Record<OutKey, number> = {
    correct: scoped.filter((e) => e.outcome === "correct").length,
    partial: scoped.filter((e) => e.outcome === "partial").length,
    wrong: scoped.filter((e) => e.outcome === "wrong").length,
    pending: scoped.filter((e) => e.outcome === "pending").length,
  };
  const total = scoped.length;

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
  const recent = decided.slice(-16);

  const byBias = (["Bullish", "Bearish", "Range"] as Bias[]).map((b) => {
    const list = scoped.filter((e) => e.bias === b);
    return { bias: b, n: list.length, ...accuracy(list) };
  });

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
      <div
        className="flex items-center justify-between gap-3 px-5 py-3.5"
        style={{ background: "linear-gradient(180deg, rgba(var(--theme-ui-rgb),0.08), transparent)" }}
      >
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Target className="h-4 w-4" style={{ color: "var(--theme-ui-accent)" }} /> Prediction accuracy
        </div>
        <div className="flex rounded-full border border-white/10 bg-black/20 p-0.5 text-xs">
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

      <div className="grid gap-x-8 gap-y-7 px-5 pb-5 pt-2 md:grid-cols-[210px_1fr] xl:grid-cols-[210px_1fr_1fr]">
        {/* dial + streak */}
        <div className="flex flex-col items-center gap-3 md:row-span-2 xl:row-span-1">
          <Gauge pct={acc.pct} decided={acc.decided} reveal={reveal} />
          <div className="flex w-full justify-center gap-2 text-[11px]">
            <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1">
              <Flame className="h-3.5 w-3.5 text-amber-400" /> Streak <b className="tabular-nums">{current}</b>
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1">
              Best <b className="tabular-nums">{best}</b>
            </span>
          </div>
        </div>

        {/* outcomes */}
        <Section title={`Outcomes · ${total} analys${total === 1 ? "is" : "es"}`}>
          <div className="space-y-2.5">
            {OUT_KEYS.map((k, i) => {
              const pct = (total ? (counts[k] / total) * 100 : 0) * easeInOutCubic(stage(reveal, i, 4));
              return (
                <div key={k}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 capitalize">
                      <i className="inline-block h-2 w-2 rounded-full" style={{ background: OUT[k], boxShadow: k === "pending" ? undefined : glow(OUT[k], 6) }} />
                      {k}
                    </span>
                    <span className="tabular-nums opacity-70">
                      <b className="opacity-100">{counts[k]}</b> · {total ? Math.round((counts[k] / total) * 100) : 0}%
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: OUT[k], boxShadow: pct > 0 && k !== "pending" ? glow(OUT[k], 6) : undefined }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-4">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] opacity-55">Recent form</div>
            {recent.length === 0 ? (
              <p className="text-xs opacity-45">Mark analyses Correct / Partial / Incorrect to see your form.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {recent.map((e, i) => (
                  <span
                    key={e.id}
                    title={`${e.title || "Chart"} · ${e.start} · ${e.outcome}`}
                    className="h-[18px] w-[18px] rounded-md"
                    style={{ background: OUT[e.outcome as OutKey], boxShadow: glow(OUT[e.outcome as OutKey], 8), transform: `scale(${easeOutExpo(stage(reveal, i, recent.length, 0.6))})`, opacity: stage(reveal, i, recent.length, 0.6) }}
                  />
                ))}
              </div>
            )}
          </div>
        </Section>

        {/* bias + weekly */}
        <div className="grid min-w-0 gap-7 md:col-start-2 xl:col-start-auto">
          <Section title="By bias">
            <div className="space-y-3">
              {byBias.map((b, i) => {
                const Icon = BiasIcon[b.bias];
                const c = tone(b.pct);
                return (
                  <div key={b.bias}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2">
                        <Icon className="h-3.5 w-3.5 opacity-70" /> {b.bias}
                      </span>
                      <span className="tabular-nums opacity-70">
                        {b.pct === null ? `${b.n} analyses` : (<><b style={{ color: c }}>{Math.round(b.pct)}%</b> · {b.n}</>)}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                      <div className="h-full rounded-full transition-all" style={{ width: `${(b.pct ?? 0) * easeInOutCubic(stage(reveal, i + 1, 4))}%`, background: c }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>

          <Section title="Last 8 weeks">
            <div className="flex h-[74px] items-end gap-1.5">
              {weeks.map((w, i) => {
                const c = tone(w.pct);
                const g = easeInOutCubic(stage(reveal, i, weeks.length, 0.55));
                return (
                  <div key={toKey(w.from)} className="flex flex-1 flex-col items-center gap-1" title={w.pct === null ? "No data" : `${Math.round(w.pct)}% · ${w.decided} decided`}>
                    <div className="flex h-14 w-full items-end">
                      <div
                        className="w-full rounded-t-md"
                        style={{
                          height: w.pct === null ? "5%" : `${Math.max(8, w.pct) * g}%`,
                          background: w.pct === null ? "rgba(255,255,255,0.08)" : c,
                          boxShadow: w.pct === null ? undefined : glow(c, 8),
                        }}
                      />
                    </div>
                    <span className="text-[9px] tabular-nums opacity-45">{w.from.getMonth() + 1}/{w.from.getDate()}</span>
                  </div>
                );
              })}
            </div>
          </Section>
        </div>
      </div>
    </Card>
  );
}
