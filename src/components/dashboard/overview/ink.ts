/**
 * The dashboard's arrival, made of the Realm mark itself: the logo drops in and wobbles like soft rubber, pinches off
 * one droplet for each card, each droplet splats into that card's shape and a logo-shaped window opens in it, and at
 * the end what is left jumps up into its place in the top bar. One fixed canvas, removed when it has finished.
 */

/** The mark's outline: radius every 5 degrees from its centre, traced from the artwork. */
const OUTLINE = [.99,.956,.902,.822,.738,.67,.626,.592,.575,.56,.557,.557,.567,.582,.606,.641,.689,.751,.824,.89,.946,.976,.988,.976,.941,.895,.831,.763,.704,.655,.621,.594,.579,.57,.572,.577,.589,.611,.643,.689,.748,.812,.87,.914,.946,.963,.966,.956,.934,.895,.841,.78,.721,.67,.633,.604,.584,.57,.565,.565,.572,.584,.604,.636,.675,.731,.795,.861,.914,.961,.99,1];
/** Where the mark sits inside its 384px artwork: centre and longest radius. */
const ART = { size: 384, cx: 168.6, cy: 179.4, r: 194 };
const TAU = Math.PI * 2;

const LAND = 460; // the logo reaches the middle
const FIRST = 1050; // the first droplet leaves
const EVERY = 115;
const TRAVEL = 430;
const SPREAD = 340; // droplet to card shape
const OPEN = 560; // the window growing in it
const JUMP = 560;

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
const springy = (k: number) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** A squash that rings and dies away. */
const wobble = (since: number, size: number) => (since < 0 ? 0 : size * Math.exp(-since / 150) * Math.cos(since / 52));

type Spot = { x: number; y: number; vx: number; vy: number; r: number; born: number; life: number };
type Drop = { x: number; y: number; w: number; h: number; radius: number; leave: number; travel: number; bend: number; phase: number };
type Gust = { start: number; end: number; hub: { x: number; y: number; r: number } | null; drops: Drop[]; spots: Spot[] };

