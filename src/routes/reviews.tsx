import { Link, createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Check,
  ImagePlus,
  Flame,
  Clock,
  Quote,
  PenTool,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Loader2,
  NotebookPen,
  Star,
} from "lucide-react";
import { PredictionStats } from "@/components/reviews/PredictionStats";
import { computeMetrics, loadTrades, type Trade } from "@/lib/trades";
import {
  accuracy,
  deleteEntry,
  fetchEntryImages,
  reviewStreak,
  loadEntries,
  newEntry,
  onEntriesChange,
  pullEntriesFromCloud,
  saveEntry,
  type Bias,
  type Outcome,
  type ReviewEntry,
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

const MOODS = ["Calm", "Focused", "Confident", "Anxious", "Frustrated", "Tired"] as const;

const PROMPTS: { key: "wentWell" | "mistakes" | "lessons" | "plan"; label: string; hint: string }[] = [
  { key: "wentWell", label: "What went well", hint: "Setups you executed cleanly, rules you kept…" },
  { key: "mistakes", label: "Mistakes & leaks", hint: "Where did you break your rules or hesitate?" },
  { key: "lessons", label: "Key lesson", hint: "One thing the market taught you this period." },
  { key: "plan", label: "Plan / focus next", hint: "What will you do differently next time?" },
];

const fmtMoney = (n: number) =>
  `${n < 0 ? "-" : n > 0 ? "+" : ""}$${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

function pnlOf(t: Trade): number {
  if (t.status === "Loss") return -Math.abs(t.returned);
  if (t.status === "Break-Even") return 0;
  return t.returned;
}

function periodLabel(type: ReviewType, start: string): string {
  const s = fromKey(start);
  if (type === "daily")
    return s.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", year: "numeric" });
  const e = addDays(s, 6);
  const o: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  return `${s.toLocaleDateString(undefined, o)} – ${e.toLocaleDateString(undefined, { ...o, year: "numeric" })}`;
}

function ReviewsPage() {
  const [type, setType] = useState<ReviewType>("daily");
  const [start, setStart] = useState(() => periodStartFor("daily", new Date()));
  const [draft, setDraft] = useState<PeriodReview>(() => emptyReview("daily", start));
  const [trades, setTrades] = useState<Trade[]>([]);
  const [all, setAll] = useState<PeriodReview[]>([]);
  const [cloud, setCloud] = useState<CloudStatus>(getCloudStatus());
  const [entries, setEntries] = useState<ReviewEntry[]>([]);
  const [zoom, setZoom] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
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
    const syncTrades = () => setTrades(loadTrades(true));
    const syncAll = () => {
      setAll(loadReviews());
      if (!dirty.current) setDraft(getReview(type, start));
    };
    syncTrades();
    syncAll();
    window.addEventListener("ts-trades-change", syncTrades);
    window.addEventListener("ts-accounts-change", syncTrades);
    const offR = onReviewsChange(syncAll);
    const syncEntries = () => setEntries(loadEntries());
    syncEntries();
    const offE = onEntriesChange(syncEntries);
    void pullEntriesFromCloud();
    const offC = onCloudStatus(() => setCloud(getCloudStatus()));
    void pullReviewsFromCloud();
    return () => {
      window.removeEventListener("ts-trades-change", syncTrades);
      window.removeEventListener("ts-accounts-change", syncTrades);
      offR();
      offE();
      offC();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => flush(), [flush]);

  useEffect(() => {
    if (!zoom) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setZoom(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoom]);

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

  const range = useMemo(() => {
    const s = fromKey(start);
    return { from: s, to: addDays(s, type === "weekly" ? 7 : 1) };
  }, [type, start]);

  const scoped = useMemo(
    () =>
      trades
        .filter((t) => {
          const d = new Date(t.datetime);
          return !Number.isNaN(d.getTime()) && d >= range.from && d < range.to;
        })
        .map((t) => ({ ...t, returned: pnlOf(t) })),
    [trades, range],
  );
  const m = useMemo(() => computeMetrics(scoped), [scoped]);
  const net = scoped.reduce((a, t) => a + t.returned, 0);
  const best = scoped.reduce<Trade | null>((b, t) => (!b || t.returned > b.returned ? t : b), null);
  const worst = scoped.reduce<Trade | null>((b, t) => (!b || t.returned < b.returned ? t : b), null);

  const days = useMemo(() => {
    if (type !== "weekly") return [];
    return Array.from({ length: 7 }, (_, i) => {
      const d = addDays(range.from, i);
      const key = toKey(d);
      const list = scoped.filter((t) => toKey(new Date(t.datetime)) === key);
      return { d, pnl: list.reduce((a, t) => a + t.returned, 0), n: list.length };
    });
  }, [type, range, scoped]);
  const maxAbs = Math.max(1, ...days.map((d) => Math.abs(d.pnl)));

  const periodEntries = useMemo(() => {
    const from = toKey(range.from);
    const to = toKey(range.to);
    return entries
      .filter((e) => (type === "daily" ? e.type === "daily" && e.start === start : e.start >= from && e.start < to))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [entries, type, start, range]);
  const accPeriod = accuracy(periodEntries);
  const accAll = accuracy(entries);

  async function addScreenshot(file: File) {
    const image = await compressImage(file);
    if (!image) return;
    await saveEntry(newEntry(type === "weekly" ? "weekly" : "daily", start, { image }));
  }

  // Paste a screenshot straight into the page.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT")) return;
      const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
      if (f) {
        e.preventDefault();
        void addScreenshot(f);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, start]);

  const streak = useMemo(() => reviewStreak(all, entries), [all, entries]);
  const todayKey = toKey(new Date());
  const backlog = useMemo(
    () =>
      entries
        .filter((e) => e.outcome === "pending" && (e.type === "weekly" ? toKey(addDays(fromKey(e.start), 7)) <= todayKey : e.start < todayKey))
        .sort((a, b) => (a.start < b.start ? 1 : -1)),
    [entries, todayKey],
  );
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
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-2xl font-semibold">
            <NotebookPen className="h-6 w-6" /> Reviews
          </div>
          <p className="mt-1 text-sm opacity-70">
            Close every day and week with a short reflection. Stats fill in automatically.
          </p>
        </div>
        <div className="flex items-center gap-3">
        {streak > 0 && (
          <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs">
            <Flame className="h-3.5 w-3.5 text-amber-400" /> <b>{streak}</b> day review streak
          </span>
        )}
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
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
        <div className="space-y-5">
          <PredictionStats entries={entries} />

          {backlog.length > 0 && (
            <Card className="p-4">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <Clock className="h-4 w-4 text-amber-400" /> {backlog.length} prediction{backlog.length > 1 ? "s" : ""} waiting for a verdict
              </div>
              <div className="flex flex-wrap gap-2">
                {backlog.slice(0, 12).map((e) => (
                  <button
                    key={e.id}
                    onClick={() => go(e.type, e.start)}
                    className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs transition hover:bg-white/10"
                  >
                    {e.title || "Chart"} · {fromKey(e.start).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  </button>
                ))}
              </div>
            </Card>
          )}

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

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Net P&L" value={scoped.length ? fmtMoney(net) : "—"} tone={net > 0 ? "up" : net < 0 ? "down" : undefined} />
            <Stat label="Trades" value={String(scoped.length)} />
            <Stat label="Win rate" value={scoped.length ? `${m.winRate.toFixed(0)}%` : "—"} />
            <Stat label="Avg R" value={scoped.length ? `${m.avgRR.toFixed(2)}R` : "—"} />
          </div>

          {scoped.length > 0 && (best || worst) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {best && <TradeLine label="Best trade" t={best} />}
              {worst && worst.id !== best?.id && <TradeLine label="Worst trade" t={worst} />}
            </div>
          )}

          {type === "weekly" && (
            <Card className="p-4">
              <div className="mb-3 text-sm font-semibold">Day by day</div>
              <div className="grid grid-cols-7 gap-2">
                {days.map((d) => (
                  <div key={toKey(d.d)} className="flex flex-col items-center gap-1.5">
                    <div className="flex h-24 w-full items-end justify-center">
                      <div
                        className="w-full max-w-[28px] rounded-md"
                        style={{
                          height: `${d.n ? Math.max(6, (Math.abs(d.pnl) / maxAbs) * 100) : 4}%`,
                          background: !d.n
                            ? "rgba(255,255,255,0.1)"
                            : d.pnl >= 0
                              ? "rgba(52,211,153,0.85)"
                              : "rgba(248,113,113,0.85)",
                        }}
                      />
                    </div>
                    <div className="text-[11px] opacity-70">
                      {d.d.toLocaleDateString(undefined, { weekday: "short" })}
                    </div>
                    <div className="text-[11px]">{d.n ? fmtMoney(d.pnl) : "–"}</div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold">Chart predictions</div>
                <div className="text-xs opacity-60">
                  {accPeriod.pct !== null
                    ? `This ${type === "daily" ? "day" : "week"}: ${accPeriod.pct.toFixed(0)}% correct (${accPeriod.decided} decided)`
                    : "Capture a chart on the board, write your prediction, tag it later."}
                  {accAll.pct !== null ? ` · All-time ${accAll.pct.toFixed(0)}% (${accAll.decided})` : ""}
                </div>
              </div>
              <div className="flex gap-2">
                <Link
                  to="/board"
                  className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs hover:bg-white/10"
                >
                  <PenTool className="h-3.5 w-3.5" /> Open board
                </Link>
                <button
                  onClick={() => fileRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs hover:bg-white/10"
                >
                  <ImagePlus className="h-3.5 w-3.5" /> Add screenshot
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void addScreenshot(f);
                    e.target.value = "";
                  }}
                />
              </div>
            </div>
            {periodEntries.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/15 p-6 text-center text-xs opacity-60">
                No charts yet. On the Whiteboard, use the crop tool (C) to cut out a chart — or paste a screenshot here (Ctrl+V).
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {periodEntries.map((e) => (
                  <EntryCard key={e.id} entry={e} onZoom={setZoom} />
                ))}
              </div>
            )}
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
      {zoom && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setZoom(null)}
        >
          <button className="absolute right-4 top-4 rounded-full bg-white/10 p-2" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
          <img src={zoom} alt="Chart" className="max-h-full max-w-full rounded-lg object-contain" />
        </div>
      )}
    </div>
  );
}

const OUTCOMES: { id: Outcome; label: string; color: string }[] = [
  { id: "pending", label: "Pending", color: "#94a3b8" },
  { id: "correct", label: "Correct", color: "#34d399" },
  { id: "partial", label: "Partial", color: "#fbbf24" },
  { id: "wrong", label: "Wrong", color: "#f87171" },
];
const BIAS_OPTS: Bias[] = ["Bullish", "Bearish", "Range"];

function EntryCard({ entry, onZoom }: { entry: ReviewEntry; onZoom: (src: string) => void }) {
  const [e, setE] = useState(entry);
  const [img, setImg] = useState<string | undefined>(entry.image);
  const [resImg, setResImg] = useState<string | undefined>(entry.resultImage);
  const [tab, setTab] = useState<"prediction" | "result">("prediction");
  const eRef = useRef(e);
  eRef.current = e;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Pick up remote/local changes unless the user is mid-edit.
  useEffect(() => {
    if (!dirty.current) setE(entry);
    if (entry.image) setImg(entry.image);
    if (entry.resultImage) setResImg(entry.resultImage);
  }, [entry]);

  // Screenshots are not part of the list query — download on demand.
  const needFetch = !img || (entry.hasResult && !resImg);
  useEffect(() => {
    if (!needFetch) return;
    let alive = true;
    void fetchEntryImages(entry.id).then((r) => {
      if (!alive || !r) return;
      if (r.image) setImg(r.image);
      if (r.resultImage) setResImg(r.resultImage);
    });
    return () => {
      alive = false;
    };
  }, [entry.id, needFetch]);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (dirty.current) {
      dirty.current = false;
      void saveEntry(eRef.current);
    }
  };
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  function edit(patch: Partial<ReviewEntry>, now = false) {
    const next = { ...eRef.current, ...patch };
    eRef.current = next;
    setE(next);
    dirty.current = true;
    if (timer.current) clearTimeout(timer.current);
    if (now) flush();
    else timer.current = setTimeout(flush, 900);
  }

  async function attachResult(file: File) {
    const data = await compressImage(file);
    if (!data) return;
    setResImg(data);
    setTab("result");
    edit({ resultImage: data, hasResult: true }, true);
  }

  const outcome = OUTCOMES.find((o) => o.id === e.outcome) ?? OUTCOMES[0];
  const shown = tab === "result" && resImg ? resImg : img;

  return (
    <div
      className="overflow-hidden rounded-2xl border bg-white/[0.03]"
      style={{ borderColor: e.outcome === "pending" ? "rgba(255,255,255,0.1)" : `${outcome.color}66` }}
    >
      <div className="relative">
        <button
          type="button"
          onClick={() => shown && onZoom(shown)}
          className="relative block aspect-[16/10] w-full bg-black/20"
        >
          {shown ? (
            <img src={shown} alt={e.title || "Chart"} className="h-full w-full object-contain" />
          ) : (
            <span className="flex h-full items-center justify-center text-xs opacity-50">Loading chart…</span>
          )}
        </button>
        <span
          className="pointer-events-none absolute left-2 top-2 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
          style={{ background: outcome.color, color: "#0b0b0d" }}
        >
          {outcome.label}
        </span>
        {(resImg || e.outcome !== "pending") && (
          <div className="absolute bottom-2 left-2 flex rounded-full bg-black/60 p-0.5 text-[11px] backdrop-blur">
            {(["prediction", "result"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => (t === "result" && !resImg ? fileRef.current?.click() : setTab(t))}
                className={`rounded-full px-2.5 py-1 capitalize ${tab === t ? "bg-white/25 font-semibold" : "opacity-70"}`}
              >
                {t === "result" && !resImg ? "+ Result" : t}
              </button>
            ))}
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(ev) => {
            const f = ev.target.files?.[0];
            if (f) void attachResult(f);
            ev.target.value = "";
          }}
        />
      </div>
      <div className="space-y-2.5 p-3">
        <div className="flex items-center gap-2">
          <input
            value={e.title}
            onChange={(ev) => edit({ title: ev.target.value })}
            onBlur={flush}
            placeholder="Title (NQ 15m…)"
            className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none placeholder:font-normal placeholder:opacity-50"
          />
          <input
            type="date"
            value={e.start}
            aria-label="Review date"
            onChange={(ev) => {
              if (!ev.target.value) return;
              edit({ start: periodStartFor(e.type, fromKey(ev.target.value)) }, true);
            }}
            className="w-[7.2rem] shrink-0 rounded-md bg-transparent text-[11px] opacity-60 outline-none hover:opacity-100"
          />
          <button
            type="button"
            aria-label="Delete"
            onClick={() => {
              if (window.confirm("Delete this chart entry?")) void deleteEntry(e.id);
            }}
            className="rounded-full p-1.5 opacity-60 hover:bg-white/10 hover:opacity-100"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
        <div className="flex gap-1.5">
          {BIAS_OPTS.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => edit({ bias: e.bias === b ? null : b }, true)}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                e.bias === b ? "border-white/40 bg-white/15 font-semibold" : "border-white/10 opacity-60 hover:opacity-100"
              }`}
            >
              {b}
            </button>
          ))}
        </div>
        <Textarea
          value={e.prediction}
          onChange={(ev) => edit({ prediction: ev.target.value })}
          onBlur={flush}
          placeholder="My prediction…"
          rows={2}
        />
        <div className="grid grid-cols-4 gap-1.5">
          {OUTCOMES.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => edit({ outcome: o.id }, true)}
              className="rounded-lg border py-1.5 text-[11px] font-semibold transition"
              style={
                e.outcome === o.id
                  ? { background: o.color, borderColor: o.color, color: "#0b0b0d" }
                  : { borderColor: "rgba(255,255,255,0.12)", opacity: 0.75 }
              }
            >
              {o.label}
            </button>
          ))}
        </div>
        {e.outcome !== "pending" && (
          <Textarea
            value={e.result}
            onChange={(ev) => edit({ result: ev.target.value })}
            onBlur={flush}
            placeholder="What actually happened?"
            rows={2}
          />
        )}
      </div>
    </div>
  );
}

