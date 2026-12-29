/** Pure geometry + rendering helpers for the drawing board (no React). */

export type Tool = "select" | "hand" | "pen" | "highlighter" | "line" | "arrow" | "rect" | "ellipse" | "text" | "eraser" | "capture" | "candle";
export type Size = "s" | "m" | "l" | "xl";
export type Dash = "solid" | "dashed" | "dotted";

export const STROKE_PX: Record<Size, number> = { s: 2, m: 4, l: 7, xl: 11 };
export const FONT_PX: Record<Size, number> = { s: 20, m: 28, l: 44, xl: 68 };

/** `group`: pieces stamped together (a swing point, a fair value gap) select and move as one. */
type Base = { id: string; color: string; size: Size; locked?: boolean; group?: string };
export type PenShape = Base & { type: "pen"; pts: [number, number][]; hl?: boolean; dash?: Dash };
/** `bend` = how far (world px, signed, along the segment normal) the curve bulges away from the straight line. */
export type LineShape = Base & { type: "line" | "arrow"; x1: number; y1: number; x2: number; y2: number; dash?: Dash; bend?: number };
export type BoxShape = Base & { type: "rect" | "ellipse"; x: number; y: number; w: number; h: number; fill: boolean; dash?: Dash };
/** `fs` overrides the preset font size once a text box has been resized by hand. */
export type TextShape = Base & { type: "text"; x: number; y: number; text: string; fs?: number };
export type ImageShape = { id: string; color: string; size: Size; locked?: boolean; group?: string; /** when it was dropped on the board (ms) */ t?: number; type: "image"; x: number; y: number; w: number; h: number; src: string };
/** x/y/w/h is the box from the high to the low; `top`/`bot` are the body's edges as fractions of h. `color` fills the body. */
export type CandleShape = Base & { type: "candle"; x: number; y: number; w: number; h: number; top: number; bot: number; bull: boolean; border: string; wick: string };
export type Shape = PenShape | LineShape | BoxShape | TextShape | ImageShape | CandleShape;

export type Cam = { x: number; y: number; z: number };

export const FONT_FAMILY = '"Shantell Sans", "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';
export const LINE_HEIGHT = 1.3;

/** "ink" follows the board theme; everything else is a fixed hex. */
export function resolveColor(c: string, dark: boolean): string {
  if (c === "ink") return dark ? "#f5f5f7" : "#1d1d1f";
  return c;
}

export const fontPx = (s: { size: Size; fs?: number }) => s.fs ?? FONT_PX[s.size];
/** Highlighter strokes are 3.5× wider than the pen of the same size. */
export const strokeWidth = (s: { size: Size; type: string; hl?: boolean }) =>
  STROKE_PX[s.size] * (s.type === "pen" && s.hl ? 3.5 : 1);

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

let measureCtx: CanvasRenderingContext2D | null = null;
export function measureText(text: string, fontPx: number): { w: number; h: number } {
  if (typeof document === "undefined") return { w: 0, h: 0 };
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  const lines = text.split("\n");
  if (!measureCtx) return { w: 10 * fontPx * 0.5, h: lines.length * fontPx * LINE_HEIGHT };
  measureCtx.font = `${fontPx}px ${FONT_FAMILY}`;
  let w = 0;
  for (const l of lines) w = Math.max(w, measureCtx.measureText(l || " ").width);
  return { w, h: lines.length * fontPx * LINE_HEIGHT };
}

/** Quadratic control point + apex for a (possibly bent) line. */
export function lineCurve(s: { x1: number; y1: number; x2: number; y2: number; bend?: number }) {
  const mx = (s.x1 + s.x2) / 2;
  const my = (s.y1 + s.y2) / 2;
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const b = s.bend ?? 0;
  return {
    mx,
    my,
    nx,
    ny,
    cx: mx + nx * b * 2, // control point (curve apex sits halfway between it and the chord)
    cy: my + ny * b * 2,
    ax: mx + nx * b, // apex (where the bend handle lives)
    ay: my + ny * b,
  };
}

function curvePoints(s: LineShape, n = 24): [number, number][] {
  if (!s.bend) return [[s.x1, s.y1], [s.x2, s.y2]];
  const { cx, cy } = lineCurve(s);
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    pts.push([u * u * s.x1 + 2 * u * t * cx + t * t * s.x2, u * u * s.y1 + 2 * u * t * cy + t * t * s.y2]);
  }
  return pts;
}

export type Box = { x: number; y: number; w: number; h: number };

export function normBox(s: { x: number; y: number; w: number; h: number }): Box {
  return {
    x: s.w < 0 ? s.x + s.w : s.x,
    y: s.h < 0 ? s.y + s.h : s.y,
    w: Math.abs(s.w),
    h: Math.abs(s.h),
  };
}

