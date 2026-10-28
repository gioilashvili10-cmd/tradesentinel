import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlignJustify, ArrowUpRight, FlaskConical, Layers, Minus, MousePointer2, Pause, Play, RotateCcw, Ruler, SkipForward, Square, StepForward, Trash2, TrendingUp, Type, Upload } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { ReplayChart, type ChartHandle, type ChartLine, type DrawKind, type Drawing, type ChartStyle, DEFAULT_CHART_STYLE, type Overlay as ChartOverlay } from "@/components/backtest/ReplayChart";
import { fetchBacktestBars } from "@/lib/backtest.functions";
import {
  INSTRUMENTS, TIMEFRAMES, baseIntervalMin, bucketStart, parseCsv, resample, type Bar, type Instrument, type TfId,
} from "@/lib/backtest/core";
import {
  cancelOrder, checkLevels, closeManual, computeStats, newState, onBar, openMarket, placeOrder, setLevels, unrealized,
  type Side, type State,
} from "@/lib/backtest/engine";
import { deleteSession, loadSessions, saveSession, type SavedSession } from "@/lib/backtest/sessions";
import { ExtraChart } from "@/components/backtest/ExtraChart";
import { ChartSettings } from "@/components/backtest/ChartSettings";
import { computeIndicators, DEFAULT_INDICATORS, type IndConfig } from "@/lib/backtest/indicators";
import { nsGet, nsSet } from "@/lib/storage";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/backtest")({
  head: () => ({
    meta: [
      { title: "Backtest — Trade Sentinel" },
      { name: "description", content: "Replay historical markets candle by candle and practise your strategy." },
    ],
  }),
  component: BacktestPage,
});

type Source = "market" | "csv";
const RANGES = [
  { id: "5d", label: "Last 5 days · 1m" },
  { id: "2w", label: "Last 2 weeks · 1m" },
  { id: "4w", label: "Last 4 weeks · 1m" },
  { id: "8w", label: "Last 8 weeks · 5m" },
] as const;
const SPEEDS = [1, 2, 5, 10, 30, 60, 120];

