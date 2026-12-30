import {
  PIN,
  clipX,
  fmtRecap,
  lineFrac,
  lineWarp,
  liveResult,
  markPop,
  pinDir,
  projectLine,
  tint,
  visiblePoints,
  withAlpha,
} from "@/lib/tradeLine";
import { RATIOS, RECAP, THEMES, clamp01, phase, tickerFlag, type CardSpec } from "./model";

/** The brand mark (pale variant: every card has a dark / photographic surface). Preloaded once; drawn when decoded. */
const LOGO_IMG: HTMLImageElement | null = (() => {
  if (typeof Image === "undefined") return null;
  const im = new Image();
  im.decoding = "async";
  im.src = "/logo-mark-light.webp";
  return im;
})();
/**
 * The pale mark is shaded: its lower-right side falls off to a dark grey, which on a black card makes the silhouette read as an
 * arrow with a corner missing. A faint light halo behind it keeps the whole soft triangle visible (the image itself is complete).
 */
function drawLogoMark(ctx: Ctx, x: number, y: number, size: number, S = 1) {
  if (!(LOGO_IMG && LOGO_IMG.complete && LOGO_IMG.naturalWidth > 0)) return;
  ctx.save();
  ctx.shadowColor = "rgba(255,255,255,0.34)";
  ctx.shadowBlur = size * 0.2 * S;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.drawImage(LOGO_IMG, x, y, size, size);
  ctx.restore();
}

/**
 * "Realm" with a one-off Nitro-style sweep at the start of the card / video: a dark band with a bright halo runs across the word
 * once (progress p 0.07 → 0.34), then the word is plain white for the rest of the card. At rest nothing differs from text().
 */
const NITRO_FROM = 0.07;
const NITRO_TO = 0.34;
function nitroText(ctx: Ctx, S: number, str: string, x: number, y: number, w: number, o: TextOpts, p: number) {
  if (p <= NITRO_FROM || p >= NITRO_TO) return text(ctx, S, str, x, y, o);
  const t = (p - NITRO_FROM) / (NITRO_TO - NITRO_FROM);
  const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // ease in-out
  const band = Math.max(w * 0.7, 40);
  const c = x - band + (w + band * 2) * e;
  const g = ctx.createLinearGradient(c - band, 0, c + band, 0);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.3, "#cfd3da");
  g.addColorStop(0.5, "#23262c");
  g.addColorStop(0.7, "#cfd3da");
  g.addColorStop(1, "#ffffff");
  const glow = Math.sin(Math.PI * t);
  ctx.save();
  ctx.shadowColor = `rgba(255,255,255,${(0.55 * glow).toFixed(3)})`;
  ctx.shadowBlur = 14 * S * glow;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  const out = text(ctx, S, str, x, y, { ...o, color: g, shadow: false });
  ctx.restore();
  return out;
}
const FONT = "'Plus Jakarta Sans','Inter',system-ui,sans-serif";

/** Result text: dollars (with thousands separators) or the % of the risk. */
export const recapText = (v: number, risk: number, asPct: boolean) => {
  if (!asPct) return fmtRecap(v);
  const pc = risk > 0 ? (v / risk) * 100 : 0;
  const r = Math.round(pc * 10) / 10;
  return `${r > 0 ? "+" : ""}${r.toFixed(1)}%`;
};

type Ctx = CanvasRenderingContext2D & { letterSpacing?: string; filter?: string };

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

type Geom = ReturnType<typeof projectLine>;
let geomKey: { line: unknown; w: number; h: number; r: number; geom: Geom } | null = null;
/** projecting the line is the heaviest bit of a frame and its result never changes while the card plays */
function projected(line: Parameters<typeof projectLine>[0], w: number, h: number, r: number): Geom {
  if (geomKey && geomKey.line === line && geomKey.w === w && geomKey.h === h && geomKey.r === r) return geomKey.geom;
  const geom = projectLine(line, w, h, r);
  geomKey = { line, w, h, r, geom };
  return geom;
}

interface TextOpts {
  font: string;
  color: string | CanvasGradient;
  align?: CanvasTextAlign;
  base?: CanvasTextBaseline;
  alpha?: number;
  shadow?: boolean;
  ls?: number; // letter spacing in px
}

/** Draw a line of text; returns its width. */
let SHADOWS = true;

function text(ctx: Ctx, S: number, str: string, x: number, y: number, o: TextOpts): number {
  ctx.save();
  ctx.font = o.font;
  ctx.fillStyle = o.color;
  ctx.textAlign = o.align ?? "left";
  ctx.textBaseline = o.base ?? "alphabetic";
  ctx.globalAlpha *= o.alpha ?? 1;
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${o.ls ?? 0}px`;
  if (o.shadow && SHADOWS) {
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 18 * S;
    ctx.shadowOffsetY = 2 * S;
  }
  ctx.fillText(str, x, y);
  const w = ctx.measureText(str).width;
  ctx.restore();
  return w;
}

function measure(ctx: Ctx, str: string, font: string, ls = 0): number {
  ctx.save();
  ctx.font = font;
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${ls}px`;
  const w = ctx.measureText(str).width;
  ctx.restore();
  return w;
}

function drawCover(ctx: Ctx, el: CanvasImageSource, w: number, h: number, W: number, H: number) {
  if (!w || !h) return;
  const k = Math.max(W / w, H / h);
  const dw = w * k;
  const dh = h * k;
  try {
    ctx.drawImage(el, (W - dw) / 2, (H - dh) / 2, dw, dh);
  } catch {
    /* a video that has no frame yet */
  }
}