export function boxOf(s: Shape, padded = true): Box {
  switch (s.type) {
    case "pen": {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [x, y] of s.pts) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
      const pad = padded ? strokeWidth(s) / 2 : 0;
      return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
    }
    case "line":
    case "arrow": {
      const pad = padded ? STROKE_PX[s.size] / 2 : 0;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [px, py] of curvePoints(s, 12)) {
        minX = Math.min(minX, px);
        minY = Math.min(minY, py);
        maxX = Math.max(maxX, px);
        maxY = Math.max(maxY, py);
      }
      return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
    }
    case "rect":
    case "ellipse":
    case "image":
    case "candle":
      return normBox(s);
    case "text": {
      const m = measureText(s.text, fontPx(s));
      return { x: s.x, y: s.y, w: m.w, h: m.h };
    }
  }
}

export function translate(s: Shape, dx: number, dy: number): Shape {
  switch (s.type) {
    case "pen":
      return { ...s, pts: s.pts.map(([x, y]) => [x + dx, y + dy] as [number, number]) };
    case "line":
    case "arrow":
      return { ...s, x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy };
    default:
      return { ...s, x: s.x + dx, y: s.y + dy };
  }
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function hitShape(s: Shape, x: number, y: number, tol: number): boolean {
  switch (s.type) {
    case "pen": {
      const r = strokeWidth(s) / 2 + tol;
      if (s.pts.length === 1) return Math.hypot(x - s.pts[0][0], y - s.pts[0][1]) <= r;
      for (let i = 0; i < s.pts.length - 1; i++) {
        if (distToSegment(x, y, s.pts[i][0], s.pts[i][1], s.pts[i + 1][0], s.pts[i + 1][1]) <= r) return true;
      }
      return false;
    }
    case "line":
    case "arrow": {
      const r = STROKE_PX[s.size] / 2 + tol;
      const pts = curvePoints(s);
      for (let i = 0; i < pts.length - 1; i++) {
        if (distToSegment(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= r) return true;
      }
      return false;
    }
    case "rect": {
      const b = normBox(s);
      const inOuter = x >= b.x - tol && x <= b.x + b.w + tol && y >= b.y - tol && y <= b.y + b.h + tol;
      if (!inOuter) return false;
      if (s.fill) return true;
      const inset = tol + STROKE_PX[s.size] / 2;
      const inInner = x > b.x + inset && x < b.x + b.w - inset && y > b.y + inset && y < b.y + b.h - inset;
      return !inInner;
    }
    case "ellipse": {
      const b = normBox(s);
      const rx = Math.max(b.w / 2, 1), ry = Math.max(b.h / 2, 1);
      const nx = (x - (b.x + rx)) / rx, ny = (y - (b.y + ry)) / ry;
      const d = Math.sqrt(nx * nx + ny * ny);
      if (s.fill) return d <= 1 + tol / Math.min(rx, ry);
      return Math.abs(d - 1) * Math.min(rx, ry) <= tol + STROKE_PX[s.size] / 2;
    }
    case "candle": {
      const mid = s.x + s.w / 2;
      const onWick = Math.abs(x - mid) <= tol + 2 && y >= s.y - tol && y <= s.y + s.h + tol;
      const onBody = x >= s.x - tol && x <= s.x + s.w + tol && y >= s.y + s.h * s.top - tol && y <= s.y + s.h * s.bot + tol;
      return onWick || onBody;
    }
    case "image":
    case "text": {
      const b = boxOf(s);
      return x >= b.x - tol && x <= b.x + b.w + tol && y >= b.y - tol && y <= b.y + b.h + tol;
    }
  }
}

export function isResizable(s: Shape): s is BoxShape | ImageShape {
  return s.type === "rect" || s.type === "ellipse" || s.type === "image";
}

export function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number, cam: Cam, dark: boolean) {
  let step = 28 * cam.z;
  while (step < 14) step *= 2;
  const ox = ((cam.x % step) + step) % step;
  const oy = ((cam.y % step) + step) % step;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = dark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.13)";
  for (let x = ox; x < w; x += step) {
    for (let y = oy; y < h; y += step) ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
  }
}

function applyDash(ctx: CanvasRenderingContext2D, dash: Dash | undefined, w: number) {
  if (dash === "dashed") ctx.setLineDash([w * 2.6, w * 2]);
  else if (dash === "dotted") ctx.setLineDash([0.01, w * 2.2]);
  else ctx.setLineDash([]);
}

