import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useServerFn } from "@tanstack/react-start";
import { AlignJustify, ArrowLeft, ArrowUpRight, Camera, Check, ChevronDown, Clock, Eraser, FlaskConical, Layers, ListTree, Maximize, Maximize2, Minimize2, Minus, MousePointer2, NotebookPen, Play, Plus, Redo2, Ruler, Search, Settings, Square, Trash2, TrendingUp, Type, Undo2, Upload, Wallet, X } from "lucide-react";
import { toast } from "@/lib/island-toast";
import { Card } from "@/components/ui/card";
import { type ChartHandle, type ChartLine, type ExecMark, type DrawKind, type Drawing, type ChartStyle, DEFAULT_CHART_STYLE } from "@/components/backtest/ReplayChart";
import { ChartPane, tfLabel } from "@/components/backtest/ChartPane";
import { IndicatorModal } from "@/components/backtest/IndicatorModal";
import { LayoutIcon, LayoutMenu, dividerSegments, layoutOf, type LayoutId, type SyncState } from "@/components/backtest/layouts";
import { SymbolSearch } from "@/components/backtest/SymbolSearch";
import { NwField, NwLabel, NwPanel, NwSection, NwStyles, NwSwitch } from "@/components/backtest/SetupUI";
import { REPLAY_RATES, REPLAY_STEPS, ReplayBar } from "@/components/backtest/ReplayBar";
import { StartDatePicker } from "@/components/backtest/StartDatePicker";
import { ChartSettings } from "@/components/backtest/ChartSettings";
import { fetchBacktestBars, fetchDailyHistory } from "@/lib/backtest.functions";
import { fetchFuturesBars, unpackBars } from "@/lib/databento.functions";
import { DATABENTO_MIN_DATE, MICRO_START, MICRO_TWIN, csvToBars, hasDeepHistory, tidyBars } from "@/lib/backtest/databento";
import {
  INSTRUMENTS, TIMEFRAMES, anchorOf, baseIntervalMin, nextBucketStart, parseCsv, sessionDay, type Bar, type Instrument, type Tier,
} from "@/lib/backtest/core";
import {
  cancelOrder, checkLevels, closePartial, computeStats, marketOrder, moveOrder, newState, onBar, placeOrder, propBlock, propView, restartAttempt, reversePosition, setLevels, unrealized,
  type Side, type State,
} from "@/lib/backtest/engine";
import { DEFAULT_RULES, dayKeyOf, type PropRules } from "@/lib/backtest/prop";
import { FirmRulesPicker } from "@/components/backtest/FirmRules";
import { setChartTz, tzLabel, wallDate } from "@/lib/backtest/axis";
import { deleteSession, deleteSessionRec, loadSessionRecs, loadSessions, restoreSessionRecs, saveSessionRec, type SavedSession, type SessionRec } from "@/lib/backtest/sessions";
import { libraryBars } from "@/lib/backtest/library";
import { LibraryPanel } from "@/components/backtest/LibraryPanel";
import { deleteSessionBars, getSessionBars, getSessionBarsLoose, putSessionBars } from "@/lib/backtest/barsCache";
import { supabase } from "@/integrations/supabase/client";
import { SessionsHub } from "@/components/backtest/SessionsHub";
import { DrawStyleBar, DrawToolbar } from "@/components/backtest/DrawToolbar";
import { DrawSettings } from "@/components/backtest/DrawSettings";
import { rememberDrawStyle } from "@/lib/backtest/drawDefaults";
import { loadChartTemplates, saveChartTemplates, type ChartTemplate } from "@/lib/backtest/chartTemplates";
import { readJSON, writeJSON } from "@/lib/backtest/persist";
import { TOOL_HOTKEY, TOOL_META } from "@/lib/backtest/drawings";
import { scriptNeeds, type IndConfig } from "@/lib/backtest/indicators";
import { nsGet, nsSet, syncedSet } from "@/lib/storage";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/backtest")({
  head: () => ({
    meta: [
      { title: "Backtest — Realm" },
      { name: "description", content: "Replay historical markets candle by candle and practise your strategy." },
    ],
  }),
  component: BacktestGated,
});

