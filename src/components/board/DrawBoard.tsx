import { useCallback, useEffect, useRef, useState, useLayoutEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { getActiveUserId, syncedSet } from "@/lib/storage";
import { boardStamp, downloadBoard, uploadBoard } from "@/lib/boardCloud";
import { toast } from "@/lib/island-toast";
import {
  ArrowUpRight,
  BringToFront,
  ChartCandlestick,
  FlipVertical2,
  Circle,
  Clipboard,
  Crop,
  Lock,
  Unlock,
  Keyboard,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignHorizontalSpaceBetween,
  AlignVerticalSpaceBetween,
  Expand,
  Shrink,
  Scissors,
  ClipboardPaste,
  CopyPlus,
  CheckSquare,
  Undo,
  NotebookPen,
  Copy,
  Download,
  Eraser,
  Hand,
  Highlighter,
  ImagePlus,
  Maximize,
  Minus,
  MousePointer2,
  Moon,
  Pencil,
  Redo2,
  SendToBack,
  Square,
  Sun,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useThemePreferences } from "@/lib/theme-preferences";
import { AnalysisPanel } from "./AnalysisPanel";
import { fileScreenshot, requestOpenAnalysis } from "@/lib/analyses";
import {
  FONT_FAMILY,
  FONT_PX,
  HANDLE_CURSOR,
  LINE_HEIGHT,
  STROKE_PX,
  boxOf,
  boxesOverlap,
  drawShape,
  fontPx,
  geomBox,
  handlesFor,
  lineCurve,
  hitShape,
  measureText,
  normBox,
  resolveColor,
  scaleShape,
  snapEnd,
  translate,
  uid,
  unionBox,
  type Box,
  type Cam,
  type Dash,
  type Handle,
  type HandleId,
  type Shape,
  type Size,
  type Tool,
} from "./geometry";
import { DEFAULT_CANDLES, STAMPS, buildStamp, dragCandle, isCandle, snapCandles, snapPoint, type Attach, type CandleColors, type CandlePrefs, type Stamp } from "./candles";

/** how close (screen px) the pointer has to be for Ctrl to take hold of a candle */
const ATTACH_PX = 18;

const DB_NAME = "ts-board";
const STORE = "kv";
const BOARD_KEY = "board";
const LEGACY_KEY = "ts:board:v1";
const PREFS_KEY = "ts:board:prefs:v2"; // v2: board defaults to a clean white canvas
const boardKey = () => {
  const uid = getActiveUserId();
  return uid ? `${BOARD_KEY}:${uid}` : BOARD_KEY;
};
type SavedBoard = { shapes?: Shape[]; cam?: Cam; stamp?: string | null; unsent?: boolean };

/** IndexedDB holds far more than localStorage's ~5 MB, so screenshots no longer fill the board. */
function idbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const r = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result as T | undefined);
    r.onerror = () => reject(r.error);
  });
}
async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

const PALETTE: { key: string; hex: string; name: string }[] = [
  { key: "black", hex: "#000000", name: "Black" },
  { key: "white", hex: "#ffffff", name: "White" },
  { key: "gray", hex: "#9aa0a6", name: "Grey" },
  { key: "lviolet", hex: "#e879f9", name: "Pink" },
  { key: "violet", hex: "#a855f7", name: "Violet" },
  { key: "blue", hex: "#3b82f6", name: "Blue" },
  { key: "lblue", hex: "#38bdf8", name: "Sky" },
  { key: "yellow", hex: "#facc15", name: "Yellow" },
  { key: "orange", hex: "#fb923c", name: "Orange" },
  { key: "green", hex: "#16a34a", name: "Green" },
  { key: "lgreen", hex: "#4ade80", name: "Lime" },
  { key: "red", hex: "#ef4444", name: "Red" },
];

const TOOLS: { id: Tool; label: string; key: string; icon: typeof Pencil; rotate?: boolean }[] = [
  { id: "select", label: "Select", key: "V", icon: MousePointer2 },
  { id: "hand", label: "Hand (pan)", key: "H", icon: Hand },
  { id: "pen", label: "Draw", key: "P", icon: Pencil },
  { id: "highlighter", label: "Highlighter", key: "M", icon: Highlighter },
  { id: "eraser", label: "Eraser", key: "E", icon: Eraser },
  { id: "line", label: "Line", key: "L", icon: Minus, rotate: true },
  { id: "arrow", label: "Arrow", key: "A", icon: ArrowUpRight },
  { id: "rect", label: "Rectangle", key: "R", icon: Square },
  { id: "ellipse", label: "Ellipse", key: "O", icon: Circle },
  { id: "text", label: "Text", key: "T", icon: Type },
  { id: "candle", label: "Candles, swings & FVG", key: "K", icon: ChartCandlestick },
  { id: "capture", label: "Capture area → Review", key: "C", icon: Crop },
];

const SIZES: { id: Size; label: string }[] = [
  { id: "s", label: "S" },
  { id: "m", label: "M" },
  { id: "l", label: "L" },
  { id: "xl", label: "XL" },
];

const DASHES: { id: Dash; label: string; glyph: string }[] = [
  { id: "solid", label: "Solid", glyph: "———" },
  { id: "dashed", label: "Dashed", glyph: "– – –" },
  { id: "dotted", label: "Dotted", glyph: "· · · ·" },
];

type Pt = [number, number];

type Drag =
  | { kind: "pan"; sx: number; sy: number; cx: number; cy: number }
  | { kind: "pinch"; d0: number; z0: number; wx: number; wy: number }
  | { kind: "draw"; ox: number; oy: number; before: Shape[]; raw?: Pt[]; last?: Pt }
  | { kind: "erase"; before: Shape[]; removed: boolean; last: Pt }
  | { kind: "move"; x0: number; y0: number; orig: Shape[]; before: Shape[]; moved: boolean }
  | { kind: "stamp"; before: Shape[] }
  | { kind: "resize"; handle: HandleId; before: Shape[]; orig: Shape[]; box: Box; lock: boolean; moved: boolean }
  | { kind: "marquee"; x0: number; y0: number; additive: boolean; base: string[] }
  | { kind: "capture"; x0: number; y0: number }
  | { kind: "text"; x: number; y: number; hitId: string | null };

type EditState = { id: string | null; x: number; y: number; text: string; color: string; size: Size; fs?: number };

const TOOL_CURSOR: Record<Tool, string> = {
  select: "default",
  hand: "grab",
  pen: "crosshair",
  highlighter: "crosshair",
  line: "crosshair",
  arrow: "crosshair",
  rect: "crosshair",
  ellipse: "crosshair",
  text: "text",
  capture: "crosshair",
  eraser: "cell",
  candle: "copy",
};

/** A tiny drawing of a stamp for its button, from the same numbers the board draws. */
function StampIcon({ stamp, prefs }: { stamp: (typeof STAMPS)[number]; prefs: CandlePrefs }) {
  const w = stamp.bars.length * 9;
  return (
    <svg width={w} height="28" viewBox={`0 0 ${w} 100`} preserveAspectRatio="none" aria-hidden>
      {stamp.gap && <rect x="2" y={100 - stamp.gap[1]} width={w - 4} height={stamp.gap[1] - stamp.gap[0]} fill="#a855f7" opacity="0.28" />}
      {stamp.bars.map(([o, h, l, c], i) => {
        const col = c >= o ? prefs.bull : prefs.bear;
        return (
          <g key={i}>
            <line x1={i * 9 + 4.5} x2={i * 9 + 4.5} y1={100 - h} y2={100 - l} stroke={col.wick} strokeWidth="1.5" />
            <rect x={i * 9 + 1.5} y={100 - Math.max(o, c)} width="6" height={Math.abs(c - o)} fill={col.body} stroke={col.border} strokeWidth="1" />
          </g>
        );
      })}
    </svg>
  );
}