function drawUsFlag(ctx: Ctx, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 38, h / 26);
  roundRect(ctx, 0, 0, 38, 26, 5);
  ctx.clip();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 38, 26);
  ctx.fillStyle = "#d9373f";
  for (const i of [0, 2, 4, 6, 8, 10, 12]) ctx.fillRect(0, (i * 26) / 13, 38, 26 / 13);
  ctx.fillStyle = "#2f3f86";
  ctx.fillRect(0, 0, 17, (26 * 7) / 13);
  ctx.restore();
}

function drawGlobe(ctx: Ctx, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 24, s / 24);
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(12, 12, 8.8, 0, Math.PI * 2);
  ctx.moveTo(15.8, 12);
  ctx.ellipse(12, 12, 3.8, 8.8, 0, 0, Math.PI * 2);
  ctx.moveTo(3.2, 12);
  ctx.lineTo(20.8, 12);
  ctx.stroke();
  ctx.restore();
}

/** The entry / exit marker: a map pin whose tip is the point of the line (a buy below it, a sell above it). */
/** A rounded polygon through `pts`, each corner rounded by its own radius (a tag: one pointed end, three soft corners). */
function roundedTag(path: Path2D, pts: Array<[number, number]>, rad: number[]) {
  const n = pts.length;
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[n - 1], pts[0]);
  path.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const c = pts[i], nx = pts[(i + 1) % n];
    path.arcTo(c[0], c[1], nx[0], nx[1], rad[i]);
  }
  path.closePath();
}

/**
 * The B / S marker: a flat tag with a rounded point, white (buy) or black (sell) with a bold letter. Proportions are
 * taken from the design reference: 45-degree shoulders, a tall body, softly rounded corners. The point sits exactly on the
 * price line; the tag hangs below it for a buy (point up) and stands above it for a sell (point down).
 */
