/**
 * The backtester's chart on the Trade Log: the same canvas engine, drawing tools, indicators and "Edit chart" window,
 * opened on one logged trade with its entry and exit as execution marks. Drawings are kept per trade; the look of the chart
 * (colours, marks, templates) is the one set in the backtester.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useServerFn } from "@tanstack/react-start";
import { Activity, Camera, Maximize2, Minimize2, Minus, PencilRuler, Plus, Redo2, Scan, Settings2, Undo2 } from "lucide-react";
import { ChartPane, tfLabel } from "@/components/backtest/ChartPane";
import { DEFAULT_CHART_STYLE, type ChartHandle, type ChartLine, type ChartStyle, type DrawKind, type Drawing, type ExecMark } from "@/components/backtest/ReplayChart";
import { DrawStyleBar, DrawToolbar } from "@/components/backtest/DrawToolbar";
import { DrawSettings } from "@/components/backtest/DrawSettings";
import { ChartSettings } from "@/components/backtest/ChartSettings";
import { IndicatorModal } from "@/components/backtest/IndicatorModal";
import { BT_CSS } from "@/components/backtest/btCss";
import { fetchBacktestBars } from "@/lib/backtest.functions";
import { INSTRUMENTS, resample, type Bar } from "@/lib/backtest/core";
import { loadChartTemplates, saveChartTemplates, type ChartTemplate } from "@/lib/backtest/chartTemplates";
import { rememberDrawStyle } from "@/lib/backtest/drawDefaults";
import { scriptNeeds, type IndConfig } from "@/lib/backtest/indicators";
import { readJSON, writeJSON } from "@/lib/backtest/persist";
import { supabase } from "@/integrations/supabase/client";
import { nsGet, nsSet } from "@/lib/storage";
import { toast } from "@/lib/island-toast";
import { loadCompanionBars, loadSecondCandles } from "@/lib/tradeCandles";
import { useSubscription } from "@/hooks/useSubscription";
import { lineSymbol } from "@/lib/tradeLine";
import type { Trade } from "@/lib/trades";

interface Props {
  trade: Trade;
  /** 1-minute candles, days beyond the trade on both sides */
  bars: Bar[];
  /** the stretch of time the chart opens on */
  from: number;
  to: number;
  entryT: number;
  exitT: number | null;
  entry?: number;
  exit?: number;
  /** where the logged risk would have been hit */
  stop?: number;
  qty?: number;
}

const FRAMES = [1, 3, 5, 15, 30, 60];
/** 15 and 30 seconds, built from one-second candles that are only loaded when asked for */
const SECOND_FRAMES = [0.25, 0.5];
/** the colours "Edit chart" shows as automatic on the light site */
const LIGHT_AUTO = { bg: "#ffffff", textColor: "#26262c", grid: "#f0f0f1", crosshair: "#8a8a8e" };
const ZONES = [
  { id: "America/New_York", name: "New York" },
  { id: "local", name: "My time" },
  { id: "UTC", name: "UTC" },
];
const token = async () => (await supabase.auth.getSession()).data.session?.access_token;
const price2 = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });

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