const money = (n: number, opts?: { signed?: boolean }) =>
  `${n < 0 ? "-" : opts?.signed && n > 0 ? "+" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDT = (t: number) => new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const round = (p: number, dec: number) => Number(p.toFixed(dec));

function BacktestPage() {
  const fetchBars = useServerFn(fetchBacktestBars);
  const [phase, setPhase] = useState<"setup" | "replay">("setup");

  /* ---------------------------------------------------------------- setup */
  const [source, setSource] = useState<Source>("market");
  const [symbol, setSymbol] = useState("MNQ=F");
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("2w");
  const [loading, setLoading] = useState(false);
  const [bars, setBars] = useState<Bar[]>([]);
  const [loadedLabel, setLoadedLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pointValue, setPointValue] = useState(2);
  const [decimals, setDecimals] = useState(2);
  const [balance, setBalance] = useState(50000);
  const [commission, setCommission] = useState(0.62);
  const [startPct, setStartPct] = useState(35);
  const [saved, setSaved] = useState<SavedSession[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => setSaved(loadSessions()), []);

  const baseMin = useMemo(() => baseIntervalMin(bars), [bars]);
  const startIdx = useMemo(() => {
    if (bars.length < 60) return 0;
    const lowest = Math.min(150, Math.floor(bars.length * 0.2));
    return Math.max(lowest, Math.min(bars.length - 30, Math.floor((bars.length * startPct) / 100)));
  }, [bars, startPct]);

  const pickInstrument = (sym: string) => {
    setSymbol(sym);
    const i = INSTRUMENTS.find((x) => x.symbol === sym);
    if (i) {
      setPointValue(i.pointValue);
      setDecimals(i.decimals);
    }
  };

  const loadMarket = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetchBars({ data: { symbol, range } });
      if (!r.ok) {
        setError(r.error === "no_data" ? "No data came back for this symbol/range. Try another range or upload a CSV." : "The data source didn't respond. Try again in a moment.");
        setBars([]);
      } else {
        setBars(r.bars);
        setLoadedLabel(`${INSTRUMENTS.find((i) => i.symbol === symbol)?.name ?? symbol} · ${r.bars.length.toLocaleString()} candles`);
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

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
  const [tf, setTf] = useState<TfId>("5m");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(5);
  const [size, setSize] = useState(1);
  const [slPts, setSlPts] = useState("");
  const [tpPts, setTpPts] = useState("");
  const [pendKind, setPendKind] = useState<"limit" | "stop">("limit");
  const [pendPrice, setPendPrice] = useState("");
  const [dragLv, setDragLv] = useState<{ id: string; price: number } | null>(null);
  const [sessionName, setSessionName] = useState("");
  const [tool, setTool] = useState<DrawKind | null>(null);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [inds, setInds] = useState<IndConfig[]>(() => {
    try {
      const v = JSON.parse(nsGet("ts-backtest-inds-v1") || "null");
      if (Array.isArray(v)) return DEFAULT_INDICATORS.map((d) => ({ ...d, ...(v.find((x: IndConfig) => x?.id === d.id) || {}) }));
    } catch { /* ignore */ }
    return DEFAULT_INDICATORS;
  });
  const [showInd, setShowInd] = useState(false);
  const [cstyle, setCstyle] = useState<ChartStyle>(() => {
    try {
      const v = JSON.parse(nsGet("ts-backtest-style-v1") || "null");
      if (v && typeof v === "object") return { ...DEFAULT_CHART_STYLE, ...v };
    } catch { /* ignore */ }
    return DEFAULT_CHART_STYLE;
  });
  const [editChart, setEditChart] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    try { nsSet("ts-backtest-style-v1", JSON.stringify(cstyle)); } catch { /* ignore */ }
  }, [cstyle]);
  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [ctxMenu]);
  const [hasSel, setHasSel] = useState(false);
  const [extras, setExtras] = useState<{ symbol: string; name: string; decimals: number; bars: Bar[] }[]>([]);
  const [addingChart, setAddingChart] = useState(false);
  const addExtra = async (sym: string) => {
    const i = INSTRUMENTS.find((x) => x.symbol === sym);
    if (!i || extras.length >= 2 || sym === symbol || extras.some((e) => e.symbol === sym)) return;
    setAddingChart(true);
    try {
      const r = await fetchBars({ data: { symbol: sym, range } });
      if (!r.ok) toast.error(`No data for ${i.name}.`);
      else setExtras((e) => [...e, { symbol: sym, name: i.name, decimals: i.decimals, bars: r.bars }]);
    } catch {
      toast.error("Couldn't load that chart. Try again.");
    } finally {
      setAddingChart(false);
    }
  };
  useEffect(() => {
    try { nsSet("ts-backtest-inds-v1", JSON.stringify(inds)); } catch { /* ignore */ }
  }, [inds]);
  useEffect(() => {
    if (phase !== "replay") return;
    try {
      const v = JSON.parse(nsGet(`ts-backtest-draw-${symbol}`) || "[]");
      setDrawings(Array.isArray(v) ? v : []);
    } catch { setDrawings([]); }
  }, [phase, symbol]);
  const changeDrawings = useCallback((next: Drawing[]) => {
    setDrawings(next);
    try { nsSet(`ts-backtest-draw-${symbol}`, JSON.stringify(next)); } catch { /* ignore */ }
    setHasSel(!!chart.current?.hasSelection());
  }, [symbol]);
  const stRef = useRef<State | null>(null);
  const curRef = useRef(0);
  const barsRef = useRef<Bar[]>([]);
  const chart = useRef<ChartHandle>(null);
  stRef.current = st;
  curRef.current = cur;
  barsRef.current = bars;

  const inst: Instrument = useMemo(
    () => INSTRUMENTS.find((i) => i.symbol === symbol) ?? { symbol, name: symbol, pointValue, decimals },
    [symbol, pointValue, decimals],
  );

  const start = () => {
    if (bars.length < 60) return;
    const first = TIMEFRAMES.find((t) => t.min >= baseMin)?.id ?? "5m";
    setTf((TIMEFRAMES.find((t) => t.id === "5m")!.min >= baseMin ? "5m" : first) as TfId);
    setSt(newState({ pointValue, commission, startBalance: balance }));
    setCur(startIdx);
    setPlaying(false);
    setSlPts("");
    setTpPts("");
    setPendPrice("");
    setSessionName(`${symbol} · ${new Date(bars[startIdx].t).toLocaleDateString()}`);
    setExtras([]);
    setPhase("replay");
  };

  const advance = useCallback((k: number) => {
    const s0 = stRef.current;
    const all = barsRef.current;
    if (!s0) return;
    let s = s0;
    let i = curRef.current;
    const end = all.length - 1;
    for (let n = 0; n < k && i < end; n++) {
      i += 1;
      s = onBar(s, all[i]);
    }
    if (i === end) setPlaying(false);
    stRef.current = s;
    curRef.current = i;
    setSt(s);
    setCur(i);
  }, []);

  // playback clock
  useEffect(() => {
    if (!playing) return;
    const perTick = speed <= 10 ? 1 : Math.round(speed / 10);
    const every = speed <= 10 ? 1000 / speed : 100;
    const id = window.setInterval(() => advance(perTick), every);
    return () => window.clearInterval(id);
  }, [playing, speed, advance]);

  const nextCandle = () => {
    const tfMin = TIMEFRAMES.find((t) => t.id === tf)!.min;
    const b = barsRef.current;
    const target = bucketStart(b[curRef.current].t, tfMin) + tfMin * 60_000;
    let k = 0;
    let i = curRef.current;
    while (i + 1 < b.length && b[i + 1].t < target) {
      i += 1;
      k += 1;
    }
    advance(Math.max(1, k + 1)); // land on the first bar of the next candle
  };

  // keyboard: space = play/pause, → = step
  useEffect(() => {
    if (phase !== "replay") return;
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        advance(1);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [phase, advance]);

  const tfMin = TIMEFRAMES.find((t) => t.id === tf)!.min;
  const fullByTf = useMemo(() => {
    const m = new Map<number, Bar[]>();
    return (min: number) => {
      if (!m.has(min)) m.set(min, resample(bars, min));
      return m.get(min)!;
    };
  }, [bars]);

  const candles = useMemo(() => {
    if (phase !== "replay" || bars.length === 0) return [];
    if (tfMin <= baseMin) return bars.slice(0, cur + 1);
    const full = fullByTf(tfMin);
    const key = bucketStart(bars[cur].t, tfMin);
    // binary search the bucket of the current bar
    let lo = 0, hi = full.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (full[mid].t < key) lo = mid + 1;
      else hi = mid;
    }
    // the forming candle only contains bars revealed so far
    let k = cur;
    while (k > 0 && bucketStart(bars[k - 1].t, tfMin) === key) k -= 1;
    const forming = resample(bars.slice(k, cur + 1), tfMin);
    return [...full.slice(0, lo), ...forming];
  }, [phase, bars, cur, tfMin, baseMin, fullByTf]);

  const price = bars[cur]?.c ?? 0;
  const now = bars[cur]?.t ?? 0;
  const pos = st?.position ?? null;
  const live = st ? unrealized(st, price) : 0;
  const ind = useMemo(() => computeIndicators(candles, inds), [candles, inds]);
  const chartOverlays: ChartOverlay[] = useMemo(() => {
    const out: ChartOverlay[] = [];
    for (const o of ind.overlays) {
      if (o.type === "line") out.push({ id: o.id, color: o.color, values: o.values });
      else {
        out.push({ id: o.id + "u", color: o.color, values: o.upper, faint: true });
        out.push({ id: o.id + "l", color: o.color, values: o.lower, faint: true });
        out.push({ id: o.id + "m", color: o.color, values: o.mid, dashed: true });
      }
    }
    return out;
  }, [ind]);

  const stats = useMemo(() => (st ? computeStats(st.closed, st.settings.startBalance) : null), [st]);

  const lines: ChartLine[] = useMemo(() => {
    if (!st) return [];
    const out: ChartLine[] = [];
    if (st.position) {
      const p = st.position;
      const sl = dragLv?.id === "sl" ? dragLv.price : p.sl;
      const tp = dragLv?.id === "tp" ? dragLv.price : p.tp;
      out.push({ id: "entry", price: p.entry, tone: "plain", label: `${p.side === "long" ? "LONG" : "SHORT"} ${p.size} · ${money(live, { signed: true })}` });
      if (sl != null) out.push({ id: "sl", price: sl, tone: "down", label: "SL", draggable: true, dashed: true });
      if (tp != null) out.push({ id: "tp", price: tp, tone: "up", label: "TP", draggable: true, dashed: true });
    }
    for (const o of st.orders) out.push({ id: o.id, price: o.price, tone: "muted", label: `${o.side === "long" ? "BUY" : "SELL"} ${o.kind.toUpperCase()} ${o.size}`, dashed: true });
    return out;
  }, [st, dragLv, live]);

  const apply = (next: State) => {
    stRef.current = next;
    setSt(next);
  };

  const submit = (side: Side) => {
    if (!st) return;
    if (st.position) return toast.error("Close the open position first.");
    const sl = slPts.trim() ? round(side === "long" ? price - Number(slPts) : price + Number(slPts), inst.decimals) : null;
    const tp = tpPts.trim() ? round(side === "long" ? price + Number(tpPts) : price - Number(tpPts), inst.decimals) : null;
    if ((slPts.trim() && !(Number(slPts) > 0)) || (tpPts.trim() && !(Number(tpPts) > 0))) return toast.error("SL / TP distances must be positive numbers.");
    if (!(size > 0)) return toast.error("Enter a size above 0.");
    apply(openMarket(st, side, size, price, now, sl, tp));
  };

  const submitPending = (side: Side) => {
    if (!st) return;
    const p = Number(pendPrice);
    if (!(p > 0)) return toast.error("Enter the order price.");
    const buy = side === "long";
    const valid = pendKind === "limit" ? (buy ? p < price : p > price) : buy ? p > price : p < price;
    if (!valid) {
      return toast.error(
        pendKind === "limit" ? (buy ? "A buy limit must be below the current price." : "A sell limit must be above the current price.") : buy ? "A buy stop must be above the current price." : "A sell stop must be below the current price.",
      );
    }
    const sl = slPts.trim() ? round(buy ? p - Number(slPts) : p + Number(slPts), inst.decimals) : null;
    const tp = tpPts.trim() ? round(buy ? p + Number(tpPts) : p - Number(tpPts), inst.decimals) : null;
    apply(placeOrder(st, { side, kind: pendKind, price: round(p, inst.decimals), size, sl, tp }));
    setPendPrice("");
  };

  const onLineDrop = (id: string, p: number) => {
    setDragLv(null);
    const s = stRef.current;
    if (!s?.position) return;
    const v = round(p, inst.decimals);
    const ref = s.position.entry;
    const err = checkLevels(s.position.side, ref, id === "sl" ? v : null, id === "tp" ? v : null);
    if (err) return toast.error(err);
    apply(setLevels(s, id === "sl" ? v : undefined, id === "tp" ? v : undefined));
  };

  const saveNow = () => {
    if (!st || st.closed.length === 0) return toast.error("Take at least one trade first.");
    const s: SavedSession = {
      id: `${Date.now()}`,
      savedAt: new Date().toISOString(),
      symbol,
      name: sessionName.trim() || symbol,
      startBalance: st.settings.startBalance,
      endBalance: st.balance,
      trades: st.closed,
      from: bars[startIdx]?.t ?? 0,
      to: now,
    };
    saveSession(s);
    setSaved(loadSessions());
    toast.success("Session saved.");
  };

  const finishAndExit = () => {
    setPlaying(false);
    setPhase("setup");
    setSaved(loadSessions());
  };

  /* =================================================================== UI */
  const header = (
    <div className="mb-6 flex items-center gap-3.5">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04]">
        <FlaskConical className="h-5 w-5" />
      </div>
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Backtest</h1>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">Replay the market candle by candle and trade it like it's live.</p>
      </div>
    </div>
  );

  if (phase === "setup") {
    const total = bars.length;
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
        {header}
        <Card className="dashboard-widget mb-4 p-5 sm:p-6">
          <div className="mb-4 inline-flex rounded-full border border-white/10 bg-white/[0.03] p-1">
            {([["market", "Market data"], ["csv", "Upload CSV"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setSource(k)} aria-pressed={source === k}
                className={cn("h-8 rounded-full px-5 text-[12.5px] font-medium transition-colors", source === k ? "bg-white/[0.12] text-foreground" : "text-muted-foreground hover:text-foreground")}>
                {l}
              </button>
            ))}
          </div>

          {source === "market" ? (
            <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <Field label="Instrument">
                <select value={symbol} onChange={(e) => pickInstrument(e.target.value)} className="ctl">
                  {INSTRUMENTS.map((i) => <option key={i.symbol} value={i.symbol}>{i.name}</option>)}
                </select>
              </Field>
              <Field label="History">
                <select value={range} onChange={(e) => setRange(e.target.value as typeof range)} className="ctl">
                  {RANGES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
              </Field>
              <button type="button" onClick={() => void loadMarket()} disabled={loading} className="btn-primary">
                {loading ? "Loading…" : "Load data"}
              </button>
            </div>
          ) : (
            <div>
              <input ref={fileRef} type="file" accept=".csv,.txt,text/csv" className="hidden" onChange={(e) => { void onCsv(e.target.files?.[0]); e.target.value = ""; }} />
              <button type="button" onClick={() => fileRef.current?.click()} className="btn-primary">
                <Upload className="h-4 w-4" /> Choose CSV file
              </button>
              <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
                Any OHLC export works (TradingView, Dukascopy, MT4/MT5, your broker): columns for time, open, high, low and close. The file stays in your browser and isn't uploaded.
              </p>
            </div>
          )}
          {error && <p className="mt-4 text-[12.5px] text-destructive">{error}</p>}
          {source === "market" && (
            <p className="mt-4 text-[11.5px] leading-relaxed text-muted-foreground">
              Free market data covers the last ~2 months. For longer history upload a CSV.
            </p>
          )}
        </Card>

        {total >= 60 && (
          <Card className="dashboard-widget mb-4 p-5 sm:p-6">
            <div className="mb-1 text-[13px] font-semibold">{loadedLabel}</div>
            <div className="text-[12px] text-muted-foreground">{fmtDT(bars[0].t)} → {fmtDT(bars[total - 1].t)}</div>

            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between text-[12px]">
                <span className="text-muted-foreground">Start replay at</span>
                <span className="metric-num font-medium">{fmtDT(bars[startIdx].t)}</span>
              </div>
              <input type="range" min={5} max={95} value={startPct} onChange={(e) => setStartPct(Number(e.target.value))} className="w-full accent-[var(--theme-metric-accent)]" aria-label="Start position" />
              <div className="mt-1 text-[11px] text-muted-foreground">{(startIdx).toLocaleString()} candles of history before the start · {(total - startIdx).toLocaleString()} to play</div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-4">
              <Field label="Starting balance"><input type="number" min={100} value={balance} onChange={(e) => setBalance(Number(e.target.value))} className="ctl" /></Field>
              <Field label="$ per 1.0 move / contract"><input type="number" min={0.0001} step="any" value={pointValue} onChange={(e) => setPointValue(Number(e.target.value))} className="ctl" /></Field>
              <Field label="Commission / side"><input type="number" min={0} step="any" value={commission} onChange={(e) => setCommission(Number(e.target.value))} className="ctl" /></Field>
              <Field label="Price decimals"><input type="number" min={0} max={6} value={decimals} onChange={(e) => setDecimals(Math.max(0, Math.min(6, Number(e.target.value))))} className="ctl" /></Field>
            </div>
            {source === "csv" && (
              <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">
                Set “$ per 1.0 move” for what you trade: 1 for stocks/crypto, 2 for MNQ, 5 for MES, 100000 per standard lot of EUR/USD.
              </p>
            )}
            <button type="button" onClick={start} disabled={!(balance > 0) || !(pointValue > 0)} className="btn-primary mt-6">
              <Play className="h-4 w-4" /> Start replay
            </button>
          </Card>
        )}

        {saved.length > 0 && (
          <Card className="dashboard-widget p-0">
            <div className="border-b border-white/[0.07] px-5 py-3.5 text-[13px] font-semibold">Saved sessions</div>
            <div className="divide-y divide-white/[0.06]">
              {saved.map((s) => {
                const st2 = computeStats(s.trades, s.startBalance);
                return (
                  <div key={s.id} className="flex items-center gap-4 px-5 py-3.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-medium">{s.name}</div>
                      <div className="mt-0.5 text-[11.5px] text-muted-foreground">{st2.trades} trades · {st2.winRate.toFixed(0)}% win · {new Date(s.savedAt).toLocaleDateString()}</div>
                    </div>
                    <div className={cn("metric-num text-[14px] font-semibold tabular-nums", st2.net >= 0 ? "text-primary" : "text-destructive")}>{money(st2.net, { signed: true })}</div>
                    <button type="button" aria-label="Delete session" onClick={() => { deleteSession(s.id); setSaved(loadSessions()); }} className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
        <Styles />
      </div>
    );
  }

  /* ---------------------------------------------------------------- replay */
  const atEnd = cur >= bars.length - 1;
  const net = st ? st.balance - st.settings.startBalance : 0;
  return (
    <div className="mx-auto max-w-[1500px] px-3 py-5 sm:px-5 sm:py-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04]"><FlaskConical className="h-4 w-4" /></div>
          <div>
            <div className="text-[15px] font-semibold leading-tight">{inst.name}</div>
            <div className="metric-num text-[11.5px] text-muted-foreground">{fmtDT(now)}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden text-right sm:block">
            <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Balance</div>
            <div className="metric-num text-[15px] font-semibold tabular-nums">{money((st?.balance ?? 0) + live)}</div>
          </div>
          <button type="button" onClick={finishAndExit} className="btn-ghost">End session</button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_330px]">
        <div className="min-w-0">
          <Card className="dashboard-widget overflow-hidden p-0">
            <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.07] px-3 py-2.5">
              <button type="button" onClick={() => (atEnd ? null : setPlaying((p) => !p))} disabled={atEnd} className="btn-icon" aria-label={playing ? "Pause" : "Play"} title="Play / Pause (Space)">
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <button type="button" onClick={() => advance(1)} disabled={atEnd} className="btn-icon" aria-label="Step one candle" title="Step (→)"><StepForward className="h-4 w-4" /></button>
              <button type="button" onClick={nextCandle} disabled={atEnd} className="btn-icon" aria-label="Next candle on this timeframe" title="Jump to next candle"><SkipForward className="h-4 w-4" /></button>
              <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="ctl !h-8 !w-auto !px-2.5 !text-[12px]" aria-label="Speed">
                {SPEEDS.map((s) => <option key={s} value={s}>{s}x</option>)}
              </select>
              <div className="mx-1 hidden h-5 w-px bg-white/10 sm:block" />
              <div className="flex gap-1">
                {TIMEFRAMES.filter((t) => t.min >= baseMin).map((t) => (
                  <button key={t.id} type="button" onClick={() => setTf(t.id)} aria-pressed={tf === t.id}
                    className={cn("h-8 rounded-md px-2.5 text-[12px] font-medium transition-colors", tf === t.id ? "bg-white/[0.13] text-foreground" : "text-muted-foreground hover:bg-white/[0.06] hover:text-foreground")}>
                    {t.id}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => chart.current?.resetView()} className="btn-icon ml-auto" aria-label="Reset zoom" title="Reset view"><RotateCcw className="h-4 w-4" /></button>
            </div>
            <div className="flex flex-wrap items-center gap-1 border-b border-white/[0.06] px-3 py-1.5">
              {([
                [null, MousePointer2, "Cursor"],
                ["hline", Minus, "Horizontal line"],
                ["trend", TrendingUp, "Trend line"],
                ["ray", ArrowUpRight, "Ray"],
                ["rect", Square, "Rectangle"],
                ["fib", AlignJustify, "Fib retracement"],
                ["measure", Ruler, "Measure"],
                ["text", Type, "Text"],
              ] as const).map(([k, Ico, label]) => (
                <button key={label} type="button" title={label} aria-label={label} aria-pressed={tool === k}
                  onClick={() => setTool(tool === k ? null : k)}
                  className={cn("inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors", tool === k ? "bg-white/[0.16] text-foreground" : "text-muted-foreground hover:bg-white/[0.07] hover:text-foreground")}>
                  <Ico className="h-4 w-4" />
                </button>
              ))}
              <div className="mx-1 h-5 w-px bg-white/10" />
              <button type="button" title="Delete selected (Del)" aria-label="Delete selected" disabled={!hasSel} onClick={() => { chart.current?.deleteSelected(); setHasSel(false); }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.07] hover:text-foreground disabled:opacity-35"><Trash2 className="h-4 w-4" /></button>
              <button type="button" title="Clear all drawings" disabled={drawings.length === 0} onClick={() => changeDrawings([])}
                className="h-8 rounded-md px-2 text-[11.5px] text-muted-foreground transition-colors hover:bg-white/[0.07] hover:text-foreground disabled:opacity-35">Clear all</button>
              {source === "market" && extras.length < 2 && (
                <select value="" disabled={addingChart} aria-label="Add chart" onChange={(e) => { if (e.target.value) void addExtra(e.target.value); }}
                  className="ctl ml-auto" style={{ width: "auto", height: 32, padding: "0 10px", fontSize: 12 }}>
                  <option value="">{addingChart ? "Loading…" : "+ Add chart"}</option>
                  {INSTRUMENTS.filter((i) => i.symbol !== symbol && !extras.some((x) => x.symbol === i.symbol)).map((i) => <option key={i.symbol} value={i.symbol}>{i.name}</option>)}
                </select>
              )}
              <button type="button" onClick={() => setShowInd((v) => !v)} aria-pressed={showInd}
                className={cn(source === "market" && extras.length < 2 ? "" : "ml-auto", "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium transition-colors", showInd ? "bg-white/[0.16] text-foreground" : "text-muted-foreground hover:bg-white/[0.07] hover:text-foreground")}>
                <Layers className="h-4 w-4" /> Indicators{inds.some((i) => i.on) ? ` · ${inds.filter((i) => i.on).length}` : ""}
              </button>
            </div>
            {showInd && (
              <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 border-b border-white/[0.06] px-3 py-3 sm:grid-cols-2 lg:grid-cols-3">
                {inds.map((c) => {
                  const names: Record<string, string> = { ema: "EMA", sma: "SMA", vwap: "VWAP (daily)", bb: "Bollinger Bands", rsi: "RSI", vol: "Volume" };
                  return (
                    <div key={c.id} className="flex items-center gap-2.5">
                      <input type="checkbox" id={`ind-${c.id}`} checked={c.on} onChange={(e) => setInds(inds.map((x) => (x.id === c.id ? { ...x, on: e.target.checked } : x)))} className="h-4 w-4 accent-white" />
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                      <label htmlFor={`ind-${c.id}`} className="flex-1 cursor-pointer text-[12.5px]">{names[c.kind]}</label>
                      {c.period > 0 && (
                        <input type="number" min={2} max={500} value={c.period} aria-label={`${names[c.kind]} period`}
                          onChange={(e) => setInds(inds.map((x) => (x.id === c.id ? { ...x, period: Math.max(2, Math.min(500, Math.round(Number(e.target.value)) || 2)) } : x)))}
                          className="ctl" style={{ width: 64, height: 28, padding: "0 8px", fontSize: 12 }} />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <ReplayChart
              ref={chart}
              tool={tool}
              drawings={drawings}
              onDrawings={changeDrawings}
              onSelect={(id) => setHasSel(!!id)}
              onToolDone={() => { setTool(null); setHasSel(!!chart.current?.hasSelection()); }}
              overlays={chartOverlays}
              panes={ind.panes}
              chartStyle={cstyle}
              onContext={(x, y) => setCtxMenu({ x, y })}
              candles={candles}
              decimals={inst.decimals}
              lines={lines}
              onLineDrag={(id, p) => setDragLv({ id, price: p })}
              onLineDrop={onLineDrop}
              className={cn("w-full text-foreground", extras.length ? "h-[46vh] min-h-[320px]" : "h-[58vh] min-h-[360px]")}
            />
          </Card>
          {extras.length > 0 && (
            <div className={cn("mt-4 grid gap-4", extras.length > 1 ? "md:grid-cols-2" : "")}>
              {extras.map((x) => (
                <ExtraChart key={x.symbol} name={x.name} bars={x.bars} nowT={now} tfMin={tfMin} decimals={x.decimals} inds={inds} style={cstyle} height="30vh"
                  onRemove={() => setExtras((e) => e.filter((y) => y.symbol !== x.symbol))} />
              ))}
            </div>
          )}
          {ctxMenu && (
            <div role="menu" onPointerDown={(e) => e.stopPropagation()} className="rounded-xl border border-white/12 p-1 shadow-2xl"
              style={{ position: "fixed", zIndex: 70, minWidth: 190, background: "rgba(11,11,13,.97)", backdropFilter: "blur(18px)", left: Math.min(ctxMenu.x, (typeof window !== "undefined" ? window.innerWidth : 1200) - 210), top: Math.min(ctxMenu.y, (typeof window !== "undefined" ? window.innerHeight : 800) - 160) }}>
              {([
                ["Edit chart…", () => setEditChart(true)],
                ["Reset view", () => chart.current?.resetView()],
                ["Indicators…", () => setShowInd(true)],
                ["Clear drawings", () => changeDrawings([])],
              ] as const).map(([label, fn]) => (
                <button key={label} role="menuitem" type="button" onClick={() => { fn(); setCtxMenu(null); }}
                  className="block w-full rounded-lg px-3 py-2 text-left text-[13px] transition-colors hover:bg-white/[0.09]">{label}</button>
              ))}
            </div>
          )}
          {editChart && <ChartSettings value={cstyle} onChange={setCstyle} onClose={() => setEditChart(false)} />}
          {atEnd && <p className="mt-3 text-[12.5px] text-muted-foreground">End of data. {pos ? "Close your position to finish." : "Save the session or end it."}</p>}
          <p className="mt-2 hidden px-1 text-[11.5px] text-muted-foreground sm:block">Drag to pan · scroll to zoom · double-click to reset · drag the SL / TP lines · right-click for chart settings · pick a tool, then drag on the chart · Del removes the selected drawing · Space plays/pauses · → steps</p>
        </div>

        <div className="space-y-4">
          <Card className="dashboard-widget p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-[13px] font-semibold">Order</div>
              <div className="metric-num text-[13px] tabular-nums">{price.toFixed(inst.decimals)}</div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Size"><input type="number" min={0} step="any" value={size} onChange={(e) => setSize(Number(e.target.value))} className="ctl" /></Field>
              <Field label="SL (pts)"><input type="number" min={0} step="any" value={slPts} onChange={(e) => setSlPts(e.target.value)} placeholder="—" className="ctl" /></Field>
              <Field label="TP (pts)"><input type="number" min={0} step="any" value={tpPts} onChange={(e) => setTpPts(e.target.value)} placeholder="—" className="ctl" /></Field>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => submit("long")} disabled={!!pos} className="btn-buy">Buy</button>
              <button type="button" onClick={() => submit("short")} disabled={!!pos} className="btn-sell">Sell</button>
            </div>
            <div className="mt-4 border-t border-white/[0.07] pt-3">
              <div className="mb-2 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Pending order</div>
              <div className="grid grid-cols-[88px_1fr] gap-2">
                <select value={pendKind} onChange={(e) => setPendKind(e.target.value as "limit" | "stop")} className="ctl" aria-label="Order type">
                  <option value="limit">Limit</option>
                  <option value="stop">Stop</option>
                </select>
                <input type="number" step="any" value={pendPrice} onChange={(e) => setPendPrice(e.target.value)} placeholder="Price" className="ctl" />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => submitPending("long")} disabled={!!pos} className="btn-ghost-buy">Buy {pendKind}</button>
                <button type="button" onClick={() => submitPending("short")} disabled={!!pos} className="btn-ghost-sell">Sell {pendKind}</button>
              </div>
              {st?.orders.map((o) => (
                <div key={o.id} className="mt-2 flex items-center justify-between rounded-lg border border-white/10 px-3 py-1.5 text-[12px]">
                  <span>{o.side === "long" ? "Buy" : "Sell"} {o.kind} @ <span className="metric-num">{o.price.toFixed(inst.decimals)}</span></span>
                  <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => apply(cancelOrder(st, o.id))}>Cancel</button>
                </div>
              ))}
            </div>
          </Card>

          {pos && st && (
            <Card className="dashboard-widget p-4">
              <div className="flex items-center justify-between">
                <div className="text-[13px] font-semibold">{pos.side === "long" ? "Long" : "Short"} · {pos.size}</div>
                <div className={cn("metric-num text-[1.35rem] font-bold tabular-nums", live >= 0 ? "text-primary" : "text-destructive")}>{money(live, { signed: true })}</div>
              </div>
              <div className="mt-1 text-[12px] text-muted-foreground">
                Entry <span className="metric-num text-foreground">{pos.entry.toFixed(inst.decimals)}</span>
                {pos.sl != null && <> · SL <span className="metric-num text-foreground">{pos.sl.toFixed(inst.decimals)}</span></>}
                {pos.tp != null && <> · TP <span className="metric-num text-foreground">{pos.tp.toFixed(inst.decimals)}</span></>}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" className="btn-ghost" onClick={() => apply(closeManual(st, price, now))}>Close at market</button>
                <button type="button" className="btn-ghost" onClick={() => {
                  const err = checkLevels(pos.side, price, pos.entry, null);
                  if (err) return toast.error("Price hasn't moved far enough to lock break-even.");
                  apply(setLevels(st, pos.entry, undefined));
                }}>SL to break-even</button>
              </div>
            </Card>
          )}

          <Card className="dashboard-widget p-4">
            <div className="mb-3 flex items-baseline justify-between">
              <div className="text-[13px] font-semibold">Session</div>
              <div className={cn("metric-num text-[15px] font-semibold tabular-nums", net >= 0 ? "text-primary" : "text-destructive")}>{money(net, { signed: true })}</div>
            </div>
            {stats && (
              <div className="grid grid-cols-3 gap-y-3 text-[12px]">
                <Stat label="Trades" v={String(stats.trades)} />
                <Stat label="Win rate" v={stats.trades ? `${stats.winRate.toFixed(0)}%` : "—"} />
                <Stat label="Avg R" v={stats.avgR != null ? `${stats.avgR.toFixed(2)}R` : "—"} />
                <Stat label="Profit factor" v={stats.profitFactor != null ? stats.profitFactor.toFixed(2) : "—"} />
                <Stat label="Max DD" v={stats.trades ? money(stats.maxDrawdown) : "—"} />
                <Stat label="Best" v={stats.trades ? money(stats.best, { signed: true }) : "—"} />
              </div>
            )}
            <div className="mt-4 flex gap-2">
              <input value={sessionName} onChange={(e) => setSessionName(e.target.value)} placeholder="Session name" className="ctl" aria-label="Session name" />
              <button type="button" onClick={saveNow} className="btn-ghost shrink-0">Save</button>
            </div>
          </Card>
        </div>
      </div>

      {st && st.closed.length > 0 && (
        <Card className="dashboard-widget mt-4 overflow-hidden p-0">
          <div className="border-b border-white/[0.07] px-4 py-3 text-[13px] font-semibold">Trades</div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[12.5px]">
              <thead>
                <tr className="text-left text-[10.5px] uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-2 font-medium">#</th><th className="px-2 py-2 font-medium">Side</th><th className="px-2 py-2 font-medium">Entry</th>
                  <th className="px-2 py-2 font-medium">Exit</th><th className="px-2 py-2 font-medium">Net</th><th className="px-2 py-2 font-medium">R</th><th className="px-2 py-2 font-medium">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {[...st.closed].reverse().map((t, i) => (
                  <tr key={t.id}>
                    <td className="px-4 py-2 text-muted-foreground">{st.closed.length - i}</td>
                    <td className="px-2 py-2">{t.side === "long" ? "Long" : "Short"} {t.size}</td>
                    <td className="metric-num px-2 py-2 tabular-nums">{t.entry.toFixed(inst.decimals)}</td>
                    <td className="metric-num px-2 py-2 tabular-nums">{t.exit.toFixed(inst.decimals)}</td>
                    <td className={cn("metric-num px-2 py-2 font-semibold tabular-nums", t.net >= 0 ? "text-primary" : "text-destructive")}>{money(t.net, { signed: true })}</td>
                    <td className="metric-num px-2 py-2 tabular-nums">{t.r != null ? `${t.r.toFixed(2)}R` : "—"}</td>
                    <td className="px-2 py-2 uppercase text-muted-foreground">{t.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <Styles />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
function Stat({ label, v }: { label: string; v: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="metric-num mt-0.5 text-[13.5px] font-semibold tabular-nums">{v}</div>
    </div>
  );
}

/** Page-scoped control styles (kept here so the feature is self-contained). */
function Styles() {
  return (
    <style>{`
      .ctl{width:100%;height:38px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);padding:0 12px;font-size:13px;color:inherit;outline:none;transition:border-color .15s,background .15s}
      .ctl:focus{border-color:rgba(255,255,255,.35);background:rgba(255,255,255,.06)}
      .ctl option{background:#0c0c0e;color:#f2f2ee}
      .btn-primary{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 22px;border-radius:999px;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.1);font-size:13px;font-weight:600;transition:background .15s,opacity .15s}
      .btn-primary:hover:not(:disabled){background:rgba(255,255,255,.17)}
      .btn-primary:disabled{opacity:.45;cursor:not-allowed}
      .btn-ghost{height:34px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.03);font-size:12.5px;font-weight:500;transition:background .15s}
      .btn-ghost:hover:not(:disabled){background:rgba(255,255,255,.1)}
      .btn-icon{display:inline-flex;align-items:center;justify-content:center;height:34px;width:34px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);transition:background .15s}
      .btn-icon:hover:not(:disabled){background:rgba(255,255,255,.12)}
      .btn-icon:disabled,.btn-ghost:disabled,.btn-buy:disabled,.btn-sell:disabled,.btn-ghost-buy:disabled,.btn-ghost-sell:disabled{opacity:.4;cursor:not-allowed}
      .btn-buy,.btn-sell{height:42px;border-radius:10px;font-size:13.5px;font-weight:700;transition:filter .15s}
      html .btn-buy,html .btn-sell{color:#050505 !important}
      .btn-buy{background:var(--theme-metric-accent)}
      .btn-sell{background:var(--theme-neg-accent)}
      .btn-buy:hover:not(:disabled),.btn-sell:hover:not(:disabled){filter:brightness(1.1)}
      .btn-ghost-buy,.btn-ghost-sell{height:34px;border-radius:9px;font-size:12px;font-weight:600;background:transparent;transition:background .15s}
      .btn-ghost-buy{border:1px solid var(--theme-metric-accent)}
      .btn-ghost-sell{border:1px solid var(--theme-neg-accent)}
      html .btn-ghost-buy{color:var(--theme-metric-accent) !important}
      html .btn-ghost-sell{color:var(--theme-neg-accent) !important}
      .btn-ghost-buy:hover:not(:disabled),.btn-ghost-sell:hover:not(:disabled){background:rgba(255,255,255,.06)}
    `}</style>
  );
}