/** Evaluation passed: the top bar celebrates with the figures that matter. */
function celebratePass(s: State) {
  const start = s.settings.startBalance;
  const target = s.settings.rules?.target ?? 0;
  const profit = s.balance - start;
  const usd = (n: number, sign = false) => `${n < 0 ? "-" : sign ? "+" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
  toast.celebrate("Evaluation passed", {
    description: "You reached the profit target without breaking a rule.",
    stats: [
      { label: "Profit", value: usd(profit, true), tone: "pos" },
      { label: "Target", value: usd(target) },
      { label: "Balance", value: usd(s.balance) },
    ],
    progress: { label: "Profit target", value: target > 0 ? Math.min(1, profit / target) : 1 },
  });
}

/** The backtester is for the admin only: everyone else is sent back to the dashboard and the page shows nothing meanwhile. */
function BacktestGated() {
  const { isAdmin, ready } = useIsAdmin();
  const navigate = useNavigate();
  useEffect(() => {
    if (ready && !isAdmin) void navigate({ to: "/dashboard", replace: true });
  }, [ready, isAdmin, navigate]);
  if (!ready || !isAdmin) return null;
  return <BacktestPage />;
}

type Source = "market" | "csv";
const RANGES = [
  { id: "5d", label: "Last 5 days · 1m" },
  { id: "2w", label: "Last 2 weeks · 1m" },
  { id: "4w", label: "Last 4 weeks · 1m" },
  { id: "8w", label: "Last 8 weeks · 5m" },
] as const;
type RangeId = (typeof RANGES)[number]["id"] | "custom";

const money = (n: number, opts?: { signed?: boolean }) =>
  `${n < 0 ? "-" : opts?.signed && n > 0 ? "+" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDT = (t: number) => wallDate(t).toLocaleString(undefined, { timeZone: "UTC", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const TZ_LIST: { id: string; name: string }[] = [
  { id: "local", name: "Local time (this device)" },
  { id: "UTC", name: "UTC" },
  { id: "America/New_York", name: "New York" },
  { id: "America/Chicago", name: "Chicago" },
  { id: "America/Los_Angeles", name: "Los Angeles" },
  { id: "Europe/London", name: "London" },
  { id: "Europe/Berlin", name: "Frankfurt / Berlin" },
  { id: "Europe/Moscow", name: "Moscow" },
  { id: "Asia/Tbilisi", name: "Tbilisi" },
  { id: "Asia/Dubai", name: "Dubai" },
  { id: "Asia/Kolkata", name: "Mumbai" },
  { id: "Asia/Singapore", name: "Singapore" },
  { id: "Asia/Tokyo", name: "Tokyo" },
  { id: "Australia/Sydney", name: "Sydney" },
];
const round = (p: number, dec: number) => Number(p.toFixed(dec));

/**
 * Leaving the page inside the app unmounts it. These survive that: the open replay's candles stay in memory (coming back is
 * instant, no waiting), and a load that was still running finishes in the background and opens the replay when you return.
 */
type Live = { id: string; bars: Bar[]; store: Record<string, Bar[]>; hist: Record<string, Tier[]> };
let LIVE: Live | null = null;
let LOADING = false;
let ON_READY: ((id: string) => void) | null = null;

/** The same-minute candles of the other instruments a position / pending order is in (the main one needs none). */
const NO_LINES: ChartLine[] = [];
function extraBars(s: State, t: number, store: Record<string, Bar[]>): Record<string, Bar> | undefined {
  let out: Record<string, Bar> | undefined;
  const add = (sy?: string) => {
    if (!sy || (out && sy in out)) return;
    const b = store[sy];
    if (!b?.length) return;
    let lo = 0, hi = b.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (b[m].t < t) lo = m + 1; else hi = m; }
    if (b[lo].t === t) (out ??= {})[sy] = b[lo];
  };
  add(s.position?.sym);
  for (const o of s.orders) add(o.sym);
  return out;
}

function BacktestPage() {
  const fetchBars = useServerFn(fetchBacktestBars);
  const fetchDeepRaw = useServerFn(fetchFuturesBars);
  /** Finished history never changes, so a piece that ended more than 4 days ago is kept in the browser and never fetched twice. */
  const barsCacheUrl = (d: { symbol: string; from: string; days: number; tier?: string }) =>
    `${location.origin}/__bars/${d.symbol}/${d.tier === "hour" ? "h" : "m"}/${d.from}/${d.days}`;
  const settled = (d: { from: string; days: number }) => Date.parse(d.from + "T00:00:00Z") + d.days * 86_400_000 < Date.now() - 4 * 86_400_000;
  type Fetched = { ok: true; bars: Bar[] } | { ok: false; error: string; detail?: string };
  const toBars = (csv: string, post: number, hour: boolean): Fetched => {
    const bars = csvToBars(csv, post);
    return bars.length < (hour ? 20 : 100) ? { ok: false, error: "no_data", detail: "" } : { ok: true, bars };
  };
  const fetchDeep = async (args: Parameters<typeof fetchDeepRaw>[0], post?: number): Promise<Fetched> => {
    const d = (args as { data: { symbol: string; from: string; days: number; tier?: "fine" | "hour"; aggMin?: number } }).data;
    const hour = d.tier === "hour";
    const agg = post ?? d.aggMin ?? 1; // the server sends 1-minute candles; coarser ones are merged here
    // 0) the admin's own library (parquet files kept in this browser): no network and no provider needed
    try {
      const f0 = Date.parse(d.from + "T00:00:00Z");
      const lib = await libraryBars(d.symbol, f0, f0 + d.days * 86_400_000, hour ? 60 : agg);
      if (lib && lib.length >= (hour ? 20 : 100)) return { ok: true, bars: tidyBars(lib) };
    } catch { /* library unreadable: use the provider */ }
    // 1) the browser's own copy
    let store: Cache | null = null;
    const ck = barsCacheUrl(d);
    try {
      store = typeof caches !== "undefined" ? await caches.open("essence-bars-v1") : null;
      const hit = store ? await store.match(ck) : undefined;
      if (hit) {
        const r = toBars(await hit.text(), agg, hour);
        if (r.ok) return r;
        await store?.delete(ck);
      }
    } catch { /* no browser cache here: carry on */ }
    // 2) streamed from the server (it only passes the provider's bytes along; this parser runs here)
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      const res = await fetch("/api/bars", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ symbol: d.symbol, from: d.from, days: d.days, ...(hour ? { tier: "hour" } : {}) }),
      });
      const type = res.headers.get("content-type") ?? "";
      if (res.ok && type.includes("text/csv")) {
        const text = await res.text();
        const r = toBars(text, agg, hour);
        if (r.ok && store && settled(d)) store.put(ck, new Response(text, { headers: { "Content-Type": "text/csv" } })).catch(() => {});
        return r;
      }
      if (type.includes("application/json")) {
        const j = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
        if (j?.error && j.error !== "unauthorized") return { ok: false, error: j.error, detail: j.detail };
      } else {
        await res.body?.cancel().catch(() => {});
      }
    } catch { /* fall through to the older route */ }
    // 3) fallback: the server-function route
    const r = await fetchDeepRaw(args);
    if (!r.ok) return r;
    if ("packed" in r) return { ok: true, bars: unpackBars(r.packed) };
    return toBars(r.csv, post ?? r.agg, hour);
  };
  const fetchDaily = useServerFn(fetchDailyHistory);
  const [phase, setPhase] = useState<"setup" | "replay">("setup");

  /* ---------------------------------------------------------------- setup */
  const [source, setSource] = useState<Source>("market");
  const [symbol, setSymbol] = useState("MNQ=F");
  const [others, setOthers] = useState<string[]>([]);
  const [customs, setCustoms] = useState<Record<string, Instrument>>({});
  const [picker, setPicker] = useState<null | { mode: "setup" | "pane"; seed: string }>(null);
  const [range, setRange] = useState<RangeId>("custom");
  const dayMs = 86_400_000;
  const dayNum = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y, (m || 1) - 1, dd || 1); };
  const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
  /**
   * Futures load 1-minute candles for the replay period (the last year) plus the whole history behind them as coarser
   * tiers (hourly back to 2010, daily back to 2000) for the high timeframes. There is nothing to choose.
   */
  const winDays = 30;
  const winDaysRef = useRef(30);
  const deepTo = isoDay(Date.now() - 2 * dayMs);
  const deepFrom = isoDay(Math.max(dayNum(DATABENTO_MIN_DATE), dayNum(deepTo) - winDays * dayMs));
  const deepDays = Math.round((dayNum(deepTo) - dayNum(deepFrom)) / dayMs);
  /** Candle size of a custom-date load: bigger candles allow longer periods (years of history). */
  const deepErr: string | null = null;
  const [loadProg, setLoadProg] = useState("");
  const [loading, setLoading] = useState(false);
  // futures always load by dates; other instruments (forex, stocks, crypto) use the quick ranges
  useEffect(() => {
    if (hasDeepHistory(symbol)) { if (range !== "custom") setRange("custom"); }
    else if (range === "custom") setRange("4w");
  }, [symbol, range]);
  const [bars, setBars] = useState<Bar[]>([]);
  /** Coarser candles of the years before `bars` (per symbol): hourly since 2010, daily since 2000. */
  const [hist, setHist] = useState<Record<string, Tier[]>>({});
  const [loadedLabel, setLoadedLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pointValue, setPointValue] = useState(2);
  const [decimals, setDecimals] = useState(2);
  const [balance, setBalance] = useState(50000);
  const [rules, setRules] = useState<PropRules>(DEFAULT_RULES);
  const [commission, setCommission] = useState(0.62);
  const [startPct, setStartPct] = useState(35);
  /** yyyy-mm-dd picked by the user; empty = use the slider. */
  const [startDate, setStartDate] = useState("");
  const [saved, setSaved] = useState<SavedSession[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => setSaved(loadSessions()), []);
  // resumable sessions (autosaved while you replay)
  const [recs, setRecs] = useState<SessionRec[]>([]);
  const [view, setView] = useState<"hub" | "new">("new");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [newName, setNewName] = useState("");
  const [newStrategy, setNewStrategy] = useState("");
  const sessionId = useRef<string | null>(null);
  const meta = useRef({ createdAt: 0, strategy: "", startT: 0, dataFrom: 0, dataTo: 0 });
  useEffect(() => {
    const r = loadSessionRecs();
    setRecs(r);
    if (r.length) setView("hub");
    // sessions the browser's small localStorage could not hold come back from the roomy IndexedDB copy
    let alive = true;
    void restoreSessionRecs().then((all) => {
      if (!alive || all.length === r.length) return;
      setRecs(all);
      setView((v) => (v === "new" && !sessionId.current ? "hub" : v));
    });
    return () => { alive = false; };
  }, []);

  const baseMin = useMemo(() => baseIntervalMin(bars), [bars]);
  const idxFor = (bars: Bar[], startDate: string) => {
    if (bars.length < 60) return 0;
    const lowest = Math.min(150, Math.floor(bars.length * 0.2));
    const hi = bars.length - 30;
    if (startDate) {
      const [y, m, d] = startDate.split("-").map(Number);
      // futures / forex: the picked day is the TRADING day (opens 17:00 New York the evening before), the same wherever you are
      const an = anchorOf(symbol);
      const sess = an !== "utc";
      const target = sess ? Date.UTC(y, (m || 1) - 1, d || 1) / dayMs : new Date(y, (m || 1) - 1, d || 1).getTime();
      let a = 0, b = bars.length;
      while (a < b) {
        const mid = (a + b) >> 1;
        if ((sess ? sessionDay(bars[mid].t, an) : bars[mid].t) < target) a = mid + 1;
        else b = mid;
      }
      return Math.max(Math.min(30, hi), Math.min(hi, a)); // keep a little history on screen even for the first day
    }
    return Math.max(lowest, Math.min(hi, Math.floor((bars.length * startPct) / 100)));
  };
  const startIdx = useMemo(() => idxFor(bars, startDate), [bars, startPct, startDate]); // eslint-disable-line react-hooks/exhaustive-deps
  const toDateInput = (t: number) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const lookup = (sym: string): Instrument => INSTRUMENTS.find((x) => x.symbol === sym) ?? customs[sym] ?? { symbol: sym, name: sym, pointValue: 1, decimals: 2 };
  const togglePick = (i: Instrument) => {
    if (!INSTRUMENTS.some((x) => x.symbol === i.symbol)) setCustoms((c) => ({ ...c, [i.symbol]: i }));
    const list = [symbol, ...others];
    let next: string[];
    if (list.includes(i.symbol)) {
      if (list.length === 1) return;
      next = list.filter((x) => x !== i.symbol);
    } else next = [...list, i.symbol];
    const [primary, ...rest] = next;
    if (primary !== symbol) {
      const pi = primary === i.symbol ? i : lookup(primary);
      setPointValue(pi.pointValue);
      setDecimals(pi.decimals);
      setSymbol(primary);
    }
    setOthers(rest);
    // the picks changed: previously loaded data no longer matches
    setBars([]);
    setStore({});
    setHist({});
    setLoadedLabel("");
  };

  const DEEP_ERR: Record<string, string> = {
    no_key: "The futures data key isn't set on the server yet (Cloud secret DATABENTO_API_KEY).",
    bad_key: "The futures data provider rejected the key. Check DATABENTO_API_KEY.",
    bad_range: `That period isn't available. Data starts ${DATABENTO_MIN_DATE}; the last couple of days aren't available yet.`,
    no_data: "No data came back for that period. Try another date.",
    unsupported: "That instrument has no deep history yet.",
    source_error: "The data provider didn't respond. Try again in a moment.",
  };
  const why = (e: string, d?: string) => (DEEP_ERR[e] ?? DEEP_ERR.source_error) + (d ? ` (${d})` : "");
  type LoadOut = { bars: Bar[]; store: Record<string, Bar[]>; startDay: string; laters: { sy: string; p: Promise<{ hist: Tier[]; warn?: string }> }[]; others: string[]; hist: Record<string, Tier[]> };
  type Loaded = { ok: true; bars: Bar[]; hist?: Tier[]; warn?: string; later?: Promise<{ hist: Tier[]; warn?: string }> } | { ok: false; error: string; detail?: string };
  type DeepJob = { kind: "fine" | "hour" | "day"; sym: string; from: string; days: number; /** minutes to merge candles into here in the browser (the server sends 1-minute candles untouched) */ post?: number };
  type JobResult = { bars?: Bar[]; error?: string; detail?: string };
  /** At most 6 requests are in flight at once across everything (the server has little memory); replay candles go first. */
  const gate = useRef({ n: 0, q: [] as (() => void)[] });
  const slot = async <T,>(first: boolean, fn: () => Promise<T>): Promise<T> => {
    const g = gate.current;
    if (g.n >= 6) await new Promise<void>((res) => (first ? g.q.unshift(res) : g.q.push(res)));
    else g.n++;
    try { return await fn(); } finally { const nx = g.q.shift(); if (nx) nx(); else g.n--; }
  };
  /** One request with retries. A request that hangs is cut after 30 s, so a bad connection can't freeze the load for minutes. */
  const runDeepJob = async (j: DeepJob, agg: number): Promise<JobResult> => {
    let r: JobResult = {};
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const x = await slot(j.kind === "fine", () => {
          let tm: ReturnType<typeof setTimeout> | undefined;
          const call = j.kind === "day"
            ? fetchDaily({ data: { symbol: j.sym, to: j.from } })
            : fetchDeep({ data: j.kind === "hour" ? { symbol: j.sym, from: j.from, days: j.days, tier: "hour" as const } : { symbol: j.sym, from: j.from, days: j.days, aggMin: agg } }, j.post);
          return Promise.race([call, new Promise<never>((_, rej) => { tm = setTimeout(() => rej(new Error("timeout")), 30_000); })]).finally(() => clearTimeout(tm));
        });
        if (x.ok) return { bars: x.bars };
        r = { error: x.error, detail: "detail" in x ? x.detail : undefined };
        if (x.error !== "source_error") return r;
      } catch (e) {
        r = { error: "source_error", detail: e instanceof Error ? e.message.slice(0, 120) : "network" };
      }
      await new Promise((res) => setTimeout(res, 700 * (attempt + 1)));
    }
    return r;
  };
  /** Run jobs a few at a time; `each` gets every result as it arrives and can return false to stop the rest. */
  const runDeepPool = async (jobs: DeepJob[], size: number, agg: number, each: (k: number, r: JobResult) => boolean | void) => {
    let next = 0, stop = false;
    await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, async () => {
      while (!stop) {
        const k = next++;
        if (k >= jobs.length) return;
        if (each(k, await runDeepJob(jobs[k], agg)) === false) stop = true;
      }
    }));
  };
  /**
   * The long history behind the replay candles (hourly since 2010, daily since 2000) is cut into fixed pieces. Every piece is
   * fetched once per visit and shared by all loads that need it, so a new start date only fetches what is still missing.
   */
  const pieceCache = useRef<Record<string, Bar[]>>({});
  const pieceFlight = useRef<Record<string, Promise<JobResult>>>({});
  const pieceKey = (j: DeepJob) => `${j.kind}|${j.sym}|${j.from}|${j.days}`;
  const getPiece = (j: DeepJob): Promise<JobResult> => {
    const k = pieceKey(j);
    const have = pieceCache.current[k];
    if (have) return Promise.resolve({ bars: have });
    return (pieceFlight.current[k] ??= runDeepJob(j, 1).then((r) => {
      delete pieceFlight.current[k];
      if (r.bars) pieceCache.current[k] = r.bars;
      return r;
    }));
  };
  const loadGen = useRef(0);
  const cutTiers = (e: { hour: Bar[]; day: Bar[] }, firstFine: number, agg: number): Tier[] => {
    const tiers: Tier[] = [];
    if (agg !== 60) {
      const hourly = e.hour.filter((b) => b.t + 3_600_000 <= firstFine);
      if (hourly.length > 24) tiers.push({ res: 60, bars: hourly });
    }
    const cutDay = sessionDay(tiers[0]?.bars[0]?.t ?? firstFine, "cme");
    const daily = e.day.filter((b) => sessionDay(b.t, "cme") < cutDay);
    if (daily.length > 100) tiers.unshift({ res: 1440, bars: daily });
    return tiers;
  };
  /**
   * Futures candles: the replay window in 1-minute candles (a few requests in parallel), plus the long history before it as
   * tiers. The replay candles come back first; the tiers keep loading in the background: the pieces nearest to the start
   * come first and are handed over as they arrive (`onHist`), and `later` settles when everything has been tried.
   */
  const loadDeepSymbol = async (sy: string, o?: { agg?: number; post?: number; fromDay?: string; toDay?: string; fineOnly?: boolean; onHist?: (h: Tier[]) => void }): Promise<Loaded> => {
    const agg = o?.agg ?? 1;
    const from = o?.fromDay ?? deepFrom, to = o?.toDay ?? deepTo;
    const t0 = dayNum(from), t1 = dayNum(to), tMin = dayNum(DATABENTO_MIN_DATE);
    const twin = MICRO_TWIN[sy];
    const cut = dayNum(MICRO_START);
    // micro futures only exist since May 2019: older history comes from the full-size twin (same index, same price level)
    const split = (a: number, b: number): [number, number, string][] => (!twin || a >= cut ? [[a, b, sy]] : b > cut ? [[a, cut, twin], [cut, b, sy]] : [[a, b, twin]]);
    const jobsFor = (a: number, b: number, kind: "fine" | "hour", step: number): DeepJob[] => {
      const jobs: DeepJob[] = [];
      for (const [s0, s1, csym] of split(a, b)) {
        for (let x = s0; x < s1; x += step * dayMs) {
          const days = Math.min(step, Math.round((s1 - x) / dayMs));
          jobs.push(days >= 3 ? { kind, sym: csym, from: isoDay(x), days } : { kind, sym: csym, from: isoDay(s1 - 3 * dayMs), days: 3 });
        }
      }
      return jobs;
    };
    /** Hourly pieces of a fixed 400 days that begin before the replay candles (nearest first), then the daily piece. */
    const tierJobs = (): DeepJob[] => {
      const hours: DeepJob[] = [];
      const grid = (a: number, b: number, csym: string, open: boolean) => {
        for (let x = a; x < b && x < t0; x += 400 * dayMs) {
          const days = open ? 400 : Math.round((Math.min(b, x + 400 * dayMs) - x) / dayMs);
          hours.push(days >= 3 ? { kind: "hour", sym: csym, from: isoDay(x), days } : { kind: "hour", sym: csym, from: isoDay(b - 3 * dayMs), days: 3 });
        }
      };
      const end = dayNum(deepTo);
      if (twin && tMin < cut) { grid(tMin, cut, twin, false); grid(cut, end, sy, true); } else grid(tMin, end, sy, true);
      return [...hours.reverse(), { kind: "day", sym: twin ?? sy, from: DATABENTO_MIN_DATE, days: 0 }];
    };
    const span = Math.max(1, Math.round((t1 - t0) / dayMs));
    // short pieces, so several requests work at the same time and the first candles arrive quickly
    const fineStep = agg === 60 ? 1600 : agg === 1 ? Math.max(7, Math.min(30, Math.ceil(span / 4))) : 90;
    const fineJobs = jobsFor(t0, t1, agg === 60 ? "hour" : "fine", fineStep);
    if (o?.post) for (const j of fineJobs) j.post = o.post;
    const out: (Bar[] | null)[] = fineJobs.map(() => null);

    const tj = o?.fineOnly ? [] : tierJobs();
    const res: (Bar[] | null)[] = tj.map((j) => pieceCache.current[pieceKey(j)] ?? null);
    const why: string[] = [];
    let firstFine = 0; // set when the replay candles are in; the tiers are cut against it
    /** What can be shown now: the unbroken run of hourly pieces that ends at the replay start (a gap would be a hole in the chart); the daily tier only once the hourly run is complete. */
    const tiersNow = (final = false): Tier[] => {
      const nh = tj.length - 1;
      let run = 0;
      while (run < nh && res[run]) run++;
      // while loading: only the unbroken run. At the end: every piece that did arrive (a lost piece leaves a gap, never hides the older years)
      const hour = tidyBars((final ? res.slice(0, nh) : res.slice(0, run)).flatMap((b) => b ?? []));
      const day = (final || run === nh) && res[nh] ? tidyBars(res[nh]!) : [];
      return cutTiers({ hour, day }, firstFine, agg);
    };
    const part = () => { if (firstFine && o?.onHist) { const h = tiersNow(); if (h.length) o.onHist(h); } };
    let settle: Promise<void> | null = null;
    const startTiers = () => (settle ??= (async () => {
      // a piece that fails is tried again a little later (up to 3 rounds); only the missing pieces are requested
      for (let round = 0; round < 3; round++) {
        const todo = tj.map((_, k) => k).filter((k) => !res[k]);
        if (!todo.length) break;
        if (round) await new Promise((r) => setTimeout(r, 2500 * round));
        let nx = 0;
        await Promise.all(Array.from({ length: Math.min(5, todo.length) }, async () => {
          while (nx < todo.length) {
            const k = todo[nx++];
            const r = await getPiece(tj[k]);
            if (r.bars) { res[k] = r.bars; part(); } else why[k] = r.detail || r.error || "";
          }
        }));
      }
    })());

    let fatal = null as { error: string; detail?: string } | null;
    let done = 0;
    await runDeepPool(fineJobs, 5, agg, (k, r) => {
      if (r.bars) { out[k] = r.bars; if (!o?.fineOnly) startTiers(); } // the long history starts loading as soon as the first replay candles are in
      // a quiet stretch may have no data, but anything else stops the load
      else if (!(r.error === "no_data" && k > 0)) { fatal = { error: r.error ?? "source_error", detail: r.detail }; return false; }
      done += 1;
      setLoadProg(`${lookup(sy).name} ${done}/${fineJobs.length}`);
    });
    setLoadProg("");
    if (fatal) return { ok: false, ...(fatal as { error: string; detail?: string }) };
    const fine = tidyBars(out.flatMap((x) => x ?? []));
    if (fine.length < 60) return { ok: false, error: "no_data" };
    if (o?.fineOnly) return { ok: true, bars: fine, hist: [] };

    firstFine = fine[0].t;
    part(); // pieces that arrived while the replay candles were still loading
    const running = startTiers();
    const later = running.then(() => {
      const lost: string[] = [];
      tj.forEach((j, k) => { if (!res[k]) lost.push(j.kind === "day" ? "daily 2000–2010" : `hourly ${j.from.slice(0, 7)}`); });
      const reason = [...new Set(why.filter(Boolean))].slice(0, 2).join(" · ");
      return {
        hist: tiersNow(true),
        warn: lost.length ? `Some earlier history couldn't be loaded (${[...new Set(lost)].join(", ")}${reason ? ` — ${reason}` : ""}); the high-timeframe charts may start later.` : undefined,
      };
    });
    return { ok: true, bars: fine, hist: [], later };
  };
  /** `win`: the user picked a start date outside the loaded candles: load the 1-minute candles around that date instead. */
  const loadMarket = async (win?: { startDay: string; days?: number }): Promise<LoadOut | null> => {
    const gen = ++loadGen.current;
    setLoading(true);
    setError(null);
    const prevStart = startDate;
    try {
      const list = [symbol, ...others];
      const deep = range === "custom";
      let winRange: { fromDay: string; toDay: string } | undefined;
      if (win && deep) {
        const sd = dayNum(win.startDay);
        winRange = {
          fromDay: isoDay(Math.max(dayNum(DATABENTO_MIN_DATE), sd - 3 * dayMs)),
          toDay: isoDay(Math.min(dayNum(deepTo), sd + (win.days ?? winDays) * dayMs)),
        };
      }
      if (deep && deepErr) {
        setError(deepErr);
        setBars([]);
        return null;
      }
      if (deep && !hasDeepHistory(symbol)) {
        setError("Picking a date works for CME futures (MNQ, MES, NQ, ES, YM, M2K, GC, CL…). Make a futures instrument the first one.");
        setBars([]);
        return null;
      }
      // the earlier history shows up piece by piece while it loads (nearest years first)
      const partial: Record<string, Tier[]> = {};
      const get = async (sy: string): Promise<Loaded> => {
        try {
          if (deep) {
            if (!hasDeepHistory(sy)) return { ok: false, error: "unsupported" };
            return await loadDeepSymbol(sy, { ...winRange, onHist: (h) => { partial[sy] = h; if (gen === loadGen.current) setHist((m) => ({ ...m, [sy]: h })); } });
          }
          return await fetchBars({ data: { symbol: sy, range: range as Exclude<RangeId, "custom"> } });
        } catch {
          return { ok: false, error: "network" };
        }
      };
      // one instrument at a time: two at once doubled the parallel requests and memory, which made the data fail or come back partial
      const results: Loaded[] = [];
      for (const sy of list) {
        let r = await get(sy);
        if (!r.ok && r.error === "source_error") r = await get(sy); // one more try before leaving it out
        results.push(r);
        if (!r.ok && results.length === 1) break; // main instrument failed: nothing else matters
      }
      while (results.length < list.length) results.push({ ok: false, error: "source_error" });
      const main = results[0];
      if (!main.ok) {
        if (win) setStartDate(prevStart); // keep what was loaded; the picked date simply wasn't available
        setError(deep ? why(main.error, main.detail) : main.error === "no_data" ? `No data came back for ${lookup(symbol).name} in this range. Try another range or instrument.` : main.error === "network" ? "Couldn't reach the server. Check your connection and try again." : "The data source didn't respond. Try again in a moment.");
        if (!win) setBars([]);
        return null;
      }
      // forex pairs that don't quote in USD: the server computes the exact $ value of the lot from the current rate
      const lotValue = (main as { pointValue?: number }).pointValue;
      if (!deep && lotValue && lotValue > 0) setPointValue(lotValue);
      const st2: Record<string, Bar[]> = {};
      const h2: Record<string, Tier[]> = {};
      const failed: string[] = [];
      results.forEach((r, k) => {
        const sy = list[k];
        if (!r.ok) { if (k > 0) failed.push(lookup(sy).name); return; }
        if (r.hist?.length) h2[sy] = r.hist;
        if (k > 0) {
          // keep only candles inside the main instrument's period so both charts share the same clock
          const m0 = main.bars[0].t, m1 = main.bars[main.bars.length - 1].t;
          const cut = r.bars.filter((b) => b.t >= m0 - 3_600_000 && b.t <= m1);
          if (cut.length >= 60) st2[sy] = cut; else failed.push(lookup(sy).name);
        }
      });
      if (failed.length) {
        toast.error(`No ${deep ? "deep-history " : ""}data for ${failed.join(", ")}, so it was left out.`);
        setOthers((o) => o.filter((sy) => st2[sy]));
      }
      const laters: LoadOut["laters"] = [];
      results.forEach((r, k) => {
        if (!r.ok || !r.later) return;
        const sy = list[k];
        laters.push({ sy, p: r.later });
        void r.later.then(({ hist: th, warn }) => {
          if (gen !== loadGen.current) return; // another period was loaded meanwhile: these tiers belong to the old one
          if (th.length) setHist((m) => ({ ...m, [sy]: th }));
          if (warn) toast.error(warn);
        }).catch(() => { /* the replay itself doesn't need the earlier years */ });
      });
      const warn = results.find((r) => r.ok && r.warn);
      if (warn && warn.ok && warn.warn) toast.error(warn.warn);
      const startDay = deep ? (win ? win.startDay : isoDay(main.bars[0].t + 3 * dayMs)) : "";
      setStartDate(startDay);
      setBars(main.bars);
      setStore(st2);
      setHist({ ...partial, ...h2 });
      const histFrom = (partial[symbol] ?? h2[symbol])?.[0]?.bars[0]?.t;
      setLoadedLabel(`${[symbol, ...Object.keys(st2)].map((sy) => lookup(sy).name).join(" + ")} · ${main.bars.length.toLocaleString()} candles · ${isoDay(main.bars[0].t)} → ${isoDay(main.bars[main.bars.length - 1].t)}${histFrom ? ` · history behind it from ${isoDay(histFrom)}` : " · earlier history keeps loading in the background"}`);
      return { bars: main.bars, store: st2, startDay, laters, others: Object.keys(st2), hist: h2 };
    } finally {
      setLoading(false);
    }
  };

  const triedDay = useRef<string | null>(null);

  const onCsv = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    if (f.size > 40 * 1024 * 1024) return setError("File is too large (max 40 MB).");
    const text = await f.text();
    const r = parseCsv(text);
    if (r.error || r.bars.length === 0) {
      setError(r.error ?? "Couldn't read this file.");
      setBars([]);
      return;
    }
    setStartDate("");
    setHist({});
    setBars(r.bars);
    setLoadedLabel(`${f.name} · ${r.bars.length.toLocaleString()} candles${r.skipped ? ` (${r.skipped} rows skipped)` : ""}`);
    setSymbol(f.name.replace(/\.[^.]+$/, "").slice(0, 24) || "CSV");
    setPointValue(1);
    // infer decimals from the data
    const sample = r.bars[Math.floor(r.bars.length / 2)].c;
    setDecimals(sample < 10 ? 5 : sample < 500 ? 3 : 2);
  };

  /* --------------------------------------------------------------- replay */
  const [cur, setCur] = useState(0);
  const [st, setSt] = useState<State | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeedRaw] = useState<number>(() => { const v = Math.round(readJSON<number>("ts-backtest-speed-v2", 4)); return v >= 1 && v <= 10 ? v : 4; });
  const [stepMin, setStepMinRaw] = useState<number>(() => { const v = readJSON<number>("ts-backtest-step-v1", 1); return REPLAY_STEPS.some((x) => x.min === v) ? v : 1; });
  const setSpeed = (v: number) => { setSpeedRaw(v); writeJSON("ts-backtest-speed-v2", v); };
  const setStepMin = (v: number) => { setStepMinRaw(v); writeJSON("ts-backtest-step-v1", v); };
  const stepRef = useRef(stepMin);
  stepRef.current = stepMin;
  const [size, setSize] = useState(1);
  const [slPts, setSlPts] = useState("");
  const [tpPts, setTpPts] = useState("");
  const [pendKind, setPendKind] = useState<"limit" | "stop">("limit");
  const [pendPrice, setPendPrice] = useState("");
  const [dragLv, setDragLv] = useState<{ id: string; price: number } | null>(null);
  const [sessionName, setSessionName] = useState("");
  const [tool, setTool] = useState<DrawKind | null>(null);
  // Indicators are kept per chart (index in the split layout); `inds` is the active chart's list.
  const okInds = (v: unknown): IndConfig[] => (Array.isArray(v) ? v.filter((x) => x && typeof x.id === "string" && ["ema", "sma", "vwap", "bb", "rsi", "vol", "killzones", "smtqt", "trueopens", "qtace"].includes(x.kind) && typeof x.period === "number" && typeof x.color === "string") : []);
  const [indsAll, setIndsAll] = useState<IndConfig[][]>(() => {
    try {
      const v3 = readJSON<unknown>("ts-backtest-inds-v3", null);
      if (Array.isArray(v3) && v3.length) return v3.map(okInds);
      return [okInds(JSON.parse(nsGet("ts-backtest-inds-v2") || "null"))];
    } catch { /* ignore */ }
    return [[]];
  });
  // "All charts" checkbox in the indicator window: add / remove / change an indicator on every open chart at once.
  const [indAll, setIndAll] = useState<boolean>(() => { try { return localStorage.getItem("bt.indAll") === "1"; } catch { return false; } });
  useEffect(() => { try { syncedSet("bt.indAll", indAll ? "1" : "0"); } catch { /* ignore */ } }, [indAll]);
  // Chart templates (right-click menu → Chart template, and the Edit chart panel)
  const [chartTpls, setChartTpls] = useState<ChartTemplate[]>(() => loadChartTemplates());
  const [tplSub, setTplSub] = useState(false);
  const setIndsAt = (k: number, next: IndConfig[]) => setIndsAll((a) => { const b = a.slice(); while (b.length <= k) b.push(b[0] ?? []); b[k] = next; return b; });
  const [cstyle, setCstyle] = useState<ChartStyle>(() => {
    try {
      const v = readJSON<unknown>("ts-backtest-style-v1", null) ?? JSON.parse(localStorage.getItem("ts-backtest-style-device") || "null");
      if (v && typeof v === "object") return { ...DEFAULT_CHART_STYLE, ...(v as object) };
    } catch { /* ignore */ }
    return DEFAULT_CHART_STYLE;
  });
  const [layout, setLayout] = useState<LayoutId>(() => {
    try {
      const v = readJSON<{ layout?: string; sync?: object } | null>("ts-backtest-layout-v1", null);
      if (v?.layout) return v.layout as LayoutId;
    } catch { /* ignore */ }
    return "1";
  });
  const [sync, setSync] = useState<SyncState>(() => {
    try {
      const v = readJSON<{ layout?: string; sync?: object } | null>("ts-backtest-layout-v1", null);
      if (v?.sync) return { symbol: false, interval: false, crosshair: true, ...v.sync };
    } catch { /* ignore */ }
    return { symbol: false, interval: false, crosshair: true };
  });
  // Draggable dividers between split charts: per-layout fractions of width (c) and height (r).
  const [split, setSplit] = useState<Record<string, { c: number[]; r: number[] }>>(() => {
    try { return readJSON<Record<string, { c: number[]; r: number[] }>>("ts-backtest-split-v1", {}) || {}; } catch { return {}; }
  });
  useEffect(() => { writeJSON("ts-backtest-split-v1", split); }, [split]);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [dragDiv, setDragDiv] = useState(false);
  const [panes, setPanes] = useState<{ id: string; symbol: string; tfMin: number }[]>([]);
  const [active, setActive] = useState(0);
  const inds = indsAll[active] ?? indsAll[0] ?? [];
  const saveChartTpl = () => {
    const name = window.prompt("Template name", "")?.trim().slice(0, 30);
    if (!name) return;
    const t: ChartTemplate = { id: `t${Date.now().toString(36)}`, name, style: { ...cstyle }, inds: inds.map((x) => ({ ...x })) };
    const next = [...chartTpls.filter((x) => x.name.toLowerCase() !== name.toLowerCase()), t].sort((a, b) => a.name.localeCompare(b.name));
    setChartTpls(next);
    saveChartTemplates(next);
    toast.success(`Template “${name}” saved`);
  };
  const applyChartTpl = (t: ChartTemplate) => {
    setCstyle({ ...DEFAULT_CHART_STYLE, ...t.style, tz: cstyle.tz }); // the time zone is a personal setting, not part of the look
    setIndsAt(active, t.inds.map((x) => ({ ...x })));
    toast.success(`Template “${t.name}” applied`);
  };
  const deleteChartTpl = (id: string) => {
    const next = chartTpls.filter((x) => x.id !== id);
    setChartTpls(next);
    saveChartTemplates(next);
  };
  const [store, setStore] = useState<Record<string, Bar[]>>({});
  const [loadingSym, setLoadingSym] = useState<string | null>(null);
  const [menu, setMenu] = useState<null | "symbol" | "tf" | "layout" | "tz">(null);
  const [indOpen, setIndOpen] = useState(false);
  const [indEdit, setIndEdit] = useState<string | null>(null);
  const [panel, setPanel] = useState<null | "order" | "objects" | "journal">(null);
  const [intervalPrompt, setIntervalPrompt] = useState<string | null>(null);
  const [symQuery, setSymQuery] = useState("");
  const [editChart, setEditChart] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; price: number } | null>(null);
  const [dctx, setDctx] = useState<{ x: number; y: number; id: string } | null>(null);
  const [dset, setDset] = useState<string | null>(null);
  const [hasSel, setHasSel] = useState(false);
  const [selId, setSelId] = useState<string | null>(null);
  const [magnet, setMagnet] = useState(false);
  const [locked, setLocked] = useState(false);
  /** starred interval sizes: shown as one-click buttons in the top bar (saved in this browser) */
  const [favTf, setFavTf] = useState<number[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem("bt.favTf") || "null");
      if (Array.isArray(v) && v.every((x) => typeof x === "number")) return v;
    } catch { /* storage blocked */ }
    return [1, 3, 5, 15, 60, 240, 1440, 10080, 43200];
  });
  const toggleFavTf = (min: number) =>
    setFavTf((f) => {
      const n = f.includes(min) ? f.filter((x) => x !== min) : [...f, min].sort((a, b) => a - b);
      try { syncedSet("bt.favTf", JSON.stringify(n)); } catch { /* ignore */ }
      return n;
    });
  const [hideDraw, setHideDraw] = useState(false);
  const [drawMap, setDrawMap] = useState<Record<string, Drawing[]>>({});
  const drawRef = useRef<Record<string, Drawing[]>>({});
  drawRef.current = drawMap;
  const undoSt = useRef<{ sym: string; list: Drawing[] }[]>([]);
  const redoSt = useRef<{ sym: string; list: Drawing[] }[]>([]);
  const lastDrawTs = useRef(0);
  const refs = useRef<Record<string, ChartHandle | null>>({});

  setChartTz(cstyle.tz); // the axis, crosshair label and clock all read the chart time zone
  useEffect(() => { writeJSON("ts-backtest-style-v1", cstyle); }, [cstyle]);
  useEffect(() => { writeJSON("ts-backtest-inds-v3", indsAll); }, [indsAll]);
  useEffect(() => { writeJSON("ts-backtest-layout-v1", { layout, sync }); }, [layout, sync]);
  // any open popover closes on an outside press; popovers stop their own presses
  useEffect(() => {
    if (!ctxMenu && !menu && !dctx) return;
    const close = () => { setCtxMenu(null); setMenu(null); setDctx(null); setTplSub(false); };
    window.addEventListener("pointerdown", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [ctxMenu, menu, dctx]);
  // the workspace is full-screen: lock page scroll while it is open
  useEffect(() => {
    if (phase !== "replay") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [phase]);
  // load saved drawings for every symbol on screen
  useEffect(() => {
    if (phase !== "replay") return;
    const missing = [...new Set(panes.map((x) => x.symbol))].filter((sy) => !(sy in drawRef.current));
    if (!missing.length) return;
    const add: Record<string, Drawing[]> = {};
    for (const sy of missing) {
      try {
        const v = JSON.parse(nsGet(`ts-backtest-draw-${sessionId.current ?? "x"}-${sy}`) || "[]");
        add[sy] = Array.isArray(v) ? v : [];
      } catch { add[sy] = []; }
    }
    setDrawMap((m) => ({ ...m, ...add }));
  }, [phase, panes]);
  const changeDrawings = useCallback((sym: string, next: Drawing[], noHistory = false) => {
    const prev = drawRef.current[sym] ?? [];
    const t = Date.now();
    // a drag fires many updates: only the first one of a burst is an undo step
    if (!noHistory && t - lastDrawTs.current > 500) {
      undoSt.current.push({ sym, list: prev });
      if (undoSt.current.length > 100) undoSt.current.shift();
      redoSt.current = [];
    }
    lastDrawTs.current = t;
    drawRef.current = { ...drawRef.current, [sym]: next };
    setDrawMap(drawRef.current);
    // drawings belong to the session they were made in (a new session starts with a clean chart)
    try { nsSet(`ts-backtest-draw-${sessionId.current ?? "x"}-${sym}`, JSON.stringify(next)); } catch { /* ignore */ }
  }, []);
  const undo = () => {
    const e = undoSt.current.pop();
    if (!e) return;
    redoSt.current.push({ sym: e.sym, list: drawRef.current[e.sym] ?? [] });
    lastDrawTs.current = 0;
    changeDrawings(e.sym, e.list, true);
    setHasSel(false);
  };
  const redo = () => {
    const e = redoSt.current.pop();
    if (!e) return;
    undoSt.current.push({ sym: e.sym, list: drawRef.current[e.sym] ?? [] });
    changeDrawings(e.sym, e.list, true);
    setHasSel(false);
  };
  const stRef = useRef<State | null>(null);
  const curRef = useRef(0);
  const barsRef = useRef<Bar[]>([]);
  const chart = useRef<ChartHandle>(null);
  stRef.current = st;
  curRef.current = cur;
  barsRef.current = bars;
  const nameRef = useRef("");
  const symsRef = useRef<string[]>([]);
  const storeRef = useRef<Record<string, Bar[]>>({});
  storeRef.current = store;
  const loadRef = useRef(loadDeepSymbol);
  loadRef.current = loadDeepSymbol;
  /** The replay can run on past the loaded candles: the next period is fetched ahead of the cursor (futures only). */
  const extendable = source === "market" && hasDeepHistory(symbol);
  const extendableRef = useRef(false);
  extendableRef.current = extendable;
  const latestEndRef = useRef(0);
  latestEndRef.current = dayNum(deepTo);
  const stalled = useRef(false); // playback reached the loaded end while more data exists: continue when it arrives
  const extending = useRef(false);
  const extFails = useRef(0);
  const noMore = useRef(false);
  const [extState, setExtState] = useState<"idle" | "loading">("idle");
  const customsRef = useRef<Record<string, Instrument>>({});
  const decRef = useRef(2);
  nameRef.current = sessionName;
  symsRef.current = [symbol, ...others.filter((sy) => store[sy])];
  customsRef.current = customs;
  decRef.current = decimals;

  const inst: Instrument = useMemo(
    () => INSTRUMENTS.find((i) => i.symbol === symbol) ?? { symbol, name: customs[symbol]?.name ?? symbol, pointValue, decimals },
    [symbol, pointValue, decimals, customs],
  );

  /** Open the replay workspace on `mainBars` at candle `curIdx` with account state `st0`. */
  const enterReplay = (mainBars: Bar[], syms: string[], st0: State, curIdx: number) => {
    drawRef.current = {};
    setDrawMap({});
    undoSt.current = [];
    redoSt.current = [];
    const bm = baseIntervalMin(mainBars);
    const defTf = bm <= 5 ? 5 : TIMEFRAMES.find((t) => t.min >= bm)?.min ?? bm;
    let lay = layout;
    if (syms.length > 1) {
      lay = ({ 2: "2c", 3: "3a", 4: "4" } as const)[syms.length as 2 | 3 | 4];
      setLayout(lay);
    }
    const n = layoutOf(lay).count;
    setPanes(Array.from({ length: n }, (_, k) => ({ id: `p${k}`, symbol: syms[k % syms.length], tfMin: defTf })));
    setActive(0);
    setTool(null);
    setPanel(null);
    undoSt.current = [];
    redoSt.current = [];
    setSt(st0);
    stRef.current = st0;
    setCur(curIdx);
    curRef.current = curIdx;
    setPlaying(false);
    setSlPts("");
    setTpPts("");
    setPendPrice("");
    setPhase("replay");
  };

  /** `over`: the candles that were just loaded (state hasn't caught up yet); without it the loaded state (CSV) is used. */
  const start = (over?: LoadOut) => {
    const sBars = over ? over.bars : bars;
    const sStore = over ? over.store : store;
    const sIdx = over ? idxFor(over.bars, over.startDay) : startIdx;
    if (sBars.length < 60 || (loading && !over)) return;
    const syms = [symbol, ...others.filter((sy) => sStore[sy])].slice(0, 4);
    const st0 = newState({ pointValue, commission, startBalance: balance, ...(rules.enabled ? { rules } : {}) });
    const id = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    sessionId.current = id;
    const name = newName.trim() || `${lookup(symbol).name} · ${new Date(sBars[sIdx].t).toLocaleDateString()}`;
    meta.current = { createdAt: Date.now(), strategy: newStrategy.trim(), startT: sBars[sIdx].t, dataFrom: sBars[0].t, dataTo: sBars[sBars.length - 1].t };
    setSessionName(name);
    // the replay owns these candles from now on (the state setters in the loader may still be catching up)
    if (over) { setBars(over.bars); barsRef.current = over.bars; setStore(over.store); storeRef.current = over.store; }
    for (const l of over?.laters ?? []) {
      // earlier-years tiers arrive after the replay has opened: keep them with the session too
      void l.p.then(({ hist: th }) => { if (th.length) void putSessionBars(id, Object.fromEntries(th.map((t) => [`${l.sy}~r${t.res}`, t.bars]))); }).catch(() => {});
    }
    // keep the candles in this browser so the session can be resumed later (also offline)
    void putSessionBars(id, {
      [symbol]: sBars,
      ...Object.fromEntries(syms.slice(1).map((sy) => [sy, sStore[sy]])),
      // earlier-years tiers (hourly / daily) are stored next to the replay candles
      ...Object.fromEntries(syms.flatMap((sy) => ((over ? over.hist : hist)[sy] ?? []).map((t) => [`${sy}~r${t.res}`, t.bars] as const))),
    });
    // the session exists from this moment (even if you leave the page right now)
    saveSessionRec({
      id, name, strategy: meta.current.strategy, createdAt: meta.current.createdAt, updatedAt: Date.now(), symbols: syms,
      customs: Object.fromEntries(syms.filter((sy) => customs[sy]).map((sy) => [sy, customs[sy]])),
      pointValue: st0.settings.pointValue, decimals, commission: st0.settings.commission, startBalance: st0.settings.startBalance,
      dataFrom: sBars[0].t, dataTo: sBars[sBars.length - 1].t, startT: sBars[sIdx].t, cursorT: sBars[sIdx].t, state: st0,
    });
    enterReplay(sBars, syms, st0, sIdx);
    if (!mounted.current) {
      // you left the page while the candles loaded: keep them for when you come back
      const live: Live = { id, bars: sBars, store: sStore, hist: {} };
      LIVE = live;
      for (const l of over?.laters ?? []) void l.p.then(({ hist: th }) => { if (LIVE === live && th.length) live.hist[l.sy] = th; }).catch(() => {});
      ON_READY?.(id);
    }
  };

  /** One button does it all: load the candles around the chosen day, then open the replay. */
  const going = useRef(false);
  const go = async () => {
    if (loading || going.current) return;
    // the button is never greyed out: say what is missing instead
    if (source === "csv" && bars.length < 60) { setError("Choose a CSV file first."); return; }
    if (!(balance > 0)) { setError("Enter a starting balance above 0."); return; }
    if (!(pointValue > 0)) { setError("The value per 1.0 move must be above 0."); return; }
    setError(null);
    if (source === "csv") return start();
    going.current = true; // a second click while the candles load must not start a second load
    LOADING = true;
    try {
      const deep = range === "custom" && hasDeepHistory(symbol);
      const day = /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : deepFrom;
      triedDay.current = day;
      const out = await loadMarket(deep ? { startDay: day } : undefined);
      if (out) start(out);
    } catch {
      setError("Something went wrong while loading the candles. Try again.");
    } finally {
      going.current = false;
      LOADING = false;
    }
  };

  const openSession = async (id: string) => {
    const rec = recs.find((r) => r.id === id) ?? loadSessionRecs().find((r) => r.id === id);
    if (!rec || opening) return;
    setOpening(true);
    try {
      const live = LIVE && LIVE.id === rec.id ? LIVE : null;
      LIVE = null;
      let data: Record<string, Bar[]> | null = live ? { [rec.symbols[0]]: live.bars, ...live.store } : await getSessionBars(rec.id, rec.symbols);
      const rebuilt: { sy: string; p: Promise<{ hist: Tier[] }> }[] = [];
      if (!data) {
        // the browser dropped (or never finished writing) this session's candles: fetch the same period again instead of giving up
        const got: Record<string, Bar[]> = { ...(await getSessionBarsLoose(rec.id, rec.symbols)) };
        const need = rec.symbols.filter((sy) => !got[sy]);
        const tid = toast.loading("Restoring this session's candles…");
        try {
          for (const sy of need) {
            if (!hasDeepHistory(sy)) throw new Error("unsupported");
            const r = await loadDeepSymbol(sy, { fromDay: isoDay(rec.dataFrom), toDay: isoDay(Math.max(rec.dataTo, rec.cursorT) + dayMs) });
            if (!r.ok) throw new Error(r.error);
            got[sy] = r.bars;
            const later = (r as { later?: Promise<{ hist: Tier[] }> }).later;
            if (later) rebuilt.push({ sy, p: later });
          }
          void putSessionBars(rec.id, Object.fromEntries(need.map((sy) => [sy, got[sy]])));
          data = got;
          toast.success("Candles restored", { id: tid });
        } catch {
          toast.error("Couldn't restore this session's candles right now: the data source didn't answer. Your account and trades are safe, try opening it again in a moment.", { id: tid });
          return;
        }
      }
      const main = data[rec.symbols[0]];
      const cs = rec.customs ?? {};
      let i = 0;
      { let a = 0, b = main.length; while (a < b) { const mid = (a + b) >> 1; if (main[mid].t <= rec.cursorT) a = mid + 1; else b = mid; } i = Math.max(0, a - 1); }
      const extra: Record<string, Bar[]> = {};
      for (const sy of rec.symbols.slice(1)) extra[sy] = data[sy];
      setCustoms((c) => ({ ...c, ...cs }));
      setSymbol(rec.symbols[0]);
      setOthers(rec.symbols.slice(1));
      setPointValue(rec.pointValue);
      setDecimals(rec.decimals);
      setCommission(rec.commission);
      setBalance(rec.startBalance);
      setStartDate("");
      setBars(main);
      barsRef.current = main;
      setStore(extra);
      const keys = rec.symbols.flatMap((sy) => [`${sy}~r60`, `${sy}~r1440`]);
      const tierData = live ? {} : await getSessionBarsLoose(rec.id, keys);
      const h2: Record<string, Tier[]> = live ? { ...live.hist } : {};
      for (const sy of live ? [] : rec.symbols) {
        const ts: Tier[] = [];
        if (tierData[`${sy}~r1440`]) ts.push({ res: 1440, bars: tierData[`${sy}~r1440`] });
        if (tierData[`${sy}~r60`]) ts.push({ res: 60, bars: tierData[`${sy}~r60`] });
        if (ts.length) h2[sy] = ts;
      }
      setHist(h2);
      sessionId.current = rec.id;
      meta.current = { createdAt: rec.createdAt, strategy: rec.strategy, startT: rec.startT, dataFrom: rec.dataFrom, dataTo: rec.dataTo };
      setSessionName(rec.name);
      enterReplay(main, rec.symbols, rec.state, i);
      // history that was never saved with this session (you left before it finished loading, or the browser dropped it): fetch it again in the background and keep it
      for (const sy of rec.symbols) {
        if (rebuilt.some((r) => r.sy === sy) || (h2[sy] ?? []).some((t) => t.res === 1440) || !hasDeepHistory(sy)) continue;
        void (async () => {
          try {
            // the history only depends on where the replay candles begin, so a short window from there is enough
            const r = await loadDeepSymbol(sy, { fromDay: isoDay(rec.dataFrom), toDay: isoDay(rec.dataFrom + 4 * dayMs) });
            if (!r.ok || !r.later) return;
            const { hist: th } = await r.later;
            if (!th.length) return;
            void putSessionBars(rec.id, Object.fromEntries(th.map((t) => [`${sy}~r${t.res}`, t.bars])));
            if (sessionId.current === rec.id) setHist((m) => ({ ...m, [sy]: th }));
          } catch { /* the replay itself doesn't need the earlier years */ }
        })();
      }
      // the longer history behind a restored session arrives in the background, and is kept for next time
      for (const { sy, p } of rebuilt) {
        void p.then(({ hist: th }) => {
          if (sessionId.current !== rec.id || !th.length) return;
          setHist((m) => ({ ...m, [sy]: th }));
          void putSessionBars(rec.id, Object.fromEntries(th.map((t) => [`${sy}~r${t.res}`, t.bars])));
        }).catch(() => {});
      }
    } finally {
      setOpening(false);
    }
  };

  /** Write the current replay into the session list. */
  const persist = useCallback(() => {
    const id = sessionId.current;
    const s = stRef.current;
    const b = barsRef.current;
    if (!id || !s || !b.length) return;
    const t = b[Math.min(curRef.current, b.length - 1)]?.t ?? meta.current.startT;
    saveSessionRec({
      id,
      name: nameRef.current,
      strategy: meta.current.strategy,
      createdAt: meta.current.createdAt,
      updatedAt: Date.now(),
      symbols: symsRef.current,
      customs: Object.fromEntries(symsRef.current.filter((sy) => customsRef.current[sy]).map((sy) => [sy, customsRef.current[sy]])),
      pointValue: s.settings.pointValue,
      decimals: decRef.current,
      commission: s.settings.commission,
      startBalance: s.settings.startBalance,
      dataFrom: meta.current.dataFrom,
      dataTo: meta.current.dataTo,
      startT: meta.current.startT,
      cursorT: t,
      state: s,
    });
  }, []);

  const openRef = useRef(openSession);
  openRef.current = openSession;
  const mounted = useRef(true);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const histRef = useRef(hist);
  histRef.current = hist;
  const [bgLoad, setBgLoad] = useState(false);
  useEffect(() => {
    mounted.current = true;
    ON_READY = (id) => { setBgLoad(false); void openRef.current(id); };
    if (LIVE && loadSessionRecs().some((r) => r.id === LIVE!.id)) void openRef.current(LIVE.id); // you left mid-replay: back where you were
    else if (LOADING) setBgLoad(true); // you left while candles were loading: they finish in the background
    return () => {
      mounted.current = false;
      ON_READY = null;
      if (phaseRef.current === "replay" && sessionId.current) {
        persist(); // the 700 ms autosave would not have fired
        LIVE = { id: sessionId.current, bars: barsRef.current, store: storeRef.current, hist: histRef.current };
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // autosave: shortly after anything changes, and when the tab is hidden or closed
  useEffect(() => {
    if (phase !== "replay" || !sessionId.current) return;
    const id = window.setTimeout(persist, 700);
    return () => window.clearTimeout(id);
  }, [phase, st, cur, sessionName, persist]);
  useEffect(() => {
    if (phase !== "replay") return;
    const h = () => persist();
    window.addEventListener("pagehide", h);
    document.addEventListener("visibilitychange", h);
    return () => { window.removeEventListener("pagehide", h); document.removeEventListener("visibilitychange", h); };
  }, [phase, persist]);

  const advance = useCallback((k: number) => {
    const s0 = stRef.current;
    const all = barsRef.current;
    if (!s0) return;
    let s = s0;
    let i = curRef.current;
    const end = all.length - 1;
    for (let n = 0; n < k && i < end; n++) {
      i += 1;
      s = onBar(s, all[i], extraBars(s, all[i].t, storeRef.current));
      const rl = s.settings.rules;
      if (rl?.enabled && rl.autoRestart && s.prop && (s.prop.status === "failed" || s.prop.status === "passed")) {
        // the attempt is over: record it, open a fresh account and (optionally) jump to a later date
        const was = s.prop.status, why = s.prop.reason;
        if (was === "passed") celebratePass(s);
        let j = i;
        if (rl.restartSkip !== "none") {
          const k0 = dayKeyOf(all[i].t);
          while (j < end) {
            j += 1;
            const kj = dayKeyOf(all[j].t);
            if (kj !== k0 && (rl.restartSkip === "day" || new Date(kj).getUTCDay() === 1)) break;
          }
        }
        s = restartAttempt(s, all[j].t);
        i = j;
        toast(`Attempt ${s.attempts?.length ?? 1} ${was}${why ? `: ${why}` : ""}. New attempt started${rl.restartSkip === "none" ? "" : ` on ${new Date(all[j].t).toLocaleDateString()}`}.`);
        if (rl.restartSkip !== "none") break;
      }
    }
    if (i === end) {
      setPlaying(false);
      // there is more data after the loaded end: keep going automatically as soon as it has been fetched
      if (extendableRef.current && !noMore.current && all[end].t < latestEndRef.current - 86_400_000) stalled.current = true;
    }
    if (s0.prop?.status !== "passed" && s.prop?.status === "passed") celebratePass(s);
    stRef.current = s;
    curRef.current = i;
    setSt(s);
    setCur(i);
  }, []);

  /** One replay step = up to the start of the next `mins` period (1m, 5m, 15m, 1h, 4h, 1d, 1w), `times` in a row. */
  const stepBy = useCallback((mins: number, times = 1, sym?: string) => {
    const b = barsRef.current;
    if (!b.length) return;
    const an = anchorOf(sym ?? symsRef.current[0] ?? "");
    const end = b.length - 1;
    let i = curRef.current;
    for (let n = 0; n < times && i < end; n++) {
      const target = nextBucketStart(b[i].t, mins, an);
      let j = i + 1;
      while (j < end && b[j].t < target) j++;
      i = j;
    }
    if (i > curRef.current) advance(i - curRef.current);
  }, [advance]);

  const MAX_TOTAL_BARS = 1_600_000; // keeps the tab's memory in check (~4 years of 1-minute candles for one instrument)
  const extendData = useCallback(async () => {
    if (extending.current || noMore.current) return;
    const main = barsRef.current;
    const mainSym = symsRef.current[0];
    if (!main.length || !mainSym) return;
    extending.current = true;
    setExtState("loading");
    try {
      const mainLast = main[main.length - 1].t;
      const toMs = Math.min(latestEndRef.current, dayNum(isoDay(mainLast)) + Math.max(30, winDaysRef.current) * dayMs);
      if (toMs - mainLast < dayMs) { noMore.current = true; return; }
      const toDay = isoDay(toMs);
      const fetchMore = async (sy: string, after: number) => {
        const r = await loadRef.current(sy, { fromDay: isoDay(after), toDay, fineOnly: true });
        return r.ok ? r.bars.filter((b) => b.t > after) : null;
      };
      const addMain = await fetchMore(mainSym, mainLast);
      if (!addMain || addMain.length === 0) {
        if (!addMain && ++extFails.current < 4) { window.setTimeout(() => { extending.current = false; void extendData(); }, 4000 * extFails.current); return; }
        if (!addMain) {
          toast.error("Couldn't load the next period. Check your connection; the replay stops at the last loaded candle.");
          noMore.current = true;
          window.setTimeout(() => { noMore.current = false; extFails.current = 0; }, 60_000); // try again a minute later
        } else {
          toast("You've reached the latest available data.");
          noMore.current = true;
        }
        return;
      }
      extFails.current = 0;
      const newLast = addMain[addMain.length - 1].t;
      const cur0 = storeRef.current;
      const extra: Record<string, Bar[]> = {};
      for (const sy of Object.keys(cur0)) {
        const have = cur0[sy];
        if (!have?.length || sy === mainSym) continue;
        const more = await fetchMore(sy, have[have.length - 1].t).catch(() => null);
        const cutMore = more ? more.filter((b) => b.t <= newLast) : [];
        if (cutMore.length) extra[sy] = cutMore;
      }
      const nextMain = barsRef.current.concat(addMain);
      barsRef.current = nextMain;
      setBars(nextMain);
      if (Object.keys(extra).length) setStore((st) => ({ ...st, ...Object.fromEntries(Object.entries(extra).map(([sy, add]) => [sy, (st[sy] ?? []).concat(add)])) }));
      meta.current.dataTo = newLast;
      // keep the stored copy of the session (for resuming later) in step with what has been played
      if (sessionId.current) {
        void putSessionBars(sessionId.current, { [mainSym]: nextMain, ...Object.fromEntries(Object.entries(extra).map(([sy, add]) => [sy, (cur0[sy] ?? []).concat(add)])) });
      }
      let total = nextMain.length;
      for (const sy of Object.keys(cur0)) if (sy !== mainSym) total += (cur0[sy]?.length ?? 0) + (extra[sy]?.length ?? 0);
      if (total > MAX_TOTAL_BARS) {
        noMore.current = true;
        toast("Very long session: the loaded candles reached the memory limit. Start a new session from this date to keep going.");
      }
      if (stalled.current) { stalled.current = false; setPlaying(true); }
    } catch {
      if (++extFails.current < 4) window.setTimeout(() => { extending.current = false; void extendData(); }, 4000 * extFails.current);
      else {
        noMore.current = true;
        toast.error("Couldn't load the next period; the replay stops at the last loaded candle.");
        window.setTimeout(() => { noMore.current = false; extFails.current = 0; }, 60_000);
      }
    } finally {
      // (a scheduled retry above resets the flag itself)
      if (extFails.current === 0 || noMore.current || extFails.current >= 4) extending.current = false;
      setExtState("idle");
    }
  }, []);
  // a new replay starts with a clean slate
  useEffect(() => { if (phase === "replay") { noMore.current = false; extFails.current = 0; stalled.current = false; } }, [phase]);
  // approaching the loaded end: fetch the next period in the background
  useEffect(() => {
    if (phase !== "replay" || !extendable || extending.current || noMore.current) return;
    const all = barsRef.current;
    if (!all.length || all.length - 1 - cur > 12_000) return;
    if (all[all.length - 1].t >= latestEndRef.current - 86_400_000) return;
    void extendData();
  }, [cur, bars, phase, extendable, extendData]);

  /**
   * Earlier 1-minute candles, fetched on demand when a chart of a size the hourly/daily history can't build (1m, 5m, 15m…) is
   * scrolled back past the first loaded candle. They never touch the replay (it only moves forward); per symbol, valid for
   * the loaded period only (`t0` = first replay candle it belongs to).
   */
  /** Earlier candles come in the coarsest size that still builds the chart's candle size (1-minute data merged to 15 or 5 minutes). */
  const backAgg = (tf: number) => (tf % 15 === 0 ? 15 : tf % 5 === 0 ? 5 : 1);
  const [back, setBack] = useState<Record<string, { t0: number; bars: Bar[]; done: boolean }>>({});
  const backRef = useRef(back);
  backRef.current = back;
  const [backBusy, setBackBusy] = useState<string | null>(null);
  const backing = useRef(false);
  const backFails = useRef<Record<string, { n: number; until: number }>>({});
  const loadBack = useCallback(async (sym: string, tf = 1) => {
    if (backing.current || !extendableRef.current || !hasDeepHistory(sym)) return;
    const agg = backAgg(tf);
    const bk = `${sym}#${agg}`;
    const own = sym === symsRef.current[0] ? barsRef.current : storeRef.current[sym];
    if (!own?.length) return;
    const t0 = own[0].t;
    let cur: typeof backRef.current[string] | undefined = backRef.current[bk];
    if (cur && cur.t0 !== t0) cur = undefined;
    if (cur?.done) return;
    const fl = backFails.current[bk];
    if (fl && Date.now() < fl.until) return;
    const oldest = cur?.bars[0]?.t ?? t0;
    const minMs = dayNum(DATABENTO_MIN_DATE);
    const toMs = dayNum(isoDay(oldest));
    if (toMs - minMs < 3 * dayMs) { setBack((m) => ({ ...m, [bk]: { t0, bars: cur?.bars ?? [], done: true } })); return; }
    const have = (cur?.bars.length ?? 0) + barsRef.current.length;
    if (have > MAX_TOTAL_BARS) {
      setBack((m) => ({ ...m, [bk]: { t0, bars: cur?.bars ?? [], done: true } }));
      toast("That's as far back as this candle size goes in one session. Use 1h or bigger candles to see older years.");
      return;
    }
    backing.current = true;
    setBackBusy(sym);
    try {
      // 5/15-minute candles are built from the 1-minute data right here, so they take far less memory and reach much further back
      const fromMs = Math.max(minMs, toMs - (agg > 1 ? 120 : 60) * dayMs);
      const r = await loadRef.current(sym, { fromDay: isoDay(fromMs), toDay: isoDay(toMs), fineOnly: true, post: agg > 1 ? agg : undefined });
      let add: Bar[] = [];
      let finished = false;
      if (r.ok) {
        add = r.bars.filter((b) => b.t < oldest);
        if (!add.length) finished = true; // nothing earlier came back: stop asking
      } else if (r.error === "no_data" || r.error === "bad_range") {
        finished = true; // before the contract existed, or the provider has nothing there: that's the end of the history
      } else {
        const n = (backFails.current[bk]?.n ?? 0) + 1;
        backFails.current[bk] = { n, until: Date.now() + (n >= 3 ? 60_000 : 3000 * n) };
        if (n === 3) toast.error("Couldn't load earlier candles. Check your connection; scroll again in a moment.");
        return;
      }
      backFails.current[bk] = { n: 0, until: 0 };
      // another period was loaded while this one was fetched: these candles belong to the old one
      const now0 = (sym === symsRef.current[0] ? barsRef.current : storeRef.current[sym])?.[0]?.t;
      if (now0 !== t0) return;
      const prevBars = cur?.bars ?? [];
      setBack((m) => ({ ...m, [bk]: { t0, bars: add.concat(prevBars), done: finished } }));
    } finally {
      backing.current = false;
      setBackBusy(null);
    }
  }, []);

  // playback clock
  useEffect(() => {
    if (!playing) return;
    const rate = REPLAY_RATES[speed - 1] ?? 5; // steps per second
    const perTick = rate <= 10 ? 1 : Math.round(rate / 10);
    const every = rate <= 10 ? 1000 / rate : 100;
    const id = window.setInterval(() => stepBy(stepRef.current, perTick), every);
    return () => window.clearInterval(id);
  }, [playing, speed, stepBy]);

  // typing a letter opens the symbol search (like TradingView)
  useEffect(() => {
    if (picker || indOpen || editChart || (phase === "setup" && source !== "market")) return;
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || (e.target as HTMLElement | null)?.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey || !/^[a-zA-Z]$/.test(e.key)) return;
      if (e.shiftKey && e.code === "KeyF" && phase === "replay") return; // Shift+F maximises the chart
      e.preventDefault();
      setPicker({ mode: phase === "setup" ? "setup" : "pane", seed: e.key.toUpperCase() });
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [picker, indOpen, editChart, phase, source]);

  // keyboard: space = play/pause, → = step, digits = custom interval, Ctrl/Cmd+Z = undo drawing
  const undoRef = useRef({ undo, redo });
  undoRef.current = { undo, redo };
  useEffect(() => {
    if (phase !== "replay") return;
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) undoRef.current.redo();
        else undoRef.current.undo();
      } else if (e.key === "Escape" && focusRef.current) {
        setFocus(false);
      } else if ((e.shiftKey || e.ctrlKey || e.metaKey) && !e.altKey && e.code === "KeyF") {
        e.preventDefault();
        zoomKey.current(); // Ctrl+F / Shift+F: full screen with every chart of the layout (not the browser's find box)
      } else if (e.code === "Space" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setPlaying(false);
        candleKey.current();
      } else if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        stepBy(stepRef.current);
      } else if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const hk = (Object.entries(TOOL_HOTKEY) as [DrawKind, { key: string; shift?: boolean }][]).find(([, v]) => e.code === `Key${v.key.toUpperCase()}` && !!v.shift === e.shiftKey);
        if (hk) { e.preventDefault(); setTool(hk[0]); }
      } else if (/^[0-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        // typing "15" quickly: the 2nd digit can arrive before the box has taken focus, so it must add to the first, not replace it
        setIntervalPrompt((c) => (c === null ? e.key : /^\d{1,3}$/.test(c) ? c + e.key : c));
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [phase, advance]);

  const price = bars[cur]?.c ?? 0;
  const now = bars[cur]?.t ?? 0;
  const pos = st?.position ?? null;
  const instOf = (sym: string): Instrument => (sym === symbol ? inst : INSTRUMENTS.find((i) => i.symbol === sym) ?? customs[sym] ?? { symbol: sym, name: sym, pointValue: 1, decimals: 2 });
  const barsOf = (sym: string): Bar[] | null => (sym === symbol ? bars : store[sym] ?? null);
  /** Last close of an instrument at the replay time (the main one is simply the current candle). */
  const priceOf = (sym: string): number => {
    if (sym === symbol) return price;
    const b = store[sym];
    if (!b?.length) return 0;
    let lo = 0, hi = b.length - 1;
    if (b[0].t > now) return b[0].c;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m].t <= now) lo = m; else hi = m - 1; }
    return b[lo].c;
  };
  // trades open on the instrument of the pane you clicked last; a position stays in the instrument it was opened in
  const tradeSym = panes[active]?.symbol ?? symbol;
  const tradeInst = instOf(tradeSym);
  const tradePrice = priceOf(tradeSym);
  const tagOf = (sy: string) => (sy === symbol ? undefined : sy);
  const posSym = pos?.sym ?? symbol;
  const posInst = instOf(posSym);
  const posPrice = priceOf(posSym) || pos?.entry || 0;
  const live = st ? unrealized(st, posPrice) : 0;
  const stats = useMemo(() => (st ? computeStats(st.closed, st.settings.startBalance) : null), [st]);

  const linesBySym: Record<string, ChartLine[]> = useMemo(() => {
    const res: Record<string, ChartLine[]> = {};
    if (!st) return res;
    const put = (sy: string, l: ChartLine) => { (res[sy] ??= []).push(l); };
    if (st.position) {
      const p = st.position;
      const psy = p.sym ?? symbol;
      const sl = dragLv?.id === "sl" ? dragLv.price : p.sl;
      const tp = dragLv?.id === "tp" ? dragLv.price : p.tp;
      const pv = p.pv ?? st.settings.pointValue, dr = p.side === "long" ? 1 : -1;
      const at = (px: number) => (px - p.entry) * dr * p.size * pv;
      const fmt2 = (n: number) => Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const unit = cstyle.pnlUnit;
      const sgn = (n: number) => {
        const sg = n >= 0 ? "+" : "-";
        if (unit === "points") return `${sg}${fmt2(p.size * pv ? n / (p.size * pv) : 0)} pts`;
        if (unit === "percent") return `${sg}${fmt2(st.balance ? (n / st.balance) * 100 : 0)}%`;
        return `${sg}$${fmt2(n)}`;
      };
      put(psy, { id: "entry", price: p.entry, tone: "plain", label: `${p.side === "long" ? "LONG" : "SHORT"} ${p.size}`, box: { text: `~ ${sgn(live)}`, size: p.size, fill: live >= 0 ? "up" : "down", grip: true, dragSide: p.side, reverse: cstyle.reverseBtn } });
      if (sl != null) put(psy, { id: "sl", price: sl, tone: "down", label: "SL", draggable: true, box: { text: sgn(at(sl)), size: p.size, fill: "down", grip: true } });
      if (tp != null) put(psy, { id: "tp", price: tp, tone: "up", label: "TP", draggable: true, box: { text: sgn(at(tp)), size: p.size, fill: "up", grip: true } });
    }
    for (const o of st.orders) {
      const px = dragLv?.id === o.id ? dragLv.price : o.price;
      put(o.sym ?? symbol, { id: o.id, price: px, tone: o.side === "long" ? "up" : "down", label: `${o.side === "long" ? "BUY" : "SELL"} ${o.kind.toUpperCase()}`, dashed: true, draggable: true, box: { text: `${o.side === "long" ? "BUY" : "SELL"} ${o.kind.toUpperCase()}`, size: o.size, fill: o.side === "long" ? "up" : "down", grip: true } });
    }
    return res;
  }, [st, dragLv, live, symbol, cstyle.pnlUnit, cstyle.reverseBtn]);

  const marksBySym: Record<string, ExecMark[]> = useMemo(() => {
    const res: Record<string, ExecMark[]> = {};
    if (!st || !cstyle.execMarks) return res;
    const put = (sy: string | undefined, m: ExecMark) => { (res[sy ?? symbol] ??= []).push(m); };
    if (st.fills) {
      // every execution on its own: a scale-in is a new mark at ITS price, the earlier one stays where it was
      const merged: typeof st.fills = [];
      for (const f of st.fills) {
        const l = merged[merged.length - 1];
        // a reversal is one order that closes and opens at the same price: show it as one mark
        if (l && l.t === f.t && l.price === f.price && l.side === f.side && l.sym === f.sym) merged[merged.length - 1] = { ...l, size: l.size + f.size };
        else merged.push(f);
      }
      for (const f of merged) put(f.sym, { t: f.t, price: f.price, side: f.side, label: `${f.side === "buy" ? "Buy" : "Sell"} ${f.size} @ ${f.price}`, size: f.size });
      return res;
    }
    for (const t of st.closed) {
      const long = t.side === "long";
      put(t.sym, { t: t.openedAt, price: t.entry, side: long ? "buy" : "sell", label: `${long ? "Buy" : "Sell"} ${t.size} @ ${t.entry}`, size: t.size });
      put(t.sym, { t: t.closedAt, price: t.exit, side: long ? "sell" : "buy", label: `${long ? "Sell" : "Buy"} ${t.size} @ ${t.exit}`, size: t.size });
    }
    if (st.position) {
      const p = st.position, long = p.side === "long";
      put(p.sym, { t: p.openedAt, price: p.entry, side: long ? "buy" : "sell", label: `${long ? "Buy" : "Sell"} ${p.size} @ ${p.entry}`, size: p.size });
    }
    return res;
  }, [st, symbol, cstyle.execMarks]);

  const apply = (next: State) => {
    stRef.current = next;
    setSt(next);
  };

  /** One open position at a time: while one is open in another instrument, new orders are refused with a hint. */
  const otherOpen = (s: State): boolean => {
    if (s.position && (s.position.sym ?? "") !== (tagOf(tradeSym) ?? "")) {
      toast.error(`A ${lookup(s.position.sym ?? symbol).name} position is open. Close it first: one open position at a time.`);
      return true;
    }
    return false;
  };
  const tagOrder = (): { sym?: string; pv?: number } => (tagOf(tradeSym) ? { sym: tradeSym, pv: tradeInst.pointValue } : {});

  const submit = (side: Side) => {
    if (!st) return;
    const p0 = st.position;
    // SL/TP points only apply to a NEW position (flat, or the remainder of a reversal) — never silently overwrite the levels you've set on the chart.
    if (otherOpen(st)) return;
    if (!(tradePrice > 0)) return toast.error("No price for this instrument at this moment.");
    const opens = !p0 || (p0.side !== side && size > p0.size);
    const sl = opens && slPts.trim() ? round(side === "long" ? tradePrice - Number(slPts) : tradePrice + Number(slPts), tradeInst.decimals) : null;
    const tp = opens && tpPts.trim() ? round(side === "long" ? tradePrice + Number(tpPts) : tradePrice - Number(tpPts), tradeInst.decimals) : null;
    if ((slPts.trim() && !(Number(slPts) > 0)) || (tpPts.trim() && !(Number(tpPts) > 0))) return toast.error("SL / TP distances must be positive numbers.");
    if (!(size > 0)) return toast.error("Enter a size above 0.");
    const blk = propBlock(st, size, side);
    if (blk) return toast.error(blk);
    apply(marketOrder(st, side, size, tradePrice, now, sl, tp, "manual", tagOf(tradeSym), tradeInst.pointValue));
  };

  /** Place a limit/stop order at an explicit price (chart menu). */
  const placeAt = (side: Side, kind: "limit" | "stop", at: number) => {
    const s = stRef.current;
    if (!s) return;
    if (!(size > 0)) return toast.error("Enter a size above 0.");
    const blk = propBlock(s, size, side);
    if (blk) return toast.error(blk);
    if (otherOpen(s)) return;
    const px = round(at, tradeInst.decimals);
    const buy = side === "long";
    const ok = kind === "limit" ? (buy ? px < tradePrice : px > tradePrice) : buy ? px > tradePrice : px < tradePrice;
    if (!ok) return toast.error(`A ${buy ? "buy" : "sell"} ${kind} must be ${(kind === "limit") === buy ? "below" : "above"} the current price.`);
    const flat = !s.position || s.position.side !== side;
    const sl = flat && slPts.trim() && Number(slPts) > 0 ? round(buy ? px - Number(slPts) : px + Number(slPts), tradeInst.decimals) : null;
    const tp = flat && tpPts.trim() && Number(tpPts) > 0 ? round(buy ? px + Number(tpPts) : px - Number(tpPts), tradeInst.decimals) : null;
    apply(placeOrder(s, { side, kind, price: px, size, sl, tp, ...tagOrder() }));
  };

  const closeFraction = (f: number) => {
    const s = stRef.current;
    if (!s?.position) return;
    const held = s.position.size;
    let q = Math.round(held * f * 100) / 100;
    if (held - q < 0.005) q = held; // never leave a crumb of a position behind
    if (!(q > 0)) return toast.error("That's less than the smallest size.");
    apply(closePartial(s, q, posPrice, now));
  };

  const submitPending = (side: Side) => {
    if (!st) return;
    const p = Number(pendPrice);
    if (!(p > 0)) return toast.error("Enter the order price.");
    const blk = propBlock(st, size, side);
    if (blk) return toast.error(blk);
    if (otherOpen(st)) return;
    const buy = side === "long";
    const valid = pendKind === "limit" ? (buy ? p < tradePrice : p > tradePrice) : buy ? p > tradePrice : p < tradePrice;
    if (!valid) {
      return toast.error(
        pendKind === "limit" ? (buy ? "A buy limit must be below the current price." : "A sell limit must be above the current price.") : buy ? "A buy stop must be above the current price." : "A sell stop must be below the current price.",
      );
    }
    // like the chart menu: an order that only adds to the open position must not overwrite the levels already on it
    const newPos = !st.position || st.position.side !== side;
    const sl = newPos && slPts.trim() && Number(slPts) > 0 ? round(buy ? p - Number(slPts) : p + Number(slPts), tradeInst.decimals) : null;
    const tp = newPos && tpPts.trim() && Number(tpPts) > 0 ? round(buy ? p + Number(tpPts) : p - Number(tpPts), tradeInst.decimals) : null;
    apply(placeOrder(st, { side, kind: pendKind, price: round(p, tradeInst.decimals), size, sl, tp, ...tagOrder() }));
    setPendPrice("");
  };

  const onLineClose = (id: string) => {
    const s = stRef.current;
    if (!s) return;
    setDragLv(null);
    if (id === "reverse") return s.position ? apply(reversePosition(s, posPrice, now)) : undefined;
    if (s.orders.some((o) => o.id === id)) return apply(cancelOrder(s, id));
    if (!s.position) return;
    if (id === "entry") apply(closePartial(s, s.position.size, posPrice, now));
    else if (id === "sl") apply(setLevels(s, null, undefined));
    else if (id === "tp") apply(setLevels(s, undefined, null));
  };

  const onLineDrop = (id: string, p: number) => {
    setDragLv(null);
    const s = stRef.current;
    if (!s) return;
    const ord = s.orders.find((o) => o.id === id);
    const lsym = ord ? ord.sym ?? symbol : s.position?.sym ?? symbol;
    const v = round(p, instOf(lsym).decimals);
    const lpx = priceOf(lsym);
    if (ord) {
      const buy = ord.side === "long";
      const ok = ord.kind === "limit" ? (buy ? v < lpx : v > lpx) : buy ? v > lpx : v < lpx;
      if (!ok) return toast.error(`A ${buy ? "buy" : "sell"} ${ord.kind} must be ${(ord.kind === "limit") === buy ? "below" : "above"} the current price.`);
      return apply(moveOrder(s, id, v));
    }
    if (!s.position) return;
    // levels must sit on the right side of the CURRENT price (a stop above entry that locks in profit is fine)
    const err = checkLevels(s.position.side, lpx, id === "sl" ? v : null, id === "tp" ? v : null);
    if (err) return toast.error(err);
    apply(setLevels(s, id === "sl" ? v : undefined, id === "tp" ? v : undefined));
  };

  const finishAndExit = () => {
    setPlaying(false);
    persist();
    setRecs(loadSessionRecs());
    setFocusId(sessionId.current);
    setSaved(loadSessions());
    LIVE = null;
    setView("hub");
    setPhase("setup");
  };

  const removeRec = (id: string) => {
    for (const sy of loadSessionRecs().find((r) => r.id === id)?.symbols ?? []) {
      try { nsSet(`ts-backtest-draw-${id}-${sy}`, "[]"); } catch { /* ignore */ }
    }
    deleteSessionRec(id);
    void deleteSessionBars(id);
    const next = loadSessionRecs();
    setRecs(next);
    if (!next.length) setView("new");
  };
  const editRec = (id: string, patch: { name: string; strategy: string }) => {
    const r = loadSessionRecs().find((x) => x.id === id);
    if (!r) return;
    saveSessionRec({ ...r, name: patch.name, strategy: patch.strategy });
    setRecs(loadSessionRecs());
  };

  // script indicators that compare markets (SMT) need the other instruments' candles for the same period
  const needsList = useMemo(() => [...new Set(indsAll.flatMap((l) => scriptNeeds(l)))], [indsAll]);
  const triedExtra = useRef<Set<string>>(new Set());
  const allBars = useMemo(() => ({ [symbol]: bars, ...store }), [symbol, bars, store]);
  useEffect(() => {
    if (!st || !bars.length) return;
    // one attempt per symbol and data set; a failed attempt is forgotten so enabling the indicator again retries it
    const tk = (sy: string) => `${sy}|${range}|${bars[0].t}`;
    const missing = needsList.filter((sy) => sy !== symbol && !store[sy] && !triedExtra.current.has(tk(sy)));
    if (!missing.length) return;
    missing.forEach((sy) => triedExtra.current.add(tk(sy)));
    void (async () => {
      for (const sy of missing) {
        try {
          const r: Loaded = hasDeepHistory(sy)
            ? await loadDeepSymbol(sy, { agg: baseMin, fromDay: isoDay(bars[0].t + 3 * dayMs), toDay: isoDay(bars[bars.length - 1].t), fineOnly: true })
            : range !== "custom" ? await fetchBars({ data: { symbol: sy, range } }) : ({ ok: false, error: "unsupported" } as const);
          if (r.ok) setStore((m) => ({ ...m, [sy]: r.bars }));
          else { triedExtra.current.delete(tk(sy)); toast.error(`No data for ${instOf(sy).name} — the SMT indicator can't compare against it.`); }
        } catch {
          triedExtra.current.delete(tk(sy));
          toast.error(`Couldn't load ${instOf(sy).name} for the SMT indicator.`);
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsList, st, bars, symbol]);
  const targets = (all: boolean) => (all ? panes.map((_, k) => k) : [active]);

  const changeSymbol = async (sym: string) => {
    setMenu(null);
    if (sym !== symbol && !store[sym]) {
      setLoadingSym(sym);
      try {
        const r =
          range === "custom"
            ? hasDeepHistory(sym)
              ? await loadDeepSymbol(sym, bars.length ? { fromDay: isoDay(bars[0].t), toDay: isoDay(bars[bars.length - 1].t) } : undefined)
              : ({ ok: false, error: "unsupported" } as const)
            : await fetchBars({ data: { symbol: sym, range } });
        if (!r.ok) return toast.error(`No data for ${instOf(sym).name} in this range.`);
        setStore((m) => ({ ...m, [sym]: r.bars }));
        const h = (r as { hist?: Tier[] }).hist;
        if (h?.length) setHist((m) => ({ ...m, [sym]: h }));
        const lt = (r as { later?: Promise<{ hist: Tier[] }> }).later;
        if (lt) void lt.then((x) => { if (x.hist.length) setHist((m) => ({ ...m, [sym]: x.hist })); }).catch(() => {});
      } catch {
        return toast.error("Couldn't load that symbol. Try again.");
      } finally {
        setLoadingSym(null);
      }
    }
    const t = targets(sync.symbol);
    setPanes((ps) => ps.map((x, k) => (t.includes(k) ? { ...x, symbol: sym } : x)));
  };
  const changeTf = (min: number) => {
    if (!Number.isFinite(min) || min < 1) return toast.error("Enter a whole number of minutes.");
    min = Math.round(min);
    if (min < baseMin) return toast.error(`This data is ${baseMin}-minute candles; the smallest interval is ${baseMin}m.`);
    if (min > 60 * 24 * 30) return toast.error("That interval is too large.");
    const t = targets(sync.interval);
    setPanes((ps) => ps.map((x, k) => (t.includes(k) ? { ...x, tfMin: min } : x)));
    setMenu(null);
  };
  const changeLayout = (l: LayoutId) => {
    const n = layoutOf(l).count;
    setLayout(l);
    setIndsAll((a) => { const b = a.slice(); while (b.length < n) b.push(b[0] ?? []); return b; });
    setPanes((ps) => (n <= ps.length ? ps.slice(0, n) : [...ps, ...Array.from({ length: n - ps.length }, (_, k) => ({ id: `p${Date.now().toString(36)}${k}`, symbol, tfMin: ps[0]?.tfMin ?? 5 }))]));
    setActive((a) => Math.min(a, n - 1));
  };
  const activeSym = panes[active]?.symbol ?? symbol;
  const shot = () => {
    const url = refs.current[panes[active]?.id]?.snapshot();
    if (!url) return toast.error("Nothing to capture yet.");
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeSym}-${new Date(now).toISOString().slice(0, 16).replace(/[:T]/g, "-")}.png`;
    a.click();
  };
  const zoomKey = useRef<() => void>(() => {});
  const candleKey = useRef<() => void>(() => {});
  const [zoomPane, setZoomPane] = useState<string | null>(null);
  /** Focus mode (Ctrl+F): only the charts, edge to edge, plus the floating favourite tools. */
  const [focus, setFocus] = useState(false);
  const focusRef = useRef(false);
  focusRef.current = focus;
  useEffect(() => {
    const h = () => { if (!document.fullscreenElement) { setZoomPane(null); setFocus(false); } };
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);
  /** Chart-corner button: maximise this chart (and the browser window). Esc / second click restores. */
  const zoomChart = (id: string) => {
    const on = zoomPane !== id;
    setZoomPane(on ? id : null);
    try {
      if (on && !document.fullscreenElement) void document.documentElement.requestFullscreen();
      else if (!on && document.fullscreenElement) void document.exitFullscreen();
    } catch { /* not supported */ }
  };
  const toggleFullscreen = () => {
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen();
    } catch { /* not supported */ }
  };
  // the whole workspace goes full screen with its layout intact; one single chart is maximised only with its own corner button
  // Ctrl+Space: one step forward (no autoplay). It moves by the replay step picked in the replay bar, never by the chart's own
  // timeframe — on a 1H chart with a 1m step it used to jump a whole hour.
  candleKey.current = () => { const pn = panes[active] ?? panes[0]; stepBy(stepRef.current, 1, pn?.symbol); };
  zoomKey.current = () => {
    if (zoomPane) setZoomPane(null);
    const on = !focus;
    setFocus(on);
    try {
      if (on && !document.fullscreenElement) void document.documentElement.requestFullscreen();
      else if (!on && document.fullscreenElement) void document.exitFullscreen();
    } catch { /* not supported: focus mode still works inside the page */ }
  };

  /* =================================================================== UI */
  const header = (
    <div className="bt-head">
      <span className="bt-head-eye"><FlaskConical className="h-3.5 w-3.5" /> Replay lab</span>
      <h1 className="bt-head-h">Backtest</h1>
      <p className="bt-head-p">Replay the market candle by candle and trade it like it's live.</p>
    </div>
  );

  if (phase === "setup") {
    const total = bars.length;
    const deepPick = source === "market" && range === "custom" && hasDeepHistory(symbol);
    const csvReady = source === "csv" && total >= 60;
    const canStart = !loading && !bgLoad;
    const switchSource = (k: Source) => {
      setSource(k);
      setBars([]); setStore({}); setHist({}); setLoadedLabel(""); setError(null); setStartDate("");
      if (k === "market" && !INSTRUMENTS.some((i) => i.symbol === symbol)) {
        const i = lookup("MNQ=F");
        setSymbol(i.symbol); setOthers([]); setPointValue(i.pointValue); setDecimals(i.decimals);
      }
    };
    return (
      <div className="bt-page mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
        {header}
        {view === "hub" && (
          <>
            <SessionsHub recs={recs} focusId={focusId} nameOf={(r, sy) => INSTRUMENTS.find((i) => i.symbol === sy)?.name ?? r.customs?.[sy]?.name ?? sy}
              onNew={() => setView("new")} onOpen={(id) => void openSession(id)} onDelete={removeRec} onEdit={editRec} />
            {opening && <div className="mt-4 text-center text-[0.78125rem] text-muted-foreground">Opening session…</div>}
            <div className="mt-6">
        {saved.length > 0 && (
          <Card className="dashboard-widget bts-card">
            <div className="bts-head">
              <span>Saved sessions</span>
              <span className="bts-count">{saved.length}</span>
            </div>
            <div className="bts-list">
              {saved.map((s) => {
                const st2 = computeStats(s.trades, s.startBalance);
                const tone = st2.net >= 0 ? "var(--theme-metric-accent)" : "var(--theme-neg-accent)";
                return (
                  <div key={s.id} className="bts-row">
                    <div className="min-w-0 flex-1">
                      <div className="bts-name">{s.name}</div>
                      <div className="bts-meta">{st2.trades} trades<i>·</i>{st2.winRate.toFixed(0)}% win<i>·</i>{new Date(s.savedAt).toLocaleDateString()}</div>
                    </div>
                    <div className="bts-pl" style={{ color: tone }}>{money(st2.net, { signed: true })}</div>
                    <button type="button" aria-label="Delete session" onClick={() => { deleteSession(s.id); setSaved(loadSessions()); }} className="bts-del">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
            </div>
          </>
        )}
        {view === "new" && (
          <>
            {recs.length > 0 && (
              <button type="button" onClick={() => setView("hub")} className="mb-4 inline-flex items-center gap-1.5 text-[0.8125rem] text-muted-foreground transition-colors hover:text-foreground">
                <ArrowLeft className="h-4 w-4" /> My sessions
              </button>
            )}
            <NwPanel>
              <NwSection n={1} title="Session">
                <div className="nw-grid nw-grid-2">
                  <Field label="Name"><input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} placeholder="e.g. MNQ · NY open" className="ctl" aria-label="New session name" /></Field>
                  <Field label="Strategy (optional)"><input value={newStrategy} onChange={(e) => setNewStrategy(e.target.value)} maxLength={80} placeholder="e.g. Liquidity sweep + FVG" className="ctl" aria-label="Strategy" /></Field>
                </div>
              </NwSection>

              <NwSection n={2} title="Market" aside={
                <button type="button" className="nw-link" onClick={() => switchSource(source === "market" ? "csv" : "market")} disabled={loading}>
                  {source === "market" ? "Use my own CSV" : "Use market data"}
                </button>
              }>
                {source === "market" ? (
                  <div className="nw-grid nw-grid-2">
                    <div className="min-w-0">
                      <NwLabel>Instruments</NwLabel>
                      <div className="bt-chips">
                        {[symbol, ...others].map((sy, k) => (
                          <span key={sy} className="bt-chip">
                            {lookup(sy).name}
                            {[symbol, ...others].length > 1 && <button type="button" aria-label={`Remove ${lookup(sy).name}`} onClick={() => togglePick(lookup(sy))}><X className="h-3.5 w-3.5" /></button>}
                          </span>
                        ))}
                        <button type="button" className="bt-chip bt-chip-add" aria-label="Add instruments" onClick={() => setPicker({ mode: "setup", seed: "" })}><Plus className="h-3.5 w-3.5" /> Add</button>
                      </div>
                    </div>
                    <div className="min-w-0">
                      <NwLabel>Start date</NwLabel>
                      {deepPick ? (
                        <StartDatePicker quick={false} value={startDate || deepFrom} disabled={loading} min={DATABENTO_MIN_DATE} max={isoDay(dayNum(deepTo) - 3 * dayMs)} onChange={(v) => setStartDate(v)} />
                      ) : (
                        <div className="nw-hint">Forex: the latest 4 weeks of 1-minute candles</div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="nw-row" style={{ alignItems: "center" }}>
                    <input ref={fileRef} type="file" accept=".csv,.txt,text/csv" className="hidden" onChange={(e) => { void onCsv(e.target.files?.[0]); e.target.value = ""; }} />
                    <div className="min-w-0 text-[0.8125rem]">{csvReady ? <><b className="font-semibold">{loadedLabel}</b></> : <span className="text-muted-foreground">Any OHLC export (TradingView, Dukascopy, MT4/MT5…). Stays in your browser.</span>}</div>
                    <button type="button" onClick={() => fileRef.current?.click()} className="nw-go nw-go-ghost">
                      <Upload className="h-4 w-4" /> {csvReady ? "Replace file" : "Choose CSV file"}
                    </button>
                  </div>
                )}
              </NwSection>

              <NwSection n={3} title="Account">
                <div className="nw-grid nw-grid-4">
                  <Field label="Starting balance"><input type="number" min={100} value={balance} onChange={(e) => setBalance(Number(e.target.value))} className="ctl" /></Field>
                  {source === "csv" && <Field label="$ per 1.0 move"><input type="number" min={0.0001} step="any" value={pointValue} onChange={(e) => setPointValue(Number(e.target.value))} className="ctl" /></Field>}
                  {source === "csv" && <Field label="Commission / side"><input type="number" min={0} step="any" value={commission} onChange={(e) => setCommission(Number(e.target.value))} className="ctl" /></Field>}
                  {source === "csv" && <Field label="Price decimals"><input type="number" min={0} max={6} value={decimals} onChange={(e) => setDecimals(Math.max(0, Math.min(6, Number(e.target.value))))} className="ctl" /></Field>}
                </div>
                <div className="nw-sub">
                  <div className="flex items-center gap-3">
                    <div className="flex-1">
                      <div className="text-[0.84375rem] font-semibold">Prop firm rules</div>
                      <div className="text-[0.75rem] text-muted-foreground">Profit target, max loss and daily loss limit.</div>
                    </div>
                    <NwSwitch label="Prop firm rules" on={rules.enabled} onClick={() => setRules((r) => ({ ...r, enabled: !r.enabled }))} />
                  </div>
                  {rules.enabled && (
                    <div className="nw-rules">
                      <FirmRulesPicker rules={rules} setRules={setRules} balance={balance} setBalance={setBalance}>
                      <div className="nw-grid nw-grid-3">
                        <NwField label="Profit target ($)"><input type="number" min={0} step="any" value={rules.target} onChange={(e) => setRules((r) => ({ ...r, target: Math.max(0, Number(e.target.value)), preset: "custom" }))} className="ctl" /></NwField>
                        <NwField label="Max loss ($)"><input type="number" min={1} step="any" value={rules.maxLoss} onChange={(e) => setRules((r) => ({ ...r, maxLoss: Math.max(1, Number(e.target.value)), preset: "custom" }))} className="ctl" /></NwField>
                        <NwField label="Loss type">
                          <select className="ctl" aria-label="Max loss type" value={rules.trail} onChange={(e) => setRules((r) => ({ ...r, trail: e.target.value as PropRules["trail"], preset: "custom" }))}>
                            <option value="eod">Trailing · end of day</option>
                            <option value="intraday">Trailing · intraday</option>
                            <option value="static">Static</option>
                          </select>
                        </NwField>
                        <NwField label="Daily limit ($, 0 = off)"><input type="number" min={0} step="any" value={rules.dll} onChange={(e) => setRules((r) => ({ ...r, dll: Math.max(0, Number(e.target.value)), preset: "custom" }))} className="ctl" /></NwField>
                        <NwField label="When hit">
                          <select className="ctl" aria-label="Daily loss action" value={rules.dllAction} onChange={(e) => setRules((r) => ({ ...r, dllAction: e.target.value as PropRules["dllAction"], preset: "custom" }))}>
                            <option value="lock">Lock for the day</option>
                            <option value="fail">Fail the account</option>
                          </select>
                        </NwField>
                      </div>
                      </FirmRulesPicker>
                      <details className="nw-more">
                        <summary>More options</summary>
                        <div className="nw-grid nw-grid-3">
                          <NwField label="Max contracts (0 = off)"><input type="number" min={0} step={1} value={rules.maxContracts} onChange={(e) => setRules((r) => ({ ...r, maxContracts: Math.max(0, Number(e.target.value)), preset: "custom" }))} className="ctl" /></NwField>
                          <NwField label="Trail stops at start">
                            <select className="ctl" aria-label="Lock trailing" disabled={rules.trail === "static"} value={rules.lock ? "yes" : "no"} onChange={(e) => setRules((r) => ({ ...r, lock: e.target.value === "yes", preset: "custom" }))}>
                              <option value="yes">Yes</option>
                              <option value="no">No</option>
                            </select>
                          </NwField>
                          <NwField label="After pass / fail">
                            <select className="ctl" aria-label="After attempt ends" value={rules.autoRestart ? rules.restartSkip : "stop"} onChange={(e) => setRules((r) => (e.target.value === "stop" ? { ...r, autoRestart: false } : { ...r, autoRestart: true, restartSkip: e.target.value as PropRules["restartSkip"] }))}>
                              <option value="stop">Stop trading</option>
                              <option value="none">Restart here</option>
                              <option value="day">Next trading day</option>
                              <option value="week">Next Monday</option>
                            </select>
                          </NwField>
                        </div>
                        <p className="nw-note">Presets are approximate: edit the numbers to match your firm. The trading day resets at 17:00 New York; if one candle hits both your floor and target, the loss counts first.</p>
                      </details>
                    </div>
                      )}
                </div>
              </NwSection>

              <div className="nw-foot">
                <span className={error && !loading && !bgLoad ? "min-w-0 flex-1 text-[0.78125rem]" : "text-[0.75rem] text-muted-foreground"} style={error && !loading && !bgLoad ? { color: "var(--destructive)" } : undefined}>{bgLoad ? "Your candles are still loading: the replay opens by itself when they are ready." : loading ? `Loading candles${loadProg ? ` · ${loadProg}` : ""}…` : error ?? ""}</span>
                <button type="button" onClick={() => void go()} disabled={!canStart} className="nw-go btn-3d btn-3d-ring">
                  <Play className="h-4 w-4" /> {loading ? "Loading candles…" : "Start replay"}
                </button>
              </div>
            </NwPanel>
            <LibraryPanel />
          </>
        )}
        {picker?.mode === "setup" && <SymbolSearch mode="multi" selected={[symbol, ...others]} primary={symbol} seed={picker.seed} customs={customs} onPick={togglePick} onClose={() => setPicker(null)} />}
        <Styles />
        <NwStyles />
      </div>
    );
  }

  /* ---------------------------------------------------------------- replay */
  const atEnd = cur >= bars.length - 1;
  const net = st ? st.closed.reduce((a, t) => a + t.net, 0) : 0;
  const lay = layoutOf(layout);
  const colF = split[layout]?.c?.length === lay.colsF.length ? split[layout].c : (() => { const t = lay.colsF.reduce((a, b) => a + b, 0); return lay.colsF.map((v) => v / t); })();
  const rowF = split[layout]?.r?.length === lay.rowsF.length ? split[layout].r : (() => { const t = lay.rowsF.reduce((a, b) => a + b, 0); return lay.rowsF.map((v) => v / t); })();
  const colsCss = colF.map((f) => `minmax(0,${f}fr)`).join(" ");
  const rowsCss = rowF.map((f) => `minmax(0,${f}fr)`).join(" ");
  const showDivs = !zoomPane && panes.length >= lay.count;
  const startDiv = (axis: "c" | "r", i: number) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = gridRef.current; if (!el) return;
    const rect = el.getBoundingClientRect();
    const arr = (axis === "c" ? colF : rowF).slice();
    const before = arr.slice(0, i).reduce((x, y) => x + y, 0);
    const pair = arr[i] + arr[i + 1];
    const MIN = 0.12;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragDiv(true);
    const move = (ev: PointerEvent) => {
      const pos = axis === "c" ? (ev.clientX - rect.left) / rect.width : (ev.clientY - rect.top) / rect.height;
      const a = Math.min(pair - MIN, Math.max(MIN, pos - before));
      const next = arr.slice(); next[i] = a; next[i + 1] = pair - a;
      setSplit((sp) => ({ ...sp, [layout]: { c: axis === "c" ? next : colF, r: axis === "r" ? next : rowF } }));
    };
    const up = () => { setDragDiv(false); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  };
  const resetDiv = () => setSplit((sp) => { const n = { ...sp }; delete n[layout]; return n; });
  const cur0 = panes[active];
  const tfChoices = TIMEFRAMES.filter((t) => t.min >= baseMin);
  const stop = (e: React.PointerEvent) => e.stopPropagation();
  const toolList = [
    [null, MousePointer2, "Cursor"],
    ["hline", Minus, "Horizontal line"],
    ["trend", TrendingUp, "Trend line"],
    ["ray", ArrowUpRight, "Ray"],
    ["rect", Square, "Rectangle"],
    ["fib", AlignJustify, "Fib retracement"],
    ["measure", Ruler, "Measure"],
    ["text", Type, "Text"],
  ] as const;
  const objs = drawMap[activeSym] ?? [];
  const KIND_NAME: Record<string, string> = Object.fromEntries(Object.entries(TOOL_META).map(([k, v]) => [k, v.name]));
  const selD = selId ? objs.find((d) => d.id === selId) ?? null : null;
  const progress = bars.length > startIdx + 1 ? (cur - startIdx) / (bars.length - 1 - startIdx) : 0;

  const ticket = (
    <>
      {(() => {
        const pv = st ? propView(st, posPrice) : null;
        if (!pv || !st) return null;
        const col = pv.status === "failed" ? "#ff6b6b" : pv.status === "passed" ? "#51e08a" : pv.status === "locked" ? "#ffb04d" : null;
        const r = st.settings.rules!;
        const pct = pv.target > 0 ? Math.max(0, Math.min(100, (pv.profit / pv.target) * 100)) : 0;
        const room = Math.max(0, Math.min(100, (pv.cushion / r.maxLoss) * 100));
        const row = (k: string, v: string, c?: string) => (
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78125rem", padding: "0.1875rem 0" }}><span style={{ opacity: 0.65 }}>{k}</span><span className="metric-num" style={{ color: c }}>{v}</span></div>
        );
        return (
          <div className="bt-sec">
            <div className="bt-sec-h"><span>Prop rules</span>
              <span style={{ fontSize: "0.6875rem", padding: "2px 0.5rem", borderRadius: 99, background: col ? `${col}22` : "rgba(255,255,255,.08)", color: col ?? "inherit", fontWeight: 600, textTransform: "uppercase", letterSpacing: ".06em" }}>{pv.status === "active" ? "Active" : pv.status}</span>
            </div>
            {pv.reason && col && <div style={{ fontSize: "0.75rem", color: col, margin: "0.375rem 0 2px" }}>{pv.reason}</div>}
            {(st.attempts?.length ?? 0) > 0 && (
              <div style={{ margin: "0.375rem 0 0.5rem", padding: "0.5rem 0.625rem", borderRadius: 9, background: "rgba(255,255,255,.04)" }}>
                <div style={{ fontSize: "0.71875rem", opacity: 0.7, marginBottom: 4 }}>
                  Attempt {(st.attempts?.length ?? 0) + 1} · {st.attempts!.filter((a) => a.result === "passed").length} passed · {st.attempts!.filter((a) => a.result === "failed").length} failed
                </div>
                {st.attempts!.slice(-4).map((a) => (
                  <div key={a.n} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.71875rem", padding: "1px 0" }}>
                    <span style={{ color: a.result === "passed" ? "#51e08a" : "#ff6b6b" }}>#{a.n} {a.result}</span>
                    <span className="metric-num" style={{ opacity: 0.75 }}>{new Date(a.from).toLocaleDateString()} → {new Date(a.to).toLocaleDateString()} · {money(a.profit, { signed: true })}</span>
                  </div>
                ))}
              </div>
            )}
            {row("Equity", money(pv.equity))}
            {row(r.trail === "static" ? "Loss floor (static)" : "Loss floor (trailing)", money(pv.floor))}
            {row("Room to floor", money(pv.cushion), pv.cushion < r.maxLoss * 0.25 ? "#ff6b6b" : undefined)}
            <div style={{ height: 4, borderRadius: 4, background: "rgba(255,255,255,.08)", margin: "0.25rem 0 0.5rem" }}><div style={{ width: `${room}%`, height: "100%", borderRadius: 4, background: room < 25 ? "#ff6b6b" : "#4f8dff" }} /></div>
            {r.dll > 0 && row("Daily P&L", `${money(pv.dayPnl, { signed: true })} / −${money(r.dll)}`, pv.dayPnl < 0 ? "#ff9f6b" : undefined)}
            {r.dll > 0 && pv.dllLeft != null && row("Left today", money(Math.max(0, pv.dllLeft)))}
            {pv.target > 0 && (
              <>
                {row("Profit", `${money(pv.profit, { signed: true })} / ${money(pv.target)}`, pv.profit >= pv.target ? "#51e08a" : undefined)}
                <div style={{ height: 4, borderRadius: 4, background: "rgba(255,255,255,.08)", margin: "0.25rem 0 2px" }}><div style={{ width: `${pct}%`, height: "100%", borderRadius: 4, background: "#51e08a" }} /></div>
              </>
            )}
          </div>
        );
      })()}
      <div className="bt-sec">
        <div className="bt-sec-h"><span>Order{panes.length > 1 || tradeSym !== symbol ? <span style={{ opacity: 0.6, fontWeight: 500 }}> · {tradeInst.name}</span> : null}</span><span className="metric-num">{tradePrice.toFixed(tradeInst.decimals)}</span></div>
        <div className="bt-grid3">
          <Field label="Size"><input type="number" min={0} step="any" value={size} onChange={(e) => setSize(Number(e.target.value))} className="ctl" /></Field>
          <Field label="SL (pts)"><input type="number" min={0} step="any" value={slPts} onChange={(e) => setSlPts(e.target.value)} placeholder="—" className="ctl" /></Field>
          <Field label="TP (pts)"><input type="number" min={0} step="any" value={tpPts} onChange={(e) => setTpPts(e.target.value)} placeholder="—" className="ctl" /></Field>
        </div>
        <div className="bt-grid2" style={{ marginTop: 12 }}>
          <button type="button" onClick={() => submit("long")} className="btn-buy">Buy</button>
          <button type="button" onClick={() => submit("short")} className="btn-sell">Sell</button>
        </div>
      </div>
      <div className="bt-sec">
        <div className="bt-cap2">Pending order</div>
        <div style={{ display: "grid", gridTemplateColumns: "5.5rem 1fr", gap: 8 }}>
          <select value={pendKind} onChange={(e) => setPendKind(e.target.value as "limit" | "stop")} className="ctl" aria-label="Order type">
            <option value="limit">Limit</option>
            <option value="stop">Stop</option>
          </select>
          <input type="number" step="any" value={pendPrice} onChange={(e) => setPendPrice(e.target.value)} placeholder="Price" className="ctl" />
        </div>
        <div className="bt-grid2" style={{ marginTop: 8 }}>
          <button type="button" onClick={() => submitPending("long")} className="btn-ghost-buy">Buy {pendKind}</button>
          <button type="button" onClick={() => submitPending("short")} className="btn-ghost-sell">Sell {pendKind}</button>
        </div>
        {st?.orders.map((o) => (
          <div key={o.id} className="bt-orow">
            <span>{o.side === "long" ? "Buy" : "Sell"} {o.kind} @ <span className="metric-num">{o.price.toFixed(inst.decimals)}</span></span>
            <button type="button" onClick={() => apply(cancelOrder(st, o.id))}>Cancel</button>
          </div>
        ))}
      </div>
      {pos && st && (
        <div className="bt-sec">
          <div className="bt-sec-h">
            <span>{pos.side === "long" ? "Long" : "Short"} · {pos.size}</span>
            <span className={cn("metric-num", live >= 0 ? "text-primary" : "text-destructive")} style={{ fontSize: "1.25rem", fontWeight: 700 }}>{money(live, { signed: true })}</span>
          </div>
          <div style={{ fontSize: "0.75rem", opacity: 0.7, marginTop: 4 }}>
            Entry <span className="metric-num">{pos.entry.toFixed(posInst.decimals)}</span>
            {pos.sl != null && <> · SL <span className="metric-num">{pos.sl.toFixed(posInst.decimals)}</span></>}
            {pos.tp != null && <> · TP <span className="metric-num">{pos.tp.toFixed(posInst.decimals)}</span></>}
          </div>
          <div className="bt-grid2" style={{ marginTop: 12 }}>
            <button type="button" className="btn-ghost" onClick={() => apply(closePartial(st, pos.size, posPrice, now))}>Close all</button>
            <button type="button" className="btn-ghost" onClick={() => {
              const err = checkLevels(pos.side, posPrice, pos.entry, null);
              if (err) return toast.error("Price hasn't moved far enough to lock break-even.");
              apply(setLevels(st, pos.entry, undefined));
            }}>SL to break-even</button>
          </div>
          <div className="bt-cap2" style={{ marginTop: 12 }}>Partial close</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
            {[0.25, 0.5, 0.75].map((f) => (
              <button key={f} type="button" className="btn-ghost" aria-label={`Close ${f * 100}%`} onClick={() => closeFraction(f)}>{f * 100}%</button>
            ))}
            <button type="button" className="btn-ghost" aria-label="Reverse position" onClick={() => apply(reversePosition(st, posPrice, now))}>Flip</button>
          </div>
          <div style={{ fontSize: "0.71875rem", opacity: 0.6, marginTop: 8 }}>Buy/Sell with the Size box also scales in or out (opposite side reduces, more than you hold reverses).</div>
        </div>
      )}
    </>
  );

  const journal = (
    <>
      <div className="bt-sec">
        <div className="bt-sec-h">
          <span>Session</span>
          <span className={cn("metric-num", net >= 0 ? "text-primary" : "text-destructive")}>{money(net, { signed: true })}</span>
        </div>
        {stats && (
          <div className="bt-grid3" style={{ marginTop: 12, rowGap: 12 }}>
            <Stat label="Trades" v={String(stats.trades)} />
            <Stat label="Win rate" v={stats.trades ? `${stats.winRate.toFixed(0)}%` : "—"} />
            <Stat label="Avg R" v={stats.avgR != null ? `${stats.avgR.toFixed(2)}R` : "—"} />
            <Stat label="Profit factor" v={stats.profitFactor != null ? stats.profitFactor.toFixed(2) : "—"} />
            <Stat label="Max DD" v={stats.trades ? money(stats.maxDrawdown) : "—"} />
            <Stat label="Best" v={stats.trades ? money(stats.best, { signed: true }) : "—"} />
          </div>
        )}
        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <input value={sessionName} onChange={(e) => setSessionName(e.target.value)} placeholder="Session name" className="ctl" aria-label="Session name" />
          <span style={{ flexShrink: 0, alignSelf: "center", fontSize: "0.71875rem", opacity: 0.55 }} title="Your session saves automatically">Autosaved</span>
        </div>
      </div>
      <div className="bt-sec">
        <div className="bt-cap2">Trades</div>
        {(!st || st.closed.length === 0) && <div style={{ fontSize: "0.78125rem", opacity: 0.6 }}>No closed trades yet.</div>}
        {st && [...st.closed].reverse().map((t, i) => (
          <div key={t.id} className="bt-trade">
            <span style={{ opacity: 0.55, width: 22 }}>{st.closed.length - i}</span>
            <span style={{ flex: 1 }}>{t.side === "long" ? "Long" : "Short"} {t.size}{t.partial ? " (partial)" : ""} · <span className="metric-num">{t.entry.toFixed(instOf(t.sym ?? symbol).decimals)} → {t.exit.toFixed(instOf(t.sym ?? symbol).decimals)}</span></span>
            <span className={cn("metric-num", t.net >= 0 ? "text-primary" : "text-destructive")} style={{ fontWeight: 600 }}>{money(t.net, { signed: true })}</span>
            <span style={{ opacity: 0.55, width: 30, textAlign: "right", fontSize: "0.65625rem", textTransform: "uppercase" }}>{t.reason}</span>
          </div>
        ))}
      </div>
    </>
  );

  const objectsPanel = (
    <div className="bt-sec">
      <div className="bt-sec-h"><span>Object tree</span><span style={{ fontSize: "0.75rem", opacity: 0.6 }}>{instOf(activeSym).name}</span></div>
      {objs.length === 0 && <div style={{ fontSize: "0.78125rem", opacity: 0.6, marginTop: 10 }}>No drawings on this chart yet. Pick a tool on the left and drag on the chart.</div>}
      {objs.map((d) => (
        <div key={d.id} className="bt-orow" style={{ cursor: "pointer" }} onClick={() => refs.current[cur0?.id]?.selectById(d.id)}>
          <span>{KIND_NAME[d.kind]}{d.text ? ` · ${d.text}` : ""} <span className="metric-num" style={{ opacity: 0.6 }}>@ {d.a.p.toFixed(instOf(activeSym).decimals)}</span></span>
          <button type="button" aria-label={`Delete ${KIND_NAME[d.kind]}`} onClick={(e) => { e.stopPropagation(); changeDrawings(activeSym, objs.filter((x) => x.id !== d.id)); }}><Trash2 className="h-4 w-4" /></button>
        </div>
      ))}
    </div>
  );

  // Rendered into <body>: an ancestor with a transform/filter (page transitions) would otherwise
  // become the containing block of this position:fixed layer and squash it.
  const workspace = (
    <div className="bt-ws" data-bt-workspace data-focus={focus ? "1" : undefined}>
      {/* ------------------------------------------------------------ top bar */}
      <div className="bt-top">
        <button type="button" className="bt-tbtn" onClick={finishAndExit} aria-label="Exit replay" title="Exit replay"><ArrowLeft className="h-5 w-5" /></button>
        <div className="bt-sep" />

        <button type="button" className="bt-tbtn" aria-label="Change symbol" onClick={() => setPicker({ mode: "pane", seed: "" })}>
          <span className="bt-symname" style={{ fontWeight: 600 }}>{instOf(activeSym).name}</span>
          {loadingSym && <span style={{ fontSize: "0.6875rem", opacity: 0.6 }}>loading…</span>}
          <ChevronDown className="h-4 w-4" style={{ opacity: 0.6 }} />
        </button>

        {tfChoices.filter((t) => favTf.includes(t.min)).map((t) => (
          <button key={t.id} type="button" className="bt-tbtn bt-hide-sm" aria-label={`Interval ${t.id}`} aria-pressed={cur0?.tfMin === t.min} onClick={() => changeTf(t.min)}
            style={{ fontWeight: 600, padding: "0 0.5rem", ...(cur0?.tfMin === t.min ? { background: "rgba(255,255,255,.12)" } : {}) }}>
            {t.id === "1D" ? "D" : t.id === "1W" ? "W" : t.id === "1M" ? "M" : t.id}
          </button>
        ))}
        <div style={{ position: "relative" }} onPointerDown={stop}>
          <button type="button" className="bt-tbtn" aria-label="Change interval" aria-expanded={menu === "tf"} onClick={() => setMenu(menu === "tf" ? null : "tf")}>
            <span style={{ fontWeight: 600 }}>{tfLabel(cur0?.tfMin ?? 5)}</span>
            <ChevronDown className="h-4 w-4" style={{ opacity: 0.6 }} />
          </button>
          {menu === "tf" && (
            <div className="bt-menu" style={{ width: 200 }}>
              {tfChoices.map((t) => (
                <button key={t.id} type="button" className="bt-mitem" aria-label={`Interval ${t.id}`} onClick={() => changeTf(t.min)}>
                  <span style={{ flex: 1 }}>{t.id}</span>
                  {cur0?.tfMin === t.min && <Check className="h-4 w-4" />}
                  <span role="button" aria-label={favTf.includes(t.min) ? `Remove ${t.id} from favourites` : `Add ${t.id} to favourites`} title="Show in the top bar"
                    onClick={(e) => { e.stopPropagation(); toggleFavTf(t.min); }}
                    style={{ marginLeft: 8, fontSize: "0.9375rem", lineHeight: 1, color: favTf.includes(t.min) ? "#f5c542" : "rgba(255,255,255,.35)" }}>
                    {favTf.includes(t.min) ? "★" : "☆"}
                  </span>
                </button>
              ))}
              <form className="bt-mcustom" onSubmit={(e) => { e.preventDefault(); changeTf(Number((e.currentTarget.elements.namedItem("m") as HTMLInputElement).value)); }}>
                <input name="m" type="number" min={1} placeholder="Custom (min)" aria-label="Custom interval in minutes" />
                <button type="submit" className="btn-ghost">Set</button>
              </form>
            </div>
          )}
        </div>
        <div className="bt-sep" />

        <button type="button" className="bt-tbtn" onClick={() => setIndOpen(true)} aria-label="Indicators">
          <Layers className="h-4 w-4" /> <span className="bt-hide-sm">Indicators</span>{inds.filter((i) => i.on).length > 0 && <span className="bt-badge">{inds.filter((i) => i.on).length}</span>}
        </button>

        <div style={{ position: "relative" }} onPointerDown={stop}>
          <button type="button" className="bt-tbtn" aria-label="Chart layout" aria-expanded={menu === "layout"} onClick={() => setMenu(menu === "layout" ? null : "layout")}>
            <LayoutIcon id={layout} size={22} /> <ChevronDown className="h-4 w-4" style={{ opacity: 0.6 }} />
          </button>
          {menu === "layout" && (
            <div className="bt-menu" style={{ padding: 8 }}>
              <LayoutMenu layout={layout} onLayout={changeLayout} sync={sync} onSync={setSync} />
            </div>
          )}
        </div>

        <div style={{ position: "relative" }} onPointerDown={stop}>
          <button type="button" className="bt-tbtn" aria-label="Time zone" title="Chart time zone" aria-expanded={menu === "tz"} onClick={() => setMenu(menu === "tz" ? null : "tz")}>
            <Clock className="h-4 w-4" /> <span className="metric-num bt-plain" style={{ fontSize: "0.75rem" }}>{tzLabel(cstyle.tz || "local", now || Date.now())}</span>
          </button>
          {menu === "tz" && (
            <div className="bt-menu" style={{ padding: 6, maxHeight: 360, overflowY: "auto" }}>
              {TZ_LIST.map((z) => (
                <button key={z.id} type="button" className="bt-mitem" aria-selected={(cstyle.tz || "local") === z.id} onClick={() => { setCstyle({ ...cstyle, tz: z.id }); setMenu(null); }}>
                  <span style={{ flex: 1 }}>{z.name}</span>
                  <span className="metric-num" style={{ opacity: 0.55, fontSize: "0.71875rem" }}>{tzLabel(z.id, now || Date.now())}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="bt-sep" />
        <button type="button" className="bt-tbtn" onClick={undo} aria-label="Undo" title="Undo (Ctrl+Z)"><Undo2 className="h-4 w-4" /></button>
        <button type="button" className="bt-tbtn" onClick={redo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Redo2 className="h-4 w-4" /></button>

        <div style={{ flex: 1 }} />
        <div className="bt-clock metric-num bt-plain">{fmtDT(now)} <span style={{ opacity: 0.55 }}>{tzLabel(cstyle.tz || "local", now)}</span></div>
        <button type="button" className="bt-tbtn" onClick={shot} aria-label="Screenshot" title="Save screenshot"><Camera className="h-4 w-4" /></button>
        <button type="button" className="bt-tbtn" onClick={toggleFullscreen} aria-label="Fullscreen" title="Fullscreen"><Maximize className="h-4 w-4" /></button>
      </div>

      {/* ---------------------------------------------------------- workspace */}
      <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
        <DrawToolbar tool={tool} onTool={setTool} magnet={magnet} onMagnet={setMagnet} locked={locked} onLocked={setLocked} hidden={hideDraw} onHidden={setHideDraw}
          hasObjects={objs.length > 0} compact={focus} onClear={() => { changeDrawings(activeSym, []); setSelId(null); setHasSel(false); }} />

        <div style={{ flex: 1, minWidth: 0, position: "relative", display: "flex" }}>
        {selD && !hideDraw && (
          <div className="bt-style-wrap">
            <DrawStyleBar d={selD}
              onChange={(patch) => { const nx = { ...selD, ...patch }; rememberDrawStyle(nx); changeDrawings(activeSym, objs.map((x) => (x.id === selD.id ? nx : x))); }}
              onDelete={() => { refs.current[cur0?.id]?.deleteSelected(); setSelId(null); setHasSel(false); }}
              onClone={() => {
                const shift = (cur0?.tfMin ?? 5) * 60_000 * 3;
                const q = (pt: { t: number; p: number } | undefined) => (pt ? { t: pt.t + shift, p: pt.p } : undefined);
                const nd = { ...selD, id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, a: q(selD.a)!, b: q(selD.b), c: q(selD.c), pts: selD.pts?.map((pt) => q(pt)!) };
                changeDrawings(activeSym, [...objs, nd]);
                refs.current[cur0?.id]?.selectById(nd.id);
              }} />
          </div>
        )}
        <div className="bt-grid" ref={gridRef} style={{ gridTemplateColumns: colsCss, gridTemplateRows: rowsCss, position: "relative", userSelect: dragDiv ? "none" : undefined }}>
          {panes.slice(0, lay.count).map((pn, k) => {
            const pi = instOf(pn.symbol);
            const cell = lay.cells[k] ? { row: `${lay.cells[k][1] + 1} / span ${lay.cells[k][3]}`, col: `${lay.cells[k][0] + 1} / span ${lay.cells[k][2]}` } : undefined;
            const zoomed = zoomPane === pn.id;
            if (zoomPane && !zoomed && panes.slice(0, lay.count).some((x) => x.id === zoomPane)) return null;
            return (
              <div key={pn.id} style={{ gridRow: zoomed ? "1 / -1" : cell?.row, gridColumn: zoomed ? "1 / -1" : cell?.col, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", position: "relative" }}>
                <button type="button" className="bt-zoom" aria-label={zoomed ? "Exit full screen" : "Full screen chart"} title={zoomed ? "Exit full screen (Esc)" : "Full screen chart"} onClick={() => zoomChart(pn.id)}>
                  {zoomed ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
                <ChartPane
                  ref={(h) => { refs.current[pn.id] = h; }}
                  name={pi.name}
                  decimals={pi.decimals}
                  bars={barsOf(pn.symbol)}
                  hist={hist[pn.symbol]}
                  back={(() => { const bk = back[`${pn.symbol}#${backAgg(pn.tfMin)}`]; const bb = barsOf(pn.symbol); return bk && bb?.length && bk.t0 === bb[0].t ? bk.bars : undefined; })()}
                  loadingBack={backBusy === pn.symbol}
                  onNeedBack={extendable ? loadBack : undefined}
                  nowT={now}
                  tfMin={pn.tfMin}
                  inds={indsAll[k] ?? indsAll[0] ?? []}
                  onInds={(next) => setIndsAt(k, next)}
                  onEditInd={(id) => { setActive(k); setIndEdit(id); setIndOpen(true); }}
                  companions={allBars}
                  symbol={pn.symbol}
                  style={cstyle}
                  active={k === active}
                  multi={panes.length > 1}
                  syncCross={sync.crosshair && panes.length > 1}
                  tool={tool}
                  magnet={magnet}
                  locked={locked}
                  hidden={hideDraw}
                  drawings={drawMap[pn.symbol] ?? []}
                  lines={linesBySym[pn.symbol] ?? NO_LINES}
                  marks={marksBySym[pn.symbol]}
                  onActivate={() => { if (k !== active) { setActive(k); setHasSel(false); setSelId(null); } }}
                  onDrawings={(next) => changeDrawings(pn.symbol, next)}
                  onToolDone={() => { setTool(null); setHasSel(!!refs.current[pn.id]?.hasSelection()); }}
                  onSelect={(id) => { setHasSel(!!id); setSelId(id); }}
                  onLineDrag={(id, p) => setDragLv({ id, price: p })}
                  onLineDrop={onLineDrop}
                  onLineClose={onLineClose}
                  onContext={(x, y, pr, did) => { setActive(k); if (did) { setCtxMenu(null); setDctx({ x, y, id: did }); } else { setDctx(null); setCtxMenu({ x, y, price: pr }); } }}
                />
              </div>
            );
          })}
          {showDivs && dividerSegments(lay, "c").map((sg) => {
            const pos = colF.slice(0, sg.i + 1).reduce((x, y) => x + y, 0);
            const t0 = rowF.slice(0, sg.from).reduce((x, y) => x + y, 0), t1 = rowF.slice(0, sg.to).reduce((x, y) => x + y, 0);
            return <div key={`vd${sg.i}-${sg.from}`} className="bt-div bt-div-c" role="separator" aria-orientation="vertical" title="Drag to resize · double-click to reset" style={{ left: `${pos * 100}%`, top: `${t0 * 100}%`, height: `${(t1 - t0) * 100}%` }} data-on={dragDiv || undefined} onPointerDown={startDiv("c", sg.i)} onDoubleClick={resetDiv} />;
          })}
          {showDivs && dividerSegments(lay, "r").map((sg) => {
            const pos = rowF.slice(0, sg.i + 1).reduce((x, y) => x + y, 0);
            const l0 = colF.slice(0, sg.from).reduce((x, y) => x + y, 0), l1 = colF.slice(0, sg.to).reduce((x, y) => x + y, 0);
            return <div key={`hd${sg.i}-${sg.from}`} className="bt-div bt-div-r" role="separator" aria-orientation="horizontal" title="Drag to resize · double-click to reset" style={{ top: `${pos * 100}%`, left: `${l0 * 100}%`, width: `${(l1 - l0) * 100}%` }} data-on={dragDiv || undefined} onPointerDown={startDiv("r", sg.i)} onDoubleClick={resetDiv} />;
          })}
        </div>
        </div>

        {panel && (
          <div className="bt-panel" role="region" aria-label={panel === "order" ? "Order" : panel === "journal" ? "Realm" : "Object tree"}>
            <div className="bt-panel-h">
              <span>{panel === "order" ? "Order" : panel === "journal" ? "Realm" : "Object tree"}</span>
              <button type="button" className="bt-tbtn" aria-label="Close panel" onClick={() => setPanel(null)}><Plus className="h-4 w-4" style={{ transform: "rotate(45deg)" }} /></button>
            </div>
            <div style={{ overflowY: "auto", flex: 1 }}>
              {panel === "order" ? ticket : panel === "journal" ? journal : objectsPanel}
            </div>
          </div>
        )}

        <div className="bt-rail">
          {([
            ["journal", NotebookPen, "Realm"],
          ] as const).map(([k, Ico, label]) => (
            <button key={k} type="button" aria-label={label} aria-pressed={panel === k} className="bt-rbtn" onClick={() => setPanel(panel === k ? null : k)}>
              <Ico className="h-5 w-5" /><span>{label}</span>
            </button>
          ))}
          <div style={{ flex: 1 }} />
          <button type="button" aria-label="Chart settings" title="Chart settings" className="bt-rbtn" onClick={() => setEditChart(true)}><Settings className="h-5 w-5" /><span>Style</span></button>
        </div>
      </div>

      <ReplayBar playing={playing} atEnd={atEnd} onPlay={() => { if (!atEnd) setPlaying((p) => !p); }} onForward={() => stepBy(stepMin)}
        speed={speed} onSpeed={setSpeed} stepMin={stepMin} onStep={setStepMin} note={extState === "loading" ? "Loading next period…" : undefined} />

      {/* ------------------------------------------------------------ bottom */}
      <div className="bt-bottom">
        <button type="button" onClick={() => submit("long")} className="bt-buy" aria-label="Buy at market">Buy</button>
        <button type="button" onClick={() => submit("short")} className="bt-sell" aria-label="Sell at market">Sell</button>
        <input type="number" min={0} step="any" value={size} onChange={(e) => setSize(Number(e.target.value))} className="ctl" aria-label="Size" style={{ width: 64, height: 34 }} />
        <div className="bt-sep" />
        <div style={{ flex: 1, minWidth: 8 }} />
        <div className="bt-sep" />
        <div className="bt-bal">
          <span className="metric-num bt-plain">{money((st?.balance ?? 0) + live)}</span>
          {pos && <span className={cn("metric-num", live >= 0 ? "text-primary" : "text-destructive")} style={{ fontSize: "0.71875rem" }}>{money(live, { signed: true })}</span>}
        </div>
      </div>

      {/* ------------------------------------------------------------ overlays */}
      {dctx && (() => {
        const dd = objs.find((x) => x.id === dctx.id);
        if (!dd) return null;
        const items: [string, () => void][] = [
          ["Settings…", () => setDset(dd.id)],
          ["Clone", () => {
            const shift = (cur0?.tfMin ?? 5) * 60_000 * 3;
            const q = (pt: { t: number; p: number } | undefined) => (pt ? { t: pt.t + shift, p: pt.p } : undefined);
            const nd = { ...dd, id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, a: q(dd.a)!, b: q(dd.b), c: q(dd.c), pts: dd.pts?.map((pt) => q(pt)!), m: dd.m?.map((pt) => q(pt)!) };
            changeDrawings(activeSym, [...objs, nd]);
            refs.current[cur0?.id]?.selectById(nd.id);
          }],
          ["Delete", () => { changeDrawings(activeSym, objs.filter((x) => x.id !== dd.id)); setSelId(null); setHasSel(false); }],
        ];
        return (
          <div role="menu" onPointerDown={stop} className="bt-menu" style={{ position: "fixed", left: Math.min(dctx.x, (typeof window !== "undefined" ? window.innerWidth : 1200) - 190), top: Math.min(dctx.y, (typeof window !== "undefined" ? window.innerHeight : 800) - 150), width: 170, zIndex: 130 }}>
            {items.map(([label, fn]) => (
              <button key={label} role="menuitem" type="button" className="bt-mitem" onClick={() => { fn(); setDctx(null); }}>{label}</button>
            ))}
          </div>
        );
      })()}
      {dset && (() => {
        const dd = objs.find((x) => x.id === dset);
        if (!dd) return null;
        return (
          <DrawSettings d={dd}
            onChange={(patch) => changeDrawings(activeSym, objs.map((x) => (x.id === dd.id ? { ...x, ...patch } : x)))}
            onCancel={(orig) => { changeDrawings(activeSym, objs.map((x) => (x.id === orig.id ? orig : x))); setDset(null); }}
            onClose={() => { rememberDrawStyle(dd); setDset(null); }} />
        );
      })()}
      {ctxMenu && (() => {
        const px = round(ctxMenu.price, tradeInst.decimals);
        const below = px < tradePrice;
        const orderItems: [string, () => void][] = below
          ? [[`Buy limit @ ${px.toFixed(tradeInst.decimals)}`, () => placeAt("long", "limit", px)], [`Sell stop @ ${px.toFixed(tradeInst.decimals)}`, () => placeAt("short", "stop", px)]]
          : [[`Sell limit @ ${px.toFixed(tradeInst.decimals)}`, () => placeAt("short", "limit", px)], [`Buy stop @ ${px.toFixed(tradeInst.decimals)}`, () => placeAt("long", "stop", px)]];
        const general: [string, () => void][] = [
          ["Edit chart…", () => setEditChart(true)],
          ["Reset view", () => refs.current[cur0?.id]?.resetView()],
          ["Show all data", () => refs.current[cur0?.id]?.fitAll()],
          ["Indicators…", () => setIndOpen(true)],
          ["Remove drawings", () => changeDrawings(activeSym, [])],
        ];
        return (
          <div role="menu" onPointerDown={stop} className="bt-menu" style={{ position: "fixed", left: Math.min(ctxMenu.x, (typeof window !== "undefined" ? window.innerWidth : 1200) - 230), top: Math.min(ctxMenu.y, (typeof window !== "undefined" ? window.innerHeight : 800) - 260), width: 210, zIndex: 130 }}>
            {orderItems.map(([label, fn]) => (
              <button key={label} role="menuitem" type="button" className="bt-mitem" onClick={() => { fn(); setCtxMenu(null); }}>{label}</button>
            ))}
            <div className="bt-sep-h" style={{ height: 1, background: "rgba(255,255,255,.1)", margin: "0.25rem 0" }} />
            {general.map(([label, fn]) => (
              <button key={label} role="menuitem" type="button" className="bt-mitem" onClick={() => { fn(); setCtxMenu(null); }}>{label}</button>
            ))}
            <div className="bt-sep-h" style={{ height: 1, background: "rgba(255,255,255,.1)", margin: "0.25rem 0" }} />
            <div style={{ position: "relative" }}>
              <button role="menuitem" type="button" aria-haspopup="menu" aria-expanded={tplSub} className="bt-mitem" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}
                onClick={() => setTplSub((v) => !v)} onMouseEnter={() => setTplSub(true)}>
                <span>Chart template</span><span aria-hidden style={{ opacity: 0.6 }}>›</span>
              </button>
              {tplSub && (() => {
                const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
                const flip = Math.min(ctxMenu.x, vw - 230) + 210 + 206 > vw;
                return (
                  <div role="menu" aria-label="Chart template" onPointerDown={stop} className="bt-menu" style={{ top: -6, ...(flip ? { right: "calc(100% + 0.375rem)", left: "auto" } : { left: "calc(100% + 0.375rem)" }), width: 200, maxHeight: 320, overflowY: "auto", zIndex: 131 }}>
                    <button role="menuitem" type="button" className="bt-mitem" onClick={() => { saveChartTpl(); setCtxMenu(null); setTplSub(false); }}>Save as…</button>
                    {chartTpls.length > 0 && <div style={{ height: 1, background: "rgba(255,255,255,.1)", margin: "0.25rem 0" }} />}
                    {chartTpls.map((t) => (
                      <div key={t.id} style={{ display: "flex", alignItems: "center" }}>
                        <button role="menuitem" type="button" className="bt-mitem" style={{ flex: 1, minWidth: 0, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} onClick={() => { applyChartTpl(t); setCtxMenu(null); setTplSub(false); }}>{t.name}</button>
                        <button type="button" aria-label={`Delete template ${t.name}`} title="Delete template" onClick={() => { if (window.confirm(`Delete template “${t.name}”?`)) deleteChartTpl(t.id); }} style={{ border: 0, background: "transparent", color: "rgba(255,255,255,.45)", cursor: "pointer", fontSize: "1rem", padding: "0 0.625rem" }}>×</button>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        );
      })()}
      {picker?.mode === "pane" && (
        <SymbolSearch mode="single" selected={[activeSym]} primary={symbol} seed={picker.seed} customs={customs}
          onPick={(i) => { if (!INSTRUMENTS.some((x) => x.symbol === i.symbol)) setCustoms((c) => ({ ...c, [i.symbol]: i })); void changeSymbol(i.symbol); }}
          onClose={() => setPicker(null)} />
      )}
      {indOpen && <IndicatorModal inds={inds} multi={panes.length > 1} all={indAll} onAll={setIndAll} onChange={(next) => {
        if (!indAll || panes.length < 2) return setIndsAt(active, next);
        const prevIds = new Set(inds.map((x) => x.id)), nextById = new Map(next.map((x) => [x.id, x]));
        const added = next.filter((x) => !prevIds.has(x.id));
        const removed = new Set(inds.filter((x) => !nextById.has(x.id)).map((x) => x.id));
        setIndsAll((a) => {
          const b = a.slice();
          while (b.length < panes.length) b.push(b[0] ?? []);
          return b.map((list, k) => {
            if (k >= panes.length) return list;
            if (k === active) return next;
            const kept = list.filter((x) => !removed.has(x.id)).map((x) => (nextById.has(x.id) && prevIds.has(x.id) ? nextById.get(x.id)! : x));
            return [...kept, ...added.filter((x) => !kept.some((y) => y.id === x.id))];
          });
        });
      }} initialEdit={indEdit} onClose={() => { setIndOpen(false); setIndEdit(null); }} />}
      {editChart && <ChartSettings value={cstyle} onChange={setCstyle} onClose={() => setEditChart(false)} templates={chartTpls} onSaveTemplate={saveChartTpl} onApplyTemplate={applyChartTpl} onDeleteTemplate={deleteChartTpl} />}
      {intervalPrompt !== null && (() => {
        // "15" = minutes, "1H", "4h" = hours, "1D" = days, "1W" = weeks, "1M" (capital) = month
        const m = /^(\d{1,4})([a-zA-Z]?)$/.exec(intervalPrompt);
        const unit: Record<string, [number, string]> = { "": [1, "minute"], m: [1, "minute"], h: [60, "hour"], H: [60, "hour"], d: [1440, "day"], D: [1440, "day"], w: [10080, "week"], W: [10080, "week"], M: [43200, "month"] };
        const u = m ? unit[m[2]] : undefined;
        const n = m ? Number(m[1]) : 0;
        const mins = m && u && n > 0 ? n * u[0] : null;
        const label = mins && u ? `${n} ${u[1]}${n === 1 ? "" : "s"}` : null;
        const submit = () => { if (mins) { changeTf(mins); setIntervalPrompt(null); } else toast.error("Type a number, then m, h, D, W or M."); };
        return (
          <div className="bt-prompt-back" onPointerDown={() => setIntervalPrompt(null)}>
            <form className="bt-prompt" onPointerDown={stop} onSubmit={(e) => { e.preventDefault(); submit(); }}>
              <div className="bt-prompt-h"><span>Interval</span><span>Enter ↵</span></div>
              <input autoFocus aria-label="Interval" value={intervalPrompt} spellCheck={false} autoComplete="off" autoCapitalize="off" inputMode="text" name="bt-interval"
                // the first key that opened this box is already in the field: keep typing AFTER it, never before
                onFocus={(e) => { const el = e.currentTarget; const n = el.value.length; requestAnimationFrame(() => { try { el.setSelectionRange(n, n); } catch { /* ignore */ } }); }}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^0-9a-zA-Z]/g, "");
                  const digits = (v.match(/^\d{0,4}/)?.[0]) ?? "";
                  const rest = v.slice(digits.length, digits.length + 1);
                  setIntervalPrompt(digits + (rest && /[mhdwMHDW]/.test(rest) ? rest : ""));
                }}
                onKeyDown={(e) => { if (e.key === "Escape") setIntervalPrompt(null); }} />
              <div className="bt-prompt-l" style={{ opacity: label ? 0.9 : 0.4 }}>{label ?? "e.g. 5, 15, 1h, 4h, 1D"}</div>
              <div style={{ display: "flex", gap: 5, marginTop: 10 }}>
                {["m", "h", "D", "W", "M"].map((x) => (
                  <button key={x} type="button" className="bt-unit" onClick={() => setIntervalPrompt((cur) => ((cur ?? "").replace(/[^0-9]/g, "") || "1") + x)}>{x}</button>
                ))}
              </div>
            </form>
          </div>
        );
      })()}
      <Styles />
    </div>
  );
  return typeof document === "undefined" ? null : createPortal(workspace, document.body);
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
function Stat({ label, v }: { label: string; v: string }) {
  return (
    <div>
      <div className="text-[0.625rem] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="metric-num mt-0.5 text-[0.84375rem] font-semibold tabular-nums">{v}</div>
    </div>
  );
}

/** Page-scoped control styles (kept here so the feature is self-contained). */
function Styles() {
  return (
    <style>{`
      .bt-ws{position:fixed;left:0;top:0;width:100vw;height:100vh;height:100dvh;z-index:100;display:flex;flex-direction:column;background:#050506}
      .bt-top,.bt-bottom{display:flex;align-items:center;gap:0.25rem;padding:0 0.625rem;background:rgba(10,10,12,.98);flex-shrink:0}
      .bt-top{height:3rem;border-bottom:1px solid rgba(255,255,255,.08)}
      .bt-bottom{height:3.5rem;border-top:1px solid rgba(255,255,255,.08);gap:0.5rem;padding:0 0.875rem}
      .bt-sep{width:1px;height:1.375rem;background:rgba(255,255,255,.1);margin:0 0.375rem;flex-shrink:0}
      .bt-hsep{height:1px;width:1.625rem;background:rgba(255,255,255,.1);margin:0.375rem 0}
      .bt-zoom{position:absolute;top:0.5rem;right:5.25rem;z-index:6;width:1.875rem;height:1.875rem;display:flex;align-items:center;justify-content:center;border-radius:0.5rem;background:rgba(14,14,17,.8);border:1px solid rgba(255,255,255,.12);color:rgba(255,255,255,.7);opacity:0;transition:opacity .15s,background .15s}
      .bt-grid > div:hover .bt-zoom,.bt-zoom:focus-visible{opacity:1}
      .bt-zoom:hover{background:rgba(40,40,46,.95);color:#fff}
      .bt-tbtn{display:inline-flex;align-items:center;gap:0.4375rem;height:2.125rem;min-width:2.125rem;padding:0 0.5625rem;justify-content:center;border-radius:0.5625rem;font-size:0.8125rem;opacity:.82;transition:background .15s,opacity .15s}
      .bt-tbtn:hover:not(:disabled){background:rgba(255,255,255,.1);opacity:1}
      .bt-tbtn:disabled{opacity:.3;cursor:not-allowed}
      .bt-tbtn[aria-expanded=true]{background:rgba(255,255,255,.12);opacity:1}
      .bt-badge{display:inline-flex;align-items:center;justify-content:center;min-width:1.125rem;height:1.125rem;padding:0 0.3125rem;border-radius:6.1875rem;background:rgba(255,255,255,.18);font-size:0.6875rem;font-weight:600}
      html .bt-plain,html .bt-plain.metric-num{color:var(--foreground) !important;text-shadow:none !important}
      .bt-clock{font-size:0.75rem;opacity:.6;margin-right:0.5rem;white-space:nowrap}
      .bt-left{width:3rem;flex-shrink:0;display:flex;flex-direction:column;align-items:center;padding:0.5rem 0;gap:2px;background:rgba(10,10,12,.98);border-right:1px solid rgba(255,255,255,.08)}
      .bt-tool{display:inline-flex;align-items:center;justify-content:center;width:2.25rem;height:2.25rem;border-radius:0.5625rem;opacity:.7;transition:background .15s,opacity .15s}
      .bt-tool:hover:not(:disabled){background:rgba(255,255,255,.1);opacity:1}
      .bt-tool[aria-pressed=true]{background:rgba(255,255,255,.18);opacity:1}
      .bt-tool:disabled{opacity:.28;cursor:not-allowed}
      .bt-tgroup{position:relative;display:flex;align-items:center}
      .bt-tgroup .bt-tool[data-active='1']{background:rgba(255,255,255,.12);opacity:1}
      .bt-tchev{position:absolute;z-index:2;right:-0.3125rem;top:0.1875rem;bottom:0.1875rem;width:0.75rem;display:flex;align-items:center;justify-content:center;border-radius:0.375rem;opacity:0;color:inherit;transition:opacity .15s,background .15s}
      .bt-tgroup:hover .bt-tchev,.bt-tchev[aria-expanded=true]{opacity:.85}
      .bt-tchev:hover{background:rgba(255,255,255,.14)}
      @media (hover:none){.bt-tchev{opacity:.7}}
      .bt-fly{position:fixed;left:3.375rem;width:17rem;max-height:min(35rem,calc(100vh - 1.5rem));overflow-y:auto;z-index:140;padding:0.375rem;border-radius:0.875rem;background:#111114;border:1px solid rgba(255,255,255,.12);box-shadow:0 1.375rem 3.75rem rgba(0,0,0,.6)}
      .bt-fly-h{padding:0.625rem 0.625rem 0.3125rem;font-size:0.65625rem;font-weight:600;letter-spacing:.12em;text-transform:uppercase;opacity:.5}
      .bt-fly-i{display:flex;align-items:center;gap:0.75rem;width:100%;padding:0.4375rem 0.625rem;border-radius:0.5625rem;font-size:0.84375rem;text-align:left;transition:background .12s}
      .bt-fly-i:hover{background:rgba(255,255,255,.09)}
      .bt-fly-i[data-on='1']{background:rgba(255,255,255,.14)}
      .bt-fly-k{font-size:0.71875rem;opacity:.45;white-space:nowrap}
      .bt-style-wrap{position:absolute;top:0.625rem;left:0;right:0;display:flex;justify-content:center;z-index:25;pointer-events:none}
      .bt-style{pointer-events:auto;display:flex;align-items:center;gap:0.5rem;padding:0.375rem 0.625rem;border-radius:0.75rem;background:rgba(17,17,20,.96);border:1px solid rgba(255,255,255,.14);box-shadow:0 0.75rem 2.125rem rgba(0,0,0,.5);backdrop-filter:blur(0.5rem);max-width:calc(100% - 1.25rem);overflow-x:auto}
      .bt-style-n{font-size:0.75rem;font-weight:600;white-space:nowrap;opacity:.85}
      .bt-style-sep{width:1px;height:1.25rem;background:rgba(255,255,255,.14);flex-shrink:0}
      .bt-swatches{display:flex;align-items:center;gap:0.3125rem}
      .bt-sw{width:1.125rem;height:1.125rem;border-radius:50%;border:2px solid transparent;box-shadow:inset 0 0 0 1px rgba(0,0,0,.4);flex-shrink:0;cursor:pointer}
      .bt-sw[aria-pressed=true]{border-color:#fff}
      .bt-sw-custom{background:conic-gradient(#f66,#fd4,#5e8,#4df,#85f,#f6c,#f66);position:relative;overflow:hidden}
      .bt-sw-custom input{position:absolute;inset:-0.375rem;opacity:0;cursor:pointer;width:2.125rem;height:2.125rem}
      .bt-widths{display:flex;gap:0.1875rem}
      .bt-wd{width:1.75rem;height:1.625rem;border-radius:0.4375rem;display:flex;align-items:center;justify-content:center}
      .bt-wd span{display:block;width:1rem;background:currentColor;border-radius:2px}
      .bt-wd:hover,.bt-sbtn:hover{background:rgba(255,255,255,.1)}
      .bt-wd[aria-pressed=true],.bt-sbtn[aria-pressed=true]{background:rgba(255,255,255,.18)}
      .bt-leg-ctl{opacity:.9;transition:opacity .12s}.bt-leg-ctl button{transition:background .12s,transform .12s}.bt-leg-ctl button:hover{background:rgba(127,127,127,.28)!important;transform:scale(1.06)}.bt-leg-row:hover{background:rgba(127,127,127,.16)}.bt-leg-row:hover .bt-leg-ctl{opacity:1}
      .bt-sbtn{min-width:1.75rem;height:1.75rem;padding:0 0.375rem;border-radius:0.4375rem;display:inline-flex;align-items:center;justify-content:center;font-size:0.75rem;font-weight:600}
      .bt-grid{flex:1;min-width:0;display:grid;gap:1px;background:rgba(255,255,255,.1)}
      .bt-div{position:absolute;z-index:30;touch-action:none}
      .bt-div::after{content:"";position:absolute;background:rgba(255,255,255,0);transition:background .12s}
      .bt-div-c{width:0.6875rem;margin-left:-0.3125rem;cursor:col-resize}
      .bt-div-c::after{left:0.25rem;right:0.25rem;top:0;bottom:0}
      .bt-div-r{height:0.6875rem;margin-top:-0.3125rem;cursor:row-resize}
      .bt-div-r::after{top:0.25rem;bottom:0.25rem;left:0;right:0}
      .bt-div:hover::after,.bt-div[data-on]::after{background:rgba(41,98,255,.85)}
      .bt-rail{width:3.75rem;flex-shrink:0;display:flex;flex-direction:column;align-items:center;padding:0.5rem 0;gap:0.25rem;background:rgba(10,10,12,.98);border-left:1px solid rgba(255,255,255,.08)}
      .bt-rbtn{display:flex;flex-direction:column;align-items:center;gap:0.1875rem;width:3.125rem;padding:0.5rem 0;border-radius:0.625rem;font-size:0.625rem;opacity:.7;transition:background .15s,opacity .15s}
      .bt-rbtn:hover{background:rgba(255,255,255,.08);opacity:1}
      .bt-rbtn[aria-pressed=true]{background:rgba(255,255,255,.16);opacity:1}
      .bt-ws[data-focus] .bt-top,.bt-ws[data-focus] .bt-bottom,.bt-ws[data-focus] .bt-panel,.bt-ws[data-focus] .bt-rail,.bt-ws[data-focus] .bt-zoom{display:none !important}
      .bt-panel{width:21.25rem;max-width:60vw;flex-shrink:0;display:flex;flex-direction:column;background:rgba(10,10,12,.99);border-left:1px solid rgba(255,255,255,.08)}
      .bt-panel-h{display:flex;align-items:center;justify-content:space-between;padding:0.625rem 0.875rem;font-size:0.875rem;font-weight:600;border-bottom:1px solid rgba(255,255,255,.08)}
      .bt-sec{padding:0.875rem;border-bottom:1px solid rgba(255,255,255,.06)}
      .bt-sec-h{display:flex;align-items:baseline;justify-content:space-between;font-size:0.8125rem;font-weight:600}
      .bt-cap2{font-size:0.6875rem;letter-spacing:.14em;text-transform:uppercase;opacity:.6;margin-bottom:0.5rem}
      .bt-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:0.5rem}
      .bt-grid2{display:grid;grid-template-columns:1fr 1fr;gap:0.5rem}
      .bt-orow,.bt-trade{display:flex;align-items:center;justify-content:space-between;gap:0.5rem;margin-top:0.5rem;padding:0.4375rem 0.625rem;border:1px solid rgba(255,255,255,.1);border-radius:0.5625rem;font-size:0.75rem}
      .bt-orow button{opacity:.7}.bt-orow button:hover{opacity:1}
      .bt-trade{border:none;border-bottom:1px solid rgba(255,255,255,.05);border-radius:0;margin:0;padding:0.4375rem 0}
      .bt-menu{position:absolute;top:calc(100% + 0.375rem);left:0;z-index:130;min-width:11.25rem;padding:0.375rem;border:1px solid rgba(255,255,255,.12);border-radius:0.875rem;background:rgba(11,11,13,.98);backdrop-filter:blur(1.125rem);box-shadow:0 1.25rem 3.125rem rgba(0,0,0,.6)}
      .bt-mitem{display:flex;align-items:center;gap:0.5rem;width:100%;padding:0.5rem 0.625rem;border-radius:0.5625rem;text-align:left;font-size:0.8125rem;transition:background .12s}
      .bt-mitem:hover,.bt-mitem[aria-selected=true]{background:rgba(255,255,255,.09)}
      .bt-msearch{display:flex;align-items:center;gap:0.5rem;padding:0 0.625rem;height:2.25rem;margin-bottom:0.375rem;border:1px solid rgba(255,255,255,.14);border-radius:0.5625rem}
      .bt-msearch input,.bt-search input,.bt-mcustom input{flex:1;min-width:0;background:transparent;outline:none;font-size:0.8125rem;color:inherit}
      .bt-mcustom{display:flex;gap:0.375rem;align-items:center;margin-top:0.375rem;padding:0.375rem;border-top:1px solid rgba(255,255,255,.08)}
      .bt-mcustom input{height:1.875rem;padding:0 0.5rem;border:1px solid rgba(255,255,255,.14);border-radius:0.5rem;width:100%}
      .bt-mcustom .btn-ghost{height:1.875rem;padding:0 0.75rem}
      .bt-scrub{flex:1;min-width:3.75rem;display:flex;align-items:center}
      .bt-scrub input{width:100%;accent-color:#fff;cursor:pointer}
      /* backtest uses its own vivid trading colours instead of the (soft) site accents */
      .bt-ws,.bt-page{--theme-metric-accent:#30d158;--theme-neg-accent:#ff453a}
      .bt-head{margin-bottom:1.875rem}
      .bt-head-eye{display:inline-flex;align-items:center;gap:0.5rem;font-size:0.65625rem;font-weight:500;letter-spacing:.2em;text-transform:uppercase;color:color-mix(in oklab,var(--foreground) 52%,transparent)}
      .bt-head-h{margin-top:0.625rem;font-size:2.5rem;font-weight:600;line-height:1;letter-spacing:-.04em}
      .bt-head-p{margin-top:0.75rem;max-width:28.75rem;font-size:0.875rem;line-height:1.6;color:color-mix(in oklab,var(--foreground) 56%,transparent)}
      .bts-card{padding:0 !important;border-radius:1.375rem;overflow:hidden}
      .bts-head{display:flex;align-items:center;gap:0.625rem;padding:1rem 1.5rem;border-bottom:1px solid color-mix(in oklab,var(--foreground) 9%,transparent);font-size:0.65625rem;font-weight:500;letter-spacing:.16em;text-transform:uppercase;color:color-mix(in oklab,var(--foreground) 56%,transparent)}
      .bts-count{padding:1px 0.5rem;border-radius:62.4375rem;background:color-mix(in oklab,var(--foreground) 9%,transparent);font-size:0.6875rem;letter-spacing:0;color:var(--foreground)}
      .bts-row{display:flex;align-items:center;gap:1rem;padding:0.875rem 1.5rem;transition:background .15s}
      .bts-row+.bts-row{border-top:1px solid color-mix(in oklab,var(--foreground) 6%,transparent)}
      .bts-row:hover{background:color-mix(in oklab,var(--foreground) 3%,transparent)}
      .bts-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.875rem;font-weight:600;letter-spacing:-.01em}
      .bts-meta{margin-top:0.1875rem;font-size:0.71875rem;color:color-mix(in oklab,var(--foreground) 56%,transparent)}
      .bts-meta i{margin:0 0.4375rem;font-style:normal;opacity:.5}
      .bts-pl{font-size:0.90625rem;font-weight:700;font-variant-numeric:tabular-nums}
      .bts-del{display:flex;width:2.125rem;height:2.125rem;align-items:center;justify-content:center;border-radius:6.1875rem;color:color-mix(in oklab,var(--foreground) 48%,transparent);transition:background .15s,color .15s}
      .bts-del:hover{background:color-mix(in oklab,var(--theme-neg-accent) 14%,transparent);color:var(--theme-neg-accent)}
      @media (max-width:720px){.bt-head{margin-bottom:1.5rem}.bt-head-h{font-size:2.125rem}.bts-head,.bts-row{padding-left:1.125rem;padding-right:1.125rem}}
      .bt-buy,.bt-sell{height:2.125rem;padding:0 1.25rem;border-radius:0.5625rem;font-size:0.8125rem;font-weight:700;transition:filter .15s}
      html .bt-buy,html .bt-sell{color:#050505 !important}
      .bt-buy{background:var(--theme-metric-accent)}.bt-sell{background:var(--theme-neg-accent)}
      .bt-buy:hover:not(:disabled),.bt-sell:hover:not(:disabled){filter:brightness(1.1)}
      .bt-buy:disabled,.bt-sell:disabled{opacity:.4;cursor:not-allowed}
      .bt-bal{display:flex;flex-direction:column;align-items:flex-end;line-height:1.2;font-size:0.84375rem;font-weight:600;min-width:5.625rem}
      .bt-hide-sm{display:inline}.bt-symname,.bt-tbtn span{white-space:nowrap}
      @media (max-width:760px){.bt-hide-sm,.bt-clock,.bt-bal,.bt-bottom .bt-sep{display:none}.bt-symname{max-width:5.25rem;overflow:hidden;text-overflow:ellipsis}.bt-bottom input.ctl{width:3.25rem !important}.bt-panel{position:absolute;right:3.75rem;top:3rem;bottom:3.5rem;z-index:50;width:min(21.25rem,calc(100vw - 7.5rem))}.bt-bottom{gap:0.3125rem;padding:0 0.5rem}.bt-buy,.bt-sell{padding:0 0.75rem}}
      .bt-modal-back{position:fixed;inset:0;z-index:140;background:rgba(0,0,0,.6);backdrop-filter:blur(0.375rem);display:flex;align-items:center;justify-content:center;padding:1rem}
      .bt-modal{width:40rem;max-width:100%;max-height:82vh;display:flex;flex-direction:column;overflow:hidden;background:#0b0b0d;border:1px solid rgba(255,255,255,.12);border-radius:1.125rem}
      .bt-modal-head{display:flex;align-items:flex-start;justify-content:space-between;padding:1.25rem 1.25rem 0.875rem}
      .bt-search{display:flex;align-items:center;gap:0.625rem;height:2.625rem;padding:0 0.75rem;border:1px solid rgba(255,255,255,.22);border-radius:0.75rem}
      .bt-modal-body{overflow-y:auto;padding:0.5rem 1.25rem 1.25rem}
      .bt-cap{margin:0.875rem 0 0.25rem;font-size:0.65625rem;letter-spacing:.14em;text-transform:uppercase;opacity:.55}
      .bt-row{display:flex;align-items:center;gap:0.625rem;padding:0.625rem 0;border-bottom:1px solid rgba(255,255,255,.06)}
      .bt-chips{display:flex;flex-wrap:wrap;gap:0.375rem;min-height:2.375rem;align-items:center}
      .bt-chip{display:inline-flex;align-items:center;gap:0.4375rem;height:2.125rem;padding:0 0.375rem 0 0.75rem;border:1px solid rgba(255,255,255,.14);border-radius:6.1875rem;background:rgba(255,255,255,.05);font-size:0.8125rem}
      .bt-chip em{font-style:normal;font-size:0.625rem;letter-spacing:.1em;text-transform:uppercase;padding:2px 0.4375rem;border-radius:6.1875rem;background:rgba(255,255,255,.16)}
      .bt-chip button{display:inline-flex;align-items:center;justify-content:center;width:1.375rem;height:1.375rem;border-radius:6.1875rem;opacity:.65}
      .bt-chip button:hover{background:rgba(255,255,255,.14);opacity:1}
      .bt-chip-add{padding:0 0.875rem 0 0.625rem;gap:0.3125rem;border-style:dashed}
      .bt-chip-add:hover{background:rgba(255,255,255,.1)}
      .bt-srow{display:flex;align-items:center;gap:0.875rem;width:100%;padding:0.625rem 1.25rem;text-align:left;font-size:0.875rem;transition:background .12s}
      .bt-srow:hover,.bt-srow[aria-pressed=true]{background:rgba(255,255,255,.07)}
      .bt-sico{display:inline-flex;align-items:center;justify-content:center;width:2.125rem;height:2.125rem;flex-shrink:0;border-radius:6.1875rem;background:rgba(255,255,255,.1);font-size:0.75rem;font-weight:700;text-transform:uppercase}
      .bt-scat{display:inline-block;padding:1px 0.4375rem;border-radius:0.3125rem;background:rgba(255,255,255,.09);font-size:0.625rem;letter-spacing:.06em;text-transform:uppercase;opacity:.85;white-space:nowrap}
      .bt-prompt-back{position:fixed;inset:0;z-index:150;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.35)}
      .bt-prompt{width:15.5rem;padding:0.875rem 0.875rem 0.875rem;border:1px solid rgba(255,255,255,.1);border-radius:1rem;background:rgba(10,10,12,.98);box-shadow:0 1.5rem 3.75rem rgba(0,0,0,.6)}
      .bt-prompt-h{display:flex;justify-content:space-between;font-size:0.625rem;letter-spacing:.16em;text-transform:uppercase;opacity:.45;margin-bottom:0.5rem}
      .bt-prompt-l{margin-top:0.5rem;font-size:0.75rem;font-weight:500;letter-spacing:.01em}
      .bt-prompt input{width:100%;height:2.625rem;padding:0 0.75rem;font-size:1.25rem;font-weight:600;letter-spacing:.01em;border:1px solid rgba(255,255,255,.16);border-radius:0.625rem;background:rgba(255,255,255,.04);outline:none;color:inherit;caret-color:currentColor}.bt-prompt input:focus{border-color:rgba(255,255,255,.55)}.bt-unit{flex:1;height:1.625rem;border-radius:0.4375rem;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:inherit;font-size:0.8125rem;font-weight:600;cursor:pointer}.bt-unit:hover{background:rgba(255,255,255,.1)}
      .ctl{width:100%;height:2.375rem;border-radius:0.625rem;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);padding:0 0.75rem;font-size:0.8125rem;color:inherit;outline:none;transition:border-color .15s,background .15s}
      .ctl:focus{border-color:rgba(255,255,255,.35);background:rgba(255,255,255,.06)}
      .ctl option{background:#0c0c0e;color:#f2f2ee}
      .btn-primary{display:inline-flex;align-items:center;justify-content:center;gap:0.5rem;height:2.5rem;padding:0 1.375rem;border-radius:62.4375rem;font-size:0.8125rem;font-weight:600}
      .btn-primary:disabled{opacity:.45;cursor:not-allowed}
      .btn-ghost{height:2.125rem;padding:0 0.875rem;border-radius:62.4375rem;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.03);font-size:0.78125rem;font-weight:500;transition:background .15s}
      .btn-ghost:hover:not(:disabled){background:rgba(255,255,255,.1)}
      .btn-icon{display:inline-flex;align-items:center;justify-content:center;height:2.125rem;width:2.125rem;border-radius:0.5625rem;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);transition:background .15s}
      .btn-icon:hover:not(:disabled){background:rgba(255,255,255,.12)}
      .btn-icon:disabled,.btn-ghost:disabled,.btn-buy:disabled,.btn-sell:disabled,.btn-ghost-buy:disabled,.btn-ghost-sell:disabled{opacity:.4;cursor:not-allowed}
      .btn-buy,.btn-sell{height:2.625rem;border-radius:0.625rem;font-size:0.84375rem;font-weight:700;transition:filter .15s}
      html .btn-buy,html .btn-sell{color:#050505 !important}
      .btn-buy{background:var(--theme-metric-accent)}
      .btn-sell{background:var(--theme-neg-accent)}
      .btn-buy:hover:not(:disabled),.btn-sell:hover:not(:disabled){filter:brightness(1.1)}
      .btn-ghost-buy,.btn-ghost-sell{height:2.125rem;border-radius:0.5625rem;font-size:0.75rem;font-weight:600;background:transparent;transition:background .15s}
      .btn-ghost-buy{border:1px solid var(--theme-metric-accent)}
      .btn-ghost-sell{border:1px solid var(--theme-neg-accent)}
      html .btn-ghost-buy{color:var(--theme-metric-accent) !important}
      html .btn-ghost-sell{color:var(--theme-neg-accent) !important}
      .btn-ghost-buy:hover:not(:disabled),.btn-ghost-sell:hover:not(:disabled){background:rgba(255,255,255,.06)}
    `}</style>
  );
}
