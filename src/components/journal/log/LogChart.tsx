/**
 * The backtester's chart on the Trade Log: the same canvas engine, drawing tools, indicators and "Edit chart" window,
 * opened on one logged trade with its entry and exit as execution marks. Drawings are kept per trade; the look of the chart
 * (colours, marks, templates) is the one set in the backtester.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useServerFn } from "@tanstack/react-start";
import { Activity, Camera, Maximize2, Minimize2, Minus, PencilRuler, Plus, Redo2, Scan, Settings2, Undo2, Share2 } from "lucide-react";
import { ChartPane, tfLabel } from "@/components/backtest/ChartPane";
import { DEFAULT_CHART_STYLE, type ChartHandle, type ChartStyle, type DrawKind, type Drawing, type ExecMark } from "@/components/backtest/ReplayChart";
import { DrawStyleBar, DrawToolbar } from "@/components/backtest/DrawToolbar";
import { DrawSettings } from "@/components/backtest/DrawSettings";
import { ChartSettings } from "@/components/backtest/ChartSettings";
import { IndicatorModal } from "@/components/backtest/IndicatorModal";
import { IntervalPrompt, typeDigit } from "@/components/backtest/IntervalPrompt";
import { BT_CSS } from "@/components/backtest/btCss";
import { fetchWindowBars } from "@/lib/backtest.functions";
import { anchorOf, baseIntervalMin, bucketStart, INSTRUMENTS, nextBucketStart, type Bar } from "@/lib/backtest/core";
import { loadChartTemplates, saveChartTemplates, type ChartTemplate } from "@/lib/backtest/chartTemplates";
import { rememberDrawStyle } from "@/lib/backtest/drawDefaults";
import { scriptNeeds, type IndConfig } from "@/lib/backtest/indicators";
import { readJSON, writeJSON } from "@/lib/backtest/persist";
import { NY, setJournalZone, useJournalZone } from "@/lib/journalTime";
import { supabase } from "@/integrations/supabase/client";
import { nsGet, nsSet } from "@/lib/storage";
import { toast } from "@/lib/island-toast";
import { chartSymbol, loadCompanionBars } from "@/lib/tradeCandles";
import { tradePartials, type Trade } from "@/lib/trades";
import { toMinutes } from "@/lib/tradeLine";

interface Props {
  trade: Trade;
  /** candles far beyond the trade on both sides: 1-minute, or coarser for old trades */
  bars: Bar[];
  /** the stretch of time the chart opens on */
  from: number;
  to: number;
  entryT: number;
  exitT: number | null;
  entry?: number;
  exit?: number;
  qty?: number;
  /** the logged price or time is not on these candles */
  off?: "price" | "time";
  onShare?: () => void;
}

const FRAMES = [1, 3, 5, 15, 30, 60, 240, 1440];
/** the sizes on the small chart's bar: bigger ones are made out of the loaded candles, with older ones fetched */
const SMALL_FRAMES = [1, 5, 15, 30, 60, 240, 1440];
/** no price lines on a logged trade: only its executions are marked */
const NO_LINES: never[] = [];
/** the colours "Edit chart" shows as automatic on the light site */
const LIGHT_AUTO = { bg: "#ffffff", textColor: "#26262c", grid: "#f0f0f1", crosshair: "#8a8a8e" };
const ZONES = [
  { id: "America/New_York", name: "New York" },
  { id: "local", name: "My time" },
  { id: "UTC", name: "UTC" },
];
const token = async () => (await supabase.auth.getSession()).data.session?.access_token;
const DAY = 86_400_000;
/**
 * The trade's own candles reach only a few days around it, which is a handful of 1-hour ones. So each candle size also
 * loads the days before them from the live source: the size in minutes, and how many days it reaches back.
 */
const HISTORY = [
  { min: 1440, interval: "1d", back: 390 },
  { min: 60, interval: "1h", back: 90 },
  { min: 5, interval: "5m", back: 20 },
  { min: 1, interval: "1m", back: 10 },
] as const;
const priceTo = (v: number, digits: number) => v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const short = (v: number, digits: number) => v.toLocaleString("en-US", { maximumFractionDigits: digits });