export function drawShape(
  ctx: CanvasRenderingContext2D,
  s: Shape,
  dark: boolean,
  imgs: Map<string, HTMLImageElement>,
  onImageLoad: () => void,
) {
  const color = resolveColor(s.color, dark);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  switch (s.type) {
    case "pen": {
      const p = s.pts;
      const lw = strokeWidth(s);
      ctx.lineWidth = lw;
      if (s.hl) ctx.globalAlpha = 0.38;
      if (p.length === 1) {
        ctx.beginPath();
        ctx.arc(p[0][0], p[0][1], lw / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        return;
      }
      applyDash(ctx, s.dash, lw);
      ctx.beginPath();
      ctx.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length - 1; i++) {
        const mx = (p[i][0] + p[i + 1][0]) / 2;
        const my = (p[i][1] + p[i + 1][1]) / 2;
        ctx.quadraticCurveTo(p[i][0], p[i][1], mx, my);
      }
      ctx.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      return;
    }
    case "line":
    case "arrow": {
      const lw = STROKE_PX[s.size];
      ctx.lineWidth = lw;
      applyDash(ctx, s.dash, lw);
      const cv = lineCurve(s);
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      if (s.bend) ctx.quadraticCurveTo(cv.cx, cv.cy, s.x2, s.y2);
      else ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (s.type === "arrow") {
        // head follows the curve's tangent at the tip
        const ang = s.bend ? Math.atan2(s.y2 - cv.cy, s.x2 - cv.cx) : Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
        const head = Math.max(12, lw * 3.2);
        ctx.beginPath();
        ctx.moveTo(s.x2 - head * Math.cos(ang - 0.45), s.y2 - head * Math.sin(ang - 0.45));
        ctx.lineTo(s.x2, s.y2);
        ctx.lineTo(s.x2 - head * Math.cos(ang + 0.45), s.y2 - head * Math.sin(ang + 0.45));
        ctx.stroke();
      }
      return;
    }
    case "rect":
    case "ellipse": {
      const b = normBox(s);
      ctx.lineWidth = STROKE_PX[s.size];
      applyDash(ctx, s.dash, STROKE_PX[s.size]);
      ctx.beginPath();
      if (s.type === "rect") {
        const r = Math.min(10, b.w / 4, b.h / 4);
        if (typeof ctx.roundRect === "function") ctx.roundRect(b.x, b.y, b.w, b.h, Math.max(r, 0));
        else ctx.rect(b.x, b.y, b.w, b.h);
      } else {
        ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, Math.max(b.w / 2, 0.5), Math.max(b.h / 2, 0.5), 0, 0, Math.PI * 2);
      }
      if (s.fill) {
        ctx.globalAlpha = 0.18;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    case "candle": {
      const mid = s.x + s.w / 2;
      const bt = s.y + s.h * s.top;
      const bh = Math.max(1.5, s.h * (s.bot - s.top));
      ctx.setLineDash([]);
      ctx.lineCap = "butt";
      ctx.lineJoin = "miter";
      // the wick is drawn in two parts, so it never shows through the body
      ctx.strokeStyle = resolveColor(s.wick, dark);
      ctx.lineWidth = Math.max(1.5, s.w * 0.1);
      ctx.beginPath();
      ctx.moveTo(mid, s.y);
      ctx.lineTo(mid, bt);
      ctx.moveTo(mid, bt + bh);
      ctx.lineTo(mid, s.y + s.h);
      ctx.stroke();
      ctx.fillRect(s.x, bt, s.w, bh);
      ctx.strokeStyle = resolveColor(s.border, dark);
      ctx.lineWidth = Math.min(Math.max(1, s.w * 0.08), bh);
      ctx.strokeRect(s.x + ctx.lineWidth / 2, bt + ctx.lineWidth / 2, s.w - ctx.lineWidth, bh - ctx.lineWidth);
      return;
    }
    case "text": {
      const fs = fontPx(s);
      ctx.font = `${fs}px ${FONT_FAMILY}`;
      ctx.textBaseline = "top";
      const lines = s.text.split("\n");
      lines.forEach((l, i) => ctx.fillText(l, s.x, s.y + i * fs * LINE_HEIGHT));
      return;
    }
    case "image": {
      let img = imgs.get(s.id);
      if (!img || img.dataset.src !== s.src) {
        img = new Image();
        img.dataset.src = s.src;
        img.onload = onImageLoad;
        img.src = s.src;
        imgs.set(s.id, img);
      }
      const b = normBox(s);
      if (img.complete && img.naturalWidth > 0) {
        ctx.save();
        if (typeof ctx.roundRect === "function") {
          ctx.beginPath();
          ctx.roundRect(b.x, b.y, b.w, b.h, 8);
          ctx.clip();
        }
        ctx.drawImage(img, b.x, b.y, b.w, b.h);
        ctx.restore();
      } else {
        ctx.globalAlpha = 0.15;
        ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.globalAlpha = 1;
      }
      return;
    }
  }
}

export function unionBox(shapes: Shape[]): Box | null {
  if (shapes.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of shapes) {
    const b = boxOf(s);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** Geometric (un-padded) bounding box of a set of shapes. */
export function geomBox(shapes: Shape[]): Box | null {
  if (shapes.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of shapes) {
    const b = boxOf(s, false);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** Scale a shape about the point (ox, oy). Stroke widths are intentionally not scaled. */
export function scaleShape(s: Shape, sx: number, sy: number, ox: number, oy: number): Shape {
  const X = (v: number) => ox + (v - ox) * sx;
  const Y = (v: number) => oy + (v - oy) * sy;
  switch (s.type) {
    case "pen":
      return { ...s, pts: s.pts.map(([x, y]) => [X(x), Y(y)] as [number, number]) };
    case "line":
    case "arrow":
      return {
        ...s,
        x1: X(s.x1),
        y1: Y(s.y1),
        x2: X(s.x2),
        y2: Y(s.y2),
        ...(s.bend ? { bend: s.bend * ((Math.abs(sx) + Math.abs(sy)) / 2) } : {}),
      };
    case "rect":
    case "ellipse":
    case "image":
    case "candle": {
      const nb = normBox(s);
      return { ...s, x: X(nb.x), y: Y(nb.y), w: nb.w * sx, h: nb.h * sy };
    }
    case "text": {
      const k = Math.max(0.05, (Math.abs(sx) + Math.abs(sy)) / 2);
      return { ...s, x: X(s.x), y: Y(s.y), fs: Math.max(6, fontPx(s) * k) };
    }
  }
}

export type HandleId = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "p1" | "p2" | "mid" | "hi" | "lo" | "bt" | "bb" | "cw";
export type Handle = { id: HandleId; x: number; y: number };

/** Which resize handles to show for a selection. */
export function handlesFor(sel: Shape[], off = 0): Handle[] {
  if (sel.length === 0) return [];
  if (sel.length === 1 && sel[0].type === "candle") {
    const c = sel[0];
    const mid = c.x + c.w / 2;
    const bt = c.y + c.h * c.top;
    const bb = c.y + c.h * c.bot;
    // wick handles stand a little off the tips (`off`), so they never hide under the body's handles
    return [
      { id: "bt", x: mid, y: bt },
      { id: "bb", x: mid, y: bb },
      { id: "hi", x: mid, y: c.y - off },
      { id: "lo", x: mid, y: c.y + c.h + off },
      { id: "cw", x: c.x + c.w, y: (bt + bb) / 2 },
    ];
  }
  if (sel.length === 1 && (sel[0].type === "line" || sel[0].type === "arrow")) {
    const l = sel[0];
    const c = lineCurve(l);
    return [
      { id: "p1", x: l.x1, y: l.y1 },
      { id: "p2", x: l.x2, y: l.y2 },
      { id: "mid", x: c.ax, y: c.ay }, // drag to bend the line into a curve
    ];
  }
  const b = geomBox(sel);
  if (!b) return [];
  const corners: Handle[] = [
    { id: "nw", x: b.x, y: b.y },
    { id: "ne", x: b.x + b.w, y: b.y },
    { id: "se", x: b.x + b.w, y: b.y + b.h },
    { id: "sw", x: b.x, y: b.y + b.h },
  ];
  if (sel.length === 1 && (sel[0].type === "rect" || sel[0].type === "ellipse")) {
    return [
      ...corners,
      { id: "n", x: b.x + b.w / 2, y: b.y },
      { id: "e", x: b.x + b.w, y: b.y + b.h / 2 },
      { id: "s", x: b.x + b.w / 2, y: b.y + b.h },
      { id: "w", x: b.x, y: b.y + b.h / 2 },
    ];
  }
  return corners;
}

export const HANDLE_CURSOR: Record<HandleId, string> = {
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  w: "ew-resize",
  p1: "crosshair",
  p2: "crosshair",
  mid: "grab",
  hi: "ns-resize",
  lo: "ns-resize",
  bt: "ns-resize",
  bb: "ns-resize",
  cw: "ew-resize",
};

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
}

/** Snap the end of a segment so its angle is a multiple of `stepDeg` (only when within `tolDeg` of it). */
export function snapEnd(a: [number, number], b: [number, number], stepDeg: number, tolDeg = 180): [number, number] {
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
