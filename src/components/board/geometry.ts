/** Pure geometry + rendering helpers for the drawing board (no React). */

export type Tool = "select" | "hand" | "pen" | "line" | "arrow" | "rect" | "ellipse" | "text" | "eraser";
export type Size = "s" | "m" | "l" | "xl";

export const STROKE_PX: Record<Size, number> = { s: 2, m: 4, l: 7, xl: 11 };
export const FONT_PX: Record<Size, number> = { s: 20, m: 28, l: 44, xl: 68 };

type Base = { id: string; color: string; size: Size };
export type PenShape = Base & { type: "pen"; pts: [number, number][] };
export type LineShape = Base & { type: "line" | "arrow"; x1: number; y1: number; x2: number; y2: number };
export type BoxShape = Base & { type: "rect" | "ellipse"; x: number; y: number; w: number; h: number; fill: boolean };
export type TextShape = Base & { type: "text"; x: number; y: number; text: string };
export type ImageShape = { id: string; color: string; size: Size; type: "image"; x: number; y: number; w: number; h: number; src: string };
export type Shape = PenShape | LineShape | BoxShape | TextShape | ImageShape;

export type Cam = { x: number; y: number; z: number };

export const FONT_FAMILY = '"Shantell Sans", "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';
export const LINE_HEIGHT = 1.3;

/** "ink" follows the board theme; everything else is a fixed hex. */
export function resolveColor(c: string, dark: boolean): string {
  if (c === "ink") return dark ? "#f5f5f7" : "#1d1d1f";
  return c;
}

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

export type Box = { x: number; y: number; w: number; h: number };

export function normBox(s: { x: number; y: number; w: number; h: number }): Box {
  return {
    x: s.w < 0 ? s.x + s.w : s.x,
    y: s.h < 0 ? s.y + s.h : s.y,
    w: Math.abs(s.w),
    h: Math.abs(s.h),
  };
}

export function boxOf(s: Shape): Box {
  switch (s.type) {
    case "pen": {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [x, y] of s.pts) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
      const pad = STROKE_PX[s.size] / 2;
      return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
    }
    case "line":
    case "arrow": {
      const pad = STROKE_PX[s.size] / 2;
      const x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2);
      return { x: x - pad, y: y - pad, w: Math.abs(s.x2 - s.x1) + pad * 2, h: Math.abs(s.y2 - s.y1) + pad * 2 };
    }
    case "rect":
    case "ellipse":
    case "image":
      return normBox(s);
    case "text": {
      const m = measureText(s.text, FONT_PX[s.size]);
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
      const r = STROKE_PX[s.size] / 2 + tol;
      if (s.pts.length === 1) return Math.hypot(x - s.pts[0][0], y - s.pts[0][1]) <= r;
      for (let i = 0; i < s.pts.length - 1; i++) {
        if (distToSegment(x, y, s.pts[i][0], s.pts[i][1], s.pts[i + 1][0], s.pts[i + 1][1]) <= r) return true;
      }
      return false;
    }
    case "line":
    case "arrow":
      return distToSegment(x, y, s.x1, s.y1, s.x2, s.y2) <= STROKE_PX[s.size] / 2 + tol;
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
      ctx.lineWidth = STROKE_PX[s.size];
      if (p.length === 1) {
        ctx.beginPath();
        ctx.arc(p[0][0], p[0][1], STROKE_PX[s.size] / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length - 1; i++) {
        const mx = (p[i][0] + p[i + 1][0]) / 2;
        const my = (p[i][1] + p[i + 1][1]) / 2;
        ctx.quadraticCurveTo(p[i][0], p[i][1], mx, my);
      }
      ctx.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
      ctx.stroke();
      return;
    }
    case "line":
    case "arrow": {
      const lw = STROKE_PX[s.size];
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
      if (s.type === "arrow") {
        const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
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
      return;
    }
    case "text": {
      const fs = FONT_PX[s.size];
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
