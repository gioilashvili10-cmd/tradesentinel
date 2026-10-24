/**
 * Real-time canvas renderer for the share card (used for the MP4 export).
 * The DOM card is measured once (positions, fonts, colours) and then redrawn on a canvas every frame
 * with the same animation curves — so export runs at a smooth 60fps instead of screenshotting the DOM per frame.
 */
import { THEMES, clamp01, phase, pop, type ShareRatio, type TradeShareOptions } from "@/components/journal/ShareableTradeCard";
import type { ChartData } from "./priceSeries";

export interface Item {
  g: string;
  t: "text" | "rect" | "line" | "logo";
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  font?: string;
  color?: string;
  fill?: string;
  radius?: number;
  strokeW?: number;
  stroke?: string;
  ls?: string;
  dyn?: string;
  /** right edge of the owning group — lets right-aligned values stay flush */
  edge?: number;
}

const alpha = (c: string) => {
  const m = /rgba?\(([^)]+)\)/.exec(c);
  if (!m) return c === "transparent" ? 0 : 1;
  const parts = m[1].split(/[,/]\s*|\s+/).filter(Boolean);
  return parts.length >= 4 ? parseFloat(parts[3]) : 1;
};

/** Read geometry/typography of every animated group from the settled DOM card. */
export function extractLayout(root: HTMLElement, W: number): Item[] {
  const rr = root.getBoundingClientRect();
  const k = rr.width / W || 1;
  const rel = (r: DOMRect) => ({ x: (r.left - rr.left) / k, y: (r.top - rr.top) / k, w: r.width / k, h: r.height / k });
  const out: Item[] = [];

  let groupEdge = 0;
  const walk = (el: Element, g: string, dyn?: string) => {
    const cs = getComputedStyle(el);
    const box = rel(el.getBoundingClientRect());
    if (el instanceof SVGSVGElement) {
      out.push({ g, t: "logo", ...box });
      return;
    }
    if (el.tagName.toLowerCase() === "svg") return;
    const bg = cs.backgroundColor;
    const r0 = cs.borderTopLeftRadius;
    const radius = r0.endsWith("%") ? (Math.min(box.w, box.h) * parseFloat(r0)) / 100 : parseFloat(r0) || 0;
    if (alpha(bg) > 0.01) out.push({ g, t: "rect", ...box, fill: bg, radius });
    const bw = parseFloat(cs.borderTopWidth);
    if (bw > 0 && alpha(cs.borderTopColor) > 0.01) out.push({ g, t: "rect", ...box, stroke: cs.borderTopColor, strokeW: bw, radius });
    const bb = parseFloat(cs.borderBottomWidth);
    if (bb > 0 && !(bw > 0) && alpha(cs.borderBottomColor) > 0.01)
      out.push({ g, t: "line", x: box.x, y: box.y + box.h - bb / 2, w: box.w, h: bb, stroke: cs.borderBottomColor, strokeW: bb });
    el.childNodes.forEach((n) => {
      if (n.nodeType === Node.TEXT_NODE && n.textContent && n.textContent.trim()) {
        const range = document.createRange();
        range.selectNodeContents(n);
        const rect = rel(range.getBoundingClientRect());
        let text = n.textContent.trim();
        if (cs.textTransform === "uppercase") text = text.toUpperCase();
        out.push({
          g,
          t: "text",
          ...rect,
          text,
          font: `${cs.fontStyle === "italic" ? "italic " : ""}${cs.fontWeight} ${parseFloat(cs.fontSize)}px ${cs.fontFamily}`,
          color: cs.color,
          ls: cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing,
          dyn,
          edge: groupEdge,
        });
      } else if (n.nodeType === Node.ELEMENT_NODE) {
        walk(n as Element, g);
      }
    });
  };

  root.querySelectorAll<HTMLElement>("[data-g]").forEach((el) => {
    const b = rel(el.getBoundingClientRect());
    groupEdge = b.x + b.w;
    walk(el, el.dataset.g!, el.dataset.dyn);
  });
  return out;
}