function drawPin(ctx: Ctx, r: number, side: string, alpha: number) {
  // black and white: a white tag with a black letter for the buy, a black tag with a white letter and a fine white rim for the sell
  const light = side === "B";
  const col = light ? "#ffffff" : "#0b0c0e";
  const ink = light ? "#0b0c0e" : "#ffffff";
  const R = r * PIN.k * 1.6; // half the tag's width
  const dir = pinDir(side);
  const tipH = 1.1 * R, bodyH = 2.5 * R;
  const pts: Array<[number, number]> = [
    [0, 0],
    [R, dir * tipH],
    [R, dir * (tipH + bodyH)],
    [-R, dir * (tipH + bodyH)],
    [-R, dir * tipH],
  ];
  const body = new Path2D();
  roundedTag(body, pts, [R * 0.2, R * 0.62, R * 0.48, R * 0.48, R * 0.62]);
  const cy = dir * (tipH + bodyH * 0.5);
  ctx.save();
  ctx.globalAlpha *= alpha;
  // a faint glow so the tag lifts off the card, then the flat tag itself
  const gl = ctx.createRadialGradient(0, cy, 0, 0, cy, R * 2.8);
  gl.addColorStop(0, "rgba(255,255,255,0.14)");
  gl.addColorStop(0.55, "rgba(255,255,255,0.04)");
  gl.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gl;
  ctx.beginPath();
  ctx.arc(0, cy, R * 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(0, R * 0.12);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fill(body);
  ctx.restore();
  ctx.fillStyle = col;
  ctx.fill(body);
  if (!light) {
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = Math.max(1, R * 0.13);
    ctx.stroke(body);
  }
  ctx.fillStyle = ink;
  ctx.font = `800 ${R * 1.55}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(side, 0, cy + R * 0.05);
  ctx.restore();
}

function strokePath(ctx: Ctx, pts: Array<[number, number]>) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
}

/* ───────────── static layers (painted once per card, blitted every frame) ───────────── */
interface Layers {
  sig: string;
  bgEl: CanvasImageSource | null;
  overlay: HTMLCanvasElement;
  grad?: HTMLCanvasElement;
  /** a still (or blurred) screenshot, already cover-fitted to the card */
  still?: HTMLCanvasElement;
  /** reusable small canvas for the per-frame blur of a playing backdrop video */
  small?: HTMLCanvasElement;
  /** the finished card text/price line on a transparent canvas (used once the intro animation is over) */
  fg?: HTMLCanvasElement;
  /** the latest decoded frame of a playing backdrop video, already cover-fitted to the card */
  live?: HTMLCanvasElement;
  /** true when the video has shown a frame that `live` does not have yet */
  liveStale?: boolean;
  liveStop?: () => void;
}
const LAYERS = new WeakMap<object, Layers>();

function paintLayer(W: number, H: number, S: number, paint: (x: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(W * S));
  c.height = Math.max(1, Math.round(H * S));
  const x = c.getContext("2d")!;
  x.scale(S, S);
  paint(x);
  return c;
}

/** A playing <video> backdrop changes every frame, so it cannot be cached. */
const isLive = (el: CanvasImageSource) => (typeof HTMLVideoElement !== "undefined" && el instanceof HTMLVideoElement) || !!(el as { dataset?: DOMStringMap }).dataset?.liveBackdrop;

function layersFor(spec: CardSpec, th: (typeof THEMES)[keyof typeof THEMES], W: number, H: number, S: number): Layers {
  const bg = spec.bg;
  const sig = `${S}|${spec.options.theme}|${spec.options.ratio}|${spec.pnl ? (spec.pnl.amount < 0 ? "pnl-" : "pnl+") : "trade"}|${bg ? `${bg.w}x${bg.h}|${bg.blur ? 1 : 0}` : "none"}`;
  const have = LAYERS.get(spec);
  if (have && have.sig === sig && have.bgEl === (bg?.el ?? null)) return have;
  have?.liveStop?.();

  const overlay = paintLayer(W, H, S, (x) => {
    const ov = x.createLinearGradient(0, 0, 0, H);
    ov.addColorStop(0, "rgba(0,0,0,0.5)");
    ov.addColorStop(0.2, "rgba(0,0,0,0.12)");
    ov.addColorStop(0.46, "rgba(0,0,0,0.1)");
    ov.addColorStop(0.66, "rgba(0,0,0,0.42)");
    ov.addColorStop(0.86, "rgba(0,0,0,0.74)");
    ov.addColorStop(1, "rgba(0,0,0,0.86)");
    x.fillStyle = ov;
    x.fillRect(0, 0, W, H);
  });
  const L: Layers = { sig, bgEl: bg?.el ?? null, overlay };
  if (!bg) {
    L.grad = paintLayer(W, H, S, (x) => {
      const lg = x.createLinearGradient(0, 0, 0, H);
      lg.addColorStop(0, "#0e1312");
      lg.addColorStop(0.55, "#090c0b");
      lg.addColorStop(1, "#050706");
      x.fillStyle = lg;
      x.fillRect(0, 0, W, H);
      x.save();
      const rx = W * 0.75;
      const ry = H * 0.4;
      const gy = spec.pnl ? 0.5 : 0.24;
      x.translate(W * 0.5, H * gy);
      x.scale(rx, ry);
      const rg = x.createRadialGradient(0, 0, 0, 0, 0, 1);
      rg.addColorStop(0, spec.pnl ? "rgba(0,0,0,0)" : th.glow); // the P&L card has no glow at all
      rg.addColorStop(0.7, "rgba(0,0,0,0)");
      x.fillStyle = rg;
      x.fillRect((-W * 0.5) / rx, (-H * gy) / ry, W / rx, H / ry);
      x.restore();
    });
  } else if (!isLive(bg.el)) {
    L.still = paintLayer(W, H, S, (x) => {
      const c = x as Ctx;
      if (bg.blur && "filter" in c) c.filter = `blur(${14 * S}px)`;
      drawCover(c, bg.el, bg.w, bg.h, W, H);
      if ("filter" in c) c.filter = "none";
    });
  }
  LAYERS.set(spec, L);
  return L;
}

/** A backdrop video was moved to a new time by hand: the next frame must copy it even if no frame callback has fired yet. */
export function markBackdropStale(spec: CardSpec) {
  const l = LAYERS.get(spec);
  if (l) l.liveStale = true;
}

/** Free the cached layers of a card (after an export): they are a few canvases the size of the video frame. */
export function releaseCardLayers(spec: CardSpec) {
  LAYERS.get(spec)?.liveStop?.();
  LAYERS.delete(spec);
}

/**
 * Backdrop that is a playing video. A blur at full size is the most expensive thing a frame can ask for, so it is done on a
 * copy 1/6 of the size and scaled back up, which looks the same.
 */
function drawLiveBackdrop(ctx: Ctx, L: Layers, bg: NonNullable<CardSpec["bg"]>, W: number, H: number, S: number) {
  if (!bg.blur) {
    // Pulling a frame out of a <video> (decode hand-off, colour conversion, scaling) is the costly part, and a 30fps clip does not
    // need it 60 times a second. So a frame is copied into a card-sized canvas only when the video has really shown a new one;
    // every other recorded frame just blits that canvas.
    const v = bg.el as HTMLVideoElement;
    if (!L.live) {
      L.live = document.createElement("canvas");
      L.live.width = Math.max(1, Math.round(W * S));
      L.live.height = Math.max(1, Math.round(H * S));
      L.liveStale = true;
      if (typeof v.requestVideoFrameCallback === "function") {
        let id = 0;
        let alive = true;
        const onFrame = () => {
          if (!alive) return;
          L.liveStale = true;
          id = v.requestVideoFrameCallback(onFrame);
        };
        id = v.requestVideoFrameCallback(onFrame);
        L.liveStop = () => {
          alive = false;
          try {
            v.cancelVideoFrameCallback(id);
          } catch {
            /* ignore */
          }
        };
      }
    }
    // without frame callbacks every frame counts as new
    if (L.liveStale || !L.liveStop) {
      const lx = L.live.getContext("2d") as Ctx | null;
      if (lx && bg.w && bg.h) {
        lx.setTransform(S, 0, 0, S, 0, 0);
        drawCover(lx, bg.el, bg.w, bg.h, W, H);
        L.liveStale = v.readyState < 2;
      }
    }
    ctx.drawImage(L.live, 0, 0, W, H);
    return;
  }
  const BS = 6;
  const M = 4;
  const sw = Math.ceil(W / BS);
  const sh = Math.ceil(H / BS);
  let small = L.small;
  if (!small) {
    small = L.small = document.createElement("canvas");
    small.width = sw + M * 2;
    small.height = sh + M * 2;
  }
  const sx = small.getContext("2d") as Ctx | null;
  if (!sx || !bg.w || !bg.h) return;
  sx.clearRect(0, 0, small.width, small.height);
  if ("filter" in sx) sx.filter = `blur(${14 / BS}px)`;
  drawCover(sx, bg.el, bg.w, bg.h, small.width, small.height);
  if ("filter" in sx) sx.filter = "none";
  ctx.drawImage(small, M, M, sw, sh, 0, 0, W, H);
}

/**
 * The verified seal: a scalloped badge with a check, drawn as a small 3D object (bevelled rim, a darker dish, a glossy
 * highlight and a soft drop shadow). Blue = lifetime plan, gold = admin.
 */
const SEALS = {
  lifetime: { rim: ["#b9e0ff", "#2f8cf5", "#0a47b8"], face: ["#1f7cf0", "#3d9bff"], glow: "rgba(30,120,255,0.55)" },
  admin: { rim: ["#fff3b8", "#f2c03a", "#9a6a05"], face: ["#e0a416", "#ffd45c"], glow: "rgba(255,196,60,0.55)" },
} as const;

function scallop(ctx: Ctx, cx: number, cy: number, r: number) {
  const n = 12;
  const steps = 96;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const rr = r * (0.92 + 0.08 * Math.cos(n * a));
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawSeal(ctx: Ctx, cx: number, cy: number, size: number, kind: "lifetime" | "admin", S: number) {
  const c = SEALS[kind];
  const r = size / 2;
  ctx.save();
  // soft shadow under the whole seal
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = size * 0.32 * S;
  ctx.shadowOffsetY = size * 0.1 * S;
  scallop(ctx, cx, cy, r);
  ctx.fillStyle = c.rim[1];
  ctx.fill();
  ctx.restore();
  // rim: light from the top-left, shade at the bottom-right
  const rim = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  rim.addColorStop(0, c.rim[0]);
  rim.addColorStop(0.5, c.rim[1]);
  rim.addColorStop(1, c.rim[2]);
  scallop(ctx, cx, cy, r);
  ctx.fillStyle = rim;
  ctx.fill();
  // the dish: lit from the opposite side, so the rim reads as a raised edge
  const face = ctx.createLinearGradient(cx - r * 0.7, cy - r * 0.7, cx + r * 0.7, cy + r * 0.7);
  face.addColorStop(0, c.face[0]);
  face.addColorStop(1, c.face[1]);
  scallop(ctx, cx, cy, r * 0.8);
  ctx.fillStyle = face;
  ctx.fill();
  ctx.lineWidth = Math.max(1, size * 0.02);
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.stroke();
  // gloss
  ctx.save();
  scallop(ctx, cx, cy, r * 0.8);
  ctx.clip();
  const gloss = ctx.createLinearGradient(cx, cy - r, cx, cy + r * 0.1);
  gloss.addColorStop(0, "rgba(255,255,255,0.5)");
  gloss.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gloss;
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.1, cy - r * 0.32, r * 0.78, r * 0.5, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // the check
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.4)";
  ctx.shadowBlur = size * 0.1 * S;
  ctx.shadowOffsetY = size * 0.04 * S;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = size * 0.115;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.34, cy + r * 0.02);
  ctx.lineTo(cx - r * 0.08, cy + r * 0.28);
  ctx.lineTo(cx + r * 0.38, cy - r * 0.24);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

interface BrandGeom { W: number; padX: number; padTop: number; brandH: number; px: (n: number) => number; /** 1 = the trade card; the P&L card runs smaller */ k?: number }
interface FootGeom { H: number; padX: number; padBottom: number; footH: number; px: (n: number) => number; /** the P&L card keeps the handle out of the footer */ siteOnly?: boolean }

/** Logo, name and (optionally) the date: the top row of every card. */
function drawBrandRow(ctx: Ctx, spec: CardSpec, S: number, g: BrandGeom, brand: number, p = 1) {
  const o = spec.options;
  const { W, padX, padTop, brandH } = g;
  const k = g.k ?? 1;
  const px = (n: number) => g.px(n * k);
  ctx.save();
  ctx.globalAlpha = brand;
  ctx.translate(0, (1 - brand) * -24);
  const cy = padTop + brandH / 2;
  let x = padX;
  if (o.showLogo) {
    const ls = px(50);
    ctx.save();
    if (SHADOWS) {
      ctx.shadowColor = "rgba(0,0,0,0.65)";
      ctx.shadowBlur = 18 * S;
      ctx.shadowOffsetY = 2 * S;
    }
    drawLogoMark(ctx, x, cy - ls / 2, ls, S);
    ctx.restore();
    x += ls + px(20);
    const rf = `800 ${px(44)}px ${FONT}`;
    const rls = -0.02 * px(44);
    x += (nitroText(ctx, S, "REALM", x, cy + 1, measure(ctx, "REALM", rf, rls), { font: rf, color: "#ffffff", base: "middle", shadow: true, ls: rls }, p) ?? 0) + px(20);
  }
  if (o.showLogo && o.showUsername) x += text(ctx, S, "×", x, cy + 1, { font: `500 ${px(40)}px ${FONT}`, color: "rgba(255,255,255,0.7)", base: "middle", shadow: true }) + px(20);
  if (o.showUsername) {
    x += text(ctx, S, spec.displayName.toLowerCase(), x, cy + 1, { font: `600 ${px(44)}px ${FONT}`, color: "#ffffff", base: "middle", shadow: true });
    if (spec.badge) drawSeal(ctx, x + px(16) + px(25), cy, px(50), spec.badge, S);
  }
  if (spec.dateLabel) text(ctx, S, spec.dateLabel, W - padX, cy + 1, { font: `600 ${px(30)}px ${FONT}`, color: "rgba(255,255,255,0.6)", align: "right", base: "middle", shadow: true });
  ctx.restore();
}

/** Handle and site: the bottom row of every card. */
function drawFooterRow(ctx: Ctx, spec: CardSpec, S: number, g: FootGeom, footer: number) {
  const o = spec.options;
  const { H, padX, padBottom, footH, px } = g;
  ctx.save();
  ctx.globalAlpha = footer;
  const fs = px(30);
  const font = `600 ${fs}px ${FONT}`;
  const cy = H - padBottom - footH / 2;
  const gap = px(20);
  let x = padX;
  if (o.showUsername && !g.siteOnly) {
    x += text(ctx, S, spec.handle, x, cy + 1, { font, color: "rgba(255,255,255,0.85)", base: "middle", shadow: true }) + gap;
    x += text(ctx, S, "|", x, cy + 1, { font, color: "rgba(255,255,255,0.35)", base: "middle", shadow: true }) + gap;
  }
  /* the site is a quiet signature: fainter than the handle beside it */
  ctx.globalAlpha = footer * 0.5;
  ctx.save();
  if (SHADOWS) {
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 18 * S;
    ctx.shadowOffsetY = 2 * S;
  }
  drawGlobe(ctx, x, cy - fs / 2, fs);
  ctx.restore();
  x += fs + gap * 0.4;
  text(ctx, S, "realmjournal.app", x, cy + 1, { font, color: "rgba(255,255,255,0.85)", base: "middle", shadow: true });
  ctx.restore();
}

/** The bottom-centre signature of the P&L card: logo, "Realm", × and the name with the verified seal. */
function brandParts(ctx: Ctx, spec: CardSpec, px: (n: number) => number, p = 1) {
  const o = spec.options;
  const parts: Array<{ w: number; draw: (S: number, x: number, cy: number) => void }> = [];
  const fs = px(36);
  const wordFont = `600 ${fs}px ${FONT}`;
  const gap = px(14);
  if (o.showLogo) {
    const ls = px(38);
    parts.push({
      w: ls,
      draw: (S, x, cy) => {
        drawLogoMark(ctx, x, cy - ls / 2, ls, S);
      },
    });
    const w = measure(ctx, "Realm", wordFont, -0.01 * fs);
    parts.push({ w, draw: (S, x, cy) => void nitroText(ctx, S, "Realm", x, cy + 1, w, { font: wordFont, color: "#ffffff", base: "middle", shadow: true, ls: -0.01 * fs }, p) });
  }
  if (o.showLogo && o.showUsername) {
    const xf = `500 ${px(30)}px ${FONT}`;
    parts.push({ w: measure(ctx, "×", xf, 0), draw: (S, x, cy) => void text(ctx, S, "×", x, cy + 1, { font: xf, color: "rgba(255,255,255,0.65)", base: "middle", shadow: true }) });
  }
  if (o.showUsername) {
    const name = spec.displayName.toLowerCase();
    parts.push({ w: measure(ctx, name, wordFont, 0), draw: (S, x, cy) => void text(ctx, S, name, x, cy + 1, { font: wordFont, color: "#ffffff", base: "middle", shadow: true }) });
    if (spec.badge) {
      const sz = px(38);
      const kind = spec.badge;
      parts.push({ w: sz, draw: (S, x, cy) => drawSeal(ctx, x + sz / 2, cy, sz, kind, S) });
    }
  }
  const width = parts.reduce((a, b) => a + b.w, 0) + gap * Math.max(0, parts.length - 1);
  return { parts, gap, width };
}

/** The date, top right: plain translucent text, no frame. */
function drawDateChip(ctx: Ctx, S: number, label: string, right: number, cy: number, px: (n: number) => number, alpha: number) {
  const fs = px(26);
  ctx.save();
  ctx.globalAlpha = alpha;
  text(ctx, S, label, right, cy + 1, { font: `500 ${fs}px ${FONT}`, color: "rgba(255,255,255,0.46)", align: "right", base: "middle", ls: 0.02 * fs });
  ctx.restore();
}

/** Digits get one fixed cell width, so a number that counts up does not jitter sideways. */
function tabularWidth(ctx: Ctx, str: string, font: string, ls: number): number {
  const w0 = measure(ctx, "0", font, ls);
  let w = 0;
  for (const ch of str) w += /\d/.test(ch) ? w0 : measure(ctx, ch, font, ls);
  return w;
}

function drawTabular(ctx: Ctx, S: number, str: string, x: number, y: number, o: { font: string; color: string; ls: number }) {
  const w0 = measure(ctx, "0", o.font, o.ls);
  let cx = x;
  for (const ch of str) {
    if (/\d/.test(ch)) {
      const wc = measure(ctx, ch, o.font, o.ls);
      text(ctx, S, ch, cx + (w0 - wc) / 2, y, { font: o.font, color: o.color, base: "middle", ls: o.ls });
      cx += w0;
    } else {
      cx += text(ctx, S, ch, cx, y, { font: o.font, color: o.color, base: "middle", ls: o.ls });
    }
  }
}

/** A rounded triangle (the up / down mark in front of the figure). */
function drawTriangle(ctx: Ctx, cx: number, cy: number, w: number, h: number, up: boolean, color: string) {
  const top = cy - h / 2;
  const bot = cy + h / 2;
  ctx.save();
  ctx.beginPath();
  if (up) {
    ctx.moveTo(cx, top);
    ctx.lineTo(cx + w / 2, bot);
    ctx.lineTo(cx - w / 2, bot);
  } else {
    ctx.moveTo(cx, bot);
    ctx.lineTo(cx + w / 2, top);
    ctx.lineTo(cx - w / 2, top);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineJoin = "round";
  ctx.lineWidth = h * 0.16;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

const money = (n: number) => `$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * The P&L card: title and date, one huge figure that counts up to the result, a small badge (accounts or trades) and the
 * footer. Same backdrop, brand row and footer as a trade card.
 */
function paintPnl(ctx: Ctx, spec: CardSpec, p: number, S: number, th: (typeof THEMES)[keyof typeof THEMES]) {
  const d = spec.pnl!;
  const o = spec.options;
  const { w: W, h: H } = RATIOS[o.ratio] ?? RATIOS["4:5"];
  const landscape = o.ratio === "16:9";
  const square = o.ratio === "1:1";
  const density = landscape ? 0.82 : square ? 0.8 : 1;
  const px = (n: number) => Math.round(n * density);
  const padX = landscape ? 80 : square ? 64 : 72;
  const padBottom = landscape || square ? 52 : 72;
  const cw = W - padX * 2;
  const footH = px(42);

  const brand = phase(p, 0, 0.12);
  const titleA = phase(p, 0.03, 0.16);
  const figA = phase(p, 0.08, 0.24);
  const footer = phase(p, 0.14, 0.28);
  const count = phase(p, 0.1, 0.55);

  const asPct = o.hideAmount && d.pct !== null;
  const target = asPct ? (d.pct as number) : d.amount;
  const pos = target >= 0;
  // exactly zero is neither a gain nor a loss: neutral colour (the arrow stays, pointing up)
  const flat = Math.round(target * 100) === 0;
  const col = flat ? "#C9CFDB" : pos ? th.pillPos : th.pillNeg;
  const cur = target * count;
  // a flat day reads "$0", not "$0.00"
  const flatTarget = Math.round(target * 100) === 0;
  const str = flatTarget ? (asPct ? "0%" : "$0") : asPct ? `${Math.abs(cur).toFixed(2)}%` : money(cur);
  const finalStr = flatTarget ? (asPct ? "0%" : "$0") : asPct ? `${Math.abs(target).toFixed(2)}%` : money(target);

  // the figure: as large as the card allows, never wider than the content
  const ls = (fs: number) => -0.02 * fs;
  const baseFs = px(landscape ? 230 : 214);
  const fontAt = (fs: number) => `800 ${fs}px ${FONT}`;
  const widthAt = (fs: number) => tabularWidth(ctx, finalStr, fontAt(fs), ls(fs)) + 2 * (fs * 0.34 + fs * 0.14);
  const fs = Math.min(baseFs, Math.floor((baseFs * cw * 0.96) / widthAt(baseFs)));
  const triW = fs * 0.34;
  const triH = fs * 0.3;
  const gap = fs * 0.14;
  const textW = tabularWidth(ctx, finalStr, fontAt(fs), ls(fs));

  const titleFs = px(landscape ? 30 : 32);
  const gFig = px(landscape ? 26 : 38);
  // the signature sits bottom-centre; when the site on the left would touch it, it moves up a row
  const sigFs = px(30);
  const siteW = sigFs + px(20) * 0.4 + measure(ctx, "realmjournal.app", `600 ${sigFs}px ${FONT}`, 0);
  const sig = brandParts(ctx, spec, px, p);
  const sigRoom = W / 2 - sig.width / 2 - (padX + siteW) >= px(36);
  const sigLift = sig.parts.length && !sigRoom ? px(58) : 0;
  const blockH = titleFs * 1.2 + gFig + fs * 0.96;
  let y = (H - blockH) / 2 - sigLift / 2;

  // title + range
  ctx.save();
  ctx.globalAlpha = titleA;
  ctx.translate(0, (1 - titleA) * 16);
  text(ctx, S, d.title.toUpperCase(), W / 2, y + titleFs * 0.6, {
    font: `700 ${titleFs}px ${FONT}`,
    color: "rgba(255,255,255,0.72)",
    align: "center",
    base: "middle",
    shadow: true,
    ls: 0.3 * titleFs,
  });
  ctx.restore();
  y += titleFs * 1.2;
  y += gFig;

  // figure
  {
    const cy = y + fs * 0.48;
    const x0 = (W - textW) / 2; // the digits sit on the exact centre line; the arrow hangs off to their left
    ctx.save();
    ctx.globalAlpha = figA;
    ctx.translate(0, (1 - figA) * 28);
    drawTriangle(ctx, x0 - gap - triW / 2, cy + fs * 0.02, triW, triH, pos, col);
    drawTabular(ctx, S, str, x0, cy, { font: fontAt(fs), color: tint(col, 0.1), ls: ls(fs) });
    ctx.restore();
  }
  y += fs * 0.96;

  // the date mirrors the site: same row, same distance from the edge
  if (o.showDate && d.range) drawDateChip(ctx, S, d.range, W - padX, H - padBottom - footH / 2, px, footer);

  drawFooterRow(ctx, spec, S, { H, padX, padBottom, footH, px, siteOnly: true }, footer);

  // signature, bottom centre
  if (sig.parts.length) {
    const cy = H - padBottom - footH / 2 - sigLift;
    let x = (W - sig.width) / 2;
    ctx.save();
    ctx.globalAlpha = brand;
    for (const part of sig.parts) {
      part.draw(S, x, cy);
      x += part.w + sig.gap;
    }
    ctx.restore();
  }
}

/**
 * Everything drawn on top of the backdrop: brand row, price line, result, table and footer. At p = 1 it never changes, so the
 * export paints it once into a transparent layer and only blits it for the rest of the video.
 */
function paintForeground(ctx: Ctx, spec: CardSpec, p: number, S: number, th: (typeof THEMES)[keyof typeof THEMES]) {
  if (spec.pnl) {
    paintPnl(ctx, spec, p, S, th);
    return;
  }
  const o = spec.options;
  const { w: W, h: H } = RATIOS[o.ratio] ?? RATIOS["4:5"];
  const landscape = o.ratio === "16:9";
  const square = o.ratio === "1:1";
  const density = landscape ? 0.82 : square ? 0.8 : 1;
  const px = (n: number) => Math.round(n * density);

  // ── layout ──
  const padX = landscape ? 80 : square ? 64 : 72;
  const padTop = landscape || square ? 56 : 84;
  const padBottom = landscape || square ? 52 : 72;
  const cw = W - padX * 2;
  const brandH = px(52);
  const footH = px(42);
  const rowH = px(52);
  const rowGap = px(22);
  const tickH = px(83);
  const badgeFs = px(landscape ? 118 : 124);
  const badgeH = badgeFs * 1.1 + px(24);
  const headH = tickH + px(26) + badgeH;
  const blockBottom = H - padBottom - footH - px(landscape ? 46 : 52);

  const finalPos = spec.returned >= 0;
  const rows: Array<[string, string, string?]> = [
    ...spec.rows,
    ["Total P&L", recapText(spec.returned, spec.risk, o.hideAmount), finalPos ? th.pillPos : th.pillNeg],
  ];
  const statsH = rows.length * rowH + (rows.length - 1) * rowGap;
  let headTop: number;
  let statsTop: number;
  let statsX: number;
  let blockTop: number;
  // landscape: the instrument, the result and the stats stand in a column on the left, the price line takes the right side
  const leftW = landscape ? Math.round(cw * 0.42) : cw;
  const chartX0 = landscape ? padX + leftW + px(48) : padX;
  const chartW = landscape ? W - padX - chartX0 : cw;
  if (landscape) {
    const colH = headH + px(40) + statsH;
    const area = H - padBottom - footH - px(30) - (padTop + brandH + px(16));
    headTop = padTop + brandH + px(16) + Math.max(0, (area - colH) / 2);
    statsTop = headTop + headH + px(40);
    statsX = padX;
    blockTop = headTop;
  } else {
    blockTop = blockBottom - (headH + px(44) + statsH);
    headTop = blockTop;
    statsTop = headTop + headH + px(44);
    statsX = padX;
  }
  const zoneTop = padTop + brandH + px(16);
  const zoneBottom = landscape ? H - padBottom - footH - px(30) : blockTop - px(16);
  const zoneH = Math.max(0, zoneBottom - zoneTop);

  // ── schedule ──
  const brand = phase(p, 0, 0.12);
  const head = phase(p, 0.03, 0.16);
  const badge = phase(p, 0.05, 0.18);
  const rowA = (i: number) => phase(p, 0.09 + i * 0.03, 0.22 + i * 0.03);
  const footer = phase(p, 0.14, 0.28);
  const lineAlpha = phase(p, 0.06, 0.14);

  drawBrandRow(ctx, spec, S, { W, padX, padTop, brandH, px }, brand, p);

  // ── price line ──
  let live = spec.returned * phase(p, RECAP.lineA, RECAP.lineB);
  const line = spec.line;
  if (line) {
    const markR = px(14);
    const lineW = Math.max(2.5, px(4));
    const boxH = Math.min(zoneH, landscape ? Math.round(chartW * 0.72) : Math.round(cw * 0.95));
    // keep the line's proportions the same in every format: a wide, short zone gets a narrower, centred line, never a stretched one
    const boxW = Math.min(chartW, Math.round(boxH / 0.7));
    if (boxW > 200 && boxH > 150) {
      const boxX = chartX0 + Math.round((chartW - boxW) / 2);
      const boxY = zoneTop + (zoneH - boxH) / 2;
      const geom = projected(line, boxW, boxH, markR);
      const warp = lineWarp(line);
      const lf = lineFrac(p, RECAP.lineA, RECAP.lineB, warp);
      live = liveResult(line, lf, spec.returned, spec.long);
      const vis = visiblePoints(geom, lf);
      ctx.save();
      ctx.translate(boxX, boxY);
      ctx.globalAlpha = lineAlpha;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (vis.length > 1) {
        ctx.strokeStyle = "rgba(0,0,0,0.35)";
        ctx.lineWidth = lineW * 2.6;
        strokePath(ctx, vis);
        ctx.strokeStyle = "rgba(255,255,255,0.42)";
        ctx.lineWidth = lineW;
        strokePath(ctx, vis);
        const seg = clipX(vis, geom.entry.x, geom.exit.x);
        if (seg.length > 1) {
          ctx.strokeStyle = "rgba(255,255,255,0.07)";
          ctx.lineWidth = lineW * 5;
          strokePath(ctx, seg);
          ctx.strokeStyle = "rgba(255,255,255,0.1)";
          ctx.lineWidth = lineW * 2.4;
          strokePath(ctx, seg);
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = lineW * 1.15;
          strokePath(ctx, seg);
        }
      }
      for (const m of [geom.entry, geom.exit]) {
        const mp = markPop(p, m.f, RECAP.lineA, RECAP.lineB, warp);
        if (mp <= 0.01) continue;
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.scale(0.4 + 0.6 * mp, 0.4 + 0.6 * mp);
        drawPin(ctx, markR, m.side, mp);
        ctx.restore();
      }
      ctx.restore();
      if (line.kind !== "market") {
        text(ctx, S, (line.kind === "traced" ? "Traced from your chart" : "Illustrative path").toUpperCase(), boxX + boxW / 2, boxY + boxH - px(14), {
          font: `700 ${px(19)}px ${FONT}`,
          color: "rgba(255,255,255,0.5)",
          align: "center",
          base: "middle",
          alpha: phase(p, 0.5, 0.62),
          shadow: true,
          ls: 0.2 * px(19),
        });
      }
    }
  }

  // ── instrument + result ──
  {
    ctx.save();
    ctx.globalAlpha = head;
    ctx.translate(0, (1 - head) * 24);
    const cy = headTop + tickH / 2;
    const flag = tickerFlag(spec.ticker);
    if (flag === "🇺🇸") drawUsFlag(ctx, padX, cy - px(46) / 2, px(68), px(46));
    else text(ctx, S, flag, padX, cy + 1, { font: `${px(50)}px ${FONT}`, color: "#ffffff", base: "middle", shadow: true });
    text(ctx, S, spec.ticker, padX + px(68) + px(22), cy + 1, { font: `600 ${px(66)}px ${FONT}`, color: "#ffffff", base: "middle", shadow: true, ls: -0.01 * px(66) });
    ctx.restore();
  }
  {
    // the P&L plate: graphite, a signal stripe in the outcome colour on its left edge, a hairline rim, a soft glow, a tinted number
    const o2 = live >= 0 ? th.pillPos : th.pillNeg;
    const str = recapText(live, spec.risk, o.hideAmount);
    const font = `700 ${badgeFs}px ${FONT}`;
    const ls = -0.025 * badgeFs;
    const tw = measure(ctx, str, font, ls);
    const bw = tw + px(46) + px(36);
    const bx = padX;
    const by = headTop + tickH + px(26) + (1 - badge) * 24;
    const u = density;
    ctx.save();
    ctx.globalAlpha = badge;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 44 * u * S;
    ctx.shadowOffsetY = 16 * u * S;
    ctx.fillStyle = "rgba(10,11,13,0.84)";
    roundRect(ctx, bx, by, bw, badgeH, px(26));
    ctx.fill();
    ctx.shadowColor = withAlpha(o2, 0.22);
    ctx.shadowBlur = 52 * u * S;
    ctx.shadowOffsetY = 0;
    ctx.fill();
    ctx.restore();
    ctx.save();
    roundRect(ctx, bx, by, bw, badgeH, px(26));
    ctx.clip();
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = Math.max(1, 1.5 * u) * 2;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.fillRect(bx, by, bw, Math.max(1, 1.5 * u));
    ctx.fillStyle = o2;
    ctx.fillRect(bx, by, 6 * u, badgeH);
    ctx.restore();
    ctx.save();
    ctx.shadowColor = withAlpha(o2, 0.3);
    ctx.shadowBlur = 30 * u * S;
    text(ctx, S, str, bx + px(46), by + px(10) + (badgeFs * 1.1) / 2 + 1, { font, color: tint(o2, 0.35), base: "middle", ls });
    ctx.restore();
    ctx.restore();
  }

  // ── the table ──
  rows.forEach(([label, value, color], i) => {
    const a = rowA(i);
    const y = statsTop + i * (rowH + rowGap) + rowH * 0.78 + (1 - a) * 24;
    ctx.save();
    ctx.globalAlpha = a;
    text(ctx, S, label, statsX, y, { font: `500 ${px(38)}px ${FONT}`, color: "rgba(255,255,255,0.6)", shadow: true });
    text(ctx, S, value, statsX + px(landscape ? 300 : 360), y, { font: `600 ${px(40)}px ${FONT}`, color: color ?? "#ffffff", shadow: true });
    ctx.restore();
  });

  drawFooterRow(ctx, spec, S, { H, padX, padBottom, footH, px }, footer);
}

/**
 * Draw the share card at animation progress `p` (0..1). The canvas is `W*S × H*S`; everything below is in card units
 * (1080 wide for the portrait ratios), so the preview, the PNG and every frame of the video are the same drawing.
 */
export function drawCard(ctx0: CanvasRenderingContext2D, spec: CardSpec, pIn: number, S: number) {
  const ctx = ctx0 as Ctx;
  const p = clamp01(pIn);
  const o = spec.options;
  SHADOWS = !!spec.bg;
  const th = THEMES[o.theme] ?? THEMES.midnight;
  const { w: W, h: H } = RATIOS[o.ratio] ?? RATIOS["4:5"];
  const landscape = o.ratio === "16:9";
  const square = o.ratio === "1:1";
  const density = landscape ? 0.82 : square ? 0.8 : 1;
  const px = (n: number) => Math.round(n * density);

  ctx.setTransform(S, 0, 0, S, 0, 0);
  ctx.globalAlpha = 1;
  ctx.shadowColor = "transparent";

  // ── backdrop ──
  // Everything below that never changes between frames (the gradient, a still or blurred screenshot, the dark fade) is painted
  // once into a canvas and then only blitted; redoing the gradients and the blur on every frame is what made the export lag.
  const L = layersFor(spec, th, W, H, S);
  ctx.fillStyle = th.base;
  ctx.fillRect(0, 0, W, H);
  const bgA = phase(p, 0, 0.18);
  if (spec.bg) {
    ctx.save();
    ctx.globalAlpha = (0.3 + 0.7 * bgA) * (1 - o.dim);
    if (L.still) ctx.drawImage(L.still, 0, 0, W, H);
    else drawLiveBackdrop(ctx, L, spec.bg, W, H, S);
    ctx.restore();
  } else if (L.grad) {
    ctx.drawImage(L.grad, 0, 0, W, H);
  }
  ctx.drawImage(L.overlay, 0, 0, W, H);

  if (p >= 1) {
    // after the intro the card is static: one blit instead of redrawing every text, shadow and the price line
    L.fg ??= paintLayer(W, H, S, (x) => paintForeground(x as Ctx, spec, 1, S, th));
    ctx.drawImage(L.fg, 0, 0, W, H);
  } else {
    paintForeground(ctx, spec, p, S, th);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** Render the card once into a new canvas (PNG export). */
export function renderCardCanvas(spec: CardSpec, p: number, S: number): HTMLCanvasElement {
  const { w, h } = RATIOS[spec.options.ratio] ?? RATIOS["4:5"];
  const c = document.createElement("canvas");
  c.width = Math.round(w * S);
  c.height = Math.round(h * S);
  const ctx = c.getContext("2d", { alpha: false })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  drawCard(ctx, spec, p, S);
  return c;
}
