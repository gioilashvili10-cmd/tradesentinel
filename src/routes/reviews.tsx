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
import { PredictionStats } from "@/components/reviews/PredictionStats";
import { AnalysesTab } from "@/components/reviews/AnalysesTab";
import { ProGate } from "@/components/ProGate";
import { loadAnalyses, onAnalysesChange, pullAnalysesFromCloud, type Analysis } from "@/lib/analyses";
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
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="rise-in mb-10 flex flex-wrap items-end justify-between gap-4 border-b border-[rgba(var(--tint-rgb),0.08)] pb-6">
        <div>
          <div className="text-[10px] font-medium uppercase tracking-[0.28em] opacity-55">Reviews</div>
          <h1 className="mt-2 text-[34px] font-normal leading-none tracking-[-0.02em]" style={{ fontFamily: '"Instrument Serif", ui-serif, Georgia, serif' }}>
            {tab === "analyses" ? "Chart analyses" : "Daily & weekly journal"}
          </h1>
          <p className="mt-2.5 max-w-xl text-[13px] leading-relaxed opacity-60">
            One file per chart analysis — with all its screenshots — plus a daily / weekly journal.
          </p>
        </div>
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
        <div key="analyses" className="stagger space-y-8">
          <ProGate compact title="Prediction accuracy" blurb="Track how often your chart analyses play out: success rate, streaks and weekly form. Included in Pro.">
            <PredictionStats analyses={analyses} />
          </ProGate>
          <AnalysesTab analyses={analyses} cloud={cloud} />
        </div>
      ) : (
        <div key="journal" className="rise-in">
          <JournalTab />
        </div>
      )}
    </div>
  );
}

const MOODS = ["Calm", "Focused", "Confident", "Anxious", "Frustrated", "Tired"] as const;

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

