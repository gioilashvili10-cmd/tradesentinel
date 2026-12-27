/**
 * The dashboard's arrival: motes swirl in the middle of the screen, stream out in turn and draw each card into place.
 * One fixed canvas over the page, which removes itself as soon as the last mote has landed.
 */
const FLY = 640; // from the swirl to its place on a card
const GONE = 360; // a landed mote shrinks away
const HOLD = 660; // from a card's first launch until the card itself opens

type Mote = { cx: number; cy: number; r0: number; a0: number; launch: number; sx: number; sy: number; mx: number; my: number; tx: number; ty: number; ax: number; ay: number; size: number; green: boolean };
type Gust = { start: number; end: number; motes: Mote[] };

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function swirl(m: Mote, t: number): [number, number] {
  const r = m.r0 * (1 - 0.74 * ease(Math.min(1, t / 1100))) + 8;
  const a = m.a0 + t * 0.0034 * (1 + 90 / (r + 50));
  return [m.cx + Math.cos(a) * r, m.cy + Math.sin(a) * r * 0.6];
}

function at(m: Mote, t: number): [number, number] {
  if (t < m.launch) return swirl(m, t);
  const e = ease(Math.min(1, (t - m.launch) / FLY)), u = 1 - e;
  return [u * u * m.sx + 2 * u * e * m.mx + e * e * m.tx, u * u * m.sy + 2 * u * e * m.my + e * e * m.ty];
}

export function createStorm(wrap: HTMLElement) {
  let canvas: HTMLCanvasElement | null = null;
  let frame = 0;
  let gusts: Gust[] = [];
  let ink = "#1e293b", green = "#23806d";

  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    gusts = [];
    canvas?.remove();
    canvas = null;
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
    pen.lineCap = "round";

    const now = performance.now();
    gusts = gusts.filter((g) => now < g.end);
    // one stroke for each colour and width, not one for each mote
    const strokes = new Map<string, number[]>();
    for (const g of gusts) {
      const t = now - g.start;
      for (const m of g.motes) {
        const after = t - m.launch - FLY;
        const size = m.size * (after > 0 ? 1 - after / GONE : Math.min(1, t / 220));
        if (size <= 0.1) continue;
        let [x, y] = at(m, t);
        let [px, py] = at(m, Math.max(0, t - 26));
        if (after > 0) {
          x += m.ax * (after / GONE);
          y += m.ay * (after / GONE);
          px = x;
          py = y;
        }
        const key = `${m.green ? 1 : 0}:${Math.ceil(size / 0.7)}`;
        let list = strokes.get(key);
        if (!list) strokes.set(key, (list = []));
        list.push(px, py, x + 0.1, y);
      }
    }
    strokes.forEach((list, key) => {
      const [tone, width] = key.split(":");
      pen.strokeStyle = tone === "1" ? green : ink;
      pen.lineWidth = Number(width) * 0.7;
      pen.beginPath();
      for (let i = 0; i < list.length; i += 4) {
        pen.moveTo(list[i], list[i + 1]);
        pen.lineTo(list[i + 2], list[i + 3]);
      }
      pen.stroke();
    });

    if (gusts.length) frame = requestAnimationFrame(draw);
    else stop();
  };

  /**
   * Sends motes to these cards, in order, and says when each card should open. The first gust swirls in the middle of
   * the screen; a later one (a card scrolled into view) is shorter and gathers round the card itself.
   */
  const add = (cards: HTMLElement[], first: boolean): number[] => {
    const origin = wrap.getBoundingClientRect();
    const lead = first ? 900 : 200, step = first ? 140 : 110;
    const motes: Mote[] = [];
    const delays = cards.map((card, i) => {
      const rect = card.getBoundingClientRect();
      const l = rect.left - origin.left, top = rect.top - origin.top, w = rect.width, h = rect.height;
      const cx = first ? window.innerWidth / 2 - origin.left : l + w / 2;
      const cy = first ? window.innerHeight * 0.55 - origin.top : top + h / 2;
      const reach = first ? Math.max(window.innerWidth, window.innerHeight) * 0.55 : Math.max(w, h) * 0.55;
      const n = Math.round(clamp((w * h) / 650, 110, 380));
      for (let j = 0; j < n; j++) {
        let tx = l + Math.random() * w, ty = top + Math.random() * h;
        if (j < n * 0.6) {
          // most of them trace the card's edge
          let q = Math.random() * 2 * (w + h);
          if (q < w) [tx, ty] = [l + q, top];
          else if ((q -= w) < h) [tx, ty] = [l + w, top + q];
          else if ((q -= h) < w) [tx, ty] = [l + q, top + h];
          else [tx, ty] = [l, top + q - w];
        }
        const m: Mote = { cx, cy, r0: 60 + Math.random() * reach, a0: Math.random() * Math.PI * 2, launch: lead + i * step + Math.random() * 170, sx: 0, sy: 0, mx: 0, my: 0, tx, ty, ax: (tx - cx) * 0.05, ay: (ty - cy) * 0.05, size: 1.2 + Math.random() * 2.3, green: Math.random() < 0.3 };
        [m.sx, m.sy] = swirl(m, m.launch);
        const dx = m.tx - m.sx, dy = m.ty - m.sy, d = Math.hypot(dx, dy) || 1, bend = (Math.random() - 0.5) * 320;
        m.mx = (m.sx + m.tx) / 2 - (dy / d) * bend;
        m.my = (m.sy + m.ty) / 2 + (dx / d) * bend;
        motes.push(m);
      }
      return lead + i * step + HOLD;
    });

    const style = getComputedStyle(cards[0]);
    ink = style.color || ink;
    green = style.getPropertyValue("--db-up").trim() || green;
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.className = "db-storm";
      canvas.setAttribute("aria-hidden", "true");
      document.body.appendChild(canvas);
    }
    const start = performance.now();
    gusts.push({ start, end: start + lead + cards.length * step + 170 + FLY + GONE, motes });
    if (!frame) frame = requestAnimationFrame(draw);
    return delays;
  };

  return { add, stop };
}