/** Downscale + re-encode an uploaded screenshot so it stays small enough to sync. */
async function compressImage(file: File): Promise<string | null> {
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    URL.revokeObjectURL(url);
    const k = Math.min(1, 2200 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    let out = c.toDataURL("image/webp", 0.9);
    if (!out.startsWith("data:image/webp")) out = c.toDataURL("image/jpeg", 0.9);
    return out;
  } catch {
    return null;
  }
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "up" | "down" }) {
  return (
    <Card className="p-4">
      <div className="text-[11px] uppercase tracking-wider opacity-60">{label}</div>
      <div
        className="mt-1 text-xl font-semibold"
        style={tone ? { color: tone === "up" ? "#34d399" : "#f87171" } : undefined}
      >
        {value}
      </div>
    </Card>
  );
}

function TradeLine({ label, t }: { label: string; t: Trade }) {
  return (
    <Card className="flex items-center justify-between p-4">
      <div>
        <div className="text-[11px] uppercase tracking-wider opacity-60">{label}</div>
        <div className="mt-0.5 text-sm font-semibold">
          {t.ticker} · {t.direction}
        </div>
      </div>
      <div
        className="text-base font-semibold"
        style={{ color: t.returned >= 0 ? "#34d399" : "#f87171" }}
      >
        {fmtMoney(t.returned)}
      </div>
    </Card>
  );
}
