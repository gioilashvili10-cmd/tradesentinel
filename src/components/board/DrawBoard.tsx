import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowUpRight,
  Circle,
  Download,
  Eraser,
  Hand,
  ImagePlus,
  Maximize,
  Minus,
  MousePointer2,
  Moon,
  Pencil,
  Redo2,
  Square,
  Sun,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useThemePreferences } from "@/lib/theme-preferences";
import {
  FONT_FAMILY,
  FONT_PX,
  LINE_HEIGHT,
  STROKE_PX,
  boxOf,
  drawShape,
  hitShape,
  isResizable,
  measureText,
  normBox,
  resolveColor,
  translate,
  uid,
  unionBox,
  type Cam,
  type Shape,
  type Size,
  type Tool,
} from "./geometry";

const STORAGE_KEY = "ts:board:v1";
const PREFS_KEY = "ts:board:prefs:v2"; // v2: board defaults to a clean white canvas

const PALETTE: { key: string; hex: string; name: string }[] = [
  { key: "ink", hex: "ink", name: "Ink" },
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
  { key: "lred", hex: "#fb7185", name: "Coral" },
];

const TOOLS: { id: Tool; label: string; key: string; icon: typeof Pencil; rotate?: boolean }[] = [
  { id: "select", label: "Select", key: "V", icon: MousePointer2 },
  { id: "hand", label: "Hand (pan)", key: "H", icon: Hand },
  { id: "pen", label: "Draw", key: "P", icon: Pencil },
  { id: "eraser", label: "Eraser", key: "E", icon: Eraser },
  { id: "line", label: "Line", key: "L", icon: Minus, rotate: true },
  { id: "arrow", label: "Arrow", key: "A", icon: ArrowUpRight },
  { id: "rect", label: "Rectangle", key: "R", icon: Square },
  { id: "ellipse", label: "Ellipse", key: "O", icon: Circle },
  { id: "text", label: "Text", key: "T", icon: Type },
];

const SIZES: { id: Size; label: string }[] = [
  { id: "s", label: "S" },
  { id: "m", label: "M" },
  { id: "l", label: "L" },
  { id: "xl", label: "XL" },
];

type Drag =
  | { kind: "pan"; sx: number; sy: number; cx: number; cy: number }
  | { kind: "draw"; ox: number; oy: number; before: Shape[]; raw?: [number, number][]; last?: [number, number] }
  | { kind: "erase"; before: Shape[]; removed: boolean }
  | { kind: "move"; id: string; lastX: number; lastY: number; before: Shape[]; moved: boolean }
  | { kind: "resize"; id: string; before: Shape[]; aspect: number; moved: boolean }
  | { kind: "text"; x: number; y: number; hitId: string | null };

type EditState = { id: string | null; x: number; y: number; text: string; color: string; size: Size };

const TOOL_CURSOR: Record<Tool, string> = {
  select: "default",
  hand: "grab",
  pen: "crosshair",
  line: "crosshair",
  arrow: "crosshair",
  rect: "crosshair",
  ellipse: "crosshair",
  text: "text",
  eraser: "cell",
};

/** Snap the end of a segment so its angle is a multiple of `stepDeg` (only when within `tolDeg` of it if given). */
function snapEnd(a: [number, number], b: [number, number], stepDeg: number, tolDeg = 180): [number, number] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len === 0) return b;
  const step = (stepDeg * Math.PI) / 180;
  const ang = Math.atan2(dy, dx);
  const snapped = Math.round(ang / step) * step;
  if (Math.abs(ang - snapped) > (tolDeg * Math.PI) / 180) return b;
  return [a[0] + len * Math.cos(snapped), a[1] + len * Math.sin(snapped)];
}