function JournalTab() {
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

  const history = all.filter((r) => r.type === type && !isBlank(r)).slice(0, 14);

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

  // Strip of recent periods so any day/week is one tap away; a dot marks the ones already written.
  const strip = useMemo(() => {
    const n = type === "daily" ? 14 : 8;
    const stepDays = type === "weekly" ? 7 : 1;
    const nowStart = periodStartFor(type, new Date());
    let endKey = nowStart;
    const behind = (fromKey(nowStart).getTime() - fromKey(start).getTime()) / 86_400_000 / stepDays;
    if (behind > n - 1) endKey = toKey(addDays(fromKey(start), (n - 1) * stepDays));
    if (endKey > nowStart) endKey = nowStart;
    const written = new Set(all.filter((r) => r.type === type && !isBlank(r)).map((r) => r.start));
    return Array.from({ length: n }, (_, k) => {
      const key = toKey(addDays(fromKey(endKey), -(n - 1 - k) * stepDays));
      return { key, done: written.has(key) };
    });
  }, [type, start, all]);

  const stripRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const box = stripRef.current;
    const el = box?.querySelector<HTMLElement>('[data-on="true"]');
    if (!box || !el) return;
    // Centre the selected period inside the strip only (never scroll the whole page).
    box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [start, type]);

  const relative = (() => {
    const today = periodStartFor(type, new Date());
    if (start === today) return type === "daily" ? "Today" : "This week";
    const diff = Math.round((fromKey(today).getTime() - fromKey(start).getTime()) / 86_400_000 / (type === "weekly" ? 7 : 1));
    if (diff === 1) return type === "daily" ? "Yesterday" : "Last week";
    if (diff < 0) return "Upcoming";
    return `${diff} ${type === "daily" ? "days" : "weeks"} ago`;
  })();

  return (
    <div className="stagger space-y-8">
      {/* Mode + streak */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-white/10 bg-white/[0.04] p-1">
          {(["daily", "weekly"] as const).map((t) => (
            <button
              key={t}
              onClick={() => switchType(t)}
              className={`rounded-full px-5 py-1.5 text-[13px] font-medium capitalize transition ${
                type === t ? "bg-white/[0.16] text-foreground shadow-[0_1px_0_rgba(255,255,255,0.08)_inset]" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        {streak > 0 && (
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-[12.5px] text-muted-foreground">
            <Glyph value="flame" className="h-4 w-4" style={{ color: "var(--theme-metric-accent)" }} />
            <b className="metric-num text-foreground">{streak}</b> day streak
          </span>
        )}
      </div>

      {/* Period header + strip */}
      <Card className="dashboard-widget overflow-hidden p-0">
        <div className="flex items-center justify-between gap-3 px-4 pb-4 pt-5 sm:px-6">
          <button onClick={() => step(-1)} className="grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-white/[0.04] transition hover:bg-white/[0.1]" aria-label="Previous">
            <ChevronLeft className="h-[18px] w-[18px]" />
          </button>
          <div className="min-w-0 text-center">
            <div className="text-[11px] font-medium uppercase tracking-[0.2em] text-muted-foreground">{relative}</div>
            <div className="mt-1.5 truncate text-[1.35rem] font-semibold leading-tight tracking-tight sm:text-[1.6rem]">{periodLabel(type, start)}</div>
            {!isCurrent && (
              <button onClick={() => go(type, periodStartFor(type, new Date()))} className="mt-1.5 text-[12px] text-muted-foreground underline-offset-4 transition hover:text-foreground hover:underline">
                Jump to {type === "daily" ? "today" : "this week"}
              </button>
            )}
          </div>
          <button onClick={() => step(1)} className="grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-white/[0.04] transition hover:bg-white/[0.1]" aria-label="Next">
            <ChevronRight className="h-[18px] w-[18px]" />
          </button>
        </div>
        <div ref={stripRef} className="relative flex gap-1.5 overflow-x-auto border-t border-white/[0.07] px-3 py-3 sm:px-5 [scrollbar-width:none]">
          {strip.map(({ key, done }) => {
            const d = fromKey(key);
            const on = key === start;
            return (
              <button
                key={key}
                onClick={() => go(type, key)}
                data-on={on}
                className={`flex min-w-[52px] flex-1 flex-col items-center gap-1 rounded-xl border px-2 py-2 transition ${
                  on ? "border-white/30 bg-white/[0.1]" : "border-transparent hover:bg-white/[0.05]"
                }`}
              >
                <span className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                  {type === "daily" ? d.toLocaleDateString(undefined, { weekday: "short" }) : d.toLocaleDateString(undefined, { month: "short" })}
                </span>
                <span className="metric-num text-[15px] font-semibold leading-none">{d.getDate()}</span>
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: done ? "var(--theme-metric-accent)" : "rgba(255,255,255,0.12)" }} />
              </button>
            );
          })}
        </div>
      </Card>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-6">
          {prevPlan && (
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-4 pl-5 sm:p-5 sm:pl-6">
              <span className="absolute inset-y-3 left-0 w-[3px] rounded-full" style={{ background: "var(--theme-metric-accent)" }} />
              <div className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
                Your plan from {type === "daily" ? "yesterday" : "last week"}
              </div>
              <div className="mt-2 whitespace-pre-wrap text-[14px] leading-relaxed">{prevPlan}</div>
            </div>
          )}

          {/* Rating + mindset */}
          <Card className="dashboard-widget space-y-6 p-5 sm:p-6">
            <div>
              <div className="flex items-baseline justify-between">
                <div className="text-[15px] font-semibold">How was your {type === "daily" ? "day" : "week"}?</div>
                <span className="text-[12px] text-muted-foreground">
                  {draft.rating ? ["", "Rough", "Meh", "Okay", "Good", "Great"][draft.rating] : "Tap to rate"}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((n) => {
                  const lit = (draft.rating ?? 0) >= n;
                  return (
                    <button
                      key={n}
                      onClick={() => edit({ rating: draft.rating === n ? null : n })}
                      aria-label={`${n} of 5`}
                      className="h-11 rounded-xl border text-[14px] font-semibold transition active:scale-[0.97]"
                      style={{
                        borderColor: lit ? "color-mix(in srgb, var(--theme-metric-accent) 55%, transparent)" : "rgba(255,255,255,0.1)",
                        background: lit ? "color-mix(in srgb, var(--theme-metric-accent) 16%, transparent)" : "rgba(255,255,255,0.03)",
                        color: lit ? "var(--theme-metric-accent)" : "rgba(255,255,255,0.55)",
                      }}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <div className="text-[15px] font-semibold">Mindset</div>
              <div className="mt-3 flex flex-wrap gap-2">
                {MOODS.map((mo) => {
                  const on = draft.mood === mo;
                  return (
                    <button
                      key={mo}
                      onClick={() => edit({ mood: on ? null : mo })}
                      className="rounded-full border px-4 py-1.5 text-[13px] transition active:scale-[0.97]"
                      style={{
                        borderColor: on ? "rgba(255,255,255,0.4)" : "rgba(255,255,255,0.1)",
                        background: on ? "rgba(255,255,255,0.14)" : "transparent",
                        color: on ? "inherit" : "rgba(255,255,255,0.62)",
                        fontWeight: on ? 600 : 400,
                      }}
                    >
                      {mo}
                    </button>
                  );
                })}
              </div>
            </div>
          </Card>

          {/* Prompts */}
          {PROMPTS.map((p, idx) => (
            <Card key={p.key} className="p-6 sm:p-7">
              <label className="flex items-center gap-3">
                <span className="metric-num grid h-6 w-6 place-items-center rounded-full border border-white/12 text-[11px] text-muted-foreground">{idx + 1}</span>
                <span className="text-[15px] font-semibold">{p.label}</span>
              </label>
              <Textarea
                value={draft[p.key]}
                onChange={(e) => edit({ [p.key]: e.target.value } as Partial<PeriodReview>)}
                onBlur={flush}
                placeholder={p.hint}
                rows={3}
                className="jr-area mt-3 w-full rounded-xl border-white/10 bg-white/[0.03] px-4 py-3 text-[14px] leading-relaxed focus-visible:border-white/30 focus-visible:ring-0"
              />
            </Card>
          ))}
          <div className="flex min-h-6 items-center justify-end px-1">{statusEl}</div>
        </div>

        {/* Recent */}
        <aside className="lg:sticky lg:top-6 lg:self-start">
          <Card className="dashboard-widget p-5">
            <div className="text-[11px] font-medium uppercase tracking-[0.2em] text-muted-foreground">Past {type} reviews</div>
            {history.length === 0 ? (
              <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">Nothing written yet. Your first review will show up here.</p>
            ) : (
              <ul className="mt-3 space-y-1">
                {history.map((r) => (
                  <li key={r.start}>
                    <button
                      onClick={() => go(type, r.start)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/[0.06] ${
                        r.start === start ? "bg-white/[0.09]" : ""
                      }`}
                    >
                      <span className="min-w-0 truncate text-[13px]">{periodLabel(type, r.start)}</span>
                      <span className="flex shrink-0 items-center gap-[3px]" aria-label={r.rating ? `${r.rating} of 5` : "not rated"}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <span
                            key={n}
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ background: (r.rating ?? 0) >= n ? "var(--theme-metric-accent)" : "rgba(255,255,255,0.12)" }}
                          />
                        ))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}
export { JournalTab };