/** True while the site shows its light canvas. */
function useLightTheme() {
  const read = () => typeof document !== "undefined" && document.documentElement.classList.contains("light-canvas");
  const [light, setLight] = useState(read);
  useEffect(() => {
    const seen = new MutationObserver(() => setLight(read()));
    seen.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    setLight(read());
    return () => seen.disconnect();
  }, []);
  return light;
}

/** The backtester's chart look, plus this page's own two choices: marks on, New York time. */
function loadStyle(): ChartStyle {
  const saved = readJSON<Partial<ChartStyle> | null>("ts-backtest-style-v1", null);
  return {
    ...DEFAULT_CHART_STYLE,
    execSize: 12,
    ...(saved && typeof saved === "object" ? saved : {}),
    execMarks: readJSON<boolean>("ts-log-execmarks-v1", true),
    tz: readJSON<string>("ts-log-tz-v1", "America/New_York"),
  };
}

export function LogChart({ trade, bars, from, to, entryT, exitT, entry, exit, qty, off, onShare }: Props) {
  const light = useLightTheme();
  const symbol = chartSymbol(trade.ticker) ?? trade.ticker.toUpperCase();
  const instrument = INSTRUMENTS.find((i) => i.symbol === symbol);
  const name = instrument?.name ?? trade.ticker.toUpperCase();
  // forex moves in the fourth and fifth decimal (third for yen pairs), and so do very cheap coins and shares
  const decimals = symbol.endsWith("=X") ? (symbol.includes("JPY") ? 3 : 5) : (instrument?.decimals ?? ((entry ?? bars[0].c) < 10 ? 4 : 2));

  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [full, setFull] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [style, setStyle] = useState<ChartStyle>(loadStyle);
  const [templates, setTemplates] = useState<ChartTemplate[]>(() => loadChartTemplates());
  const [inds, setInds] = useState<IndConfig[]>(() => readJSON<IndConfig[]>("ts-log-inds-v1", []));
  const [indOpen, setIndOpen] = useState(false);
  const [indEdit, setIndEdit] = useState<string | null>(null);
  const [editChart, setEditChart] = useState(false);
  const [typed, setTyped] = useState<string | null>(null); // the interval being typed
  const [tool, setTool] = useState<DrawKind | null>(null);
  const [magnet, setMagnet] = useState(false);
  const [locked, setLocked] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [railOn, setRailOn] = useState<boolean | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; drawing?: string } | null>(null);
  const [drawingSettings, setDrawingSettings] = useState<string | null>(null);
  const [hover, setHover] = useState<Bar | null>(null);
  const [others, setOthers] = useState<Record<string, Bar[]>>({});
  const chart = useRef<ChartHandle>(null);

  useEffect(() => {
    if (!box) return;
    const read = () => setWidth(box.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(box);
    return () => ro.disconnect();
  }, [box]);

  const narrow = width > 0 && width < 560;
  // the small chart stays bare: the tools come out with the pencil, or in full screen
  const rail = full && (railOn ?? !narrow); // the small chart is for looking: every tool is in the big view
  // candles thinner than about 4px lose their bodies: the opening size follows the trade's length and the chart's width
  const room = Math.max(40, ((width || 800) - 74 - (rail ? 40 : 0)) / 4.5);
  // only the sizes these candles can build: nothing finer than they are
  const base = useMemo(() => baseIntervalMin(bars), [bars]);
  const frames = useMemo(() => FRAMES.filter((m) => m >= base && m % base === 0 && (m < 1440 || base >= 1440)), [base]);
  const tf = picked ?? frames.find((m) => (to - from) / 60_000 / m <= room) ?? (frames.includes(15) ? 15 : frames[0]);

  /* ── drawings, kept with the trade ── */
  const key = `ts-log-draw-${trade.id}`;
  const [drawings, setDrawings] = useState<Drawing[]>(() => {
    try {
      const v = JSON.parse(nsGet(key) || "[]");
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  });
  const now = useRef(drawings);
  now.current = drawings;
  const past = useRef<Drawing[][]>([]);
  const future = useRef<Drawing[][]>([]);
  const lastChange = useRef(0);
  const put = useCallback(
    (next: Drawing[]) => {
      now.current = next;
      setDrawings(next);
      try {
        nsSet(key, JSON.stringify(next));
      } catch {
        /* storage full or blocked: the drawing stays on screen */
      }
    },
    [key],
  );
  const change = (next: Drawing[]) => {
    const t = Date.now();
    // a drag sends many updates: only the first of a burst is an undo step
    if (t - lastChange.current > 500) {
      past.current.push(now.current);
      if (past.current.length > 100) past.current.shift();
      future.current = [];
    }
    lastChange.current = t;
    put(next);
  };
  const undo = () => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(now.current);
    lastChange.current = 0;
    put(prev);
    setSelId(null);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(now.current);
    lastChange.current = 0;
    put(next);
    setSelId(null);
  };
  const clone = (d: Drawing) => {
    const shift = tf * 60_000 * 3;
    const q = (p: { t: number; p: number }) => ({ t: p.t + shift, p: p.p });
    const copy: Drawing = { ...d, id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, a: q(d.a), b: d.b && q(d.b), c: d.c && q(d.c), pts: d.pts?.map(q), m: d.m?.map(q) };
    change([...now.current, copy]);
    chart.current?.selectById(copy.id);
  };
  const selected = drawings.find((d) => d.id === selId);
  const inSettings = drawings.find((d) => d.id === drawingSettings);

  /* ── look and indicators ── */
  // the trade form sets the same clock: follow it
  const journal = useJournalZone();
  useEffect(() => {
    setStyle((s) => (s.tz === journal ? s : { ...s, tz: journal }));
  }, [journal]);
  const restyle = (next: ChartStyle) => {
    setStyle(next);
    writeJSON("ts-log-execmarks-v1", next.execMarks);
    setJournalZone(next.tz ?? NY);
    // the rest of the look is shared with the backtester; its own marks switch and time zone stay as they were
    const theirs = readJSON<Partial<ChartStyle>>("ts-backtest-style-v1", {});
    const shared: Partial<ChartStyle> = { ...next };
    delete shared.execMarks;
    delete shared.tz;
    writeJSON("ts-backtest-style-v1", { ...DEFAULT_CHART_STYLE, ...shared, execMarks: theirs.execMarks ?? false, ...(theirs.tz ? { tz: theirs.tz } : {}) });
  };
  const keepInds = (next: IndConfig[]) => {
    setInds(next);
    writeJSON("ts-log-inds-v1", next);
  };
  const saveTemplate = () => {
    const title = window.prompt("Template name", "")?.trim().slice(0, 30);
    if (!title) return;
    const next = [...templates.filter((t) => t.name.toLowerCase() !== title.toLowerCase()), { id: `t${Date.now().toString(36)}`, name: title, style: { ...style }, inds: inds.map((x) => ({ ...x })) }].sort((a, b) => a.name.localeCompare(b.name));
    setTemplates(next);
    saveChartTemplates(next);
    toast.success(`Template “${title}” saved`);
  };
  const applyTemplate = (t: ChartTemplate) => {
    restyle({ ...DEFAULT_CHART_STYLE, ...t.style, tz: style.tz, execMarks: style.execMarks });
    keepInds(t.inds.map((x) => ({ ...x })));
  };
  const deleteTemplate = (id: string) => {
    const next = templates.filter((t) => t.id !== id);
    setTemplates(next);
    saveChartTemplates(next);
  };

  // indicators that compare markets need the other market's candles over the same stretch
  // indicators belong to the big view: the small chart stays clean (they are kept, and come back when it is enlarged)
  const shownInds = useMemo(() => (full ? inds : []), [full, inds]);
  const needs = useMemo(() => scriptNeeds(shownInds).filter((s) => s !== symbol), [shownInds, symbol]);
  const fetchWindow = useServerFn(fetchWindowBars);
  const fetchRef = useRef(fetchWindow);
  fetchRef.current = fetchWindow;
  const day = (trade.datetime ?? "").slice(0, 10);
  useEffect(() => {
    let alive = true;
    for (const sy of needs) {
      if (others[sy]) continue;
      void loadCompanionBars(sy, bars, day, token, async (s, interval, a, b) => {
        const r = await fetchRef.current({ data: { symbol: s, interval, from: a, to: b } });
        return r.ok ? r.bars : null;
      })
        .then((got) => {
          if (alive) setOthers((o) => ({ ...o, [sy]: got }));
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needs, bars]);

  /* ── earlier candles for the size on screen ── */
  const tier = HISTORY.find((h) => tf >= h.min && tf % h.min === 0) ?? HISTORY[HISTORY.length - 1];
  const [history, setHistory] = useState<Record<string, Bar[]>>({});
  const historyKey = `${symbol}|${entryT}|${tier.min}`;
  // only once the trader looks further: the small chart as it opens needs nothing more
  const wanted = full || picked !== null;
  useEffect(() => {
    if (!wanted || history[historyKey]) return;
    let alive = true;
    const midnight = Math.floor(entryT / DAY) * DAY;
    void fetchRef.current({ data: { symbol, interval: tier.interval, from: midnight - tier.back * DAY, to: midnight + DAY } })
      .then((r) => {
        if (alive && r.ok && r.bars.length) setHistory((h) => ({ ...h, [historyKey]: r.bars }));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, historyKey]);
  // they end where the trade's own candles begin (on a whole candle), and never replace them
  const [older, own] = useMemo(() => {
    const more = history[historyKey];
    if (!more?.length || !bars.length) return [undefined, bars] as const;
    const anchor = anchorOf(symbol);
    const start = bucketStart(bars[0].t, tier.min, anchor);
    // a candle they begin in the middle of comes whole from the history, unless that is the trade's own candle
    const next = start === bars[0].t ? start : nextBucketStart(bars[0].t, tier.min, anchor);
    const cut = next <= bucketStart(entryT, tier.min, anchor) ? next : start;
    const before = more.filter((b) => b.t < cut);
    return before.length ? ([before, bars.filter((b) => b.t >= cut)] as const) : ([undefined, bars] as const);
  }, [bars, history, historyKey, symbol, tier.min, entryT]);
  // the opening view was worked out from the few candles there were: once the earlier ones arrive, take it again
  useEffect(() => {
    if (older) chart.current?.resetView();
  }, [older]);

  /* ── the trade on the chart ── */
  const long = trade.direction === "Long";
  const marks = useMemo<ExecMark[]>(() => {
    const near = (t: number) => {
      let found = bars[0];
      for (const b of bars) {
        if (b.t > t) break;
        found = b;
      }
      return found.c;
    };
    const mark = (t: number, p: number, buy: boolean): ExecMark => ({ t, price: p, side: buy ? "buy" : "sell", label: `${buy ? "Buy" : "Sell"}${qty ? ` ${qty}` : ""} @ ${short(p, decimals)}`, ...(qty ? { size: qty } : {}) });
    // a price that is nowhere near the candles would be off the screen: the mark stays on the candle, the label says what was logged
    const put = (t: number, logged: number | undefined, buy: boolean): ExecMark => {
      const m = mark(t, logged ?? near(t), buy);
      return off ? { ...m, price: near(t) } : m;
    };
    const partials = tradePartials(trade);
    const start = toMinutes(trade.entryTime) ?? 0;
    const holds = (b: Bar, p: number, room = 0) => p >= b.l - room && p <= b.h + room;
    // the first candle after the entry that traded at a price (or, failing that, came close): where a partial with no time belongs
    const held = bars.filter((b) => b.t + base * 60_000 > entryT && (exitT === null || b.t <= exitT));
    const touch = (p: number) => (held.find((b) => holds(b, p)) ?? held.find((b) => holds(b, p, p * 0.001)))?.t;
    const sold = (t: number, p: number, size: number | undefined): ExecMark => {
      const m = mark(t, p, !long);
      return { ...m, label: `Partial · ${long ? "Sell" : "Buy"}${size ? ` ${size}` : ""} @ ${short(p, decimals)}`, size, ...(off ? { price: near(t) } : {}) };
    };
    const out = [put(entryT, entry, long)];
    for (const p of partials) {
      const m = toMinutes(p.time);
      out.push(sold(m === null ? (touch(p.price) ?? exitT ?? entryT) : entryT + ((m - start + 1440) % 1440) * 60_000, p.price, p.qty));
    }
    // what the partials left is closed at the exit
    const left = qty && partials.every((p) => p.qty) ? qty - partials.reduce((s, p) => s + p.qty!, 0) : qty;
    if (exitT !== null && !(partials.length && (left ?? 1) <= 0)) {
      // a "Partials" trade with none listed may carry the partial's price: the mark goes where that price traded
      const at = !off && !partials.length && trade.status === "Partials" && exit !== undefined && !bars.some((b) => b.t <= exitT && b.t + base * 60_000 > exitT && holds(b, exit)) ? (touch(exit) ?? exitT) : exitT;
      const m = put(at, exit, !long);
      out.push(partials.length && left ? { ...m, label: `${long ? "Sell" : "Buy"} ${left} @ ${short(exit ?? near(at), decimals)}`, size: left } : m);
    }
    return out;
    // the partials live in the trade's confluences
  }, [bars, base, entryT, exitT, entry, exit, qty, long, off, decimals, trade.confluences, trade.entryTime, trade.status]);
  const home = useMemo(() => ({ from, to }), [from, to]);
  /* ── menus and full screen ── */
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (!(e.target as Element | null)?.closest?.(".lc-menu")) setMenu(null);
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("scroll", close, true);
    };
  }, [menu]);
  useEffect(() => {
    if (!full) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [full]);
  const dialog = indOpen || editChart || !!drawingSettings || typed !== null;
  // full screen redraws the chart from scratch: nothing is selected on the new one
  useEffect(() => {
    setSelId(null);
    setTool(null);
    setMenu(null);
    setTyped(null);
  }, [full]);
  // in the big view, typing a number asks for that candle size, as in the backtester
  useEffect(() => {
    if (!full || indOpen || editChart || drawingSettings) return;
    const digit = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !/^[0-9]$/.test(e.key)) return;
      if ((e.target as HTMLElement | null)?.closest?.("input, select, textarea, [contenteditable]")) return;
      e.preventDefault();
      setTyped((c) => typeDigit(c, e.key));
    };
    window.addEventListener("keydown", digit);
    return () => window.removeEventListener("keydown", digit);
  }, [full, indOpen, editChart, drawingSettings]);
  const pickSize = (minutes: number) => {
    // bigger candles are made out of the loaded ones: nothing finer than they are
    if (minutes >= base && minutes % base === 0) setPicked(minutes);
    else toast.error(`This trade's candles are ${tfLabel(base)}: pick a multiple of that.`);
  };
  useEffect(() => {
    if (!full || dialog) return;
    const esc = (e: KeyboardEvent) => {
      // Escape first drops the tool in hand or the selected drawing
      if (e.key === "Escape" && !tool && !selected && !menu) setFull(false);
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [full, dialog, tool, selected, menu]);

  const keys = (e: React.KeyboardEvent) => {
    if (!full || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z") return;
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  };

  const chartStyle: ChartStyle = { ...style, bg: style.bg || (light ? "#ffffff" : "#0b0d12") };
  const zone = style.tz ?? "America/New_York";

  const view = (
    <div ref={setBox} className={full ? "lc lc-full" : "lc"} data-light={light || undefined} data-narrow={narrow || undefined} onKeyDown={keys}>
      <div className="lc-top" role="toolbar" aria-label="Chart">
        <span className="lc-group" role="group" aria-label="Candle size">
          {[...new Set(full ? [...frames, ...(1440 % base === 0 ? [1440] : []), tf] : [...SMALL_FRAMES.filter((m) => m >= base && m % base === 0), tf])].sort((a, b) => a - b).map((m) => (
            <button key={m} type="button" aria-pressed={tf === m} onClick={() => setPicked(m)}>
              {tfLabel(m)}
            </button>
          ))}
        </span>
        {full && (
          <>
            <button type="button" onClick={() => { setIndEdit(null); setIndOpen(true); }} title="Indicators" aria-label="Indicators">
              <Activity /> <span className="lc-word">Indicators</span>
            </button>
            <button type="button" onClick={() => setEditChart(true)} title="Edit chart" aria-label="Edit chart">
              <Settings2 /> <span className="lc-word">Edit chart</span>
            </button>
          </>
        )}
        {full && (
          <>
            <button type="button" aria-pressed={rail} onClick={() => setRailOn(!rail)} title="Drawing tools" aria-label="Drawing tools">
              <PencilRuler />
            </button>
            <button type="button" onClick={undo} title="Undo (Ctrl+Z)" aria-label="Undo">
              <Undo2 />
            </button>
            <button type="button" onClick={redo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
              <Redo2 />
            </button>
          </>
        )}
        <span className="lc-space" />
        {full && (
          <>
            <select value={zone} onChange={(e) => restyle({ ...style, tz: e.target.value })} aria-label="Time zone" title="Time zone of the chart">
              {ZONES.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
              {!ZONES.some((z) => z.id === zone) && <option value={zone}>{zone}</option>}
            </select>
            <button type="button" onClick={() => chart.current?.zoomBy(1.35)} title="Zoom out" aria-label="Zoom out">
              <Minus />
            </button>
            <button type="button" onClick={() => chart.current?.zoomBy(0.74)} title="Zoom in" aria-label="Zoom in">
              <Plus />
            </button>
            <button type="button" onClick={() => chart.current?.resetView()} title="Back to the trade" aria-label="Back to the trade">
              <Scan />
            </button>
            <button
              type="button"
              title="Save screenshot"
              aria-label="Screenshot"
              onClick={() => {
                const url = chart.current?.snapshot();
                if (!url) return;
                const a = document.createElement("a");
                a.href = url;
                a.download = `${trade.ticker.toUpperCase()}-${day}.png`;
                a.click();
              }}
            >
              <Camera />
            </button>
          </>
        )}
        <button type="button" className="lc-max" onClick={() => setFull((f) => !f)} data-cta={full ? undefined : true} title={full ? "Exit full screen (Esc)" : "Draw, add indicators and edit the chart"} aria-label={full ? "Exit full screen" : "Full screen"}>
          {full ? <Minimize2 /> : <Maximize2 />}
          {!full && <span className="lc-word">Full screen</span>}
        </button>
        {!full && onShare && (
          <button type="button" onClick={onShare} title="Share" aria-label="Share">
            <Share2 />
          </button>
        )}
      </div>

      <div className="lc-body">
        {rail && (
          <div className="lc-rail">
            <DrawToolbar
              portal
              noFavBar={!full}
              tool={tool}
              onTool={setTool}
              magnet={magnet}
              onMagnet={setMagnet}
              locked={locked}
              onLocked={setLocked}
              hidden={hidden}
              onHidden={setHidden}
              hasObjects={drawings.length > 0}
              onClear={() => {
                change([]);
                setSelId(null);
              }}
            />
          </div>
        )}
        <div className="lc-stage">
          <ChartPane
            ref={chart}
            name={name}
            symbol={symbol}
            decimals={decimals}
            bars={own}
            back={older}
            nowT={bars[bars.length - 1].t + 60_000}
            tfMin={tf}
            inds={shownInds}
            onInds={keepInds}
            onEditInd={(id) => {
              setIndEdit(id);
              setIndOpen(true);
            }}
            companions={others}
            style={chartStyle}
            active
            multi={false}
            syncCross={false}
            tool={tool}
            magnet={magnet}
            locked={locked || !full}
            hidden={hidden}
            drawings={drawings}
            lines={NO_LINES}
            marks={marks}
            home={home}
            pageScroll={narrow && !full}
            onHoverBar={setHover}
            onActivate={() => {}}
            onDrawings={change}
            onToolDone={() => setTool(null)}
            onSelect={setSelId}
            onContext={(x, y, _price, drawing) => {
              if (full) setMenu({ x, y, drawing });
            }}
          />
          {selected && !hidden && (
            <div className="lc-style lc-dark">
              <DrawStyleBar
                d={selected}
                onChange={(patch) => {
                  const next = { ...selected, ...patch };
                  rememberDrawStyle(next);
                  change(now.current.map((d) => (d.id === selected.id ? next : d)));
                }}
                onDelete={() => {
                  chart.current?.deleteSelected();
                  setSelId(null);
                }}
                onClone={() => clone(selected)}
              />
            </div>
          )}
          {full && hover && <div className="lc-read">{`O ${priceTo(hover.o, decimals)}  H ${priceTo(hover.h, decimals)}  L ${priceTo(hover.l, decimals)}  C ${priceTo(hover.c, decimals)}`}</div>}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <style>{`.lc-dark{${BT_CSS}}`}</style>
      {full ? createPortal(<div className="tl">{view}</div>, document.body) : view}
      {createPortal(
        <div className="lc-dark lc-over">
          {menu && (
            <div role="menu" className="bt-menu lc-menu" style={{ position: "fixed", left: Math.min(menu.x, window.innerWidth - 210), top: Math.min(menu.y, window.innerHeight - 210), width: 196 }}>
              {(menu.drawing
                ? [
                    ["Settings…", () => setDrawingSettings(menu.drawing!)],
                    ["Clone", () => { const d = now.current.find((x) => x.id === menu.drawing); if (d) clone(d); }],
                    ["Delete", () => { change(now.current.filter((x) => x.id !== menu.drawing)); setSelId(null); }],
                  ]
                : [
                    ["Edit chart…", () => setEditChart(true)],
                    ...(full ? [["Indicators…", () => setIndOpen(true)]] : []),
                    ["Back to the trade", () => chart.current?.resetView()],
                    ["Show all data", () => chart.current?.fitAll()],
                    ["Remove drawings", () => { change([]); setSelId(null); }],
                  ]
              ).map(([label, run]) => (
                <button
                  key={label as string}
                  role="menuitem"
                  type="button"
                  className="bt-mitem"
                  onClick={() => {
                    (run as () => void)();
                    setMenu(null);
                  }}
                >
                  {label as string}
                </button>
              ))}
            </div>
          )}
          {typed !== null && <IntervalPrompt value={typed} onChange={setTyped} onClose={() => setTyped(null)} onPick={pickSize} />}
          {indOpen && <IndicatorModal inds={inds} onChange={keepInds} initialEdit={indEdit} onClose={() => { setIndOpen(false); setIndEdit(null); }} />}
          {editChart && (
            <ChartSettings value={style} auto={light ? LIGHT_AUTO : undefined} onChange={restyle} onClose={() => setEditChart(false)} templates={templates} onSaveTemplate={saveTemplate} onApplyTemplate={applyTemplate} onDeleteTemplate={deleteTemplate} />
          )}
          {inSettings && (
            <DrawSettings
              d={inSettings}
              onChange={(patch) => change(now.current.map((d) => (d.id === inSettings.id ? { ...d, ...patch } : d)))}
              onCancel={(orig) => {
                change(now.current.map((d) => (d.id === orig.id ? orig : d)));
                setDrawingSettings(null);
              }}
              onClose={() => {
                rememberDrawStyle(inSettings);
                setDrawingSettings(null);
              }}
            />
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
