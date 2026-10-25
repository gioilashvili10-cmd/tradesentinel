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
  NotebookPen,
  Quote,
  Star,
} from "lucide-react";
import { PredictionStats } from "@/components/reviews/PredictionStats";
import { AnalysesTab } from "@/components/reviews/AnalysesTab";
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
      { title: "Reviews — Trade Sentinel" },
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
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="rise-in mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-2xl font-semibold">
            <NotebookPen className="h-6 w-6" /> Reviews
          </div>
          <p className="mt-1 text-sm opacity-70">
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
        <div key="analyses" className="stagger space-y-5">
          <PredictionStats analyses={analyses} />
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

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-full border border-white/10 bg-white/5 p-1">
          {(["daily", "weekly"] as const).map((t) => (
            <button
              key={t}
              onClick={() => switchType(t)}
              className={`rounded-full px-4 py-1.5 text-sm capitalize transition ${
                type === t ? "bg-white/15 font-semibold" : "opacity-70 hover:opacity-100"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        {streak > 0 && (
          <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs">
            <Flame className="h-3.5 w-3.5 text-amber-400" /> <b>{streak}</b> day review streak
          </span>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
        <div className="space-y-5">
          <Card className="flex items-center justify-between gap-2 px-3 py-3">
            <button
              onClick={() => step(-1)}
              className="rounded-full p-2 hover:bg-white/10"
              aria-label="Previous"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div className="text-center">
              <div className="text-base font-semibold">{periodLabel(type, start)}</div>
              {!isCurrent && (
                <button
                  onClick={() => go(type, periodStartFor(type, new Date()))}
                  className="text-xs underline opacity-70 hover:opacity-100"
                >
                  Jump to {type === "daily" ? "today" : "this week"}
                </button>
              )}
            </div>
            <button
              onClick={() => step(1)}
              className="rounded-full p-2 hover:bg-white/10"
              aria-label="Next"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </Card>

          <Card className="space-y-5 p-5">
            {prevPlan && (
              <div className="flex gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3.5 text-sm">
                <Quote className="mt-0.5 h-4 w-4 shrink-0 opacity-60" />
                <div>
                  <div className="mb-0.5 text-[11px] uppercase tracking-wider opacity-60">
                    Your plan from {type === "daily" ? "yesterday" : "last week"}
                  </div>
                  <div className="whitespace-pre-wrap opacity-90">{prevPlan}</div>
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="mb-1.5 text-sm font-semibold">
                  How was your {type === "daily" ? "day" : "week"}?
                </div>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      onClick={() => edit({ rating: draft.rating === n ? null : n })}
                      aria-label={`${n} stars`}
                    >
                      <Star
                        className="h-6 w-6 transition"
                        style={{
                          fill: (draft.rating ?? 0) >= n ? "currentColor" : "transparent",
                        }}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-sm font-semibold">Mindset</div>
                <div className="flex flex-wrap gap-1.5">
                  {MOODS.map((mo) => (
                    <button
                      key={mo}
                      onClick={() => edit({ mood: draft.mood === mo ? null : mo })}
                      className={`rounded-full border px-3 py-1 text-xs transition ${
                        draft.mood === mo
                          ? "border-white/40 bg-white/15 font-semibold"
                          : "border-white/10 opacity-70 hover:opacity-100"
                      }`}
                    >
                      {mo}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {PROMPTS.map((p) => (
              <div key={p.key}>
                <label className="mb-1.5 block text-sm font-semibold">{p.label}</label>
                <Textarea
                  value={draft[p.key]}
                  onChange={(e) => edit({ [p.key]: e.target.value } as Partial<PeriodReview>)}
                  onBlur={flush}
                  placeholder={p.hint}
                  rows={3}
                />
              </div>
            ))}
            <div className="min-h-5">{statusEl}</div>
          </Card>
        </div>

        <div>
          <Card className="p-4">
            <div className="mb-3 text-sm font-semibold">Past {type} reviews</div>
            {history.length === 0 ? (
              <p className="text-xs opacity-60">Nothing written yet. Your first review will show up here.</p>
            ) : (
              <ul className="space-y-1">
                {history.map((r) => (
                  <li key={r.start}>
                    <button
                      onClick={() => go(type, r.start)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-white/10 ${
                        r.start === start ? "bg-white/10" : ""
                      }`}
                    >
                      <span>{periodLabel(type, r.start)}</span>
                      {r.rating ? (
                        <span className="flex items-center gap-0.5">
                          {r.rating}
                          <Star className="h-3 w-3" style={{ fill: "currentColor" }} />
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