export function DrawBoard() {
  const navigate = useNavigate();
  const { prefs } = useThemePreferences();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // ── mutable engine state (refs: the canvas redraws from these, React renders only the UI) ──
  const shapesRef = useRef<Shape[]>([]);
  const camRef = useRef<Cam>({ x: 0, y: 0, z: 1 });
  const undoRef = useRef<Shape[][]>([]);
  const redoRef = useRef<Shape[][]>([]);
  const draftRef = useRef<Shape | null>(null);
  const marqueeRef = useRef<Box | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const imgsRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const clipRef = useRef<Shape[]>([]);
  const pasteCountRef = useRef(0);
  const nudgeRef = useRef(0);
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 });
  const rafRef = useRef(0);
  const drawRef = useRef<() => void>(() => {});
  const spaceRef = useRef(false);
  const editingIdRef = useRef<string | null>(null);
  const editingRef = useRef<EditState | null>(null);
  const finishingRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const loadedRef = useRef(false);
  const quotaWarnedRef = useRef(false);
  // the account's copy: which version of it this board is built on, and whether there is anything it does not have yet
  const stampRef = useRef<string | null>(null);
  const unsentRef = useRef(false);
  const savedShapesRef = useRef<Shape[]>([]);
  const cloudTimerRef = useRef<number | null>(null);
  const cloudChainRef = useRef<Promise<void>>(Promise.resolve());
  const cloudWarnedRef = useRef(false);
  const accentRef = useRef("#00ff88");

  // ── UI state ──
  const [tool, setToolState] = useState<Tool>("pen");
  const [menu, setMenu] = useState<{ sx: number; sy: number; wx: number; wy: number; lockedId: string | null } | null>(null);
  const [help, setHelp] = useState(false);
  const [isFs, setIsFs] = useState(false);
  const [color, setColor] = useState("ink");
  const [size, setSize] = useState<Size>("m");
  const [fill, setFill] = useState(false);
  const [candles, setCandles] = useState<CandlePrefs>(DEFAULT_CANDLES);
  const [candleDir, setCandleDir] = useState<"bull" | "bear">("bull");
  const [candlePart, setCandlePart] = useState<"all" | keyof CandleColors>("all");
  const [dash, setDash] = useState<Dash>("solid");
  const [dark, setDark] = useState(false);
  const [selectedIds, setSelectedState] = useState<string[]>([]);
  const [editing, setEditingState] = useState<EditState | null>(null);
  const [zoomPct, setZoomPct] = useState(100);
  const [, setRev] = useState(0);
  const bump = useCallback(() => setRev((n) => n + 1), []);

  const toolRef = useRef(tool);
  toolRef.current = tool;
  const selectedRef = useRef(selectedIds);
  selectedRef.current = selectedIds;
  const styleRef = useRef({ color, size, fill, dash, dark });
  styleRef.current = { color, size, fill, dash, dark };
  const candlesRef = useRef(candles);
  candlesRef.current = candles;
  const ghostRef = useRef<Shape[] | null>(null); // the stamp about to be placed
  const hoverRef = useRef<{ x: number; y: number } | null>(null);
  const paintRef = useRef(0);
  accentRef.current = prefs.uiAccent;

  const requestDraw = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => drawRef.current());
  }, []);

  // ── persistence ──
  const writeLocalBoard = useCallback(() => {
    const payload = { v: 2, shapes: shapesRef.current, cam: camRef.current, stamp: stampRef.current, unsent: unsentRef.current };
    idbSet(boardKey(), payload).catch(() => {
      try {
        window.localStorage.setItem(`${LEGACY_KEY}:${getActiveUserId() ?? ""}`, JSON.stringify(payload));
      } catch {
        if (!quotaWarnedRef.current) {
          quotaWarnedRef.current = true;
          toast.error("Could not auto-save the board (storage is full). Export a PNG to keep your work.");
        }
      }
    });
  }, []);

  /** Brings this board and the account's together, then sends what the account lacks. One run at a time. */
  const syncCloud = useCallback(() => {
    const run = async () => {
      const uid = getActiveUserId();
      if (!uid || !loadedRef.current) return;
      try {
        const remoteStamp = await boardStamp(uid);
        if (remoteStamp && remoteStamp !== stampRef.current) {
          // drawn in another browser since we last looked
          const remote = await downloadBoard<SavedBoard>(uid, remoteStamp);
          const theirs = Array.isArray(remote.shapes) ? remote.shapes : [];
          const mine = shapesRef.current;
          if (dragRef.current || editingRef.current) return; // not under the user's hand: next time
          const keepMine = mine.length > 0 && (unsentRef.current || stampRef.current === null);
          const ids = new Set(mine.map((s) => s.id));
          const next = keepMine ? [...theirs.filter((s) => !ids.has(s.id)), ...mine] : theirs;
          unsentRef.current = keepMine;
          stampRef.current = remoteStamp;
          shapesRef.current = next;
          savedShapesRef.current = next;
          undoRef.current = [];
          redoRef.current = [];
          if (!mine.length && remote.cam && Number.isFinite(remote.cam.z)) {
            camRef.current = remote.cam;
            setZoomPct(Math.round(remote.cam.z * 100));
          }
          setSelectedState([]);
          selectedRef.current = [];
          writeLocalBoard();
          bump();
          requestDraw();
        }
        if (!remoteStamp && shapesRef.current.length) unsentRef.current = true;
        if (!unsentRef.current) return;
        const sent = shapesRef.current;
        await uploadBoard(uid, { v: 2, shapes: sent, cam: camRef.current });
        stampRef.current = await boardStamp(uid);
        unsentRef.current = shapesRef.current !== sent;
        writeLocalBoard();
      } catch {
        if (unsentRef.current && !cloudWarnedRef.current) {
          cloudWarnedRef.current = true;
          toast.error("The board couldn't be saved to your account. It is kept in this browser and will be sent again.");
        }
      }
    };
    cloudChainRef.current = cloudChainRef.current.then(run);
    return cloudChainRef.current;
  }, [bump, requestDraw, writeLocalBoard]);

  const saveNow = useCallback(() => {
    if (!loadedRef.current) return; // never overwrite a board that has not finished loading
    if (shapesRef.current !== savedShapesRef.current) {
      savedShapesRef.current = shapesRef.current;
      unsentRef.current = true;
      if (cloudTimerRef.current) window.clearTimeout(cloudTimerRef.current);
      cloudTimerRef.current = window.setTimeout(() => void syncCloud(), 3000);
    }
    writeLocalBoard();
  }, [syncCloud, writeLocalBoard]);

  const scheduleSave = useCallback(() => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(saveNow, 400);
  }, [saveNow]);

  const setShapes = useCallback(
    (next: Shape[]) => {
      shapesRef.current = next;
      scheduleSave();
      bump();
      requestDraw();
    },
    [bump, requestDraw, scheduleSave],
  );

  const pushHistory = useCallback((prev: Shape[]) => {
    undoRef.current.push(prev);
    if (undoRef.current.length > 100) undoRef.current.shift();
    redoRef.current = [];
  }, []);

  const commitLive = useCallback(
    (before: Shape[]) => {
      pushHistory(before);
      scheduleSave();
      bump();
    },
    [bump, pushHistory, scheduleSave],
  );

  const setTool = useCallback((t: Tool) => {
    setToolState(t);
    toolRef.current = t;
    ghostRef.current = null;
    hoverRef.current = null;
    if (t === "highlighter") setColor((c) => (c === "ink" ? "#facc15" : c));
  }, []);

  const selectIds = useCallback((ids: string[]) => {
    setSelectedState(ids);
    selectedRef.current = ids;
    if (ids.length === 1) {
      const s = shapesRef.current.find((x) => x.id === ids[0]);
      // a candle keeps its colours to itself: they must not become the pen's
      if (s && s.type !== "candle") {
        setColor(s.color);
        setSize(s.size);
        if (s.type === "rect" || s.type === "ellipse") setFill(s.fill);
        if (s.type !== "image" && s.type !== "text") setDash(s.dash ?? "solid");
      }
    }
    const picked = shapesRef.current.filter((x) => ids.includes(x.id)).filter(isCandle);
    if (picked.length && picked.every((c) => c.bull === picked[0].bull)) setCandleDir(picked[0].bull ? "bull" : "bear");
    requestDraw();
  }, [requestDraw]);

  const getSelected = () => {
    const ids = selectedRef.current;
    return shapesRef.current.filter((s) => ids.includes(s.id));
  };

  // ── drawing ──
  drawRef.current = () => {
    rafRef.current = 0;
    const cv = canvasRef.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const { dpr } = sizeRef.current;
    const cam = camRef.current;
    const isDark = styleRef.current.dark;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(dpr * cam.z, 0, 0, dpr * cam.z, dpr * cam.x, dpr * cam.y);
    for (const s of shapesRef.current) {
      if (s.id === editingIdRef.current) continue;
      drawShape(ctx, s, isDark, imgsRef.current, requestDraw);
    }
    if (draftRef.current) drawShape(ctx, draftRef.current, isDark, imgsRef.current, requestDraw);
    for (const s of ghostRef.current ?? []) {
      ctx.globalAlpha = dragRef.current?.kind === "stamp" ? 0.85 : 0.45;
      drawShape(ctx, s, isDark, imgsRef.current, requestDraw);
    }
    ctx.globalAlpha = 1;

    const sel = getSelected().filter((s) => s.id !== editingIdRef.current);
    if (sel.length > 0) {
      ctx.save();
      const SEL = "#3b82f6"; // conventional selection blue, independent of the app accent
      ctx.strokeStyle = SEL;
      ctx.lineWidth = 1.25 / cam.z;
      const single = sel.length === 1;
      const isLine = single && (sel[0].type === "line" || sel[0].type === "arrow");
      if (isLine) {
        // a faint guide from the chord to the bend handle
        const l = sel[0] as Extract<Shape, { type: "line" | "arrow" }>;
        if (l.bend) {
          const c = lineCurve(l);
          ctx.globalAlpha = 0.45;
          ctx.setLineDash([4 / cam.z, 4 / cam.z]);
          ctx.beginPath();
          ctx.moveTo(c.mx, c.my);
          ctx.lineTo(c.ax, c.ay);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
        }
      } else {
        const gb = single && sel[0].type !== "rect" && sel[0].type !== "ellipse" ? boxOf(sel[0]) : geomBox(sel);
        if (gb) ctx.strokeRect(gb.x, gb.y, gb.w, gb.h);
      }
      ctx.lineWidth = 1.5 / cam.z;
      ctx.fillStyle = "#ffffff";
      for (const h of handlesFor(sel, 10 / cam.z)) {
        ctx.beginPath();
        if (h.id === "p1" || h.id === "p2" || h.id === "mid") ctx.arc(h.x, h.y, (h.id === "mid" ? 5 : 6) / cam.z, 0, Math.PI * 2);
        else if (typeof ctx.roundRect === "function") ctx.roundRect(h.x - 4.5 / cam.z, h.y - 4.5 / cam.z, 9 / cam.z, 9 / cam.z, 2.5 / cam.z);
        else ctx.rect(h.x - 4.5 / cam.z, h.y - 4.5 / cam.z, 9 / cam.z, 9 / cam.z);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
    const mq = marqueeRef.current;
    if (mq) {
      ctx.save();
      ctx.fillStyle = "#3b82f6";
      ctx.globalAlpha = 0.09;
      ctx.fillRect(mq.x, mq.y, mq.w, mq.h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "#3b82f6";
      ctx.lineWidth = 1 / cam.z;
      ctx.strokeRect(mq.x, mq.y, mq.w, mq.h);
      ctx.restore();
    }
  };

  // ── sizing ──
  useEffect(() => {
    const wrap = wrapRef.current;
    const cv = canvasRef.current;
    if (!wrap || !cv) return;
    const fitHeight = () => {
      // The board runs under the island (its header's room is taken back exactly), but stays below any banner.
      const header = document.querySelector<HTMLElement>("[data-isl-spacer]")?.offsetHeight ?? 0;
      wrap.style.marginTop = "0px";
      const top = wrap.getBoundingClientRect().top + window.scrollY - header;
      wrap.style.marginTop = `${-header}px`;
      wrap.style.height = `${Math.max(320, window.innerHeight - Math.max(0, top))}px`;
    };
    const resize = () => {
      fitHeight();
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      sizeRef.current = { w: r.width, h: r.height, dpr };
      cv.width = Math.max(1, Math.round(r.width * dpr));
      cv.height = Math.max(1, Math.round(r.height * dpr));
      requestDraw();
    };
    resize();
    const late = window.setTimeout(resize, 400); // banners can mount after first paint
    window.addEventListener("resize", resize);
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    return () => {
      window.clearTimeout(late);
      window.removeEventListener("resize", resize);
      ro.disconnect();
    };
  }, [requestDraw]);

  // ── load saved board + prefs ──
  useEffect(() => {
    let alive = true;
    try {
      const p = window.localStorage.getItem(PREFS_KEY);
      if (p) {
        const v = JSON.parse(p) as { dark?: boolean; color?: string; size?: Size; fill?: boolean; dash?: Dash; candles?: Partial<CandlePrefs> };
        if (v.candles) {
          const c = v.candles;
          setCandles({ ...DEFAULT_CANDLES, ...c, bull: { ...DEFAULT_CANDLES.bull, ...c.bull }, bear: { ...DEFAULT_CANDLES.bear, ...c.bear } });
        }
        if (typeof v.dark === "boolean") setDark(v.dark);
        if (typeof v.color === "string") setColor(v.color);
        if (v.size && v.size in STROKE_PX) setSize(v.size);
        if (typeof v.fill === "boolean") setFill(v.fill);
        if (v.dash === "solid" || v.dash === "dashed" || v.dash === "dotted") setDash(v.dash);
      }
    } catch {
      /* ignore */
    }
    (async () => {
      let data: SavedBoard | undefined;
      try {
        data = await idbGet<SavedBoard>(boardKey());
        if (!data && getActiveUserId()) {
          // the board from before each account had its own: it moves to the account that opens it first
          data = await idbGet<SavedBoard>(BOARD_KEY);
          if (data) {
            await idbSet(boardKey(), data);
            await idbSet(BOARD_KEY, undefined);
          }
        }
      } catch {
        /* IndexedDB unavailable → fall back below */
      }
      if (!data) {
        try {
          const raw = window.localStorage.getItem(`${LEGACY_KEY}:${getActiveUserId() ?? ""}`) ?? window.localStorage.getItem(LEGACY_KEY); // boards saved by the first version
          if (raw) data = JSON.parse(raw);
        } catch {
          /* corrupted → empty board */
        }
      }
      if (!alive) return;
      if (data && Array.isArray(data.shapes)) shapesRef.current = data.shapes;
      if (data?.cam && Number.isFinite(data.cam.z)) {
        camRef.current = data.cam;
        setZoomPct(Math.round(data.cam.z * 100));
      }
      stampRef.current = data?.stamp ?? null;
      unsentRef.current = data?.unsent ?? false;
      savedShapesRef.current = shapesRef.current;
      loadedRef.current = true;
      bump();
      requestDraw();
      void syncCloud();
    })();
    // The handwriting font loads lazily; redraw once it is ready so text metrics are right.
    void document.fonts?.load(`28px ${FONT_FAMILY}`).then(() => requestDraw());
    const flush = () => {
      saveNow();
      // leaving: send now; coming back: pick up what was drawn elsewhere
      void syncCloud();
    };
    document.addEventListener("visibilitychange", flush);
    return () => {
      alive = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      document.removeEventListener("visibilitychange", flush);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveNow();
      if (cloudTimerRef.current) window.clearTimeout(cloudTimerRef.current);
      void syncCloud();
    };
  }, [bump, requestDraw, saveNow, syncCloud]);

  useEffect(() => {
    try {
      syncedSet(PREFS_KEY, JSON.stringify({ dark, color, size, fill, dash, candles }));
    } catch {
      /* ignore */
    }
    requestDraw();
  }, [dark, color, size, fill, dash, candles, requestDraw]);

  useEffect(() => {
    requestDraw();
  }, [prefs.uiAccent, selectedIds, requestDraw]);

  // ── helpers ──
  const toWorld = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    const c = camRef.current;
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    return { x: (sx - c.x) / c.z, y: (sy - c.y) / c.z, sx, sy };
  };

  const hitTop = (x: number, y: number, only?: Shape["type"], withLocked = false): Shape | null => {
    const tol = 6 / camRef.current.z;
    const list = shapesRef.current;
    for (let i = list.length - 1; i >= 0; i--) {
      if (only && list[i].type !== only) continue;
      if (list[i].locked && !withLocked) continue;
      if (hitShape(list[i], x, y, tol)) return list[i];
    }
    return null;
  };

  const hitHandle = (x: number, y: number): Handle | null => {
    const sel = getSelected();
    if (sel.length === 0) return null;
    const r = 11 / camRef.current.z;
    for (const h of handlesFor(sel, 10 / camRef.current.z)) {
      if (Math.hypot(x - h.x, y - h.y) <= r) return h;
    }
    return null;
  };

  const zoomAt = useCallback(
    (sx: number, sy: number, nz: number) => {
      const cam = camRef.current;
      const z = Math.max(0.1, Math.min(8, nz));
      const wx = (sx - cam.x) / cam.z;
      const wy = (sy - cam.y) / cam.z;
      camRef.current = { x: sx - wx * z, y: sy - wy * z, z };
      setZoomPct(Math.round(z * 100));
      scheduleSave();
      requestDraw();
    },
    [requestDraw, scheduleSave],
  );

  const zoomBy = (factor: number) => {
    const { w, h } = sizeRef.current;
    zoomAt(w / 2, h / 2, camRef.current.z * factor);
  };

  const fitToContent = useCallback(() => {
    const { w, h } = sizeRef.current;
    const sel = getSelected();
    const u = unionBox(sel.length ? sel : shapesRef.current);
    if (!u) {
      camRef.current = { x: 0, y: 0, z: 1 };
    } else {
      const z = Math.max(0.1, Math.min(2, (w - 160) / Math.max(u.w, 1), (h - 220) / Math.max(u.h, 1)));
      camRef.current = { x: w / 2 - (u.x + u.w / 2) * z, y: h / 2 - (u.y + u.h / 2) * z - 20, z };
    }
    setZoomPct(Math.round(camRef.current.z * 100));
    scheduleSave();
    requestDraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestDraw, scheduleSave]);

  // ── text editing ──
  const setEditing = (v: EditState | null) => {
    editingRef.current = v;
    setEditingState(v);
  };

  const finishEdit = useCallback(() => {
    const ed = editingRef.current;
    if (!ed || finishingRef.current) return;
    finishingRef.current = true;
    const text = ed.text.replace(/\s+$/g, "");
    const before = shapesRef.current;
    let createdId: string | null = null;
    if (ed.id) {
      if (text.trim() === "") {
        pushHistory(before);
        setShapes(before.filter((s) => s.id !== ed.id));
      } else {
        const cur = before.find((s) => s.id === ed.id);
        if (cur && cur.type === "text" && cur.text !== text) {
          pushHistory(before);
          setShapes(before.map((s) => (s.id === ed.id && s.type === "text" ? { ...s, text } : s)));
        }
      }
    } else if (text.trim() !== "") {
      createdId = uid();
      pushHistory(before);
      setShapes([...before, { id: createdId, type: "text", x: ed.x, y: ed.y, text, color: ed.color, size: ed.size }]);
    }
    editingIdRef.current = null;
    setEditing(null);
    if (createdId) {
      selectIds([createdId]);
      setTool("select");
    }
    requestDraw();
    finishingRef.current = false;
  }, [pushHistory, requestDraw, selectIds, setShapes, setTool]);
  const finishEditRef = useRef(finishEdit);
  finishEditRef.current = finishEdit;

  const startEdit = (shape: Shape | null, x: number, y: number) => {
    const st = styleRef.current;
    if (shape && shape.type === "text") {
      editingIdRef.current = shape.id;
      selectIds([]);
      setEditing({ id: shape.id, x: shape.x, y: shape.y, text: shape.text, color: shape.color, size: shape.size, fs: shape.fs });
    } else {
      editingIdRef.current = null;
      setEditing({ id: null, x, y, text: "", color: st.color, size: st.size });
    }
    requestDraw();
  };

  // ── the view follows the typing ──
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const typedRef = useRef(false);
  /** Pans so that the text cursor stays clear of the side panels, the island and the bottom bar. The page never scrolls. */
  const followCaret = () => {
    const ed = editingRef.current;
    const el = textRef.current;
    if (!ed || !el) return;
    const cam = camRef.current;
    const { w, h } = sizeRef.current;
    const px = fontPx(ed);
    const lines = ed.text.slice(0, el.selectionStart).split("\n");
    const last = lines[lines.length - 1];
    const x = (ed.x + (last ? measureText(last, px).w : 0)) * cam.z + cam.x;
    const top = (ed.y + (lines.length - 1) * px * LINE_HEIGHT) * cam.z + cam.y;
    const bottom = top + px * LINE_HEIGHT * cam.z;
    const right = w - (w >= 900 ? 340 : 24);
    // coming back to the start of a line, it lands clear of the panels on the left
    const dx = x > right ? right - x : x < 24 ? (w >= 900 ? 370 : 24) - x : 0;
    const dy = bottom > h - 150 ? h - 150 - bottom : top < 90 ? 90 - top : 0;
    if (!dx && !dy) return;
    camRef.current = { ...cam, x: cam.x + dx, y: cam.y + dy };
    scheduleSave();
    requestDraw();
    bump();
  };
  useLayoutEffect(() => {
    if (!typedRef.current) return; // opening a text does not move the board
    typedRef.current = false;
    followCaret();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.text]);
  // the wheel over the text box moves the board and keeps the writing open (Ctrl+wheel would zoom the whole page)
  const isEditing = editing !== null;
  useEffect(() => {
    const el = textRef.current;
    if (!isEditing || !el) return;
    const pan = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) return;
      camRef.current = { ...camRef.current, x: camRef.current.x - e.deltaX, y: camRef.current.y - e.deltaY };
      scheduleSave();
      requestDraw();
      bump();
    };
    el.addEventListener("wheel", pan, { passive: false });
    return () => el.removeEventListener("wheel", pan);
  }, [isEditing, scheduleSave, requestDraw, bump]);

  // ── history ──
  const dropMissingSelection = useCallback(
    (list: Shape[]) => {
      const keep = selectedRef.current.filter((id) => list.some((s) => s.id === id));
      if (keep.length !== selectedRef.current.length) selectIds(keep);
    },
    [selectIds],
  );

  const undo = useCallback(() => {
    const prev = undoRef.current.pop();
    if (!prev) return;
    redoRef.current.push(shapesRef.current);
    shapesRef.current = prev;
    dropMissingSelection(prev);
    scheduleSave();
    bump();
    requestDraw();
  }, [bump, dropMissingSelection, requestDraw, scheduleSave]);

  const redo = useCallback(() => {
    const next = redoRef.current.pop();
    if (!next) return;
    undoRef.current.push(shapesRef.current);
    shapesRef.current = next;
    dropMissingSelection(next);
    scheduleSave();
    bump();
    requestDraw();
  }, [bump, dropMissingSelection, requestDraw, scheduleSave]);

  const deleteSelected = useCallback(() => {
    const ids = selectedRef.current;
    if (ids.length === 0) return;
    pushHistory(shapesRef.current);
    setShapes(shapesRef.current.filter((s) => !ids.includes(s.id)));
    selectIds([]);
  }, [pushHistory, selectIds, setShapes]);

  const clearAll = () => {
    if (shapesRef.current.length === 0) return;
    pushHistory(shapesRef.current);
    setShapes([]);
    selectIds([]);
    toast("Board cleared", { action: { label: "Undo", onClick: () => undo() } });
  };

  const cloneShapes = (list: Shape[], dx: number, dy: number): Shape[] => {
    const groups = new Map<string, string>(); // a copied pattern is its own group, not part of the original's
    const regroup = (g: string) => groups.get(g) ?? groups.set(g, uid()).get(g)!;
    return list.map((s) => ({ ...translate(s, dx, dy), id: uid(), ...(s.group ? { group: regroup(s.group) } : {}), ...(s.type === "image" ? { t: Date.now() } : {}) }) as Shape);
  };

  /** The given shapes together with everything grouped with them. */
  const withGroups = (ids: string[]) => {
    const groups = new Set(shapesRef.current.filter((s) => ids.includes(s.id) && s.group).map((s) => s.group));
    return shapesRef.current.filter((s) => ids.includes(s.id) || (!s.locked && s.group && groups.has(s.group))).map((s) => s.id);
  };

  // ── candles ──
  /** With Ctrl held, a point takes hold of the nearest candle's wick or body. */
  const attachPoint = (x: number, y: number, on: boolean, skip?: ReadonlySet<string>): [number, number] =>
    on ? snapPoint(x, y, shapesRef.current, candlesRef.current.attach, ATTACH_PX / camRef.current.z, skip) : [x, y];

  const attachShapes = (list: Shape[], on: boolean): Shape[] => {
    if (!on) return list;
    const [dx, dy] = snapCandles(list, shapesRef.current, candlesRef.current.attach, ATTACH_PX / camRef.current.z);
    return dx || dy ? list.map((s) => translate(s, dx, dy)) : list;
  };

  const stampAt = (x: number, y: number, on: boolean) =>
    attachShapes(buildStamp(candlesRef.current.stamp, x, y, styleRef.current.size, candlesRef.current), on);

  const refreshGhost = (on: boolean) => {
    const at = hoverRef.current;
    if (toolRef.current !== "candle" || !at) return;
    ghostRef.current = stampAt(at.x, at.y, on);
    requestDraw();
  };

  /** A colour picked for candles: it becomes the colour of new ones and repaints the selected ones of that direction. */
  const paintCandles = (hex: string) => {
    const patch: Partial<CandleColors> = candlePart === "all" ? { body: hex, border: hex, wick: hex } : { [candlePart]: hex };
    setCandles((c) => ({ ...c, [candleDir]: { ...c[candleDir], ...patch } }));
    const ids = selectedRef.current;
    const mine = (s: Shape) => isCandle(s) && ids.includes(s.id) && s.bull === (candleDir === "bull");
    if (!shapesRef.current.some(mine)) return;
    if (Date.now() - paintRef.current > 700) pushHistory(shapesRef.current); // dragging the colour picker is one undo step
    paintRef.current = Date.now();
    setShapes(
      shapesRef.current.map((s) =>
        mine(s) ? ({ ...s, ...(patch.body ? { color: patch.body } : {}), ...(patch.border ? { border: patch.border } : {}), ...(patch.wick ? { wick: patch.wick } : {}) } as Shape) : s,
      ),
    );
  };

  const flipCandles = () => {
    const ids = selectedRef.current;
    pushHistory(shapesRef.current);
    setShapes(
      shapesRef.current.map((s) => {
        if (!isCandle(s) || !ids.includes(s.id)) return s;
        const c = s.bull ? candlesRef.current.bear : candlesRef.current.bull;
        return { ...s, bull: !s.bull, color: c.body, border: c.border, wick: c.wick };
      }),
    );
    setCandleDir((d) => (d === "bull" ? "bear" : "bull"));
  };

  const duplicateSelected = useCallback(() => {
    const sel = getSelected();
    if (sel.length === 0) return;
    const copies = cloneShapes(sel, 24 / camRef.current.z, 24 / camRef.current.z);
    pushHistory(shapesRef.current);
    setShapes([...shapesRef.current, ...copies]);
    selectIds(copies.map((c) => c.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pushHistory, selectIds, setShapes]);

  const copySelected = useCallback((cut: boolean) => {
    const sel = getSelected();
    if (sel.length === 0) return;
    clipRef.current = sel.map((s) => ({ ...s }) as Shape);
    pasteCountRef.current = 0;
    if (cut) deleteSelected();
    else toast("Copied");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deleteSelected]);

  const pasteClipboardShapes = useCallback(() => {
    if (clipRef.current.length === 0) return false;
    pasteCountRef.current += 1;
    const off = (24 * pasteCountRef.current) / camRef.current.z;
    const copies = cloneShapes(clipRef.current, off, off);
    pushHistory(shapesRef.current);
    setShapes([...shapesRef.current, ...copies]);
    selectIds(copies.map((c) => c.id));
    setTool("select");
    return true;
  }, [pushHistory, selectIds, setShapes, setTool]);

  const reorder = (toFront: boolean) => {
    const ids = selectedRef.current;
    if (ids.length === 0) return;
    const cur = shapesRef.current;
    const picked = cur.filter((s) => ids.includes(s.id));
    const rest = cur.filter((s) => !ids.includes(s.id));
    pushHistory(cur);
    setShapes(toFront ? [...rest, ...picked] : [...picked, ...rest]);
  };

  /** Paste copied shapes centred on a world point (context-menu paste). */
  const pasteAt = (wx: number, wy: number) => {
    const clip = clipRef.current;
    if (clip.length === 0) return false;
    const u = unionBox(clip);
    if (!u) return false;
    const copies = cloneShapes(clip, wx - (u.x + u.w / 2), wy - (u.y + u.h / 2));
    pushHistory(shapesRef.current);
    setShapes([...shapesRef.current, ...copies]);
    selectIds(copies.map((c) => c.id));
    setTool("select");
    return true;
  };

  /** Paste: board shapes first, otherwise an image from the system clipboard. */
  const menuPaste = async (wx: number, wy: number) => {
    if (pasteAt(wx, wy)) return;
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const type = it.types.find((t) => t.startsWith("image/"));
        if (type) {
          const blob = await it.getType(type);
          addImageFile(new File([blob], "pasted.png", { type }));
          return;
        }
      }
      toast("Nothing to paste yet.");
    } catch {
      toast("Use Ctrl+V to paste from your clipboard.");
    }
  };

  const toggleFullscreen = () => {
    const el = wrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (el.requestFullscreen) void el.requestFullscreen().catch(() => toast.error("Your browser blocked full screen."));
    else toast.error("Full screen isn't supported in this browser.");
  };

  useEffect(() => {
    const onFs = () => {
      setIsFs(document.fullscreenElement === wrapRef.current);
      // let the board re-measure itself
      setTimeout(() => window.dispatchEvent(new Event("resize")), 60);
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null);
    window.addEventListener("pointerdown", close);
    window.addEventListener("wheel", close, { passive: true });
    window.addEventListener("blur", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("wheel", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  const onContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (dragRef.current || (e.ctrlKey && toolRef.current !== "select")) return; // Ctrl-click on a Mac: attaching, not a menu
    // with a tool in hand the right button only puts it down; the menu belongs to Select
    if (toolRef.current !== "select") {
      setMenu(null);
      setTool("select");
      requestDraw();
      return;
    }
    const p = toWorld(e);
    const hit = hitTop(p.x, p.y);
    const lockedHit = hit ? null : hitTop(p.x, p.y, undefined, true);
    if (hit && !selectedRef.current.includes(hit.id)) selectIds(withGroups([hit.id]));
    else if (!hit && selectedRef.current.length) selectIds([]);
    setMenu({ sx: p.sx, sy: p.sy, wx: p.x, wy: p.y, lockedId: lockedHit?.id ?? null });
  };

  const selectAll = () => {
    selectIds(shapesRef.current.filter((s) => !s.locked).map((s) => s.id));
    setTool("select");
  };

  // ── lock / align ──
  const lockSelected = () => {
    const ids = selectedRef.current;
    if (ids.length === 0) return;
    pushHistory(shapesRef.current);
    setShapes(shapesRef.current.map((s) => (ids.includes(s.id) ? ({ ...s, locked: true } as Shape) : s)));
    selectIds([]);
    toast(`Locked ${ids.length} item${ids.length > 1 ? "s" : ""} — right-click → Unlock to edit again`);
  };
  const unlock = (id?: string) => {
    if (!shapesRef.current.some((s) => s.locked && (!id || s.id === id))) return;
    pushHistory(shapesRef.current);
    setShapes(
      shapesRef.current.map((s) => {
        if (!s.locked || (id && s.id !== id)) return s;
        const { locked: _l, ...rest } = s as Shape & { locked?: boolean };
        void _l;
        return rest as Shape;
      }),
    );
  };
  type AlignMode = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom" | "hdist" | "vdist";
  const alignSelected = (mode: AlignMode) => {
    const sel = getSelected();
    if (sel.length < 2 || ((mode === "hdist" || mode === "vdist") && sel.length < 3)) return;
    const boxes = new Map(sel.map((s) => [s.id, boxOf(s, false)]));
    const all = Array.from(boxes.values());
    const minX = Math.min(...all.map((b) => b.x));
    const maxX = Math.max(...all.map((b) => b.x + b.w));
    const minY = Math.min(...all.map((b) => b.y));
    const maxY = Math.max(...all.map((b) => b.y + b.h));
    const delta = new Map<string, [number, number]>();
    if (mode === "hdist" || mode === "vdist") {
      const horiz = mode === "hdist";
      const order = [...sel].sort((a, b) => {
        const A = boxes.get(a.id)!;
        const B = boxes.get(b.id)!;
        return horiz ? A.x - B.x : A.y - B.y;
      });
      const total = horiz ? maxX - minX : maxY - minY;
      const used = order.reduce((n, s) => n + (horiz ? boxes.get(s.id)!.w : boxes.get(s.id)!.h), 0);
      const gap = (total - used) / (order.length - 1);
      let cursor = horiz ? minX : minY;
      for (const s of order) {
        const b = boxes.get(s.id)!;
        delta.set(s.id, horiz ? [cursor - b.x, 0] : [0, cursor - b.y]);
        cursor += (horiz ? b.w : b.h) + gap;
      }
    } else {
      for (const s of sel) {
        const b = boxes.get(s.id)!;
        let dx = 0;
        let dy = 0;
        if (mode === "left") dx = minX - b.x;
        else if (mode === "right") dx = maxX - (b.x + b.w);
        else if (mode === "hcenter") dx = (minX + maxX) / 2 - (b.x + b.w / 2);
        else if (mode === "top") dy = minY - b.y;
        else if (mode === "bottom") dy = maxY - (b.y + b.h);
        else if (mode === "vcenter") dy = (minY + maxY) / 2 - (b.y + b.h / 2);
        delta.set(s.id, [dx, dy]);
      }
    }
    pushHistory(shapesRef.current);
    setShapes(
      shapesRef.current.map((s) => {
        const d = delta.get(s.id);
        return d && (d[0] || d[1]) ? translate(s, d[0], d[1]) : s;
      }),
    );
  };

  /** Style panel edits also restyle every selected shape. */
  const applyStyle = (patch: { color?: string; size?: Size; fill?: boolean; dash?: Dash }) => {
    if (patch.color !== undefined) setColor(patch.color);
    if (patch.size !== undefined) setSize(patch.size);
    if (patch.fill !== undefined) setFill(patch.fill);
    if (patch.dash !== undefined) setDash(patch.dash);
    const ids = selectedRef.current;
    if (ids.length === 0) return;
    const before = shapesRef.current;
    pushHistory(before);
    setShapes(
      before.map((s) => {
        if (!ids.includes(s.id)) return s;
        const next = { ...s } as Shape;
        if (next.type === "candle") return next;
        if (patch.color !== undefined && next.type !== "image") next.color = patch.color;
        if (patch.size !== undefined) {
          next.size = patch.size;
          if (next.type === "text") delete next.fs; // back to the preset size
        }
        if (patch.fill !== undefined && (next.type === "rect" || next.type === "ellipse")) next.fill = patch.fill;
        if (patch.dash !== undefined && next.type !== "text" && next.type !== "image") next.dash = patch.dash;
        return next;
      }),
    );
  };

  // ── images ──
  const addImageFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) return;
      const reader = new FileReader();
      reader.onerror = () => toast.error("Could not read that image.");
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => toast.error("Could not load that image.");
        img.onload = () => {
          // Downscale very large screenshots so the board stays light.
          const MAX = 2200;
          const k = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
          const cw = Math.max(1, Math.round(img.naturalWidth * k));
          const ch = Math.max(1, Math.round(img.naturalHeight * k));
          const c = document.createElement("canvas");
          c.width = cw;
          c.height = ch;
          const cx = c.getContext("2d");
          if (!cx) return;
          cx.drawImage(img, 0, 0, cw, ch);
          const src = c.toDataURL("image/jpeg", 0.88);
          const cam = camRef.current;
          const { w: vw, h: vh } = sizeRef.current;
          const maxW = (vw * 0.6) / cam.z;
          const scale = Math.min(1, maxW / cw);
          const w = cw * scale;
          const h = ch * scale;
          const cxw = (vw / 2 - cam.x) / cam.z;
          const cyw = (vh / 2 - cam.y) / cam.z;
          const shape: Shape = { id: uid(), type: "image", x: cxw - w / 2, y: cyw - h / 2, w, h, src, color: "ink", size: "m", t: Date.now() };
          pushHistory(shapesRef.current);
          setShapes([...shapesRef.current, shape]);
          selectIds([shape.id]);
          setTool("select");
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    },
    [pushHistory, selectIds, setShapes, setTool],
  );

  // paste: images from the clipboard (e.g. a TradingView screenshot) or previously copied shapes
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.isContentEditable)) return;
      const items = e.clipboardData?.items;
      if (items) {
        for (const it of Array.from(items)) {
          if (it.type.startsWith("image/")) {
            const f = it.getAsFile();
            if (f) {
              e.preventDefault();
              addImageFile(f);
              return;
            }
          }
        }
      }
      if (pasteClipboardShapes()) e.preventDefault();
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addImageFile, pasteClipboardShapes]);

  // ── wheel: pan / zoom ──
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      finishEditRef.current();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        const dy = Math.max(-60, Math.min(60, e.deltaY));
        zoomAt(e.clientX - r.left, e.clientY - r.top, camRef.current.z * Math.exp(-dy * 0.012));
      } else {
        camRef.current = { ...camRef.current, x: camRef.current.x - e.deltaX, y: camRef.current.y - e.deltaY };
        scheduleSave();
        requestDraw();
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [requestDraw, scheduleSave, zoomAt]);

  // Pressing/releasing Shift mid-stroke immediately straightens / restores the pen stroke.
  const refreshPenForShift = useCallback(
    (shift: boolean) => {
      const d = dragRef.current;
      const dr = draftRef.current;
      if (!d || d.kind !== "draw" || !d.raw || !d.last || !dr || dr.type !== "pen") return;
      dr.pts = shift && d.raw.length > 0 ? [d.raw[0], snapEnd(d.raw[0], d.last, 45, 7)] : d.raw;
      requestDraw();
    },
    [requestDraw],
  );

  const nudge = (dx: number, dy: number) => {
    const ids = selectedRef.current;
    if (ids.length === 0) return;
    const now = Date.now();
    if (now - nudgeRef.current > 700) pushHistory(shapesRef.current); // one undo step per burst of key presses
    nudgeRef.current = now;
    setShapes(shapesRef.current.map((s) => (ids.includes(s.id) ? translate(s, dx, dy) : s)));
  };

  // ── keyboard ──
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Shift") refreshPenForShift(true);
      if (e.key === "Control" || e.key === "Meta") refreshGhost(true);
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod) {
        if (k === "z") {
          e.preventDefault();
          if (e.shiftKey) redo();
          else undo();
        } else if (k === "y") {
          e.preventDefault();
          redo();
        } else if (k === "a") {
          e.preventDefault();
          selectAll();
        } else if (k === "d") {
          e.preventDefault();
          duplicateSelected();
        } else if (k === "c") {
          if (selectedRef.current.length) copySelected(false);
        } else if (k === "x") {
          if (selectedRef.current.length) {
            e.preventDefault();
            copySelected(true);
          }
        }
        return;
      }
      if (k === " ") {
        spaceRef.current = true;
        if (canvasRef.current) canvasRef.current.style.cursor = "grab";
        e.preventDefault();
        return;
      }
      if (k === "delete" || k === "backspace") {
        if (selectedRef.current.length) {
          e.preventDefault();
          deleteSelected();
        }
        return;
      }
      if (k === "escape") {
        selectIds([]);
        setTool("select");
        return;
      }
      if (k === "enter" && selectedRef.current.length === 1) {
        const s = getSelected()[0];
        if (s?.type === "text") {
          e.preventDefault();
          startEdit(s, s.x, s.y);
        }
        return;
      }
      if (k.startsWith("arrow") && selectedRef.current.length) {
        e.preventDefault();
        const step = (e.shiftKey ? 10 : 1) / camRef.current.z;
        nudge(k === "arrowleft" ? -step : k === "arrowright" ? step : 0, k === "arrowup" ? -step : k === "arrowdown" ? step : 0);
        return;
      }
      if (k === "[" || k === "]") {
        reorder(k === "]");
        return;
      }
      if (k === "0" || k === "1") {
        fitToContent();
        return;
      }
      const map: Record<string, Tool> = { v: "select", h: "hand", p: "pen", d: "pen", m: "highlighter", e: "eraser", l: "line", a: "arrow", r: "rect", o: "ellipse", t: "text", c: "capture", k: "candle" };
      if (e.key === "?") {
        setHelp((h) => !h);
        return;
      }
      if (k === "s") {
        if (!e.repeat) void captureLatest();
        return;
      }
      if (k === "f") {
        toggleFullscreen();
        return;
      }
      if (map[k]) setTool(map[k]);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") refreshPenForShift(false);
      if (e.key === "Control" || e.key === "Meta") refreshGhost(false);
      if (e.key === " ") {
        spaceRef.current = false;
        if (canvasRef.current) canvasRef.current.style.cursor = TOOL_CURSOR[toolRef.current];
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copySelected, deleteSelected, duplicateSelected, fitToContent, redo, refreshPenForShift, selectIds, setTool, undo]);

  // ── pointer interaction ──
  const abortDrag = () => {
    const d = dragRef.current;
    if (d && (d.kind === "move" || d.kind === "resize" || d.kind === "erase")) shapesRef.current = d.before;
    draftRef.current = null;
    ghostRef.current = null;
    marqueeRef.current = null;
    dragRef.current = null;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current;
    if (!cv) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      // two fingers → pinch-zoom (cancels whatever one finger had started)
      abortDrag();
      const [a, b] = Array.from(pointersRef.current.values()) as { x: number; y: number }[];
      const r = cv.getBoundingClientRect();
      const cam = camRef.current;
      const mx = (a.x + b.x) / 2 - r.left;
      const my = (a.y + b.y) / 2 - r.top;
      dragRef.current = {
        kind: "pinch",
        d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        z0: cam.z,
        wx: (mx - cam.x) / cam.z,
        wy: (my - cam.y) / cam.z,
      };
      requestDraw();
      return;
    }
    if (pointersRef.current.size > 2) return;

    if (editingRef.current) finishEdit();
    const p = toWorld(e);
    const cam = camRef.current;
    const t = toolRef.current;

    if (e.pointerType === "mouse" && e.button === 2) return; // handled by onContextMenu
    if (e.button === 1 || spaceRef.current || t === "hand") {
      cv.setPointerCapture(e.pointerId);
      cv.style.cursor = "grabbing";
      dragRef.current = { kind: "pan", sx: p.sx, sy: p.sy, cx: cam.x, cy: cam.y };
      return;
    }
    if (e.pointerType === "mouse" && e.button !== 0) return;
    cv.setPointerCapture(e.pointerId);

    const st = styleRef.current;
    const before = shapesRef.current;
    const ctrl = e.ctrlKey || e.metaKey;
    const [ax, ay] = t === "line" || t === "arrow" || t === "rect" || t === "ellipse" ? attachPoint(p.x, p.y, ctrl) : [p.x, p.y];
    switch (t) {
      case "candle":
        hoverRef.current = { x: p.x, y: p.y };
        dragRef.current = { kind: "stamp", before };
        ghostRef.current = stampAt(p.x, p.y, ctrl);
        break;
      case "pen":
      case "highlighter": {
        const raw: Pt[] = [[p.x, p.y]];
        draftRef.current = {
          id: uid(),
          type: "pen",
          pts: raw,
          color: st.color,
          size: st.size,
          dash: st.dash,
          ...(t === "highlighter" ? { hl: true } : {}),
        };
        dragRef.current = { kind: "draw", ox: p.x, oy: p.y, before, raw, last: [p.x, p.y] };
        break;
      }
      case "capture":
        marqueeRef.current = { x: p.x, y: p.y, w: 0, h: 0 };
        dragRef.current = { kind: "capture", x0: p.x, y0: p.y };
        break;
      case "line":
      case "arrow":
        draftRef.current = { id: uid(), type: t, x1: ax, y1: ay, x2: ax, y2: ay, color: st.color, size: st.size, dash: st.dash };
        dragRef.current = { kind: "draw", ox: ax, oy: ay, before };
        break;
      case "rect":
      case "ellipse":
        draftRef.current = { id: uid(), type: t, x: ax, y: ay, w: 0, h: 0, fill: st.fill, color: st.color, size: st.size, dash: st.dash };
        dragRef.current = { kind: "draw", ox: ax, oy: ay, before };
        break;
      case "text": {
        // The editor opens on pointer-up, otherwise the browser's mousedown focus change would blur it at once.
        const hit = hitTop(p.x, p.y, "text");
        dragRef.current = { kind: "text", x: p.x, y: p.y, hitId: hit ? hit.id : null };
        break;
      }
      case "eraser": {
        const d: Extract<Drag, { kind: "erase" }> = { kind: "erase", before, removed: false, last: [p.x, p.y] };
        dragRef.current = d;
        const hit = hitTop(p.x, p.y);
        if (hit) {
          shapesRef.current = shapesRef.current.filter((s) => s.id !== hit.id);
          d.removed = true;
        }
        break;
      }
      case "select": {
        const handle = hitHandle(p.x, p.y);
        if (handle) {
          const sel = getSelected();
          const box = geomBox(sel);
          if (box) {
            const isCorner = handle.id.length === 2;
            const single = sel.length === 1 ? sel[0] : null;
            const freeShape = !!single && (single.type === "rect" || single.type === "ellipse");
            dragRef.current = {
              kind: "resize",
              handle: handle.id,
              before,
              orig: sel,
              box,
              lock: isCorner && (!freeShape || e.shiftKey),
              moved: false,
            };
          }
          break;
        }
        const hit = hitTop(p.x, p.y);
        if (hit) {
          const already = selectedRef.current.includes(hit.id);
          if (e.shiftKey) {
            const piece = withGroups([hit.id]);
            selectIds(already ? selectedRef.current.filter((id) => !piece.includes(id)) : [...selectedRef.current, ...piece]);
            break; // shift-click only edits the selection
          }
          if (!already) selectIds(withGroups([hit.id]));
          let baseBefore = before;
          if (e.altKey) {
            // Alt-drag duplicates: drag the copies, leave the originals in place.
            const copies = cloneShapes(getSelected(), 0, 0);
            shapesRef.current = [...before, ...copies];
            selectIds(copies.map((c) => c.id));
            baseBefore = before;
          }
          dragRef.current = { kind: "move", x0: p.x, y0: p.y, orig: getSelected(), before: baseBefore, moved: e.altKey };
        } else {
          const base = e.shiftKey ? selectedRef.current : [];
          if (!e.shiftKey) selectIds([]);
          marqueeRef.current = { x: p.x, y: p.y, w: 0, h: 0 };
          dragRef.current = { kind: "marquee", x0: p.x, y0: p.y, additive: e.shiftKey, base };
        }
        break;
      }
    }
    requestDraw();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current;
    if (pointersRef.current.has(e.pointerId)) pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = dragRef.current;

    if (d && d.kind === "pinch") {
      if (pointersRef.current.size >= 2 && cv) {
        const [a, b] = Array.from(pointersRef.current.values()) as { x: number; y: number }[];
        const r = cv.getBoundingClientRect();
        const z = Math.max(0.1, Math.min(8, d.z0 * (Math.hypot(a.x - b.x, a.y - b.y) / d.d0)));
        const mx = (a.x + b.x) / 2 - r.left;
        const my = (a.y + b.y) / 2 - r.top;
        camRef.current = { x: mx - d.wx * z, y: my - d.wy * z, z };
        setZoomPct(Math.round(z * 100));
        requestDraw();
      }
      return;
    }

    if (!d) {
      if (toolRef.current === "candle" && !spaceRef.current && e.pointerType === "mouse") {
        const p = toWorld(e);
        hoverRef.current = { x: p.x, y: p.y };
        ghostRef.current = stampAt(p.x, p.y, e.ctrlKey || e.metaKey);
        requestDraw();
        return;
      }
      // hover feedback in select mode
      if (cv && toolRef.current === "select" && !spaceRef.current && e.pointerType === "mouse") {
        const p = toWorld(e);
        const h = hitHandle(p.x, p.y);
        cv.style.cursor = h ? HANDLE_CURSOR[h.id] : hitTop(p.x, p.y) ? "move" : "default";
      }
      return;
    }
    const p = toWorld(e);
    const ctrl = e.ctrlKey || e.metaKey;
    switch (d.kind) {
      case "stamp":
        hoverRef.current = { x: p.x, y: p.y };
        ghostRef.current = stampAt(p.x, p.y, ctrl);
        break;
      case "pan":
        camRef.current = { ...camRef.current, x: d.cx + (p.sx - d.sx), y: d.cy + (p.sy - d.sy) };
        break;
      case "draw": {
        const dr = draftRef.current;
        if (!dr) break;
        if (dr.type === "pen" && d.raw) {
          const raw = d.raw;
          const last = raw[raw.length - 1];
          if (Math.hypot(p.x - last[0], p.y - last[1]) * camRef.current.z >= 1.5) raw.push([p.x, p.y]);
          d.last = [p.x, p.y];
          // Holding Shift straightens the stroke into a line (soft-snapped to 0/45/90°).
          dr.pts = e.shiftKey ? [raw[0], snapEnd(raw[0], d.last, 45, 7)] : raw;
        } else if (dr.type === "line" || dr.type === "arrow") {
          if (e.shiftKey) {
            const [sx, sy] = snapEnd([dr.x1, dr.y1], [p.x, p.y], 15);
            dr.x2 = sx;
            dr.y2 = sy;
          } else {
            [dr.x2, dr.y2] = attachPoint(p.x, p.y, ctrl);
          }
        } else if (dr.type === "rect" || dr.type === "ellipse") {
          const [qx, qy] = attachPoint(p.x, p.y, ctrl);
          let w = qx - d.ox;
          let h = qy - d.oy;
          if (e.shiftKey) {
            const m = Math.max(Math.abs(w), Math.abs(h));
            w = Math.sign(w || 1) * m;
            h = Math.sign(h || 1) * m;
          }
          dr.w = w;
          dr.h = h;
        }
        break;
      }
      case "erase": {
        // sample along the pointer path so fast strokes don't skip over thin shapes
        const dist = Math.hypot(p.x - d.last[0], p.y - d.last[1]);
        const steps = Math.max(1, Math.ceil(dist / (4 / camRef.current.z)));
        for (let i = 1; i <= steps; i++) {
          const x = d.last[0] + ((p.x - d.last[0]) * i) / steps;
          const y = d.last[1] + ((p.y - d.last[1]) * i) / steps;
          const hit = hitTop(x, y);
          if (hit) {
            shapesRef.current = shapesRef.current.filter((s) => s.id !== hit.id);
            d.removed = true;
          }
        }
        d.last = [p.x, p.y];
        break;
      }
      case "move": {
        const dx = p.x - d.x0;
        const dy = p.y - d.y0;
        if (dx !== 0 || dy !== 0 || d.moved) {
          // always from where the drag began, so attaching can let go again
          const next = new Map(attachShapes(d.orig.map((s) => translate(s, dx, dy)), ctrl).map((s) => [s.id, s] as const));
          d.moved = true;
          shapesRef.current = shapesRef.current.map((s) => next.get(s.id) ?? s);
        }
        break;
      }
      case "resize": {
        const { handle, box, orig } = d;
        d.moved = true;
        let next: Shape[];
        if (handle === "hi" || handle === "lo" || handle === "bt" || handle === "bb" || handle === "cw") {
          const c = orig[0];
          if (!isCandle(c)) break;
          const y = handle === "cw" ? p.y : attachPoint(p.x, p.y, ctrl, new Set([c.id]))[1];
          const moved = dragCandle(c, handle, p.x, y, candlesRef.current);
          next = shapesRef.current.map((s) => (s.id === c.id ? moved : s));
        } else if (handle === "mid") {
          const l = orig[0];
          if (l.type !== "line" && l.type !== "arrow") break;
          const c = lineCurve(l);
          let bend = (p.x - c.mx) * c.nx + (p.y - c.my) * c.ny; // signed distance from the chord
          if (Math.abs(bend) * camRef.current.z < 6) bend = 0; // snaps back to a straight line
          const moved: Shape = { ...l, bend: bend === 0 ? undefined : bend };
          next = shapesRef.current.map((s) => (s.id === l.id ? moved : s));
        } else if (handle === "p1" || handle === "p2") {
          const l = orig[0];
          if (l.type !== "line" && l.type !== "arrow") break;
          const other: Pt = handle === "p1" ? [l.x2, l.y2] : [l.x1, l.y1];
          const target: Pt = e.shiftKey ? snapEnd(other, [p.x, p.y], 15) : attachPoint(p.x, p.y, ctrl);
          const moved: Shape =
            handle === "p1" ? { ...l, x1: target[0], y1: target[1] } : { ...l, x2: target[0], y2: target[1] };
          next = shapesRef.current.map((s) => (s.id === l.id ? moved : s));
        } else {
          const MIN = 8 / camRef.current.z;
          const [px, py] = attachPoint(p.x, p.y, ctrl, new Set(orig.map((s) => s.id)));
          let nw = box.w;
          let nh = box.h;
          if (handle.includes("e")) nw = Math.max(MIN, px - box.x);
          if (handle.includes("w")) nw = Math.max(MIN, box.x + box.w - px);
          if (handle.includes("s")) nh = Math.max(MIN, py - box.y);
          if (handle.includes("n")) nh = Math.max(MIN, box.y + box.h - py);
          if (d.lock) {
            const u = Math.max(nw / Math.max(box.w, 1e-6), nh / Math.max(box.h, 1e-6));
            nw = box.w * u;
            nh = box.h * u;
          }
          const sx = box.w > 1e-6 ? nw / box.w : 1;
          const sy = box.h > 1e-6 ? nh / box.h : 1;
          const ax = handle.includes("w") ? box.x + box.w : box.x;
          const ay = handle.includes("n") ? box.y + box.h : box.y;
          const origById = new Map(orig.map((s) => [s.id, s] as const));
          next = shapesRef.current.map((s) => {
            const o = origById.get(s.id);
            return o ? scaleShape(o, sx, sy, ax, ay) : s;
          });
        }
        shapesRef.current = next;
        break;
      }
      case "capture":
      case "marquee": {
        marqueeRef.current = {
          x: Math.min(d.x0, p.x),
          y: Math.min(d.y0, p.y),
          w: Math.abs(p.x - d.x0),
          h: Math.abs(p.y - d.y0),
        };
        break;
      }
    }
    requestDraw();
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current;
    pointersRef.current.delete(e.pointerId);
    const d = dragRef.current;
    if (d && d.kind === "pinch") {
      if (pointersRef.current.size < 2) {
        dragRef.current = null;
        scheduleSave();
      }
      return;
    }
    dragRef.current = null;
    if (cv && cv.hasPointerCapture(e.pointerId)) cv.releasePointerCapture(e.pointerId);
    if (cv) cv.style.cursor = spaceRef.current ? "grab" : TOOL_CURSOR[toolRef.current];
    if (!d) return;

    switch (d.kind) {
      case "pan":
        scheduleSave();
        break;
      case "stamp": {
        // stays on the candle tool, so a series can be laid down click by click
        const list = ghostRef.current;
        ghostRef.current = null;
        if (list) {
          pushHistory(d.before);
          setShapes([...shapesRef.current, ...list]);
        }
        break;
      }
      case "draw": {
        const dr = draftRef.current;
        draftRef.current = null;
        if (!dr) break;
        const z = camRef.current.z;
        let keep = true;
        let shape: Shape = dr;
        if (dr.type === "pen" && d.raw && d.last) {
          dr.pts = e.shiftKey && d.raw.length > 1 ? [d.raw[0], snapEnd(d.raw[0], d.last, 45, 7)] : d.raw;
        }
        if (dr.type === "pen" && dr.pts.length === 1) {
          /* a single click draws a dot */
        } else if (dr.type === "line" || dr.type === "arrow") {
          keep = Math.hypot(dr.x2 - dr.x1, dr.y2 - dr.y1) * z >= 4;
        } else if (dr.type === "rect" || dr.type === "ellipse") {
          keep = Math.abs(dr.w) * z >= 4 && Math.abs(dr.h) * z >= 4;
          if (keep) shape = { ...dr, ...normBox(dr) };
        }
        if (keep) {
          pushHistory(d.before);
          setShapes([...shapesRef.current, shape]);
          if (shape.type !== "pen") {
            selectIds([shape.id]);
            setTool("select");
          }
        }
        break;
      }
      case "text": {
        const hit = d.hitId ? shapesRef.current.find((s) => s.id === d.hitId) ?? null : null;
        startEdit(hit, d.x, d.y);
        break;
      }
      case "erase":
        if (d.removed) {
          commitLive(d.before);
          dropMissingSelection(shapesRef.current);
        }
        break;
      case "move":
      case "resize":
        if (d.moved) commitLive(d.before);
        break;
      case "capture": {
        const mq = marqueeRef.current;
        marqueeRef.current = null;
        if (mq && mq.w * camRef.current.z > 12 && mq.h * camRef.current.z > 12) {
          void captureRegion(mq, null);
        }
        break;
      }
      case "marquee": {
        const mq = marqueeRef.current;
        marqueeRef.current = null;
        if (mq && (mq.w * camRef.current.z > 3 || mq.h * camRef.current.z > 3)) {
          const hit = shapesRef.current.filter((s) => !s.locked && boxesOverlap(mq, boxOf(s))).map((s) => s.id);
          selectIds(withGroups(d.additive ? Array.from(new Set([...d.base, ...hit])) : hit));
        }
        break;
      }
    }
    requestDraw();
  };

  const onDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (toolRef.current !== "select") return;
    const p = toWorld(e);
    const piece = hitTop(p.x, p.y);
    if (piece && (piece.group || piece.type === "candle")) {
      selectIds([piece.id]); // one piece of a pattern, to change it alone
      return;
    }
    const hit = hitTop(p.x, p.y, "text");
    if (hit) startEdit(hit, p.x, p.y);
  };

  // ── export ──
  const renderPng = (list: Shape[]): Promise<Blob | null> => {
    const u = unionBox(list);
    if (!u) return Promise.resolve(null);
    const pad = 48;
    const scale = Math.min(2, 4096 / Math.max(u.w + pad * 2, u.h + pad * 2));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round((u.w + pad * 2) * scale));
    c.height = Math.max(1, Math.round((u.h + pad * 2) * scale));
    const ctx = c.getContext("2d");
    if (!ctx) return Promise.resolve(null);
    const night = styleRef.current.dark;
    ctx.fillStyle = night ? "#0b0b0d" : "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.setTransform(scale, 0, 0, scale, (pad - u.x) * scale, (pad - u.y) * scale);
    for (const s of list) drawShape(ctx, s, night, imgsRef.current, () => {});
    return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/png"));
  };

  /** Render an exact world-space region of the given shapes into an image data URL. */
  const renderRegionUrl = (box: Box, list: Shape[]): string | null => {
    const scale = Math.min(3, 2600 / Math.max(box.w, box.h, 1));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(box.w * scale));
    c.height = Math.max(1, Math.round(box.h * scale));
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const night = styleRef.current.dark;
    ctx.fillStyle = night ? "#0b0b0d" : "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.setTransform(scale, 0, 0, scale, -box.x * scale, -box.y * scale);
    for (const s of list) drawShape(ctx, s, night, imgsRef.current, () => {});
    let url = c.toDataURL("image/webp", 0.9);
    if (!url.startsWith("data:image/webp")) url = c.toDataURL("image/jpeg", 0.9);
    return url;
  };

  /** Put a rendered screenshot into the active analysis file (creates one if none is open). */
  const fileToAnalysis = async (url: string, sourceId?: string) => {
    try {
      const r = await fileScreenshot(url, sourceId);
      if (r.skipped) return;
      toast.success(r.replaced ? `Updated in "${r.analysis.name}"` : `Saved to "${r.analysis.name}"`, {
        description: r.replaced
          ? "Same chart — its screenshot was replaced, not duplicated"
          : `${r.shotCount} screenshot${r.shotCount === 1 ? "" : "s"} in this analysis`,
        action: {
          label: "Open",
          onClick: () => {
            requestOpenAnalysis(r.analysis.id);
            void navigate({ to: "/reviews" }); // inside the app: no full reload
          },
        },
      });
    } catch (e) {
      console.error(e);
      toast.error("Couldn't save the screenshot");
    }
  };

  /** Render an exact world-space region (optionally only some shapes) and file it into the active analysis. */
  const captureRegion = async (box: Box, only: Shape[] | null) => {
    const list = (only ?? shapesRef.current).filter((s) => boxesOverlap(box, boxOf(s)));
    if (list.length === 0) {
      toast("Nothing in that area — draw or drop a chart first.");
      return;
    }
    const url = renderRegionUrl(box, list);
    if (!url) return;
    void fileToAnalysis(url);
    setTool("select");
  };

  /**
   * One click: screenshot the most recently dropped chart image — exactly its frame, plus anything
   * drawn on top of it — and file it straight into the active review.
   */
  const captureLatest = async () => {
    const all = shapesRef.current;
    let idx = -1;
    let best = -Infinity;
    all.forEach((s, i) => {
      if (s.type !== "image") return;
      const t = s.t ?? 0;
      // newest drop wins; images without a timestamp fall back to z-order
      if (t > best || (t === best && i > idx)) {
        best = t;
        idx = i;
      }
    });
    if (idx < 0) {
      toast("Paste or drop a chart screenshot on the board first (Ctrl+V).");
      return;
    }
    const img = all[idx];
    const box = boxOf(img, false);
    // The chart itself + everything above it in z-order that touches its frame.
    const list = all.slice(idx).filter((s) => boxesOverlap(box, boxOf(s, false)));
    const url = renderRegionUrl(box, list);
    if (!url) return;
    await fileToAnalysis(url, img.id);
  };

  const captureSelection = () => {
    const sel = getSelected();
    const u = unionBox(sel);
    if (!u) return;
    const pad = 10;
    void captureRegion({ x: u.x - pad, y: u.y - pad, w: u.w + pad * 2, h: u.h + pad * 2 }, sel);
  };

  const exportTarget = () => {
    const sel = getSelected();
    return sel.length ? sel : shapesRef.current;
  };

  const exportPng = async () => {
    const blob = await renderPng(exportTarget());
    if (!blob) {
      toast("Nothing to export yet.");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "realm-board.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const copyPng = async () => {
    const blob = await renderPng(exportTarget());
    if (!blob) {
      toast("Nothing to copy yet.");
      return;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      toast.success("Image copied — paste it anywhere");
    } catch {
      toast.error("Your browser blocked copying. Use Export instead.");
    }
  };

  // ── render ──
  const selShapes = shapesRef.current.filter((s) => selectedIds.includes(s.id));
  const hasSel = selShapes.length > 0;
  const kinds = new Set(selShapes.map((s) => s.type));
  const boxTool = tool === "rect" || tool === "ellipse";
  const showFill = boxTool || kinds.has("rect") || kinds.has("ellipse");
  const strokeTool = tool === "pen" || tool === "highlighter" || tool === "line" || tool === "arrow" || boxTool;
  const candleCtx = tool === "candle" || kinds.has("candle");
  const showDash = !candleCtx && (strokeTool || [...kinds].some((k) => k !== "text" && k !== "image"));
  const showStyle = tool !== "hand" && tool !== "eraser" && (tool !== "select" || hasSel);
  const isEmpty = shapesRef.current.length === 0 && !editing && !draftRef.current && tool !== "candle";
  const showAttach = candleCtx || ((strokeTool || hasSel) && shapesRef.current.some(isCandle));
  const candleNow = candles[candleDir][candlePart === "all" ? "body" : candlePart];
  const seg = (on: boolean) => `h-8 rounded-lg text-[0.6875rem] font-semibold transition-all ${on ? "bg-primary/20 text-primary" : "text-foreground/70 hover:text-foreground"}`;
  const cam = camRef.current;
  const glass = dark
    ? "border border-foreground/10 bg-background/95 shadow-[0_1.125rem_3.125rem_-1.375rem_rgba(0,0,0,0.9)]"
    : "border border-black/[0.08] bg-white/96 shadow-[0_0.875rem_2.5rem_-1.125rem_rgba(0,0,0,0.28)]";

  const iconBtn = (active: boolean) =>
    `flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all duration-200 active:scale-90 ${
      active
        ? "bg-primary/15 text-primary shadow-[inset_0_0_0_1px_rgba(var(--theme-ui-rgb),0.25)]"
        : "text-foreground/70 hover:bg-foreground/[0.07] hover:text-foreground"
    }`;
  const smallBtn =
    "flex h-9 flex-1 items-center justify-center rounded-lg text-foreground/70 transition-all hover:bg-foreground/[0.08] hover:text-foreground active:scale-90";

  return (
    <div
      ref={wrapRef}
      className="relative h-[100dvh] w-full touch-none select-none overflow-clip"
      // the board has its own light or dark, whatever the app's theme: the floating panels and their text follow the board
      style={
        {
          background: dark ? "#0b0b0d" : "#ffffff",
          color: dark ? "#f5f5f7" : "#1d1d1f",
          "--foreground": dark ? "#f5f5f7" : "#1d1d1f",
          "--background": dark ? "#0b0b0d" : "#ffffff",
          "--muted-foreground": dark ? "rgba(245,245,247,0.6)" : "rgba(29,29,31,0.6)",
          "--color-foreground": dark ? "#f5f5f7" : "#1d1d1f",
          "--color-background": dark ? "#0b0b0d" : "#ffffff",
          "--color-muted-foreground": dark ? "rgba(245,245,247,0.6)" : "rgba(29,29,31,0.6)",
          // the app forces text and numbers to the user's own colours; re-point both, or they vanish on the board
          "--theme-text-accent": dark ? "#f5f5f7" : "#1d1d1f",
          "--theme-text-rgb": dark ? "245, 245, 247" : "29, 29, 31",
          "--theme-metric-accent": dark ? "#f5f5f7" : "#1d1d1f",
          "--theme-metric-rgb": dark ? "245, 245, 247" : "29, 29, 31",
        } as React.CSSProperties
      }
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const f = Array.from(e.dataTransfer.files).find((x: File) => x.type.startsWith("image/"));
        if (f) {
          e.preventDefault();
          addImageFile(f);
        }
      }}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        style={{ cursor: TOOL_CURSOR[tool] }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => {
          if (dragRef.current || !ghostRef.current) return;
          ghostRef.current = null;
          hoverRef.current = null;
          requestDraw();
        }}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
      />

      {/* inline text editor */}
      {editing && (
        <textarea
          ref={textRef}
          autoFocus
          wrap="off"
          value={editing.text}
          spellCheck={false}
          onChange={(e) => {
            typedRef.current = true;
            setEditing({ ...editing, text: e.target.value });
          }}
          onKeyUp={(e) => {
            if (/^(Arrow|Home|End|Page)/.test(e.key)) followCaret();
          }}
          onBlur={() => finishEdit()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
              e.preventDefault();
              finishEdit();
            }
          }}
          className="absolute resize-none overflow-hidden whitespace-pre border-0 bg-transparent p-0 outline-none"
          style={{
            left: editing.x * cam.z + cam.x,
            top: editing.y * cam.z + cam.y,
            fontFamily: FONT_FAMILY,
            fontSize: fontPx(editing) * cam.z,
            lineHeight: LINE_HEIGHT,
            color: resolveColor(editing.color, dark),
            caretColor: resolveColor(editing.color, dark),
            width: Math.max(160, measureText(editing.text || " ", fontPx(editing)).w * cam.z + 40),
            height: Math.max(1, editing.text.split("\n").length) * fontPx(editing) * LINE_HEIGHT * cam.z + 4,
          }}
        />
      )}

      {/* empty hint */}
      {isEmpty && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-center">
          <div className="text-lg font-medium tracking-tight text-foreground/70">Your trading whiteboard</div>
          <div className="max-w-sm text-sm text-muted-foreground">
            Draw your levels and ideas, paste a chart screenshot with{" "}
            <kbd className="rounded bg-foreground/10 px-1.5 py-0.5 text-[0.6875rem]">Ctrl+V</kbd>, or drop an image here.
            Hold <kbd className="rounded bg-foreground/10 px-1.5 py-0.5 text-[0.6875rem]">Shift</kbd> for straight lines.
          </div>
        </div>
      )}

      {/* top-left: board theme + zoom */}
      <div className={`absolute left-4 top-[3.75rem] flex items-center gap-1 rounded-2xl p-1.5 ${glass}`}>
        <button type="button" title={dark ? "Light board" : "Dark board"} className={iconBtn(false)} onClick={() => setDark((v) => !v)}>
          {dark ? <Sun className="h-[1.125rem] w-[1.125rem]" /> : <Moon className="h-[1.125rem] w-[1.125rem]" />}
        </button>
        <span className="mx-0.5 h-5 w-px bg-foreground/10" />
        <button type="button" title="Zoom out" className={iconBtn(false)} onClick={() => zoomBy(1 / 1.25)}>
          <ZoomOut className="h-[1.125rem] w-[1.125rem]" />
        </button>
        <button
          type="button"
          title="Reset zoom to 100%"
          className="h-10 min-w-[3.25rem] rounded-xl px-1 text-xs font-semibold tabular-nums text-foreground/80 hover:bg-foreground/[0.07]"
          onClick={() => {
            const { w, h } = sizeRef.current;
            zoomAt(w / 2, h / 2, 1);
          }}
        >
          {zoomPct}%
        </button>
        <button type="button" title="Zoom in" className={iconBtn(false)} onClick={() => zoomBy(1.25)}>
          <ZoomIn className="h-[1.125rem] w-[1.125rem]" />
        </button>
        <button type="button" title="Fit to content (1)" className={iconBtn(false)} onClick={fitToContent}>
          <Maximize className="h-[1.125rem] w-[1.125rem]" />
        </button>
      </div>

      {/* top-right: style panel */}
      {showStyle && (
        <div className={`absolute right-4 top-[3.75rem] max-h-[calc(100%-9.5rem)] w-[13.25rem] space-y-3 overflow-y-auto rounded-2xl p-3 ${glass}`}>
          {candleCtx && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-foreground/[0.05] p-1">
                {(["bull", "bear"] as const).map((d) => (
                  <button key={d} type="button" aria-pressed={candleDir === d} onClick={() => setCandleDir(d)} className={`flex items-center justify-center gap-1.5 ${seg(candleDir === d)}`}>
                    <span className="h-2.5 w-2.5 rounded-sm border border-foreground/20" style={{ background: candles[d].body }} />
                    {d === "bull" ? "Bullish" : "Bearish"}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-1 rounded-xl bg-foreground/[0.05] p-1">
                {(["all", "body", "border", "wick"] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={candlePart === k} onClick={() => setCandlePart(k)} className={`capitalize ${seg(candlePart === k)}`}>
                    {k}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-4 gap-2">
            {PALETTE.map((c) => {
              const active = candleCtx ? candleNow === c.hex : color === c.hex || (color === "ink" && c.hex === (dark ? "#ffffff" : "#000000"));
              return (
                <button
                  key={c.key}
                  type="button"
                  title={c.name}
                  aria-label={c.name}
                  aria-pressed={active}
                  onClick={() => (candleCtx ? paintCandles(c.hex) : applyStyle({ color: c.hex }))}
                  className={`flex h-8 w-full items-center justify-center rounded-lg transition-all active:scale-90 ${active ? "bg-foreground/[0.12]" : "hover:bg-foreground/[0.07]"}`}
                >
                  <span className="h-[1.125rem] w-[1.125rem] rounded-full border border-foreground/20" style={{ background: resolveColor(c.hex, dark) }} />
                </button>
              );
            })}
          </div>
          {candleCtx && (
            <label className="flex h-9 cursor-pointer items-center justify-between rounded-xl bg-foreground/[0.05] px-3 text-xs font-semibold text-foreground/75">
              Any colour
              <input type="color" value={candleNow} onChange={(e) => paintCandles(e.target.value)} className="h-6 w-9 cursor-pointer rounded border-0 bg-transparent p-0" />
            </label>
          )}
          {(!candleCtx || tool === "candle") && (
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-foreground/[0.05] p-1">
            {SIZES.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={size === s.id}
                onClick={() => applyStyle({ size: s.id })}
                className={`h-8 rounded-lg text-xs font-semibold transition-all ${size === s.id ? "bg-primary/20 text-primary" : "text-foreground/70 hover:text-foreground"}`}
              >
                {s.label}
              </button>
            ))}
          </div>
          )}
          {showAttach && (
            <div>
              <div className="px-1 pb-1 text-[0.625rem] font-semibold uppercase tracking-wider opacity-55">Hold Ctrl to attach to</div>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-foreground/[0.05] p-1">
                {(["wick", "body"] as const).map((a: Attach) => (
                  <button key={a} type="button" aria-pressed={candles.attach === a} onClick={() => setCandles((c) => ({ ...c, attach: a }))} className={`capitalize ${seg(candles.attach === a)}`}>
                    {a}
                  </button>
                ))}
              </div>
            </div>
          )}
          {kinds.has("candle") && (
            <button type="button" onClick={flipCandles} className="flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-foreground/[0.05] text-xs font-semibold text-foreground/75 hover:text-foreground">
              <FlipVertical2 className="h-4 w-4" /> Flip bullish / bearish
            </button>
          )}
          {showDash && (
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-foreground/[0.05] p-1">
              {DASHES.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  title={d.label}
                  aria-label={d.label}
                  aria-pressed={dash === d.id}
                  onClick={() => applyStyle({ dash: d.id })}
                  className={`h-8 rounded-lg text-[0.6875rem] font-bold tracking-tighter transition-all ${dash === d.id ? "bg-primary/20 text-primary" : "text-foreground/70 hover:text-foreground"}`}
                >
                  {d.glyph}
                </button>
              ))}
            </div>
          )}
          {showFill && !candleCtx && (
            <button
              type="button"
              aria-pressed={fill}
              onClick={() => applyStyle({ fill: !fill })}
              className={`flex h-9 w-full items-center justify-between rounded-xl px-3 text-xs font-semibold transition-colors ${fill ? "bg-primary/15 text-primary" : "bg-foreground/[0.05] text-foreground/75 hover:text-foreground"}`}
            >
              Fill shape
              <span className={`h-4 w-7 rounded-full p-0.5 transition-colors ${fill ? "bg-primary" : "bg-foreground/20"}`}>
                <span className={`block h-3 w-3 rounded-full bg-background transition-transform ${fill ? "translate-x-3" : ""}`} />
              </span>
            </button>
          )}
          {selShapes.length >= 2 && (
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-foreground/[0.05] p-1">
              {([
                ["left", AlignStartVertical, "Align left"],
                ["hcenter", AlignCenterVertical, "Align centres horizontally"],
                ["right", AlignEndVertical, "Align right"],
                ["hdist", AlignHorizontalSpaceBetween, "Distribute horizontally (3+)"],
                ["top", AlignStartHorizontal, "Align top"],
                ["vcenter", AlignCenterHorizontal, "Align centres vertically"],
                ["bottom", AlignEndHorizontal, "Align bottom"],
                ["vdist", AlignVerticalSpaceBetween, "Distribute vertically (3+)"],
              ] as const).map(([m, Icon, label]) => (
                <button key={m} type="button" title={label} aria-label={label} className={smallBtn} onClick={() => alignSelected(m)}>
                  <Icon className="h-4 w-4" />
                </button>
              ))}
            </div>
          )}
          {hasSel && (
            <div className="flex items-center gap-1 rounded-xl bg-foreground/[0.05] p-1">
              <button type="button" title="Lock (can't be moved or selected)" aria-label="Lock" className={smallBtn} onClick={lockSelected}>
                <Lock className="h-4 w-4" />
              </button>
              <button type="button" title="Duplicate (Ctrl+D)" aria-label="Duplicate" className={smallBtn} onClick={duplicateSelected}>
                <Copy className="h-4 w-4" />
              </button>
              <button type="button" title="Add selection to Review" aria-label="Add selection to Review" className={smallBtn} onClick={captureSelection}>
                <NotebookPen className="h-4 w-4" />
              </button>
              <button type="button" title="Bring to front (])" aria-label="Bring to front" className={smallBtn} onClick={() => reorder(true)}>
                <BringToFront className="h-4 w-4" />
              </button>
              <button type="button" title="Send to back ([)" aria-label="Send to back" className={smallBtn} onClick={() => reorder(false)}>
                <SendToBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="Delete (Del)"
                aria-label="Delete selection"
                className="flex h-9 flex-1 items-center justify-center rounded-lg text-foreground/70 transition-all hover:bg-destructive/15 hover:text-destructive active:scale-90"
                onClick={deleteSelected}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}

      <AnalysisPanel
        className={`absolute left-4 top-[8rem] z-30 w-[14.75rem] rounded-2xl p-1.5 text-foreground ${glass}`}
        hasImage={shapesRef.current.some((s) => s.type === "image")}
        onCapture={() => void captureLatest()}
      />

      {/* candle stamps: what a click on the board puts down */}
      {tool === "candle" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[5.5rem] flex justify-center px-3">
          <div className={`pointer-events-auto flex max-w-full items-stretch gap-1 overflow-x-auto rounded-2xl p-1.5 ${glass}`}>
            {STAMPS.map((st) => (
              <button
                key={st.id}
                type="button"
                aria-pressed={candles.stamp === st.id}
                onClick={() => setCandles((c) => ({ ...c, stamp: st.id as Stamp }))}
                className={`flex shrink-0 flex-col items-center gap-1 rounded-xl px-3 py-1.5 text-[0.625rem] font-semibold transition-all active:scale-95 ${candles.stamp === st.id ? "bg-primary/15 shadow-[inset_0_0_0_1px_rgba(var(--theme-ui-rgb),0.3)]" : "text-foreground/70 hover:bg-foreground/[0.07]"}`}
              >
                <StampIcon stamp={st} prefs={candles} />
                <span className="whitespace-nowrap">{st.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* bottom: toolbar */}
      <div className="bd-tools pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-3">
        <div className={`pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto rounded-2xl p-1.5 ${glass}`}>
          {TOOLS.map((t) => (
            <button
              key={t.id}
              type="button"
              title={`${t.label} (${t.key})`}
              aria-label={t.label}
              aria-pressed={tool === t.id}
              className={iconBtn(tool === t.id)}
              onClick={() => {
                setTool(t.id);
                if (t.id !== "select") selectIds([]);
              }}
            >
              <t.icon className={`h-[1.125rem] w-[1.125rem] ${t.rotate ? "-rotate-45" : ""}`} />
            </button>
          ))}
          <span className="mx-1 h-6 w-px shrink-0 bg-foreground/10" />
          <button type="button" title="Add image" aria-label="Add image" className={iconBtn(false)} onClick={() => fileRef.current?.click()}>
            <ImagePlus className="h-[1.125rem] w-[1.125rem]" />
          </button>
          <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={undoRef.current.length === 0} className={`${iconBtn(false)} disabled:opacity-30 disabled:hover:bg-transparent`} onClick={undo}>
            <Undo2 className="h-[1.125rem] w-[1.125rem]" />
          </button>
          <button type="button" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={redoRef.current.length === 0} className={`${iconBtn(false)} disabled:opacity-30 disabled:hover:bg-transparent`} onClick={redo}>
            <Redo2 className="h-[1.125rem] w-[1.125rem]" />
          </button>
          <span className="mx-1 h-6 w-px shrink-0 bg-foreground/10" />
          <button type="button" title={hasSel ? "Copy selection as image" : "Copy board as image"} aria-label="Copy as image" className={iconBtn(false)} onClick={() => void copyPng()}>
            <Clipboard className="h-[1.125rem] w-[1.125rem]" />
          </button>
          <button type="button" title={hasSel ? "Export selection as PNG" : "Export board as PNG"} aria-label="Export PNG" className={iconBtn(false)} onClick={() => void exportPng()}>
            <Download className="h-[1.125rem] w-[1.125rem]" />
          </button>
          <button type="button" title="Clear board" aria-label="Clear board" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-foreground/70 transition-all hover:bg-destructive/15 hover:text-destructive active:scale-90" onClick={clearAll}>
            <Trash2 className="h-[1.125rem] w-[1.125rem]" />
          </button>
          <span className="mx-1 h-6 w-px shrink-0 bg-foreground/10" />
          <button type="button" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts" className={iconBtn(help)} onClick={() => setHelp((h) => !h)}>
            <Keyboard className="h-[1.125rem] w-[1.125rem]" />
          </button>
          <button type="button" title={isFs ? "Exit full screen (F)" : "Full screen (F)"} aria-label="Full screen" className={iconBtn(isFs)} onClick={toggleFullscreen}>
            {isFs ? <Shrink className="h-[1.125rem] w-[1.125rem]" /> : <Expand className="h-[1.125rem] w-[1.125rem]" />}
          </button>
        </div>
      </div>

      {help && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[2px]"
          onPointerDown={() => setHelp(false)}
        >
          <div
            className={`max-h-full w-full max-w-lg overflow-y-auto rounded-2xl p-5 text-[0.8125rem] text-foreground ${glass}`}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="mb-3 text-sm font-semibold">Keyboard shortcuts</div>
            <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              {([
                ["V / H", "Select / Hand (or hold Space to pan)"],
                ["P / M / E", "Pen / Highlighter / Eraser"],
                ["L / A / R / O / T", "Line / Arrow / Rectangle / Ellipse / Text"],
                ["S", "Add the latest chart image to your active review"],
                ["C", "Capture any area into a Review"],
                ["K", "Candles, swing points and fair value gaps"],
                ["Hold Ctrl", "Attach to a candle's wick or body"],
                ["Double-click", "Select one candle of a pattern"],
                ["Shift", "Straighten a pen stroke · lock aspect ratio"],
                ["Alt + drag", "Duplicate while dragging"],
                ["Ctrl C / X / V / D", "Copy / Cut / Paste / Duplicate"],
                ["Ctrl A", "Select all"],
                ["Ctrl Z / Ctrl ⇧ Z", "Undo / Redo"],
                ["[ / ]", "Send to back / Bring to front"],
                ["Arrows", "Nudge (Shift = ×10)"],
                ["0 / 1", "Fit to content (or selection)"],
                ["F", "Full screen"],
                ["Right-click", "Put the tool down; with Select, the menu (paste, lock, export…)"],
                ["Scroll / Ctrl+Scroll", "Pan / Zoom · pinch on touch"],
              ] as const).map(([k, d]) => (
                <div key={k} className="contents">
                  <kbd className="whitespace-nowrap rounded-md bg-foreground/[0.08] px-2 py-0.5 text-[0.6875rem] font-semibold">{k}</kbd>
                  <span className="opacity-80">{d}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {menu && (
        <div
          className={`absolute z-40 w-56 rounded-xl p-1.5 text-[0.8125rem] text-foreground ${glass}`}
          style={{
            left: Math.max(8, Math.min(menu.sx, (wrapRef.current?.clientWidth ?? 800) - 232)),
            top: Math.max(8, Math.min(menu.sy, (wrapRef.current?.clientHeight ?? 600) - 430)),
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          {(() => {
            const sel = selectedRef.current.length > 0;
            const run = (fn: () => void) => () => {
              setMenu(null);
              fn();
            };
            const Item = ({ icon: Icon, label, hint, onClick, disabled, danger }: { icon: typeof Copy; label: string; hint?: string; onClick: () => void; disabled?: boolean; danger?: boolean }) => (
              <button
                type="button"
                disabled={disabled}
                onClick={run(onClick)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors disabled:opacity-35 disabled:hover:bg-transparent ${
                  danger ? "hover:bg-destructive/15 hover:text-destructive" : "hover:bg-foreground/[0.08]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0 opacity-70" />
                <span className="flex-1">{label}</span>
                {hint && <span className="text-[0.6875rem] opacity-45">{hint}</span>}
              </button>
            );
            const Sep = () => <div className="my-1 h-px bg-foreground/10" />;
            return (
              <>
                <Item icon={Scissors} label="Cut" hint="Ctrl X" disabled={!sel} onClick={() => copySelected(true)} />
                <Item icon={Copy} label="Copy" hint="Ctrl C" disabled={!sel} onClick={() => copySelected(false)} />
                <Item icon={ClipboardPaste} label="Paste" hint="Ctrl V" onClick={() => void menuPaste(menu.wx, menu.wy)} />
                <Item icon={CopyPlus} label="Duplicate" hint="Ctrl D" disabled={!sel} onClick={duplicateSelected} />
                <Item icon={Trash2} label="Delete" hint="Del" disabled={!sel} danger onClick={deleteSelected} />
                <Sep />
                <Item icon={CheckSquare} label="Select all" hint="Ctrl A" disabled={shapesRef.current.length === 0} onClick={selectAll} />
                <Item icon={Lock} label="Lock" disabled={!sel} onClick={lockSelected} />
                {menu.lockedId && <Item icon={Unlock} label="Unlock this item" onClick={() => unlock(menu.lockedId!)} />}
                {shapesRef.current.some((s) => s.locked) && (
                  <Item icon={Unlock} label={`Unlock all (${shapesRef.current.filter((s) => s.locked).length})`} onClick={() => unlock()} />
                )}
                <Item icon={BringToFront} label="Bring to front" hint="]" disabled={!sel} onClick={() => reorder(true)} />
                <Item icon={SendToBack} label="Send to back" hint="[" disabled={!sel} onClick={() => reorder(false)} />
                <Sep />
                <Item icon={NotebookPen} label="Add selection to Review" disabled={!sel} onClick={captureSelection} />
                <Item icon={Clipboard} label={sel ? "Copy selection as image" : "Copy board as image"} onClick={() => void copyPng()} />
                <Item icon={Download} label={sel ? "Export selection as PNG" : "Export board as PNG"} onClick={() => void exportPng()} />
                <Sep />
                <Item icon={Undo} label="Undo" hint="Ctrl Z" disabled={undoRef.current.length === 0} onClick={undo} />
                <Item icon={Redo2} label="Redo" hint="Ctrl ⇧Z" disabled={redoRef.current.length === 0} onClick={redo} />
                <Item icon={Maximize} label="Fit to content" hint="1" onClick={fitToContent} />
                <Item icon={Trash2} label="Delete all" disabled={shapesRef.current.length === 0} danger onClick={clearAll} />
              </>
            );
          })()}
        </div>
      )}


      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) addImageFile(f);
          e.target.value = "";
        }}
      />
    </div>
  );
}
