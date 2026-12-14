import { LOGO_PATH } from "@/lib/logo-path";
import {
  MARK_COLORS,
  PIN,
  clipX,
  fmtRecap,
  lineFrac,
  lineWarp,
  liveResult,
  markPop,
  pinDir,
  pinPath,
  projectLine,
  tint,
  visiblePoints,
  withAlpha,
} from "@/lib/tradeLine";
import { RATIOS, RECAP, THEMES, clamp01, phase, tickerFlag, type CardSpec } from "./model";

const LOGO = typeof Path2D === "undefined" ? (null as unknown as Path2D) : new Path2D(LOGO_PATH);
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
  color: string;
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
function drawPin(ctx: Ctx, r: number, side: string, alpha: number) {
  const col = side === "B" ? MARK_COLORS.entry : MARK_COLORS.exit; // a buy is green and a sell is red
  const R = r * PIN.k;
  const dir = pinDir(side);
  const cy = dir * PIN.d * R;
  ctx.save();
  ctx.globalAlpha *= alpha;
  const gl = ctx.createRadialGradient(0, cy, 0, 0, cy, R * 2.4);
  gl.addColorStop(0, withAlpha(col, 0.4));
  gl.addColorStop(0.5, withAlpha(col, 0.12));
  gl.addColorStop(1, withAlpha(col, 0));
  ctx.fillStyle = gl;
  ctx.beginPath();
  ctx.arc(0, cy, R * 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = withAlpha(col, 0.5);
  ctx.lineWidth = Math.max(1, R * 0.07);
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  const bg = ctx.createLinearGradient(0, cy - R, 0, cy + R);
  bg.addColorStop(0, tint(col, 0.4));
  bg.addColorStop(0.55, col);
  bg.addColorStop(1, tint(col, -0.4));
  const body = new Path2D(pinPath(R, dir));
  ctx.fillStyle = bg;
  ctx.fill(body);
  ctx.strokeStyle = "rgba(255,255,255,0.82)";
  ctx.lineWidth = Math.max(1.2, R * 0.08);
  ctx.lineJoin = "round";
  ctx.stroke(body);
  ctx.fillStyle = "rgba(7,10,9,0.9)";
  ctx.beginPath();
  ctx.arc(0, cy, R * PIN.inner, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = tint(col, 0.5);
  ctx.font = `800 ${R * 0.98}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(side, 0, cy + 1);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = col;
  ctx.lineWidth = Math.max(1, R * 0.07);
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2, R * 0.16), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function strokePath(ctx: Ctx, pts: Array<[number, number]>) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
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
  ctx.fillStyle = th.base;
  ctx.fillRect(0, 0, W, H);
  const bgA = phase(p, 0, 0.18);
  if (spec.bg) {
    ctx.save();
    ctx.globalAlpha = (0.3 + 0.7 * bgA) * (1 - o.dim);
    if (spec.bg.blur && "filter" in ctx) ctx.filter = "blur(14px)";
    drawCover(ctx, spec.bg.el, spec.bg.w, spec.bg.h, W, H);
    ctx.restore();
  } else {
    const lg = ctx.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0, "#0e1312");
    lg.addColorStop(0.55, "#090c0b");
    lg.addColorStop(1, "#050706");
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    const rx = W * 0.75;
    const ry = H * 0.4;
    ctx.translate(W * 0.5, H * 0.24);
    ctx.scale(rx, ry);
    const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    rg.addColorStop(0, th.glow);
    rg.addColorStop(0.7, "rgba(0,0,0,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(-W * 0.5 / rx, -H * 0.24 / ry, W / rx, H / ry);
    ctx.restore();
  }
  const ov = ctx.createLinearGradient(0, 0, 0, H);
  ov.addColorStop(0, "rgba(0,0,0,0.5)");
  ov.addColorStop(0.2, "rgba(0,0,0,0.12)");
  ov.addColorStop(0.46, "rgba(0,0,0,0.1)");
  ov.addColorStop(0.66, "rgba(0,0,0,0.42)");
  ov.addColorStop(0.86, "rgba(0,0,0,0.74)");
  ov.addColorStop(1, "rgba(0,0,0,0.86)");
  ctx.fillStyle = ov;
  ctx.fillRect(0, 0, W, H);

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
  if (landscape) {
    blockTop = blockBottom - Math.max(headH, statsH);
    headTop = blockBottom - headH;
    statsTop = blockBottom - statsH;
    statsX = padX + (cw - px(72)) / 2 + px(72);
  } else {
    blockTop = blockBottom - (headH + px(44) + statsH);
    headTop = blockTop;
    statsTop = headTop + headH + px(44);
    statsX = padX;
  }
  const zoneTop = padTop + brandH + px(16);
  const zoneBottom = blockTop - px(16);
  const zoneH = Math.max(0, zoneBottom - zoneTop);

  // ── schedule ──
  const brand = phase(p, 0, 0.12);
  const head = phase(p, 0.03, 0.16);
  const badge = phase(p, 0.05, 0.18);
  const rowA = (i: number) => phase(p, 0.09 + i * 0.03, 0.22 + i * 0.03);
  const footer = phase(p, 0.14, 0.28);
  const lineAlpha = phase(p, 0.06, 0.14);

  // ── brand row ──
  {
    ctx.save();
    ctx.globalAlpha = brand;
    ctx.translate(0, (1 - brand) * -24);
    const cy = padTop + brandH / 2;
    let x = padX;
    if (o.showLogo) {
      const ls = px(50);
      ctx.save();
      ctx.translate(x, cy - ls / 2);
      ctx.scale(ls / 100, ls / 100);
      if (SHADOWS) {
        ctx.shadowColor = "rgba(0,0,0,0.65)";
        ctx.shadowBlur = 18 * S;
        ctx.shadowOffsetY = 2 * S;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fill(LOGO, "evenodd");
      ctx.restore();
      x += ls + px(20);
      x += text(ctx, S, "ESSENCE", x, cy + 1, { font: `800 ${px(44)}px ${FONT}`, color: "#ffffff", base: "middle", shadow: true, ls: -0.02 * px(44) }) + px(20);
    }
    if (o.showLogo && o.showUsername) x += text(ctx, S, "×", x, cy + 1, { font: `500 ${px(40)}px ${FONT}`, color: "rgba(255,255,255,0.7)", base: "middle", shadow: true }) + px(20);
    if (o.showUsername) text(ctx, S, spec.displayName.toLowerCase(), x, cy + 1, { font: `600 ${px(44)}px ${FONT}`, color: "#ffffff", base: "middle", shadow: true });
    if (spec.dateLabel) text(ctx, S, spec.dateLabel, W - padX, cy + 1, { font: `600 ${px(30)}px ${FONT}`, color: "rgba(255,255,255,0.6)", align: "right", base: "middle", shadow: true });
    ctx.restore();
  }

  // ── price line ──
  let live = spec.returned * phase(p, RECAP.lineA, RECAP.lineB);
  const line = spec.line;
  if (line) {
    const markR = px(20);
    const lineW = Math.max(2.5, px(4));
    const boxH = Math.min(zoneH, landscape ? px(640) : Math.round(cw * 0.95));
    // keep the line's proportions the same in every format: a wide, short zone gets a narrower, centred line, never a stretched one
    const boxW = Math.min(cw, Math.round(boxH / (landscape ? 0.34 : 0.7)));
    if (boxW > 200 && boxH > 150) {
      const boxX = padX + Math.round((cw - boxW) / 2);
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
        text(ctx, S, (line.kind === "traced" ? "Traced from your chart" : "Illustrative path").toUpperCase(), W / 2, boxY + boxH - px(14), {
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

  // ── footer ──
  {
    ctx.save();
    ctx.globalAlpha = footer;
    const fs = px(30);
    const font = `600 ${fs}px ${FONT}`;
    const cy = H - padBottom - footH / 2;
    const gap = px(20);
    let x = padX;
    if (o.showUsername) {
      x += text(ctx, S, "𝕏", x, cy + 1, { font: `800 ${fs}px ${FONT}`, color: "rgba(255,255,255,0.85)", base: "middle", shadow: true }) + gap;
      x += text(ctx, S, spec.handle, x, cy + 1, { font, color: "rgba(255,255,255,0.85)", base: "middle", shadow: true }) + gap;
      x += text(ctx, S, "|", x, cy + 1, { font, color: "rgba(255,255,255,0.35)", base: "middle", shadow: true }) + gap;
    }
    ctx.save();
    if (SHADOWS) {
      ctx.shadowColor = "rgba(0,0,0,0.65)";
      ctx.shadowBlur = 18 * S;
      ctx.shadowOffsetY = 2 * S;
    }
    drawGlobe(ctx, x, cy - fs / 2, fs);
    ctx.restore();
    x += fs + gap * 0.4;
    text(ctx, S, "tradesentinel.co", x, cy + 1, { font, color: "rgba(255,255,255,0.85)", base: "middle", shadow: true });
    ctx.restore();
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
