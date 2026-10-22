import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Loader2,
  NotebookPen,
  Star,
} from "lucide-react";
import { computeMetrics, loadTrades, type Trade } from "@/lib/trades";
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
    const offC = onCloudStatus(() => setCloud(getCloudStatus()));
    void pullReviewsFromCloud();
    return () => {
      window.removeEventListener("ts-trades-change", syncTrades);
      window.removeEventListener("ts-accounts-change", syncTrades);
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

          <Card className="space-y-5 p-5">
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
