import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Flame,
  Loader2,
  Quote,
  Star,
} from "lucide-react";
import { Glyph } from "@/components/Glyph";
import { AnalysesTab } from "@/components/reviews/AnalysesTab";
import { ReviewGraph } from "@/components/reviews/ReviewGraph";
import { loadAnalyses, onAnalysesChange, pullAnalysesFromCloud, requestOpenAnalysis, type Analysis } from "@/lib/analyses";
import {
  addDays,
  emptyReview,
  fromKey,
  getCloudStatus,
  getReview,
  isBlank,
  loadReviews,
  onCloudStatus,
  onReviewsChange,
  periodStartFor,
  pullReviewsFromCloud,
  saveReview,
  toKey,
  type CloudStatus,
  type PeriodReview,
  type ReviewType,
} from "@/lib/reviews";

export const Route = createFileRoute("/reviews")({
  head: () => ({
    meta: [
      { title: "Reviews — Essence" },
      {
        name: "description",
        content: "Daily and weekly trading reviews with auto-filled stats, saved to your account.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ReviewsPage,
});


function ReviewsPage() {
  const [tab, setTab] = useState<"analyses" | "journal">(() => {
    try {
      return localStorage.getItem("ts-reviews-tab") === "journal" ? "journal" : "analyses";
    } catch {
      return "analyses";
    }
  });
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  const [cloud, setCloud] = useState<CloudStatus>(getCloudStatus());

  useEffect(() => {
    const sync = () => setAnalyses(loadAnalyses());
    sync();
    const off = onAnalysesChange(sync);
    const offC = onCloudStatus(() => setCloud(getCloudStatus()));
    void pullAnalysesFromCloud().then(sync);
    return () => {
      off();
      offC();
    };
  }, []);

  const pick = (t: "analyses" | "journal") => {
    setTab(t);
    try {
      localStorage.setItem("ts-reviews-tab", t);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className={tab === "analyses" ? "w-full px-3 py-2 sm:px-4 sm:py-3" : "mx-auto max-w-[1240px] px-4 py-8 sm:px-6 sm:py-10"}>
      <div className="rise-in mb-2 flex flex-wrap items-center justify-end gap-3">
        <h1 className="sr-only">{tab === "analyses" ? "Chart analyses" : "Daily & weekly journal"}</h1>
        <div className="flex rounded-full border border-white/10 bg-white/5 p-1">
          {([["analyses", "Analyses"], ["journal", "Journal"]] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => pick(id)}
              className={`rounded-full px-4 py-1.5 text-sm transition ${tab === id ? "bg-white/15 font-semibold" : "opacity-70 hover:opacity-100"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "analyses" ? (
        <div key="analyses" className="stagger space-y-5">
          <AnalysesTab analyses={analyses} cloud={cloud} />
        </div>
      ) : (
        <div key="journal" className="rise-in">
          <JournalTab onOpenAnalysis={(id) => { requestOpenAnalysis(id); pick("analyses"); }} />
        </div>
      )}
    </div>
  );
}

const MOODS = ["Calm", "Focused", "Confident", "Anxious", "Frustrated", "Tired"] as const;

const TEMPLATES: { name: string; hint: string; fill: Partial<Pick<PeriodReview, "wentWell" | "mistakes" | "lessons" | "plan">> }[] = [
  { name: "Pre-market plan", hint: "Bias, levels, rules", fill: { plan: "Bias:\nKey levels:\nThe A+ setup I am waiting for:\nMax risk today:\nIf price does X, I do Y:\n" } },
  { name: "Post-session review", hint: "What happened and why", fill: { wentWell: "Followed the plan when:\n", mistakes: "Where I broke a rule or hesitated:\n", lessons: "The one thing today taught me:\n", plan: "Tomorrow I will:\n" } },
  { name: "Mistake log", hint: "Trigger, cost, fix", fill: { mistakes: "What happened:\nTrigger (what I felt):\nCost ($ / R):\nRule I broke:\n", lessons: "Next time, instead I will:\n" } },
  { name: "Setup card", hint: "One setup, written down", fill: { wentWell: "Setup name:\nContext / higher timeframe:\nEntry trigger:\nInvalidation (stop):\nTarget:\n", lessons: "What makes this setup A+ vs B:\n" } },
];

const PROMPTS: { key: "wentWell" | "mistakes" | "lessons" | "plan"; label: string; hint: string }[] = [
  { key: "wentWell", label: "What went well", hint: "Setups you executed cleanly, rules you kept…" },
  { key: "mistakes", label: "Mistakes & leaks", hint: "Where did you break your rules or hesitate?" },
  { key: "lessons", label: "Key lesson", hint: "One thing the market taught you this period." },
  { key: "plan", label: "Plan / focus next", hint: "What will you do differently next time?" },
];

function periodLabel(type: ReviewType, start: string): string {
  const s = fromKey(start);
  if (type === "daily")
    return s.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", year: "numeric" });
  const e = addDays(s, 6);
  const o: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  return `${s.toLocaleDateString(undefined, o)} – ${e.toLocaleDateString(undefined, { ...o, year: "numeric" })}`;
}

function ViewSwitch({ view, onChange }: { view: "write" | "graph"; onChange: (v: "write" | "graph") => void }) {
  return (
    <div role="group" aria-label="View" className="inline-flex rounded-md border border-[rgba(var(--tint-rgb),0.1)] p-0.5">
      {(["write", "graph"] as const).map((v) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={view === v}
          className={`rounded px-3 py-1 text-[12.5px] capitalize transition-colors ${view === v ? "bg-[rgba(var(--tint-rgb),0.12)] text-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          {v}
        </button>
      ))}
    </div>
  );
}

function JournalTab({ onOpenAnalysis }: { onOpenAnalysis?: (id: string) => void } = {}) {
  const [view, setViewState] = useState<"write" | "graph">(() => {
    try { return localStorage.getItem("ts-reviews-view") === "graph" ? "graph" : "write"; } catch { return "write"; }
  });
  const setView = (v: "write" | "graph") => {
    setViewState(v);
    try { localStorage.setItem("ts-reviews-view", v); } catch { /* ignore */ }
  };
  const [type, setType] = useState<ReviewType>("daily");
  const [start, setStart] = useState(() => periodStartFor("daily", new Date()));
  const [draft, setDraft] = useState<PeriodReview>(() => emptyReview("daily", start));
  const [all, setAll] = useState<PeriodReview[]>([]);
  const [cloud, setCloud] = useState<CloudStatus>(getCloudStatus());
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (dirty.current) {
      dirty.current = false;
      void saveReview(draftRef.current);
    }
  }, []);

  // Load the review for the current period (flush pending edits first).
  useEffect(() => {
    setDraft(getReview(type, start));
    dirty.current = false;
  }, [type, start]);

  useEffect(() => {
    const syncAll = () => {
      setAll(loadReviews());
      if (!dirty.current) setDraft(getReview(type, start));
    };
    syncAll();
    const offR = onReviewsChange(syncAll);
    const offC = onCloudStatus(() => setCloud(getCloudStatus()));
    void pullReviewsFromCloud();
    return () => {
      offR();
      offC();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => flush(), [flush]);

  function edit(patch: Partial<PeriodReview>) {
    const next = { ...draftRef.current, ...patch };
    draftRef.current = next;
    setDraft(next);
    dirty.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 900);
  }

  function go(nextType: ReviewType, nextStart: string) {
    flush();
    setType(nextType);
    setStart(nextStart);
  }
  const switchType = (t: ReviewType) => go(t, periodStartFor(t, fromKey(start)));
  const step = (dir: -1 | 1) => go(type, toKey(addDays(fromKey(start), dir * (type === "weekly" ? 7 : 1))));
  const isCurrent = start === periodStartFor(type, new Date());

  const streak = useMemo(() => {
    const have = new Set(all.filter((r) => r.type === "daily" && !isBlank(r)).map((r) => r.start));
    let d = new Date();
    if (!have.has(toKey(d))) d = addDays(d, -1);
    let n = 0;
    while (have.has(toKey(d))) {
      n += 1;
      d = addDays(d, -1);
    }
    return n;
  }, [all]);
  const prevPlan = useMemo(() => {
    const prev = toKey(addDays(fromKey(start), type === "weekly" ? -7 : -1));
    const r = all.find((x) => x.type === type && x.start === prev);
    return r?.plan.trim() ? r.plan.trim() : "";
  }, [all, type, start]);


  const statusEl =
    cloud === "syncing" ? (
      <span className="flex items-center gap-1.5 text-xs opacity-70">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…
      </span>
    ) : cloud === "synced" ? (
      <span className="flex items-center gap-1.5 text-xs opacity-70">
        <Check className="h-3.5 w-3.5" /> Saved to your account
      </span>
    ) : cloud === "missing" ? (
      <span className="flex items-center gap-1.5 text-xs text-amber-400">
        <CloudOff className="h-3.5 w-3.5" /> Saved on this device only — cloud table not set up yet
      </span>
    ) : cloud === "offline" ? (
      <span className="flex items-center gap-1.5 text-xs text-amber-400">
        <CloudOff className="h-3.5 w-3.5" /> Saved on this device — will sync when online
      </span>
    ) : null;

  const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

  // Every written period of this type, plus today and the open one, grouped by month for the entries tree.
  const entries = useMemo(() => {
    const map = new Map<string, { key: string; blank: boolean; rating: number | null }>();
    for (const r of all) if (r.type === type) map.set(r.start, { key: r.start, blank: isBlank(r), rating: r.rating ?? null });
    const today = periodStartFor(type, new Date());
    if (!map.has(today)) map.set(today, { key: today, blank: true, rating: null });
    if (!map.has(start)) map.set(start, { key: start, blank: true, rating: null });
    return [...map.values()]
      .filter((e) => !e.blank || e.key === start || e.key === today)
      .sort((x, y) => (x.key < y.key ? 1 : -1));
  }, [all, type, start]);

  const groups = useMemo(() => {
    const out: { label: string; items: typeof entries }[] = [];
    for (const e of entries) {
      const label = fromKey(e.key).toLocaleDateString(undefined, { month: "long", year: "numeric" });
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(e);
      else out.push({ label, items: [e] });
    }
    return out;
  }, [entries]);

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const totalWords = PROMPTS.reduce((t, p) => t + words(draft[p.key]), 0);
  const jumpTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const relative = (() => {
    const today = periodStartFor(type, new Date());
    if (start === today) return type === "daily" ? "Today" : "This week";
    const diff = Math.round((fromKey(today).getTime() - fromKey(start).getTime()) / 86_400_000 / (type === "weekly" ? 7 : 1));
    if (diff === 1) return type === "daily" ? "Yesterday" : "Last week";
    if (diff < 0) return "Upcoming";
    return `${diff} ${type === "daily" ? "days" : "weeks"} ago`;
  })();

  if (view === "graph") {
    return (
      <ReviewGraph
        reviews={all}
        lead={<ViewSwitch view={view} onChange={setView} />}
        onOpenReview={(t, s) => {
          go(t, s);
          setView("write");
        }}
        onOpenAnalysis={(id) => onOpenAnalysis?.(id)}
        onWrite={() => setView("write")}
      />
    );
  }

  const ratingWord = draft.rating ? ["", "Rough", "Meh", "Okay", "Good", "Great"][draft.rating] : "Not rated";

  return (
    <div className="grid gap-10 lg:grid-cols-[220px_minmax(0,1fr)_180px]">
      {/* ── Entries tree (left) ── */}
      <aside className="order-2 lg:order-1 lg:sticky lg:top-6 lg:max-h-[calc(100vh-120px)] lg:self-start lg:overflow-y-auto">
        <div className="mb-4 flex items-center justify-between px-2">
          <span className="jd-label">Entries</span>
          <span className="metric-num text-[11px] text-muted-foreground">{entries.filter((e) => !e.blank).length}</span>
        </div>
        <div className="space-y-px">
          {groups.map((g) => {
            const shut = !!collapsed[g.label];
            return (
              <div key={g.label}>
                <button
                  onClick={() => setCollapsed((s) => ({ ...s, [g.label]: !s[g.label] }))}
                  aria-expanded={!shut}
                  className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-[12.5px] font-medium text-foreground/80 transition-colors hover:bg-[rgba(var(--tint-rgb),0.05)]"
                >
                  <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 ${shut ? "" : "rotate-90"}`} />
                  <span className="min-w-0 flex-1 truncate">{g.label}</span>
                  <span className="metric-num text-[11px] font-normal text-muted-foreground">{g.items.filter((e) => !e.blank).length}</span>
                </button>
                {!shut && (
                  <ul className="mb-2 ml-3.5 border-l border-[rgba(var(--tint-rgb),0.07)] pl-1.5">
                    {g.items.map((e) => {
                      const on = e.key === start;
                      const label = type === "daily"
                        ? fromKey(e.key).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })
                        : periodLabel(type, e.key);
                      return (
                        <li key={e.key}>
                          <button
                            onClick={() => go(type, e.key)}
                            aria-current={on ? "true" : undefined}
                            className={`flex w-full items-center gap-2 rounded-md px-2 py-[5px] text-left text-[12.5px] transition-colors ${
                              on
                                ? "bg-[rgba(var(--tint-rgb),0.1)] text-foreground"
                                : "text-muted-foreground hover:bg-[rgba(var(--tint-rgb),0.05)] hover:text-foreground"
                            }`}
                          >
                            <span className="min-w-0 flex-1 truncate">{label}</span>
                            {e.blank ? (
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full border border-[rgba(var(--tint-rgb),0.25)]" title="Not written yet" />
                            ) : (
                              <span className="metric-num shrink-0 text-[11px] text-muted-foreground">{e.rating ?? "–"}</span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* ── Document (centre) ── */}
      <main className="order-1 min-w-0 lg:order-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(var(--tint-rgb),0.08)] pb-3">
          <div className="flex items-center gap-5">
            <ViewSwitch view={view} onChange={setView} />
            {(["daily", "weekly"] as const).map((t) => (
              <button
                key={t}
                onClick={() => switchType(t)}
                aria-pressed={type === t}
                className={`relative pb-1 text-[13px] capitalize transition-colors ${type === t ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {t}
                {type === t && <span className="absolute inset-x-0 -bottom-px h-px" style={{ background: "var(--theme-metric-accent)" }} />}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-4">
            {statusEl}
            {streak > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
                <Glyph value="flame" className="h-3.5 w-3.5" style={{ color: "var(--theme-metric-accent)" }} />
                <b className="metric-num font-semibold text-foreground">{streak}</b> day streak
              </span>
            )}
          </div>
        </div>

        <div className="mt-9 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="jd-label">{relative}</div>
            <h2 className="mt-2.5 text-[2.2rem] font-normal leading-[1.04] tracking-[-0.02em] sm:text-[2.7rem]" style={{ fontFamily: '"Instrument Serif", ui-serif, Georgia, serif' }}>
              {periodLabel(type, start)}
            </h2>
            {!isCurrent && (
              <button onClick={() => go(type, periodStartFor(type, new Date()))} className="mt-2 text-[12px] text-muted-foreground underline-offset-4 transition hover:text-foreground hover:underline">
                Jump to {type === "daily" ? "today" : "this week"}
              </button>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1 pt-1">
            <button onClick={() => step(-1)} aria-label="Previous" className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition hover:bg-[rgba(var(--tint-rgb),0.07)] hover:text-foreground">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button onClick={() => step(1)} aria-label="Next" className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition hover:bg-[rgba(var(--tint-rgb),0.07)] hover:text-foreground">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {prevPlan && (
          <blockquote className="mt-8 border-l-2 pl-4" style={{ borderColor: "var(--theme-metric-accent)" }}>
            <div className="jd-label">Plan from {type === "daily" ? "yesterday" : "last week"}</div>
            <p className="mt-2 whitespace-pre-wrap text-[14px] leading-[1.7] text-foreground/85">{prevPlan}</p>
          </blockquote>
        )}

        {/* Properties */}
        <section id="jd-props" className="mt-8 scroll-mt-6 divide-y divide-[rgba(var(--tint-rgb),0.07)] border-y border-[rgba(var(--tint-rgb),0.07)]">
          <div className="grid grid-cols-[104px_minmax(0,1fr)] items-center gap-4 py-3.5">
            <span className="jd-label">Rating</span>
            <div className="flex flex-wrap items-center gap-3">
              <div role="radiogroup" aria-label="Rating" className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => {
                  const on = draft.rating === n;
                  const lit = (draft.rating ?? 0) >= n;
                  return (
                    <button
                      key={n}
                      role="radio"
                      aria-checked={on}
                      aria-label={`${n} of 5`}
                      onClick={() => edit({ rating: draft.rating === n ? null : n })}
                      className="grid h-8 w-8 place-items-center rounded-md border text-[13px] font-medium transition active:scale-[0.96]"
                      style={{
                        borderColor: lit ? "color-mix(in srgb, var(--theme-metric-accent) 50%, transparent)" : "rgba(var(--tint-rgb),0.1)",
                        background: lit ? "color-mix(in srgb, var(--theme-metric-accent) 14%, transparent)" : "transparent",
                        color: lit ? "var(--theme-metric-accent)" : "rgba(var(--tint-rgb),0.5)",
                      }}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
              <span className="text-[12.5px] text-muted-foreground">{ratingWord}</span>
            </div>
          </div>
          <div className="grid grid-cols-[104px_minmax(0,1fr)] items-start gap-4 py-3.5">
            <span className="jd-label pt-2">Mindset</span>
            <div className="flex flex-wrap gap-1.5">
              {MOODS.map((mo) => {
                const on = draft.mood === mo;
                return (
                  <button
                    key={mo}
                    aria-pressed={on}
                    onClick={() => edit({ mood: on ? null : mo })}
                    className={`rounded-md px-2.5 py-1 text-[12.5px] transition ${on ? "bg-[rgba(var(--tint-rgb),0.12)] font-medium text-foreground" : "text-muted-foreground hover:bg-[rgba(var(--tint-rgb),0.06)] hover:text-foreground"}`}
                  >
                    {mo}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {isBlank(draft) && (
          <section className="mt-10" aria-label="Templates">
            <div className="jd-label mb-3">Start from a template</div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {TEMPLATES.map((tp) => (
                <button
                  key={tp.name}
                  type="button"
                  onClick={() => edit(tp.fill)}
                  className="group rounded-xl border border-[rgba(var(--tint-rgb),0.1)] bg-[rgba(var(--tint-rgb),0.025)] p-3.5 text-left transition-[transform,border-color,background] duration-300 hover:-translate-y-0.5 hover:border-[rgba(var(--tint-rgb),0.24)] hover:bg-[rgba(var(--tint-rgb),0.05)] active:scale-[0.98]"
                >
                  <div className="mb-3 space-y-1.5" aria-hidden>
                    <i className="block h-1 w-1/2 rounded-full bg-[rgba(var(--tint-rgb),0.45)]" />
                    <i className="block h-1 w-5/6 rounded-full bg-[rgba(var(--tint-rgb),0.16)]" />
                    <i className="block h-1 w-2/3 rounded-full bg-[rgba(var(--tint-rgb),0.16)]" />
                  </div>
                  <div className="text-[13px] font-medium text-foreground">{tp.name}</div>
                  <div className="mt-0.5 text-[11.5px] text-muted-foreground">{tp.hint}</div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Writing sections */}
        <div className="mt-10 space-y-11">
          {PROMPTS.map((p, idx) => (
            <section key={p.key} id={`jd-${p.key}`} className="scroll-mt-6">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="flex items-baseline gap-3 text-[16px] font-semibold tracking-[-0.01em]">
                  <span className="metric-num text-[11px] font-normal text-muted-foreground">{String(idx + 1).padStart(2, "0")}</span>
                  {p.label}
                </h3>
                <span className="metric-num text-[11px] text-muted-foreground">{words(draft[p.key])} words</span>
              </div>
              <Textarea
                value={draft[p.key]}
                onChange={(e) => edit({ [p.key]: e.target.value } as Partial<PeriodReview>)}
                onBlur={flush}
                placeholder={p.hint}
                rows={4}
                aria-label={p.label}
                className="jd-area mt-2.5 min-h-[7rem] w-full resize-y rounded-none border-0 border-b border-[rgba(var(--tint-rgb),0.1)] bg-transparent px-0 py-2 text-[15px] leading-[1.75] shadow-none transition-colors focus-visible:border-[rgba(var(--tint-rgb),0.4)] focus-visible:ring-0"
              />
            </section>
          ))}
        </div>
        <p className="mt-10 text-[12px] text-muted-foreground">
          {totalWords} {totalWords === 1 ? "word" : "words"} in this {type === "daily" ? "day" : "week"}
        </p>
      </main>

      {/* ── Outline (right) ── */}
      <aside className="order-3 hidden lg:sticky lg:top-6 lg:block lg:self-start">
        <div className="jd-label mb-3">Outline</div>
        <ul className="border-l border-[rgba(var(--tint-rgb),0.08)]">
          {[{ id: "jd-props", label: "Properties", n: null as number | null }, ...PROMPTS.map((p) => ({ id: `jd-${p.key}`, label: p.label, n: words(draft[p.key]) as number | null }))].map((o) => (
            <li key={o.id}>
              <button
                onClick={() => jumpTo(o.id)}
                className="-ml-px flex w-[calc(100%+1px)] items-center justify-between gap-2 border-l border-transparent py-1.5 pl-3 pr-1 text-left text-[12.5px] text-muted-foreground transition-colors hover:border-[rgba(var(--tint-rgb),0.45)] hover:text-foreground"
              >
                <span className="truncate">{o.label}</span>
                {o.n !== null && o.n > 0 && <span className="metric-num text-[10.5px] opacity-70">{o.n}</span>}
              </button>
            </li>
          ))}
        </ul>
        <div className="jd-label mb-2 mt-8">This {type === "daily" ? "day" : "week"}</div>
        <dl className="space-y-1.5 text-[12.5px]">
          <div className="flex justify-between"><dt className="text-muted-foreground">Rating</dt><dd className="metric-num">{draft.rating ? `${draft.rating} / 5` : "—"}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Mindset</dt><dd>{draft.mood ?? "—"}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Words</dt><dd className="metric-num">{totalWords}</dd></div>
        </dl>
      </aside>
    </div>
  );
}
export { JournalTab };