export function DrawBoard() {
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
  const dragRef = useRef<Drag | null>(null);
  const imgsRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 });
  const rafRef = useRef(0);
  const drawRef = useRef<() => void>(() => {});
  const spaceRef = useRef(false);
  const editingIdRef = useRef<string | null>(null);
  const editingRef = useRef<EditState | null>(null);
  const finishingRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const quotaWarnedRef = useRef(false);
  const accentRef = useRef("#00ff88");

  // ── UI state ──
  const [tool, setToolState] = useState<Tool>("pen");
  const [color, setColor] = useState("ink");
  const [size, setSize] = useState<Size>("m");
  const [fill, setFill] = useState(false);
  const [dark, setDark] = useState(false);
  const [selected, setSelectedState] = useState<string | null>(null);
  const [editing, setEditingState] = useState<EditState | null>(null);
  const [zoomPct, setZoomPct] = useState(100);
  const [, setRev] = useState(0);
  const bump = useCallback(() => setRev((n) => n + 1), []);

  const toolRef = useRef(tool);
  toolRef.current = tool;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const styleRef = useRef({ color, size, fill, dark });
  styleRef.current = { color, size, fill, dark };
  accentRef.current = prefs.uiAccent;

  const requestDraw = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => drawRef.current());
  }, []);

  // ── persistence ──
  const saveNow = useCallback(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ v: 1, shapes: shapesRef.current, cam: camRef.current }),
      );
    } catch {
      if (!quotaWarnedRef.current) {
        quotaWarnedRef.current = true;
        toast.error("Board is too large to auto-save. Export a PNG or remove some images.");
      }
    }
  }, []);

  const scheduleSave = useCallback(() => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(saveNow, 500);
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
  }, []);

  const select = useCallback((id: string | null) => {
    setSelectedState(id);
    selectedRef.current = id;
    if (!id) return;
    const s = shapesRef.current.find((x) => x.id === id);
    if (s) {
      setColor(s.color);
      setSize(s.size);
      if (s.type === "rect" || s.type === "ellipse") setFill(s.fill);
    }
  }, []);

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

    const sel = selectedRef.current ? shapesRef.current.find((s) => s.id === selectedRef.current) : null;
    if (sel && sel.id !== editingIdRef.current) {
      const b = boxOf(sel);
      const pad = 6 / cam.z;
      ctx.save();
      ctx.strokeStyle = accentRef.current;
      ctx.lineWidth = 1.5 / cam.z;
      ctx.setLineDash([6 / cam.z, 4 / cam.z]);
      ctx.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
      ctx.setLineDash([]);
      if (isResizable(sel)) {
        const nb = normBox(sel);
        ctx.fillStyle = isDark ? "#0b0b0d" : "#ffffff";
        ctx.beginPath();
        ctx.arc(nb.x + nb.w, nb.y + nb.h, 6 / cam.z, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  // ── sizing ──
  useEffect(() => {
    const wrap = wrapRef.current;
    const cv = canvasRef.current;
    if (!wrap || !cv) return;
    const fitHeight = () => {
      // Fill exactly the space below whatever is above the board (header, banners…).
      const top = wrap.getBoundingClientRect().top + window.scrollY;
      wrap.style.height = `${Math.max(320, window.innerHeight - top)}px`;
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
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw) as { shapes?: Shape[]; cam?: Cam };
        if (Array.isArray(data.shapes)) shapesRef.current = data.shapes;
        if (data.cam && Number.isFinite(data.cam.z)) {
          camRef.current = data.cam;
          setZoomPct(Math.round(data.cam.z * 100));
        }
      }
      const p = window.localStorage.getItem(PREFS_KEY);
      if (p) {
        const v = JSON.parse(p) as { dark?: boolean; color?: string; size?: Size; fill?: boolean };
        if (typeof v.dark === "boolean") setDark(v.dark);
        if (typeof v.color === "string") setColor(v.color);
        if (v.size && v.size in STROKE_PX) setSize(v.size);
        if (typeof v.fill === "boolean") setFill(v.fill);
      }
    } catch {
      /* corrupted or unavailable storage → start with an empty board */
    }
    bump();
    requestDraw();
    // The handwriting font loads lazily; redraw once it is ready so text metrics are right.
    void document.fonts?.load(`28px ${FONT_FAMILY}`).then(() => requestDraw());
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveNow();
    };
  }, [bump, requestDraw, saveNow]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify({ dark, color, size, fill }));
    } catch {
      /* ignore */
    }
    requestDraw();
  }, [dark, color, size, fill, requestDraw]);

  useEffect(() => {
    requestDraw();
  }, [prefs.uiAccent, selected, requestDraw]);

  // ── helpers ──
  const toWorld = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    const c = camRef.current;
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    return { x: (sx - c.x) / c.z, y: (sy - c.y) / c.z, sx, sy };
  };

  const hitTop = (x: number, y: number, only?: Shape["type"]): Shape | null => {
    const tol = 6 / camRef.current.z;
    const list = shapesRef.current;
    for (let i = list.length - 1; i >= 0; i--) {
      if (only && list[i].type !== only) continue;
      if (hitShape(list[i], x, y, tol)) return list[i];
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
    const u = unionBox(shapesRef.current);
    if (!u) {
      camRef.current = { x: 0, y: 0, z: 1 };
    } else {
      const z = Math.max(0.1, Math.min(2, (w - 160) / Math.max(u.w, 1), (h - 220) / Math.max(u.h, 1)));
      camRef.current = { x: w / 2 - (u.x + u.w / 2) * z, y: h / 2 - (u.y + u.h / 2) * z - 20, z };
    }
    setZoomPct(Math.round(camRef.current.z * 100));
    scheduleSave();
    requestDraw();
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
      select(createdId);
      setTool("select");
    }
    requestDraw();
    finishingRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pushHistory, requestDraw, select, setShapes, setTool]);
  const finishEditRef = useRef(finishEdit);
  finishEditRef.current = finishEdit;

  const startEdit = (shape: Shape | null, x: number, y: number) => {
    const st = styleRef.current;
    if (shape && shape.type === "text") {
      editingIdRef.current = shape.id;
      select(null);
      setEditing({ id: shape.id, x: shape.x, y: shape.y, text: shape.text, color: shape.color, size: shape.size });
    } else {
      editingIdRef.current = null;
      setEditing({ id: null, x, y, text: "", color: st.color, size: st.size });
    }
    requestDraw();
  };

  // ── history ──
  const undo = useCallback(() => {
    const prev = undoRef.current.pop();
    if (!prev) return;
    redoRef.current.push(shapesRef.current);
    shapesRef.current = prev;
    if (selectedRef.current && !prev.some((s) => s.id === selectedRef.current)) select(null);
    scheduleSave();
    bump();
    requestDraw();
  }, [bump, requestDraw, scheduleSave, select]);

  const redo = useCallback(() => {
    const next = redoRef.current.pop();
    if (!next) return;
    undoRef.current.push(shapesRef.current);
    shapesRef.current = next;
    if (selectedRef.current && !next.some((s) => s.id === selectedRef.current)) select(null);
    scheduleSave();
    bump();
    requestDraw();
  }, [bump, requestDraw, scheduleSave, select]);

  const deleteSelected = useCallback(() => {
    const id = selectedRef.current;
    if (!id) return;
    pushHistory(shapesRef.current);
    setShapes(shapesRef.current.filter((s) => s.id !== id));
    select(null);
  }, [pushHistory, select, setShapes]);

  const clearAll = () => {
    if (shapesRef.current.length === 0) return;
    pushHistory(shapesRef.current);
    setShapes([]);
    select(null);
    toast("Board cleared", { action: { label: "Undo", onClick: () => undo() } });
  };

  /** Style panel edits also restyle the selected shape. */
  const applyStyle = (patch: { color?: string; size?: Size; fill?: boolean }) => {
    if (patch.color !== undefined) setColor(patch.color);
    if (patch.size !== undefined) setSize(patch.size);
    if (patch.fill !== undefined) setFill(patch.fill);
    const id = selectedRef.current;
    if (!id) return;
    const before = shapesRef.current;
    const cur = before.find((s) => s.id === id);
    if (!cur) return;
    pushHistory(before);
    setShapes(
      before.map((s) => {
        if (s.id !== id) return s;
        const next: Shape = { ...s };
        if (patch.color !== undefined && s.type !== "image") next.color = patch.color;
        if (patch.size !== undefined) next.size = patch.size;
        if (patch.fill !== undefined && (next.type === "rect" || next.type === "ellipse")) next.fill = patch.fill;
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
          // Downscale big screenshots so the board still fits in local storage.
          const MAX = 1600;
          const k = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
          const cw = Math.max(1, Math.round(img.naturalWidth * k));
          const ch = Math.max(1, Math.round(img.naturalHeight * k));
          const c = document.createElement("canvas");
          c.width = cw;
          c.height = ch;
          const cx = c.getContext("2d");
          if (!cx) return;
          cx.drawImage(img, 0, 0, cw, ch);
          const src = c.toDataURL("image/jpeg", 0.86);
          const cam = camRef.current;
          const { w: vw, h: vh } = sizeRef.current;
          const maxW = (vw * 0.6) / cam.z;
          const scale = Math.min(1, maxW / cw);
          const w = cw * scale;
          const h = ch * scale;
          const cxw = (vw / 2 - cam.x) / cam.z;
          const cyw = (vh / 2 - cam.y) / cam.z;
          const shape: Shape = { id: uid(), type: "image", x: cxw - w / 2, y: cyw - h / 2, w, h, src, color: "ink", size: "m" };
          pushHistory(shapesRef.current);
          setShapes([...shapesRef.current, shape]);
          select(shape.id);
          setTool("select");
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    },
    [pushHistory, select, setShapes, setTool],
  );

  // paste images from the clipboard (e.g. a TradingView screenshot)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.isContentEditable)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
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
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addImageFile]);

  // ── wheel: pan / pinch-zoom ──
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

  // ── keyboard ──
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Shift") refreshPenForShift(true);
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && k === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (mod) return;
      if (k === " ") {
        spaceRef.current = true;
        if (canvasRef.current) canvasRef.current.style.cursor = "grab";
        e.preventDefault();
        return;
      }
      if (k === "delete" || k === "backspace") {
        if (selectedRef.current) {
          e.preventDefault();
          deleteSelected();
        }
        return;
      }
      if (k === "escape") {
        select(null);
        setTool("select");
        return;
      }
      const map: Record<string, Tool> = { v: "select", h: "hand", p: "pen", d: "pen", e: "eraser", l: "line", a: "arrow", r: "rect", o: "ellipse", t: "text" };
      if (map[k]) setTool(map[k]);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") refreshPenForShift(false);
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
  }, [deleteSelected, redo, refreshPenForShift, select, setTool, undo]);

  // ── pointer interaction ──
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current;
    if (!cv) return;
    if (editingRef.current) finishEdit();
    const p = toWorld(e);
    const cam = camRef.current;
    const t = toolRef.current;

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
    switch (t) {
      case "pen":
        {
          const raw: [number, number][] = [[p.x, p.y]];
          draftRef.current = { id: uid(), type: "pen", pts: raw, color: st.color, size: st.size };
          dragRef.current = { kind: "draw", ox: p.x, oy: p.y, before, raw, last: [p.x, p.y] };
        }
        break;
      case "line":
      case "arrow":
        draftRef.current = { id: uid(), type: t, x1: p.x, y1: p.y, x2: p.x, y2: p.y, color: st.color, size: st.size };
        dragRef.current = { kind: "draw", ox: p.x, oy: p.y, before };
        break;
      case "rect":
      case "ellipse":
        draftRef.current = { id: uid(), type: t, x: p.x, y: p.y, w: 0, h: 0, fill: st.fill, color: st.color, size: st.size };
        dragRef.current = { kind: "draw", ox: p.x, oy: p.y, before };
        break;
      case "text": {
        // The editor opens on pointer-up, otherwise the browser's mousedown focus change would blur it at once.
        const hit = hitTop(p.x, p.y, "text");
        dragRef.current = { kind: "text", x: p.x, y: p.y, hitId: hit ? hit.id : null };
        break;
      }
      case "eraser": {
        dragRef.current = { kind: "erase", before, removed: false };
        const hit = hitTop(p.x, p.y);
        if (hit) {
          shapesRef.current = shapesRef.current.filter((s) => s.id !== hit.id);
          (dragRef.current as Extract<Drag, { kind: "erase" }>).removed = true;
        }
        break;
      }
      case "select": {
        const sel = selectedRef.current ? before.find((s) => s.id === selectedRef.current) : undefined;
        if (sel && isResizable(sel)) {
          const nb = normBox(sel);
          if (Math.hypot(p.x - (nb.x + nb.w), p.y - (nb.y + nb.h)) <= 12 / cam.z) {
            dragRef.current = { kind: "resize", id: sel.id, before, aspect: nb.w / Math.max(nb.h, 1), moved: false };
            break;
          }
        }
        const hit = hitTop(p.x, p.y);
        if (hit) {
          select(hit.id);
          dragRef.current = { kind: "move", id: hit.id, lastX: p.x, lastY: p.y, before, moved: false };
        } else {
          select(null);
          dragRef.current = { kind: "pan", sx: p.sx, sy: p.sy, cx: cam.x, cy: cam.y };
        }
        break;
      }
    }
    requestDraw();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const p = toWorld(e);
    switch (d.kind) {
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
            dr.x2 = p.x;
            dr.y2 = p.y;
          }
        } else if (dr.type === "rect" || dr.type === "ellipse") {
          let w = p.x - d.ox;
          let h = p.y - d.oy;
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
        const hit = hitTop(p.x, p.y);
        if (hit) {
          shapesRef.current = shapesRef.current.filter((s) => s.id !== hit.id);
          d.removed = true;
        }
        break;
      }
      case "move": {
        const dx = p.x - d.lastX;
        const dy = p.y - d.lastY;
        if (dx !== 0 || dy !== 0) {
          d.lastX = p.x;
          d.lastY = p.y;
          d.moved = true;
          shapesRef.current = shapesRef.current.map((s) => (s.id === d.id ? translate(s, dx, dy) : s));
        }
        break;
      }
      case "resize": {
        shapesRef.current = shapesRef.current.map((s) => {
          if (s.id !== d.id || !isResizable(s)) return s;
          let w = Math.max(12, p.x - s.x);
          let h = Math.max(12, p.y - s.y);
          if (s.type === "image" || e.shiftKey) h = w / d.aspect;
          return { ...s, w, h };
        });
        d.moved = true;
        break;
      }
    }
    requestDraw();
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current;
    const d = dragRef.current;
    dragRef.current = null;
    if (cv && cv.hasPointerCapture(e.pointerId)) cv.releasePointerCapture(e.pointerId);
    if (cv) cv.style.cursor = spaceRef.current ? "grab" : TOOL_CURSOR[toolRef.current];
    if (!d) return;

    switch (d.kind) {
      case "pan":
        scheduleSave();
        break;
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
            select(shape.id);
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
        if (d.removed) commitLive(d.before);
        break;
      case "move":
      case "resize":
        if (d.moved) commitLive(d.before);
        break;
    }
    requestDraw();
  };

  const onDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (toolRef.current !== "select") return;
    const p = toWorld(e);
    const hit = hitTop(p.x, p.y, "text");
    if (hit) startEdit(hit, p.x, p.y);
  };

  // ── export ──
  const exportPng = () => {
    const shapes = shapesRef.current;
    const u = unionBox(shapes);
    if (!u) {
      toast("Nothing to export yet.");
      return;
    }
    const pad = 48;
    const scale = Math.min(2, 4096 / Math.max(u.w + pad * 2, u.h + pad * 2));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round((u.w + pad * 2) * scale));
    c.height = Math.max(1, Math.round((u.h + pad * 2) * scale));
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = dark ? "#0b0b0d" : "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.setTransform(scale, 0, 0, scale, (pad - u.x) * scale, (pad - u.y) * scale);
    for (const s of shapes) drawShape(ctx, s, dark, imgsRef.current, () => {});
    c.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "trade-sentinel-board.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }, "image/png");
  };

  // ── render ──
  const selShape = selected ? shapesRef.current.find((s) => s.id === selected) : undefined;
  const showFill = tool === "rect" || tool === "ellipse" || selShape?.type === "rect" || selShape?.type === "ellipse";
  const showStyle = tool !== "hand" && tool !== "eraser" && !(tool === "select" && !selShape);
  const isEmpty = shapesRef.current.length === 0 && !editing && !draftRef.current;
  const cam = camRef.current;
  const glass = dark
    ? "border border-foreground/10 bg-background/70 backdrop-blur-2xl shadow-[0_18px_50px_-22px_rgba(0,0,0,0.9)]"
    : "border border-black/[0.08] bg-white/85 backdrop-blur-2xl shadow-[0_14px_40px_-18px_rgba(0,0,0,0.28)]";

  const iconBtn = (active: boolean) =>
    `flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-200 active:scale-90 ${
      active
        ? "bg-primary/15 text-primary shadow-[inset_0_0_0_1px_rgba(var(--theme-ui-rgb),0.25)]"
        : "text-foreground/70 hover:bg-foreground/[0.07] hover:text-foreground"
    }`;

  return (
    <div
      ref={wrapRef}
      className="relative h-[calc(100dvh-3.5rem)] w-full touch-none select-none overflow-hidden"
      style={
        dark
          ? { background: "#0b0b0d" }
          : ({
              background: "#ffffff",
              // light board: flip the theme tokens locally so the floating panels read dark-on-white
              "--foreground": "#1d1d1f",
              "--background": "#ffffff",
              "--muted-foreground": "rgba(29,29,31,0.6)",
              "--color-foreground": "#1d1d1f",
              "--color-background": "#ffffff",
              "--color-muted-foreground": "rgba(29,29,31,0.6)",
              // the app forces every text node to the user's global text colour; re-point it for the white board
              "--theme-text-accent": "#1d1d1f",
              "--theme-text-rgb": "29, 29, 31",
            } as React.CSSProperties)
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
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      />

      {/* inline text editor */}
      {editing && (
        <textarea
          autoFocus
          value={editing.text}
          spellCheck={false}
          onChange={(e) => setEditing({ ...editing, text: e.target.value })}
          onBlur={() => finishEdit()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
              e.preventDefault();
              finishEdit();
            }
          }}
          className="absolute resize-none overflow-hidden border-0 bg-transparent p-0 outline-none"
          style={{
            left: editing.x * cam.z + cam.x,
            top: editing.y * cam.z + cam.y,
            fontFamily: FONT_FAMILY,
            fontSize: FONT_PX[editing.size] * cam.z,
            lineHeight: LINE_HEIGHT,
            color: resolveColor(editing.color, dark),
            caretColor: resolveColor(editing.color, dark),
            width: Math.max(160, measureText(editing.text || " ", FONT_PX[editing.size]).w * cam.z + 40),
            height: Math.max(1, editing.text.split("\n").length) * FONT_PX[editing.size] * LINE_HEIGHT * cam.z + 4,
          }}
        />
      )}

      {/* empty hint */}
      {isEmpty && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-center">
          <div className="text-lg font-medium tracking-tight text-foreground/70">Your trading whiteboard</div>
          <div className="max-w-xs text-sm text-muted-foreground">
            Draw your levels and ideas, paste a chart screenshot with <kbd className="rounded bg-foreground/10 px-1.5 py-0.5 text-[11px]">Ctrl+V</kbd>, or drop an image here.
          </div>
        </div>
      )}

      {/* top-left: board theme + zoom */}
      <div className={`absolute left-4 top-4 flex items-center gap-1 rounded-2xl p-1.5 ${glass}`}>
        <button type="button" title={dark ? "Light board" : "Dark board"} className={iconBtn(false)} onClick={() => setDark((v) => !v)}>
          {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </button>
        <span className="mx-0.5 h-5 w-px bg-foreground/10" />
        <button type="button" title="Zoom out" className={iconBtn(false)} onClick={() => zoomBy(1 / 1.25)}>
          <ZoomOut className="h-[18px] w-[18px]" />
        </button>
        <button type="button" title="Reset zoom" className="h-10 min-w-[3.25rem] rounded-xl px-1 text-xs font-semibold tabular-nums text-foreground/80 hover:bg-foreground/[0.07]" onClick={() => { const { w, h } = sizeRef.current; zoomAt(w / 2, h / 2, 1); }}>
          {zoomPct}%
        </button>
        <button type="button" title="Zoom in" className={iconBtn(false)} onClick={() => zoomBy(1.25)}>
          <ZoomIn className="h-[18px] w-[18px]" />
        </button>
        <button type="button" title="Fit to content" className={iconBtn(false)} onClick={fitToContent}>
          <Maximize className="h-[18px] w-[18px]" />
        </button>
      </div>

      {/* top-right: style panel */}
      {showStyle && (
        <div className={`absolute right-4 top-4 w-[212px] space-y-3 rounded-2xl p-3 ${glass}`}>
          <div className="grid grid-cols-4 gap-2">
            {PALETTE.map((c) => {
              const active = color === c.hex;
              return (
                <button
                  key={c.key}
                  type="button"
                  title={c.name}
                  aria-label={c.name}
                  aria-pressed={active}
                  onClick={() => applyStyle({ color: c.hex })}
                  className={`flex h-8 w-full items-center justify-center rounded-lg transition-all active:scale-90 ${active ? "bg-foreground/[0.12]" : "hover:bg-foreground/[0.07]"}`}
                >
                  <span
                    className="h-[18px] w-[18px] rounded-full border border-foreground/20"
                    style={{ background: resolveColor(c.hex, dark) }}
                  />
                </button>
              );
            })}
          </div>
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
          {showFill && (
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
        </div>
      )}

      {/* bottom: toolbar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-3">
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
                if (t.id !== "select") select(null);
              }}
            >
              <t.icon className={`h-[18px] w-[18px] ${t.rotate ? "-rotate-45" : ""}`} />
            </button>
          ))}
          <span className="mx-1 h-6 w-px shrink-0 bg-foreground/10" />
          <button type="button" title="Add image" aria-label="Add image" className={iconBtn(false)} onClick={() => fileRef.current?.click()}>
            <ImagePlus className="h-[18px] w-[18px]" />
          </button>
          <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={undoRef.current.length === 0} className={`${iconBtn(false)} disabled:opacity-30 disabled:hover:bg-transparent`} onClick={undo}>
            <Undo2 className="h-[18px] w-[18px]" />
          </button>
          <button type="button" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={redoRef.current.length === 0} className={`${iconBtn(false)} disabled:opacity-30 disabled:hover:bg-transparent`} onClick={redo}>
            <Redo2 className="h-[18px] w-[18px]" />
          </button>
          <span className="mx-1 h-6 w-px shrink-0 bg-foreground/10" />
          <button type="button" title="Export PNG" aria-label="Export PNG" className={iconBtn(false)} onClick={exportPng}>
            <Download className="h-[18px] w-[18px]" />
          </button>
          <button type="button" title="Clear board" aria-label="Clear board" className="flex h-10 w-10 items-center justify-center rounded-xl text-foreground/70 transition-all hover:bg-destructive/15 hover:text-destructive active:scale-90" onClick={clearAll}>
            <Trash2 className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>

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