export function LogChart({ trade, bars, from, to, entryT, exitT, entry, exit, stop, qty }: Props) {
  const light = useLightTheme();
  const symbol = lineSymbol(trade.ticker) ?? trade.ticker.toUpperCase();
  const instrument = INSTRUMENTS.find((i) => i.symbol === symbol);
  const name = instrument?.name ?? trade.ticker.toUpperCase();
  const decimals = instrument?.decimals ?? 2;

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
  const rail = railOn ?? (full && !narrow);
  // candles thinner than about 4px lose their bodies: the opening size follows the trade's length and the chart's width
  const room = Math.max(40, ((width || 800) - 74 - (rail ? 40 : 0)) / 4.5);
  const tf = picked ?? FRAMES.find((m) => (to - from) / 60_000 / m <= room) ?? 15;

  /* ── seconds (the paid data source is the admin's) ── */
  const { isAdmin } = useSubscription();
  const [seconds, setSeconds] = useState<Bar[] | null>(null);
  const [waiting, setWaiting] = useState<number | null>(null);
  const wanted = useRef<number | null>(null);
  const pick = (m: number) => {
    wanted.current = m;
    if (m >= 1 || seconds) {
      setWaiting(null);
      setPicked(m);
      return;
    }
    setWaiting(m);
    void loadSecondCandles(trade, entryT, exitT, token).then((r) => {
      if (wanted.current !== m) return; // another size was chosen meanwhile
      setWaiting(null);
      if (r.ok) {
        setSeconds(r.bars);
        setPicked(m);
      } else toast.error(r.message);
    });
  };
  const fine = tf < 1 && !!seconds;
  const shown = useMemo(() => (tf < 1 && seconds ? resample(seconds, tf) : bars), [tf, seconds, bars]);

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
  const restyle = (next: ChartStyle) => {
    setStyle(next);
    writeJSON("ts-log-execmarks-v1", next.execMarks);
    writeJSON("ts-log-tz-v1", next.tz ?? "America/New_York");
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
  const needs = useMemo(() => scriptNeeds(inds).filter((s) => s !== symbol), [inds, symbol]);
  const fetchRecent = useServerFn(fetchBacktestBars);
  const fetchRef = useRef(fetchRecent);
  fetchRef.current = fetchRecent;
  const day = (trade.datetime ?? "").slice(0, 10);
  useEffect(() => {
    let alive = true;
    for (const sy of needs) {
      if (others[sy]) continue;
      void loadCompanionBars(sy, bars, day, token, async (s, range) => {
        const r = await fetchRef.current({ data: { symbol: s, range } });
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
    const mark = (t: number, p: number, buy: boolean): ExecMark => ({ t, price: p, side: buy ? "buy" : "sell", label: `${buy ? "Buy" : "Sell"}${qty ? ` ${qty}` : ""} @ ${short(p)}`, ...(qty ? { size: qty } : {}) });
    // times are logged to the minute: on a seconds chart the mark sits on the first candle of that minute that traded the price
    const at = (t: number, p: number) => (fine ? (shown.find((b) => b.t >= t && b.t < t + 60_000 && b.l <= p && b.h >= p)?.t ?? t) : t);
    const inPrice = entry ?? near(entryT);
    const out = [mark(at(entryT, inPrice), inPrice, long)];
    if (exitT !== null) {
      const outPrice = exit ?? near(exitT);
      out.push(mark(at(exitT, outPrice), outPrice, !long));
    }
    return out;
  }, [bars, shown, fine, entryT, exitT, entry, exit, qty, long]);
  const lines = useMemo<ChartLine[]>(() => (stop === undefined ? [] : [{ id: "stop", price: stop, tone: "down", label: "STOP", dashed: true, bare: true }]), [stop]);
  // seconds open closer in, so the candles stay readable
  const home = useMemo(() => (fine ? { from: entryT - 5 * 60_000, to: (exitT ?? entryT) + 5 * 60_000 } : { from, to }), [fine, from, to, entryT, exitT]);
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
  const dialog = indOpen || editChart || !!drawingSettings;
  // full screen redraws the chart from scratch: nothing is selected on the new one
  useEffect(() => {
    setSelId(null);
  }, [full]);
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
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z") return;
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
          {[...(isAdmin ? SECOND_FRAMES : []), ...(full ? FRAMES : [...new Set([1, 5, 15, ...(tf >= 1 ? [tf] : [])])].sort((a, b) => a - b))].map((m) => (
            <button key={m} type="button" aria-pressed={tf === m} aria-busy={waiting === m} onClick={() => pick(m)}>
              {waiting === m ? "…" : tfLabel(m)}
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
        <button type="button" aria-pressed={rail} onClick={() => setRailOn(!rail)} title="Drawing tools" aria-label="Drawing tools">
          <PencilRuler />
        </button>
        {(full || rail) && (
          <>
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
        <button type="button" className="lc-max" onClick={() => setFull((f) => !f)} title={full ? "Exit full screen (Esc)" : "Full screen"} aria-label={full ? "Exit full screen" : "Full screen"}>
          {full ? <Minimize2 /> : <Maximize2 />}
        </button>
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
            bars={shown}
            nowT={shown[shown.length - 1].t + 60_000}
            tfMin={tf}
            inds={inds}
            onInds={keepInds}
            onEditInd={(id) => {
              setIndEdit(id);
              setIndOpen(true);
            }}
            companions={fine ? {} : others /* one-minute candles of another market cannot be compared with seconds */}
            style={chartStyle}
            active
            multi={false}
            syncCross={false}
            tool={tool}
            magnet={magnet}
            locked={locked}
            hidden={hidden}
            drawings={drawings}
            lines={lines}
            marks={marks}
            home={home}
            pageScroll={narrow && !full}
            onHoverBar={setHover}
            onActivate={() => {}}
            onDrawings={change}
            onToolDone={() => setTool(null)}
            onSelect={setSelId}
            onContext={(x, y, _price, drawing) => setMenu({ x, y, drawing })}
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
          {full && hover && <div className="lc-read">{`O ${price2(hover.o)}  H ${price2(hover.h)}  L ${price2(hover.l)}  C ${price2(hover.c)}`}</div>}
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
                    ["Indicators…", () => setIndOpen(true)],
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
