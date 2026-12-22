import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { addDays, toKey, weekStart } from "@/lib/reviews";
import { easeInOutCubic, stage, useReveal } from "@/lib/use-reveal";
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
const tone = (pct: number | null) => (pct === null ? IDLE : pct >= 60 ? GOOD : pct >= 40 ? MID : BAD);

// the app forces a metric colour onto the tabular-nums class, so numbers here set it inline and keep the text colour
const TNUM = { fontVariantNumeric: "tabular-nums" } as const;

const OUT = { correct: GOOD, partial: MID, wrong: BAD, pending: IDLE } as const;
type OutKey = keyof typeof OUT;
const OUT_KEYS: OutKey[] = ["correct", "partial", "wrong", "pending"];

/** 270° instrument dial: a hairline arc plus a ring of fine ticks that light up to the success rate. */
function Gauge({ pct, decided, reveal }: { pct: number | null; decided: number; reveal: number }) {
  const size = 204;
  const c = size / 2;
  const r = 80;
  const start = 135;
  const sweep = 270;
  const TICKS = 54;
  const pt = (deg: number, rad: number) => {
    const a = (deg * Math.PI) / 180;
    return [c + rad * Math.cos(a), c + rad * Math.sin(a)] as const;
  };
  const arc = (from: number, to: number) => {
    const [x1, y1] = pt(from, r);
    const [x2, y2] = pt(to, r);
    return `M ${x1} ${y1} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
  };
  const value = pct ?? 0;
  const color = tone(pct);
  const shown = value * easeInOutCubic(reveal);
  const end = start + (sweep * Math.min(100, Math.max(0, shown))) / 100;
  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full">
        {Array.from({ length: TICKS + 1 }, (_, k) => {
          const f = k / TICKS;
          const deg = start + sweep * f;
          const lit = pct !== null && f * 100 <= shown;
          const major = k % 9 === 0;
          const [x1, y1] = pt(deg, r + 9);
          const [x2, y2] = pt(deg, r + (major ? 19 : 15));
          return <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke={lit ? color : "rgba(255,255,255,0.14)"} strokeWidth={major ? 1.6 : 1} strokeLinecap="round" />;
        })}
        <path d={arc(start, start + sweep)} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={2} strokeLinecap="round" />
        {pct !== null && shown > 0.2 && <path d={arc(start, Math.max(end, start + 1))} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="text-[3.375rem] font-light tabular-nums leading-none tracking-[-0.04em]" style={pct === null ? { opacity: 0.4 } : { color }}>
          {pct === null ? "—" : Math.round(pct * easeInOutCubic(reveal))}
          {pct !== null && <span className="ml-0.5 text-lg font-normal opacity-60">%</span>}
        </div>
        <div className="mt-3 text-[0.59375rem] font-medium uppercase tracking-[0.26em] opacity-55">Success rate</div>
        <div className="mt-1 text-[0.6875rem] opacity-40">{decided} decided</div>
      </div>
    </div>
  );
}

function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-[0.625rem] font-medium uppercase tracking-[0.22em] opacity-55">{title}</div>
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

  const stackTotal = Math.max(1, total);
  return (
    <Card className="dashboard-widget overflow-hidden p-0">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-6 py-4">
        <div className="text-[0.625rem] font-medium uppercase tracking-[0.26em] opacity-60">Prediction accuracy</div>
        <div className="flex rounded-full border border-white/10 p-0.5 text-xs">
          {([["30d", "30 days"], ["all", "All-time"]] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setRange(id)}
              className={`rounded-full px-3.5 py-1 transition ${range === id ? "bg-white/[0.12] font-semibold" : "opacity-55 hover:opacity-100"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-x-0 gap-y-8 px-6 pb-7 pt-6 md:grid-cols-[14.375rem_1fr] xl:grid-cols-[14.375rem_1fr_1fr]">
        {/* dial + streak */}
        <div className="flex flex-col items-center gap-5 md:row-span-2 md:pr-8 xl:row-span-1">
          <Gauge pct={acc.pct} decided={acc.decided} reveal={reveal} />
          <div className="grid w-full max-w-[12.5rem] grid-cols-2 divide-x divide-white/10 text-center">
            <div>
              <div className="text-[0.59375rem] font-medium uppercase tracking-[0.22em] opacity-50">Streak</div>
              <div className="mt-1 text-lg font-light" style={TNUM}>{current}</div>
            </div>
            <div>
              <div className="text-[0.59375rem] font-medium uppercase tracking-[0.22em] opacity-50">Best</div>
              <div className="mt-1 text-lg font-light" style={TNUM}>{best}</div>
            </div>
          </div>
        </div>

        {/* outcomes */}
        <div className="min-w-0 md:border-l md:border-white/[0.07] md:pl-8 xl:pr-8">
          <Section title={`Outcomes · ${total} analys${total === 1 ? "is" : "es"}`}>
            <div className="flex h-2 gap-[0.1875rem]" aria-hidden>
              {OUT_KEYS.map((k, i) => {
                const w = (counts[k] / stackTotal) * 100 * easeInOutCubic(stage(reveal, i, 4));
                return counts[k] > 0 ? <i key={k} className="h-full rounded-full" style={{ width: `${w}%`, background: OUT[k] }} /> : null;
              })}
              {total === 0 && <i className="h-full w-full rounded-full bg-white/[0.07]" />}
            </div>
            <div className="mt-4 divide-y divide-white/[0.06]">
              {OUT_KEYS.map((k) => (
                <div key={k} className="flex items-center justify-between py-2 text-[0.8125rem]">
                  <span className="flex items-center gap-2.5 capitalize">
                    <i className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: OUT[k] }} />
                    {k}
                  </span>
                  <span className="opacity-60" style={TNUM}>
                    <b className="font-semibold opacity-100">{counts[k]}</b>
                    <span className="mx-1.5 opacity-40">·</span>
                    {total ? Math.round((counts[k] / total) * 100) : 0}%
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-5">
              <div className="mb-2.5 text-[0.625rem] font-semibold uppercase tracking-[0.16em] opacity-55">Recent form</div>
              {recent.length === 0 ? (
                <p className="text-xs opacity-45">Mark analyses Correct / Partial / Incorrect to see your form.</p>
              ) : (
                <div className="relative flex h-9 items-center gap-[0.3125rem]">
                  <i aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
                  {recent.map((e, i) => {
                    const o = e.outcome as OutKey;
                    const op = stage(reveal, i, recent.length, 0.6);
                    const up = o === "correct";
                    const down = o === "wrong";
                    return (
                      <span key={e.id} title={`${e.title || "Chart"} · ${e.start} · ${e.outcome}`} className="relative h-full w-[0.4375rem]" style={{ opacity: op }}>
                        <i
                          className="absolute left-0 w-full"
                          style={{
                            background: OUT[o],
                            borderRadius: up ? "3px 3px 0 0" : down ? "0 0 3px 3px" : "2px",
                            ...(up ? { bottom: "50%", height: 15 } : down ? { top: "50%", height: 15 } : { top: "calc(50% - 2px)", height: 4 }),
                          }}
                        />
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </Section>
        </div>

        {/* weekly */}
        <div className="min-w-0 md:col-start-2 md:border-white/[0.07] xl:col-start-auto xl:border-l xl:pl-8">
          <Section title="Last 8 weeks">
            <div className="relative flex h-[7rem] items-end gap-2 border-b border-white/10">
              {weeks.map((w, i) => {
                const c = tone(w.pct);
                const g = easeInOutCubic(stage(reveal, i, weeks.length, 0.55));
                return (
                  <div key={toKey(w.from)} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={w.pct === null ? "No data" : `${Math.round(w.pct)}% · ${w.decided} decided`}>
                    <span className="text-[0.5625rem] opacity-50" style={{ ...TNUM, opacity: w.pct === null ? 0 : 0.5 * g }}>{w.pct === null ? "" : Math.round(w.pct)}</span>
                    <div
                      className="w-full max-w-[1.125rem] rounded-t-[0.25rem]"
                      style={{
                        height: w.pct === null ? 3 : `${Math.max(6, (w.pct / 100) * 78 * g)}px`,
                        background: w.pct === null ? "rgba(255,255,255,0.1)" : c,
                      }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-1.5 flex gap-2">
              {weeks.map((w) => (
                <span key={toKey(w.from)} className="flex-1 text-center text-[0.5625rem] opacity-40" style={TNUM}>
                  {w.from.getMonth() + 1}/{w.from.getDate()}
                </span>
              ))}
            </div>
          </Section>
        </div>
      </div>
    </Card>
  );
}
