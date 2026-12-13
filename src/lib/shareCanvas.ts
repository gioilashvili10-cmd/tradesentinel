/**
 * Real-time canvas renderer for the share card (used for the MP4 export).
 * The DOM card is measured once (positions, fonts, colours) and then redrawn on a canvas every frame
 * with the same animation curves — so export runs at a smooth 60fps instead of screenshotting the DOM per frame.
 */
import { THEMES, clamp01, phase, pop, type ShareRatio, type TradeShareOptions } from "@/components/journal/ShareableTradeCard";
import { CHECK_PATH, LOGO_PATH, SEAL_PATH } from "@/lib/logo-path";
import { PIN, LINE_END, LINE_START, MARK_COLORS, clipX, lineFrac, lineWarp, markPop, projectLine, tint, visiblePoints, withAlpha, pinDir, pinPath, type LineGeom, type TradeLine } from "@/lib/tradeLine";

export interface Item {
  g: string;
  t: "text" | "rect" | "line" | "logo" | "check" | "img" | "chart" | "flag" | "globe";
  img?: HTMLImageElement;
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
    if (el instanceof HTMLElement && el.dataset.kind === "chart") {
      // the price line: drawn from the trade's candles, not from the DOM
      out.push({ g, t: "chart", ...box, radius: Number(el.dataset.r) || 21, strokeW: Number(el.dataset.sw) || 3 });
      return;
    }
    if (el instanceof SVGSVGElement) {
      out.push({ g, t: el.dataset.kind === "check" ? "check" : el.dataset.kind === "flag" ? "flag" : el.dataset.kind === "globe" ? "globe" : "logo", ...box });
      return;
    }
    if (el instanceof HTMLImageElement) {
      if (el.complete && el.naturalWidth) out.push({ g, t: "img", ...box, img: el, radius: Math.min(box.w, box.h) / 2 });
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
  /** text for the hero counter */
  pnlText: (pnlPhase: number) => string;
  /** the price line (real candles, or the labelled entry → exit line) */
  line?: TradeLine | null;
  /** video-style recap layout: light overlay, results counting along the line, coloured badge */
  recap?: {
    lineA: number;
    lineB: number;
    /** badge text for the running result at card progress p */
    text: (p: number) => string;
    /** badge colours for the running result at card progress p */
    badge: (p: number) => { fill: string; ink: string };
  };
  /** backdrop: a still image, a playing <video>, or nothing (gradient) */
  bg: { el: CanvasImageSource; w: number; h: number } | null;
}

/** The entry / exit marker: same shape as components/journal/SignalPin (a map pin whose tip is the point of the line). */
function drawPin(ctx: CanvasRenderingContext2D, r: number, _col: string, side: string, alpha: number) {
  const col = side === "B" ? MARK_COLORS.entry : MARK_COLORS.exit; // a buy is green and a sell is red
  const R = r * PIN.k;
  const dir = pinDir(side);
  const cy = dir * PIN.d * R;
  ctx.save();
  ctx.globalAlpha = alpha;
  // glow around the head
  const gl = ctx.createRadialGradient(0, cy, 0, 0, cy, R * 2.4);
  gl.addColorStop(0, withAlpha(col, 0.4));
  gl.addColorStop(0.5, withAlpha(col, 0.12));
  gl.addColorStop(1, withAlpha(col, 0));
  ctx.fillStyle = gl;
  ctx.beginPath();
  ctx.arc(0, cy, R * 2.4, 0, Math.PI * 2);
  ctx.fill();
  // halo on the point
  ctx.strokeStyle = withAlpha(col, 0.5);
  ctx.lineWidth = Math.max(1, R * 0.07);
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  // body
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
  // dark disc + letter
  ctx.fillStyle = "rgba(7,10,9,0.9)";
  ctx.beginPath();
  ctx.arc(0, cy, R * PIN.inner, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = tint(col, 0.5);
  ctx.font = `800 ${R * 0.98}px 'Plus Jakarta Sans','Inter',system-ui,sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(side, 0, cy + 1);
  // the anchor dot on the line
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = col;
  ctx.lineWidth = Math.max(1, R * 0.07);
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2, R * 0.16), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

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
  const { W, H, S, options } = spec;
  const th = THEMES[options.theme] ?? THEMES.midnight;
  const accent = spec.positive ? th.pos : th.neg;
  const chartA = phase(p, 0, 0.35);
  const brand = phase(p, 0, 0.18);
  const pnl = phase(p, 0.16, 0.66);
  const heroPop = pop(p, 0.18, 0.5);
  const head = phase(p, 0.42, 0.68);
  const sweep = clamp01((p - 0.3) / 0.35);
  const cache = ((spec as RenderSpec & { _c?: { small?: HTMLCanvasElement; grad?: HTMLCanvasElement } })._c ??= {});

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
    const z = spec.recap ? 1 : 1.14 - 0.14 * chartA;
    ctx.translate(W / 2, H / 2);
    ctx.scale(z, z);
    ctx.translate(-W / 2, -H / 2);
    ctx.globalAlpha = (spec.recap ? 0.3 + 0.7 * phase(p, 0, 0.18) : 0.25 + 0.75 * chartA) * (1 - options.dim);
    if (options.blurChart) {
      // A full-resolution canvas blur is by far the most expensive thing in the loop (it drops the export to ~25fps).
      // Blurring a 1/BS-size copy and scaling it back up looks the same and costs a fraction.
      const BS = 6;
      const M = 4; // margin (small px) so the blur never fades to transparent at the card edge
      const sw = Math.ceil(W / BS);
      const sh = Math.ceil(H / BS);
      let small = cache.small;
      if (!small) {
        small = cache.small = document.createElement("canvas");
        small.width = sw + M * 2;
        small.height = sh + M * 2;
      }
      const sx = small.getContext("2d")!;
      sx.clearRect(0, 0, small.width, small.height);
      sx.filter = `blur(${14 / BS}px)`;
      const kk = Math.max(small.width / spec.bg.w, small.height / spec.bg.h);
      const bw = spec.bg.w * kk;
      const bh = spec.bg.h * kk;
      sx.drawImage(spec.bg.el, (small.width - bw) / 2, (small.height - bh) / 2, bw, bh);
      sx.filter = "none";
      ctx.drawImage(small, M, M, sw, sh, 0, 0, W, H);
    } else {
      const k = Math.max(W / spec.bg.w, H / spec.bg.h);
      const dw = spec.bg.w * k;
      const dh = spec.bg.h * k;
      ctx.drawImage(spec.bg.el, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }
  } else {
    const z = spec.recap ? 1 : 1.1 - 0.1 * chartA;
    ctx.translate(W / 2, H / 2);
    ctx.scale(z, z);
    ctx.translate(-W / 2, -H / 2);
    // The gradient never changes — paint it once, then just blit it under the zoom (z >= 1 always covers the card).
    if (!cache.grad) {
      const c = document.createElement("canvas");
      c.width = Math.round(W * S);
      c.height = Math.round(H * S);
      const x = c.getContext("2d")!;
      x.scale(S, S);
      const lg = x.createLinearGradient(0, 0, 0, H);
      lg.addColorStop(0, "#101615");
      lg.addColorStop(0.55, "#0a0d0c");
      lg.addColorStop(1, "#050706");
      x.fillStyle = lg;
      x.fillRect(0, 0, W, H);
      x.save();
      x.translate(W * 0.5, H * 0.22);
      x.scale(W * 0.7, H * 0.45);
      const rg = x.createRadialGradient(0, 0, 0, 0, 0, 1);
      rg.addColorStop(0, th.glow);
      rg.addColorStop(0.7, th.glow.replace(/[\d.]+\)$/, "0)"));
      x.fillStyle = rg;
      x.fillRect(-3, -3, 6, 6);
      x.restore();
      cache.grad = c;
    }
    ctx.drawImage(cache.grad, 0, 0, W, H);
  }
  ctx.restore();

  /* deep fade + bottom panel (static → pre-rendered once) */
  if (spec.recap) {
    const L = ((spec as RenderSpec & { _r?: HTMLCanvasElement })._r ??= (() => {
      const c = document.createElement("canvas");
      c.width = Math.round(W * S);
      c.height = Math.round(H * S);
      const x = c.getContext("2d")!;
      x.scale(S, S);
      const g = x.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "rgba(0,0,0,0.5)");
      g.addColorStop(0.2, "rgba(0,0,0,0.12)");
      g.addColorStop(0.46, "rgba(0,0,0,0.1)");
      g.addColorStop(0.66, "rgba(0,0,0,0.42)");
      g.addColorStop(0.86, "rgba(0,0,0,0.74)");
      g.addColorStop(1, "rgba(0,0,0,0.86)");
      x.fillStyle = g;
      x.fillRect(0, 0, W, H);
      return c;
    })());
    ctx.drawImage(L, 0, 0, W, H);
  } else {
  {
    const layers = ((spec as RenderSpec & { _l?: { fade: HTMLCanvasElement; shadow?: { c: HTMLCanvasElement; ox: number; oy: number } } })._l ??= {
      fade: (() => {
        const c = document.createElement("canvas");
        c.width = Math.round(W * S);
        c.height = Math.round(H * S);
        const x = c.getContext("2d")!;
        x.scale(S, S);
        const g = x.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, "rgba(6,9,8,0.82)");
        g.addColorStop(0.14, "rgba(6,9,8,0.50)");
        g.addColorStop(0.3, "rgba(6,9,8,0.30)");
        g.addColorStop(0.48, "rgba(6,9,8,0.46)");
        g.addColorStop(0.62, "rgba(6,9,8,0.80)");
        g.addColorStop(0.74, "rgba(5,7,6,0.92)");
        g.addColorStop(0.86, "rgba(4,6,5,0.97)");
        g.addColorStop(1, "#030504");
        x.fillStyle = g;
        x.fillRect(0, 0, W, H);
        return c;
      })(),
    });
    ctx.drawImage(layers.fade, 0, 0, W, H);
  }
  }
  /* animated groups */
  const groupAnim = (g: string): { a: number; dy: number; sc: number } => {
    if (spec.recap) {
      const r = phase;
      if (g === "brand") return { a: r(p, 0, 0.12), dy: (1 - r(p, 0, 0.12)) * -24, sc: 1 };
      if (g === "head") return { a: r(p, 0.03, 0.16), dy: (1 - r(p, 0.03, 0.16)) * 24, sc: 1 };
      if (g === "badge") return { a: r(p, 0.05, 0.18), dy: (1 - r(p, 0.05, 0.18)) * 24, sc: 1 };
      if (g === "line") return { a: r(p, 0.06, 0.14), dy: 0, sc: 1 };
      if (g === "line-note") return { a: r(p, 0.5, 0.62), dy: 0, sc: 1 };
      if (g === "footer") return { a: r(p, 0.14, 0.28), dy: 0, sc: 1 };
      const mm = /^row-(\d+)$/.exec(g);
      if (mm) {
        const i = parseInt(mm[1], 10);
        const a = r(p, 0.09 + i * 0.03, 0.22 + i * 0.03);
        return { a, dy: (1 - a) * 24, sc: 1 };
      }
      return { a: 1, dy: 0, sc: 1 };
    }
    if (g === "brand") return { a: brand, dy: (1 - brand) * -28, sc: 1 };
    if (g === "head") return { a: head, dy: (1 - head) * 36, sc: 1 };
    if (g === "pill") return { a: 0.15 + 0.85 * clamp01(pnl * 6), dy: 0, sc: 0.96 + 0.04 * clamp01(heroPop) };
    if (g === "frame") return { a: 0.15 + 0.85 * clamp01(pnl * 6), dy: 0, sc: 1 };
    if (g === "line") return { a: phase(p, 0.03, 0.12), dy: 0, sc: 1 };
    if (g === "line-note") return { a: phase(p, 0.5, 0.62), dy: 0, sc: 1 };
    if (g === "footer") return { a: phase(p, 0.8, 1), dy: 0, sc: 1 };
    if (g === "panel") {
      const a = phase(p, 0.5, 0.74);
      return { a, dy: (1 - a) * 42, sc: 1 };
    }
    const m = /^row-(\d+)$/.exec(g);
    if (m) {
      const i = parseInt(m[1], 10);
      const s = phase(p, 0.55 + i * 0.05, 0.55 + i * 0.05 + 0.2);
      return { a: s, dy: (1 - s) * 30, sc: 1 };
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
      // the hero is now bare text + an underline (no filled pill): scale about its left edge, vertically centred
      const r = its.find((i) => i.t === "rect") ?? its.find((i) => i.t === "text") ?? its[0];
      if (r) {
        const ox = r.x;
        const oy = r.y + r.h / 2;
        ctx.translate(ox, oy);
        ctx.scale(an.sc, an.sc);
        ctx.translate(-ox, -oy);
      }
    } else ctx.translate(0, an.dy);

    for (const it of its) {
      if (spec.recap && g === "badge") {
        // the result badge: its colour follows the running result and it is only as wide as its text
        const rc = spec.recap;
        const txt = its.find((i) => i.t === "text");
        if (it.t === "rect" && it.fill && txt) {
          const padX = (it.w - txt.w) / 2;
          ctx.font = txt.font!;
          (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = txt.ls ?? "0px";
          const tw = ctx.measureText(rc.text(p)).width;
          const o = rc.badge(p).fill;
          const u = (it.radius ?? 26) / 26; // one card "px"
          const bw = tw + padX * 2;
          const dpr = spec.S;
          // drop shadow + outcome glow, then the graphite plate
          ctx.save();
          ctx.shadowColor = "rgba(0,0,0,0.55)";
          ctx.shadowBlur = 44 * u * dpr;
          ctx.shadowOffsetY = 16 * u * dpr;
          ctx.fillStyle = it.fill!;
          roundRect(ctx, it.x, it.y, bw, it.h, it.radius ?? 0);
          ctx.fill();
          ctx.shadowColor = withAlpha(o, 0.22);
          ctx.shadowBlur = 52 * u * dpr;
          ctx.shadowOffsetY = 0;
          ctx.fill();
          ctx.restore();
          // stripe, rim and top highlight, clipped to the plate
          ctx.save();
          roundRect(ctx, it.x, it.y, bw, it.h, it.radius ?? 0);
          ctx.clip();
          ctx.strokeStyle = "rgba(255,255,255,0.12)";
          ctx.lineWidth = Math.max(1, 1.5 * u) * 2;
          ctx.stroke();
          ctx.fillStyle = "rgba(255,255,255,0.2)";
          ctx.fillRect(it.x, it.y, bw, Math.max(1, 1.5 * u));
          ctx.fillStyle = o;
          ctx.fillRect(it.x, it.y, 6 * u, it.h);
          ctx.restore();
        } else if (it.t === "text") {
          ctx.font = it.font!;
          const o = rc.badge(p).fill;
          const u = it.h / 150;
          ctx.save();
          ctx.shadowColor = withAlpha(o, 0.3);
          ctx.shadowBlur = 30 * u * spec.S;
          ctx.fillStyle = tint(o, 0.35);
          ctx.textBaseline = "middle";
          ctx.textAlign = "left";
          (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = it.ls ?? "0px";
          ctx.fillText(rc.text(p), it.x, it.y + it.h / 2 + 1);
          ctx.restore();
        }
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
        continue;
      }
      if (it.t === "globe") {
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.scale(it.w / 24, it.h / 24);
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
        continue;
      }
      if (it.t === "flag") {
        const r = it.h / 26;
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.scale(it.w / 38, r);
        roundRect(ctx, 0, 0, 38, 26, 5);
        ctx.clip();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, 38, 26);
        ctx.fillStyle = "#d9373f";
        for (const i of [0, 2, 4, 6, 8, 10, 12]) ctx.fillRect(0, (i * 26) / 13, 38, 26 / 13);
        ctx.fillStyle = "#2f3f86";
        ctx.fillRect(0, 0, 17, (26 * 7) / 13);
        ctx.restore();
        continue;
      }
      if (it.t === "rect") {
        if (it.fill) {
          if (g === "pill") {
            // box-shadow: 0 30px 90px -30px <pill> — blurred once, then blitted
            const L = (spec as RenderSpec & { _l: { shadow?: { c: HTMLCanvasElement; ox: number; oy: number; col?: string } } })._l;
            const shCol = it.fill;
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
          ctx.fillStyle = it.fill;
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
        const sc = it.w / 100;
        ctx.scale(sc, sc);
        ctx.fillStyle = "#ffffff";
        ctx.fill(new Path2D(LOGO_PATH), "evenodd");
        ctx.restore();
      } else if (it.t === "check") {
        ctx.save();
        ctx.translate(it.x, it.y);
        const sc = it.w / 24;
        ctx.scale(sc, sc);
        ctx.fillStyle = "#ffffff";
        ctx.fill(new Path2D(SEAL_PATH));
        ctx.strokeStyle = "#0a0a0a";
        ctx.lineWidth = 2.4;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke(new Path2D(CHECK_PATH));
        ctx.restore();
      } else if (it.t === "chart" && spec.line) {
        const r = it.radius ?? 21;
        const sw = it.strokeW ?? 3;
        const gc = cache as { geom?: LineGeom; gk?: string };
        const key = `${it.w}|${it.h}|${r}`;
        if (!gc.geom || gc.gk !== key) {
          gc.geom = projectLine(spec.line, it.w, it.h, r);
          gc.gk = key;
        }
        const geom = gc.geom;
        const A = spec.recap?.lineA ?? LINE_START;
        const B = spec.recap?.lineB ?? LINE_END;
        const warp = spec.recap ? lineWarp(spec.line) : undefined;
        const vis = visiblePoints(geom, lineFrac(p, A, B, warp));
        ctx.save();
        ctx.translate(it.x, it.y);
        if (vis.length > 1) {
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.beginPath();
          vis.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.strokeStyle = spec.recap ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.12)";
          ctx.lineWidth = sw * (spec.recap ? 2.6 : 3.2);
          ctx.stroke();
          // the whole price path is dimmer; the stretch where the trade was open is bright
          ctx.strokeStyle = "rgba(255,255,255,0.42)";
          ctx.lineWidth = sw;
          ctx.stroke();
          const open = clipX(vis, geom.entry.x, geom.exit.x);
          if (open.length > 1) {
            ctx.beginPath();
            open.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
            // a very soft halo under the bright stretch, then the thin white line itself
            ctx.strokeStyle = "rgba(255,255,255,0.07)";
            ctx.lineWidth = sw * 5;
            ctx.stroke();
            ctx.strokeStyle = "rgba(255,255,255,0.1)";
            ctx.lineWidth = sw * 2.4;
            ctx.stroke();
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = sw * 1.15;
            ctx.stroke();
          }
        }
        const marks = [
          [geom.entry, MARK_COLORS.entry, MARK_COLORS.entryInk],
          [geom.exit, MARK_COLORS.exit, MARK_COLORS.exitInk],
        ] as const;
        for (const [m, col, ink] of marks) {
          const mp = markPop(p, m.f, A, B, warp);
          if (mp <= 0.01) continue;
          ctx.save();
          ctx.translate(m.x, m.y);
          ctx.scale(0.4 + 0.6 * mp, 0.4 + 0.6 * mp);
          ctx.globalAlpha *= mp;
          drawPin(ctx, r, col, m.side, clamp01(an.a) * mp);
          ctx.restore();
        }
        ctx.restore();
      } else if (it.t === "img" && it.img) {
        ctx.save();
        roundRect(ctx, it.x, it.y, it.w, it.h, it.radius ?? 0);
        ctx.clip();
        const iw = it.img.naturalWidth, ih = it.img.naturalHeight;
        const kk = Math.max(it.w / iw, it.h / ih);
        ctx.drawImage(it.img, it.x + (it.w - iw * kk) / 2, it.y + (it.h - ih * kk) / 2, iw * kk, ih * kk);
        ctx.restore();
      } else if (it.t === "text") {
        ctx.font = it.font!;
        ctx.fillStyle = it.color!;
        ctx.textBaseline = "middle";
        const flushRight = !it.dyn && it.edge !== undefined && Math.abs(it.x + it.w - it.edge) < 3 && it.w < (it.edge - it.x) * 1.01 && it.x > W * 0.3;
        ctx.textAlign = flushRight ? "right" : "left";
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = it.ls ?? "0px";
        const text = it.dyn === "pnl" ? spec.pnlText(pnl) : it.text!;
        if (spec.recap) {
          ctx.shadowColor = "rgba(0,0,0,0.6)";
          ctx.shadowBlur = 16 * S;
          ctx.shadowOffsetY = 2 * S;
        }
        ctx.fillText(text, flushRight ? it.x + it.w : it.x, it.y + it.h / 2 + 1);
        if (spec.recap) {
          ctx.shadowColor = "transparent";
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
        }
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
      }
    }
    ctx.restore();
  }
  ctx.restore();
}