export interface RenderSpec {
  W: number;
  H: number;
  S: number; // output scale
  ratio: ShareRatio;
  options: TradeShareOptions;
  items: Item[];
  positive: boolean;
  long: boolean;
  returned: number;
  rowCount: number;
  /** text for the hero counter; `run` is the live open+closed P&L for multi-execution trades (else null) */
  pnlText: (pnlPhase: number, run: number | null) => string;
  /** live P&L (in $) at line-progress f — only for multi-execution trades */
  runAt?: (f: number) => number | null;
  chart: ChartData | null;
  /** backdrop: a still image, a playing <video>, or nothing (gradient) */
  bg: { el: CanvasImageSource; w: number; h: number } | null;
}

const fmtNum = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Draw one frame at animation progress p (0..1). The ctx is already scaled by S. */
export function renderFrame(ctx: CanvasRenderingContext2D, spec: RenderSpec, p: number) {
  const { W, H, S, options, ratio } = spec;
  const th = THEMES[options.theme] ?? THEMES.midnight;
  const landscape = ratio === "16:9";
  const square = ratio === "1:1";
  const density = landscape ? 0.72 : square ? 0.76 : 1;
  const px = (n: number) => Math.round(n * density);
  const accent = spec.positive ? th.pos : th.neg;
  const chartA = phase(p, 0, 0.35);
  const brand = phase(p, 0, 0.18);
  const pnl = phase(p, 0.16, 0.66);
  const heroPop = pop(p, 0.18, 0.5);
  const head = phase(p, 0.42, 0.68);
  const sweep = clamp01((p - 0.3) / 0.35);
  const lineF = clamp01((p - 0.03) / 0.5);
  const runVal = options.showPriceLine && spec.chart?.execs && spec.runAt ? (lineF >= 1 ? spec.returned : spec.runAt(lineF)) : null;
  const pillFill = runVal === null ? null : runVal >= 0 ? th.pos : th.neg;

  ctx.save();
  ctx.setTransform(S, 0, 0, S, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = th.base;
  ctx.fillRect(0, 0, W, H);

  /* background media / gradient with the slow zoom-in */
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
  if (spec.bg) {
    const z = 1.14 - 0.14 * chartA;
    ctx.translate(W / 2, H / 2);
    ctx.scale(z, z);
    ctx.translate(-W / 2, -H / 2);
    ctx.globalAlpha = (0.25 + 0.75 * chartA) * (1 - options.dim);
    if (options.blurChart) ctx.filter = `blur(${14 * S}px)`;
    const k = Math.max(W / spec.bg.w, H / spec.bg.h);
    const dw = spec.bg.w * k;
    const dh = spec.bg.h * k;
    ctx.drawImage(spec.bg.el, (W - dw) / 2, (H - dh) / 2, dw, dh);
    ctx.filter = "none";
  } else {
    const z = 1.1 - 0.1 * chartA;
    ctx.translate(W / 2, H / 2);
    ctx.scale(z, z);
    ctx.translate(-W / 2, -H / 2);
    const lg = ctx.createLinearGradient(0, 0, 0, H);
    lg.addColorStop(0, "#101615");
    lg.addColorStop(0.55, "#0a0d0c");
    lg.addColorStop(1, "#050706");
    ctx.fillStyle = lg;
    ctx.fillRect(-W, -H, W * 3, H * 3);
    ctx.save();
    ctx.translate(W * 0.5, H * 0.22);
    ctx.scale(W * 0.7, H * 0.45);
    const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    rg.addColorStop(0, th.glow);
    rg.addColorStop(0.7, th.glow.replace(/[\d.]+\)$/, "0)"));
    ctx.fillStyle = rg;
    ctx.fillRect(-3, -3, 6, 6);
    ctx.restore();
  }
  ctx.restore();

  /* deep fade + bottom panel (static → pre-rendered once) */
  {
    const layers = ((spec as RenderSpec & { _l?: { fade: HTMLCanvasElement; shadow?: { c: HTMLCanvasElement; ox: number; oy: number } } })._l ??= {
      fade: (() => {
        const c = document.createElement("canvas");
        c.width = Math.round(W * S);
        c.height = Math.round(H * S);
        const x = c.getContext("2d")!;
        x.scale(S, S);
        const g = x.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, "rgba(6,9,8,0.78)");
        g.addColorStop(0.14, "rgba(6,9,8,0.34)");
        g.addColorStop(0.3, "rgba(6,9,8,0.06)");
        g.addColorStop(0.48, "rgba(6,9,8,0.30)");
        g.addColorStop(0.62, "rgba(6,9,8,0.68)");
        g.addColorStop(0.74, "rgba(5,7,6,0.88)");
        g.addColorStop(0.86, "rgba(4,6,5,0.96)");
        g.addColorStop(1, "#030504");
        x.fillStyle = g;
        x.fillRect(0, 0, W, H);
        const bh = H * 0.48;
        const pg = x.createLinearGradient(0, H - bh, 0, H);
        pg.addColorStop(0, "rgba(255,255,255,0.02)");
        pg.addColorStop(1, "rgba(255,255,255,0.05)");
        x.fillStyle = pg;
        x.fillRect(0, H - bh, W, bh);
        x.fillStyle = "rgba(255,255,255,0.05)";
        x.fillRect(0, H - bh, W, 1);
        return c;
      })(),
    });
    ctx.drawImage(layers.fade, 0, 0, W, H);
  }
  /* accent aura behind the hero */
  {
    const aw = W * 0.8;
    const ah = H * 0.34;
    const cx = -W * 0.1 + aw / 2;
    const cy = H - H * 0.18 - ah / 2;
    ctx.save();
    ctx.globalAlpha = pnl;
    ctx.translate(cx, cy);
    ctx.scale(aw / 2, ah / 2);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `${accent}22`);
    g.addColorStop(0.72, `${accent}00`);
    ctx.fillStyle = g;
    ctx.fillRect(-1.2, -1.2, 2.4, 2.4);
    ctx.restore();
  }

  /* price line */
  if (options.showPriceLine && spec.chart) drawPriceLine(ctx, spec, p, accent, px);

  /* animated groups */
  const groupAnim = (g: string): { a: number; dy: number; sc: number } => {
    if (g === "brand") return { a: brand, dy: (1 - brand) * -28, sc: 1 };
    if (g === "head") return { a: head, dy: (1 - head) * 36, sc: 1 };
    if (g === "pill") return { a: 0.15 + 0.85 * clamp01(pnl * 6), dy: 0, sc: 0.94 + 0.06 * clamp01(heroPop) };
    if (g === "footer") return { a: phase(p, 0.8, 1), dy: 0, sc: 1 };
    const m = /^row-(\d+)$/.exec(g);
    if (m) {
      const i = parseInt(m[1], 10);
      const s = phase(p, 0.55 + i * 0.055, 0.55 + i * 0.055 + 0.22);
      return { a: s, dy: (1 - s) * 42, sc: 1 };
    }
    return { a: 1, dy: 0, sc: 1 };
  };

  const groups = [...new Set(spec.items.map((i) => i.g))];
  for (const g of groups) {
    const an = groupAnim(g);
    if (an.a <= 0.002) continue;
    const its = spec.items.filter((i) => i.g === g);
    ctx.save();
    ctx.globalAlpha = clamp01(an.a);
    if (g === "pill") {
      const r = its.find((i) => i.t === "rect");
      if (r) {
        const ox = r.x;
        const oy = r.y + r.h / 2;
        ctx.translate(ox, oy);
        ctx.scale(an.sc, an.sc);
        ctx.translate(-ox, -oy);
      }
    } else ctx.translate(0, an.dy);

    for (const it of its) {
      if (it.t === "rect") {
        if (it.fill) {
          if (g === "pill") {
            // box-shadow: 0 30px 90px -30px <pill> — blurred once, then blitted
            const L = (spec as RenderSpec & { _l: { shadow?: { c: HTMLCanvasElement; ox: number; oy: number; col?: string } } })._l;
            const shCol = pillFill ?? it.fill;
            if (!L.shadow || L.shadow.col !== shCol) {
              const pad = 150;
              const c = document.createElement("canvas");
              c.width = Math.round((it.w + pad * 2) * S);
              c.height = Math.round((it.h + pad * 2) * S);
              const x = c.getContext("2d")!;
              x.scale(S, S);
              x.shadowColor = shCol;
              x.shadowBlur = 90 * S;
              x.shadowOffsetX = 100000 * S;
              x.shadowOffsetY = 30 * S;
              x.fillStyle = shCol;
              roundRect(x, pad + 30 - 100000, pad + 30, it.w - 60, it.h - 60, Math.max(0, (it.radius ?? 0) - 30));
              x.fill();
              L.shadow = { c, ox: it.x - pad, oy: it.y - pad, col: shCol };
            }
            ctx.drawImage(L.shadow.c, L.shadow.ox, L.shadow.oy, L.shadow.c.width / S, L.shadow.c.height / S);
          }
          ctx.fillStyle = g === "pill" && pillFill ? pillFill : it.fill;
          roundRect(ctx, it.x, it.y, it.w, it.h, it.radius ?? 0);
          ctx.fill();
          if (g === "pill" && sweep > 0 && sweep < 1) {
            ctx.save();
            roundRect(ctx, it.x, it.y, it.w, it.h, it.radius ?? 0);
            ctx.clip();
            const sw = it.w * 0.45;
            const sx = it.x + it.w * (-0.45 + sweep * 1.45);
            const sg = ctx.createLinearGradient(sx, 0, sx + sw, 0);
            sg.addColorStop(0, "rgba(255,255,255,0)");
            sg.addColorStop(0.5, "rgba(255,255,255,0.55)");
            sg.addColorStop(1, "rgba(255,255,255,0)");
            ctx.globalAlpha *= 0.8;
            ctx.fillStyle = sg;
            ctx.fillRect(sx, it.y, sw, it.h);
            ctx.restore();
          }
        }
        if (it.stroke) {
          ctx.strokeStyle = it.stroke;
          ctx.lineWidth = it.strokeW ?? 1;
          roundRect(ctx, it.x + (it.strokeW ?? 1) / 2, it.y + (it.strokeW ?? 1) / 2, it.w - (it.strokeW ?? 1), it.h - (it.strokeW ?? 1), it.radius ?? 0);
          ctx.stroke();
        }
      } else if (it.t === "line") {
        ctx.fillStyle = it.stroke!;
        ctx.fillRect(it.x, it.y - (it.strokeW ?? 1) / 2, it.w, it.strokeW ?? 1);
      } else if (it.t === "logo") {
        ctx.save();
        ctx.translate(it.x, it.y);
        const sc = it.w / 32;
        ctx.scale(sc, sc);
        ctx.fillStyle = "#ffffff";
        const sh = new Path2D("M16 3 L28 9 V17 C28 24 22 29 16 30.5 C10 29 4 24 4 17 V9 Z");
        ctx.fill(sh);
        ctx.strokeStyle = th.ink;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke(new Path2D("M11 16 L15 20 L22 12.5"));
        ctx.restore();
      } else if (it.t === "text") {
        ctx.font = it.font!;
        ctx.fillStyle = it.color!;
        ctx.textBaseline = "middle";
        const flushRight = !it.dyn && it.edge !== undefined && Math.abs(it.x + it.w - it.edge) < 3 && it.w < (it.edge - it.x) * 1.01 && it.x > W * 0.3;
        ctx.textAlign = flushRight ? "right" : "left";
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = it.ls ?? "0px";
        const text = it.dyn === "pnl" ? spec.pnlText(pnl, runVal) : it.text!;
        ctx.fillText(text, flushRight ? it.x + it.w : it.x, it.y + it.h / 2 + 1);
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawPriceLine(ctx: CanvasRenderingContext2D, spec: RenderSpec, p: number, accent: string, px: (n: number) => number) {
  const chart = spec.chart!;
  const { W, ratio } = spec;
  const padX = ratio === "16:9" ? 64 : ratio === "1:1" ? 60 : 72;
  const w = W - padX * 2;
  const band = { "9:16": [150, 440], "4:5": [132, 218], "1:1": [128, 360], "16:9": [124, 360] }[ratio];
  const top = band[0];
  const h = band[1];
  const padY = Math.min(px(78), h * 0.27);
  const t0 = chart.pts[0].t;
  const t1 = chart.pts[chart.pts.length - 1].t;
  const span = Math.max(1, t1 - t0);
  const X = (t: number) => ((t - t0) / span) * w;
  const range = Math.max(1e-9, chart.max - chart.min);
  const Y = (v: number) => h - padY - ((v - chart.min) / range) * (h - padY * 2);
  const step = Math.max(1, Math.floor(chart.pts.length / 420));
  const pts = chart.pts.filter((_, i) => i % step === 0 || i === chart.pts.length - 1);
  const f = clamp01((p - 0.03) / 0.5);
  const cx = f * w;
  const buy = "#34d399";
  const sell = "#f87171";

  ctx.save();
  ctx.translate(padX, top);

  // head position
  let hy = Y(pts[0].p);
  for (let i = 1; i < pts.length; i++) {
    const ax = X(pts[i - 1].t);
    const bx = X(pts[i].t);
    if (cx <= bx) {
      const k = bx === ax ? 0 : (cx - ax) / (bx - ax);
      hy = Y(pts[i - 1].p) + (Y(pts[i].p) - Y(pts[i - 1].p)) * clamp01(k);
      break;
    }
    hy = Y(pts[i].p);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(-10, -40, cx + 10, h + 80);
  ctx.clip();
  // fill
  const line = new Path2D();
  pts.forEach((q, i) => (i ? line.lineTo(X(q.t), Y(q.p)) : line.moveTo(X(q.t), Y(q.p))));
  const area = new Path2D();
  pts.forEach((q, i) => (i ? area.lineTo(X(q.t), Y(q.p)) : area.moveTo(X(q.t), Y(q.p))));
  area.lineTo(w, h - padY / 2);
  area.lineTo(0, h - padY / 2);
  area.closePath();
  const fg = ctx.createLinearGradient(0, 0, 0, h);
  fg.addColorStop(0, "rgba(255,255,255,0.16)");
  fg.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = fg;
  ctx.fill(area);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
  ctx.lineWidth = px(5);
  ctx.stroke(line);
  // trade segment
  const seg = new Path2D();
  seg.moveTo(X(chart.entry.t), Y(chart.entry.p));
  pts.filter((q) => q.t >= chart.entry.t && q.t <= chart.exit.t).forEach((q) => seg.lineTo(X(q.t), Y(q.p)));
  seg.lineTo(X(chart.exit.t), Y(chart.exit.p));
  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = px(10) * spec.S;
  ctx.strokeStyle = spec.positive ? buy : sell;
  ctx.lineWidth = px(8);
  ctx.globalAlpha = 0.95;
  ctx.stroke(seg);
  ctx.restore();
  ctx.restore();

  if (f > 0 && f < 1) {
    ctx.save();
    ctx.shadowColor = "#fff";
    ctx.shadowBlur = 10 * spec.S;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(cx, hy, px(9), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const fs = px(30);
  const marker = (kind: "Entry" | "Exit", t: number, price: number, isBuy: boolean, below: boolean) => {
    const x = X(t);
    const y = Y(price);
    if (cx < x) return;
    const shown = clamp01((cx - x) / (w * 0.02) + 0.001);
    const shift = kind === "Entry" ? -1 : 1;
    const label = `${kind}  ${fmtNum(price)}`;
    const bw = label.length * fs * 0.58 + px(36);
    const bh = fs * 1.9;
    const bx = Math.min(w - bw / 2, Math.max(bw / 2, x + shift * bw * 0.22));
    const by = below ? y + px(26) : y - px(26) - bh;
    const col = isBuy ? buy : sell;
    ctx.save();
    ctx.globalAlpha = shown;
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = px(2);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(bx, below ? by : by + bh);
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.globalAlpha = shown * 0.28;
    ctx.beginPath();
    ctx.arc(x, y, px(17), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = shown;
    ctx.fillStyle = col;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = px(3);
    ctx.beginPath();
    ctx.arc(x, y, px(9), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const dark = kind === "Exit";
    ctx.fillStyle = dark ? "rgba(40,40,44,0.92)" : "rgba(255,255,255,0.96)";
    roundRect(ctx, bx - bw / 2, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.fillStyle = dark ? "#fff" : "#0b0b0d";
    ctx.font = `800 ${fs}px 'Plus Jakarta Sans','Inter',system-ui,sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, bx, by + bh / 2 + 1);
    ctx.restore();
  };
  chart.execs?.slice(1, -1).forEach((e) => {
    const x = X(e.t);
    if (cx < x) return;
    const y = Y(e.p);
    const col = e.side === "B" ? buy : sell;
    const r = px(21);
    const shown = clamp01((cx - x) / (w * 0.02) + 0.001);
    ctx.save();
    ctx.globalAlpha = shown * 0.25;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, r + px(8), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = shown;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = px(3);
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = `800 ${px(24)}px 'Plus Jakarta Sans','Inter',system-ui,sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(e.side, x, y + 1);
    ctx.restore();
  });
  marker("Entry", chart.entry.t, chart.entry.p, spec.long, chart.entry.p < chart.exit.p);
  marker("Exit", chart.exit.t, chart.exit.p, !spec.long, chart.exit.p <= chart.entry.p);
  ctx.restore();
}