export function createInk(wrap: HTMLElement) {
  let canvas: HTMLCanvasElement | null = null;
  let frame = 0;
  let gusts: Gust[] = [];
  const light = !document.documentElement.classList.contains("light-canvas"); // a dark page takes the pale mark
  const tone = light ? ["#f4f5f7", "#cfd3dc", "#a7adba"] : ["#6e6e6e", "#2b2b2b", "#070707"];
  const art = new Image();
  art.src = light ? "/logo-mark-light.webp" : "/logo-mark.webp";
  let hidden: HTMLElement[] = [];

  const showBar = () => {
    hidden.forEach((el) => { el.style.visibility = ""; });
    hidden = [];
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    gusts = [];
    canvas?.remove();
    canvas = null;
    showBar();
  };

  /** The soft matte material of the mark, lit from above, over a shape of this box. */
  const material = (pen: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    const hx = x + w * 0.38, hy = y + h * 0.04;
    const g = pen.createRadialGradient(hx, hy, 0, hx, hy, Math.max(w, h) * 0.95);
    g.addColorStop(0, tone[0]);
    g.addColorStop(0.36, tone[1]);
    g.addColorStop(1, tone[2]);
    return g;
  };
  const shadow = (pen: CanvasRenderingContext2D, on: boolean) => {
    pen.shadowColor = on ? "rgba(10, 14, 28, .32)" : "transparent";
    pen.shadowBlur = on ? 28 : 0;
    pen.shadowOffsetY = on ? 14 : 0;
  };

  const outline = (pen: CanvasRenderingContext2D, cx: number, cy: number, r: number, turn: number) => {
    const at = (i: number) => {
      const a = (i / 72) * TAU + turn, d = OUTLINE[i % 72] * r;
      return [cx + Math.cos(a) * d, cy + Math.sin(a) * d];
    };
    const last = at(71), head = at(0);
    pen.beginPath();
    pen.moveTo((last[0] + head[0]) / 2, (last[1] + head[1]) / 2);
    for (let i = 0; i < 72; i++) {
      const p = at(i), n = at(i + 1);
      pen.quadraticCurveTo(p[0], p[1], (p[0] + n[0]) / 2, (p[1] + n[1]) / 2);
    }
    pen.closePath();
  };

  const mark = (pen: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number, sx = 1, sy = 1) => {
    if (r < 0.5) return;
    pen.save();
    pen.translate(x, y);
    pen.scale(sx, sy);
    pen.rotate(turn);
    if (art.complete && art.naturalWidth) {
      pen.scale(r / ART.r, r / ART.r);
      pen.drawImage(art, -ART.cx, -ART.cy, ART.size, ART.size);
    } else {
      outline(pen, 0, 0, r, 0);
      pen.fillStyle = material(pen, -r, -r, r * 2, r * 2);
      pen.fill();
    }
    pen.restore();
  };

  /** A rounded rectangle whose edge ripples by `wave` pixels. */
  const jelly = (pen: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number, wave: number, phase: number) => {
    const r = clamp(radius, 0, Math.min(w, h) / 2);
    const flat = [w - 2 * r, h - 2 * r], arc = (Math.PI / 2) * r;
    const total = 2 * (flat[0] + flat[1]) + 4 * arc || 1;
    const sides = [[x + r, y, 1, 0, flat[0]], [x + w - r, y + r, 1], [x + w, y + r, 0, 1, flat[1]], [x + w - r, y + h - r, 2], [x + w - r, y + h, -1, 0, flat[0]], [x + r, y + h - r, 3], [x, y + h - r, 0, -1, flat[1]], [x + r, y + r, 4]];
    pen.beginPath();
    for (let i = 0; i < 90; i++) {
      let s = (i / 90) * total, px = x, py = y, nx = 0, ny = -1;
      for (const side of sides) {
        const len = side.length === 3 ? arc : side[4];
        if (s > len) { s -= len; continue; }
        if (side.length === 3) {
          const a = -Math.PI / 2 + ((side[2] - 1) * Math.PI) / 2 + (len ? s / len : 0) * (Math.PI / 2);
          nx = Math.cos(a); ny = Math.sin(a);
          px = side[0] + nx * r; py = side[1] + ny * r;
        } else {
          px = side[0] + side[2] * s; py = side[1] + side[3] * s;
          nx = side[3]; ny = -side[2];
        }
        break;
      }
      const d = wave * (Math.sin((i / 90) * TAU * 5 + phase) + 0.5 * Math.sin((i / 90) * TAU * 9 - phase * 1.7));
      if (i) pen.lineTo(px + nx * d, py + ny * d);
      else pen.moveTo(px + nx * d, py + ny * d);
    }
    pen.closePath();
  };

  /** A droplet on its way from the logo (or from above) to the middle of its card. */
  const flight = (g: Gust, d: Drop, k: number): [number, number] => {
    const tx = d.x + d.w / 2, ty = d.y + d.h / 2;
    if (!g.hub) return [tx, mix(d.y - 170, ty, k * k)];
    const e = ease(k), u = 1 - e, { x, y } = g.hub;
    const mx = (x + tx) / 2 - (ty - y) * d.bend, my = (y + ty) / 2 + (tx - x) * d.bend;
    return [u * u * x + 2 * u * e * mx + e * e * tx, u * u * y + 2 * u * e * my + e * e * ty];
  };

  const round = (pen: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, turn = 0) => {
    pen.beginPath();
    pen.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), turn, 0, TAU);
    pen.fillStyle = material(pen, x - rx, y - ry, rx * 2, ry * 2);
    pen.fill();
  };

  const draw = () => {
    const pen = canvas?.getContext("2d");
    if (!canvas || !pen) return stop();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = window.innerWidth, H = window.innerHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    pen.clearRect(0, 0, W, H);
    // positions are kept relative to the dashboard, so they stay on their cards if the page scrolls
    const origin = wrap.getBoundingClientRect();
    pen.translate(origin.left, origin.top);

    const now = performance.now();
    if (gusts.some((g) => g.hub && now >= g.end)) showBar();
    gusts = gusts.filter((g) => now < g.end);

    for (const g of gusts) {
      const t = now - g.start;

      // 1. the card shapes, each with its window
      for (const d of g.drops) {
        const since = t - d.leave - d.travel;
        if (since < 0 || since > SPREAD + 40 + OPEN) continue;
        const k = clamp(since / SPREAD), grow = springy(k), opening = ease(clamp((since - SPREAD - 40) / OPEN));
        const w = mix(44, d.w + 2, grow), h = mix(44, d.h + 2, grow);
        const x = d.x + d.w / 2 - w / 2, y = d.y + d.h / 2 - h / 2;
        pen.save();
        jelly(pen, x, y, w, h, mix(22, d.radius, k), 11 * Math.pow(1 - k, 1.4) + Math.abs(wobble(since - SPREAD, 2.5)), d.phase + since / 45);
        shadow(pen, opening === 0);
        pen.fillStyle = material(pen, x, y, w, h);
        pen.fill();
        shadow(pen, false);
        if (opening > 0) {
          pen.clip();
          const size = Math.hypot(d.w, d.h) * 1.55 * opening, turn = d.phase + opening * 1.7;
          pen.globalCompositeOperation = "destination-out";
          outline(pen, d.x + d.w / 2, d.y + d.h / 2, size, turn);
          pen.fillStyle = "#000";
          pen.fill();
          pen.globalCompositeOperation = "source-over";
          outline(pen, d.x + d.w / 2, d.y + d.h / 2, size, turn);
          pen.strokeStyle = "rgba(255, 255, 255, .35)";
          pen.lineWidth = 3;
          pen.stroke();
        }
        pen.restore();
      }

      // 2. droplets in the air, with the thread that still ties them to the logo
      for (const d of g.drops) {
        const k = (t - d.leave) / d.travel;
        if (k < 0 || k >= 1) continue;
        const [x, y] = flight(g, d, k);
        const [bx, by] = flight(g, d, Math.max(0, k - 0.04));
        const speed = Math.hypot(x - bx, y - by), turn = Math.atan2(y - by, x - bx);
        const r = 21, stretch = clamp(speed / 70, 0, 0.75);
        if (g.hub) {
          const dx = x - g.hub.x, dy = y - g.hub.y, far = Math.hypot(dx, dy), reach = g.hub.r * 2.3;
          if (far < reach && far > 1) {
            const thin = 1 - far / reach, nx = -dy / far, ny = dx / far;
            const a = g.hub.r * 0.4 * thin, b = r * (0.45 + 0.5 * thin), m = Math.min(a, b) * thin * 0.8;
            const mx = g.hub.x + dx / 2, my = g.hub.y + dy / 2;
            pen.beginPath();
            pen.moveTo(g.hub.x + nx * a, g.hub.y + ny * a);
            pen.quadraticCurveTo(mx + nx * m, my + ny * m, x + nx * b, y + ny * b);
            pen.lineTo(x - nx * b, y - ny * b);
            pen.quadraticCurveTo(mx - nx * m, my - ny * m, g.hub.x - nx * a, g.hub.y - ny * a);
            pen.closePath();
            pen.fillStyle = tone[1];
            pen.fill();
          }
        }
        for (let i = 3; i > 0; i--) {
          const back = k - i * 0.07;
          if (back <= 0.12) continue;
          const [px, py] = flight(g, d, back);
          round(pen, px, py, r * (0.5 - i * 0.11), r * (0.5 - i * 0.11));
        }
        shadow(pen, true);
        round(pen, x, y, r * (1 + stretch), r / (1 + stretch * 0.55), turn);
        shadow(pen, false);
      }

      // 3. splashes
      for (const s of g.spots) {
        const age = t - s.born;
        if (age < 0 || age > s.life) continue;
        const size = s.r * (1 - age / s.life);
        round(pen, s.x + s.vx * age, s.y + s.vy * age + 0.0009 * age * age, size, size);
      }

      // 4. the logo itself
      if (!g.hub) continue;
      const { x, y, r } = g.hub;
      const gone = g.drops.filter((d) => t >= d.leave).length / g.drops.length;
      const last = g.drops[g.drops.length - 1].leave;
      const jump = clamp((t - last - 480) / JUMP);
      if (t < LAND) {
        const k = t / LAND, fall = k * k;
        mark(pen, x, mix(-origin.top - r * 2, y, fall), r, 0, 1 - 0.16 * fall, 1 + 0.22 * fall);
      } else if (jump <= 0) {
        const squash = wobble(t - LAND, 0.42);
        const wound = ease(clamp((t - LAND - 240) / 340));
        let pulse = 0;
        for (const d of g.drops) pulse += wobble(t - d.leave, 0.07);
        const crouch = Math.sin(clamp((t - last - 280) / 200) * Math.PI) * 0.22;
        const size = r * mix(1, 0.56, gone) * (1 + 0.14 * Math.sin(wound * Math.PI));
        pen.fillStyle = "rgba(10, 14, 28, .13)";
        pen.beginPath();
        pen.ellipse(x, y + r * 1.05, size * 0.75 * (1 + squash), size * 0.11, 0, 0, TAU);
        pen.fill();
        mark(pen, x, y + Math.max(0, squash) * size * 0.45, size, (wound * TAU) / 3 + gone * 0.5, 1 + squash + crouch + pulse, 1 - squash - crouch - pulse);
      } else {
        const bar = hidden.find((el) => el.getBoundingClientRect().width > 0)?.getBoundingClientRect();
        const home = bar
          ? { x: bar.left + (ART.cx / ART.size) * bar.width - origin.left, y: bar.top + (ART.cy / ART.size) * bar.height - origin.top, r: (ART.r / ART.size) * bar.width }
          : { x, y: -origin.top + 40, r: 0 };
        const e = ease(jump), landed = t - last - 480 - JUMP;
        const lift = Math.sin(jump * Math.PI) * 90, stretch = Math.sin(jump * Math.PI) * 0.22;
        const squash = wobble(landed, 0.4);
        mark(pen, mix(x, home.x, e), mix(y, home.y, e) - lift, mix(r * 0.56, home.r, e), (TAU / 3) * (1 - e) + 0.5 * (1 - e), 1 - stretch + squash, 1 + stretch - squash);
        if (landed > 0 && bar) {
          for (let i = 0; i < 2; i++) {
            const k = clamp((landed - i * 90) / 420);
            if (k <= 0 || k >= 1) continue;
            pen.beginPath();
            pen.arc(home.x, home.y, home.r + easeOut(k) * (46 + i * 18), 0, TAU);
            pen.strokeStyle = tone[1];
            pen.lineWidth = 3 * (1 - k);
            pen.stroke();
          }
        }
      }
    }

    if (gusts.length) frame = requestAnimationFrame(draw);
    else stop();
  };

  const splash = (spots: Spot[], x: number, y: number, born: number, count: number, reach: number) => {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, v = reach * (0.5 + Math.random() * 0.8);
      spots.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.55 - reach * 0.7, r: 3 + Math.random() * 7, born, life: 320 + Math.random() * 220 });
    }
  };

  /**
   * Sends ink to these cards, in order, and says when each is covered and may appear beneath. The first call is the
   * whole performance from the middle of the screen; later ones (cards scrolled into view) are single drips.
   */
  const add = (cards: HTMLElement[], first: boolean): number[] => {
    const origin = wrap.getBoundingClientRect();
    const hub = first ? { x: window.innerWidth / 2 - origin.left, y: window.innerHeight * 0.48 - origin.top, r: clamp(Math.min(window.innerWidth, window.innerHeight) * 0.15, 70, 165) } : null;
    const spots: Spot[] = [];
    const drops: Drop[] = cards.map((card, i) => {
      const rect = card.getBoundingClientRect();
      const d: Drop = { x: rect.left - origin.left, y: rect.top - origin.top, w: rect.width, h: rect.height, radius: parseFloat(getComputedStyle(card).borderTopLeftRadius) || 24, leave: first ? FIRST + i * EVERY : 60 + i * 110, travel: first ? TRAVEL : 320, bend: (i % 2 ? 1 : -1) * (0.16 + Math.random() * 0.18), phase: Math.random() * TAU };
      splash(spots, d.x + d.w / 2, d.y + d.h / 2, d.leave + d.travel, 7, 0.34);
      return d;
    });
    if (hub) splash(spots, hub.x, hub.y + hub.r * 0.6, LAND, 16, 0.6);

    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.className = "db-ink";
      canvas.setAttribute("aria-hidden", "true");
      document.body.appendChild(canvas);
    }
    if (hub) {
      // the mark in the top bar steps aside until ours lands there
      hidden = Array.from(document.querySelectorAll<HTMLElement>(".isl-brand .lm-img"));
      hidden.forEach((el) => { el.style.visibility = "hidden"; });
    }
    const start = performance.now();
    const final = drops[drops.length - 1];
    const covered = final.leave + final.travel + SPREAD + 40 + OPEN;
    gusts.push({ start, end: start + Math.max(covered, hub ? final.leave + 480 + JUMP + 480 : 0), hub, drops, spots });
    if (!frame) frame = requestAnimationFrame(draw);
    return drops.map((d) => d.leave + d.travel + SPREAD);
  };

  return { add, stop };
}
