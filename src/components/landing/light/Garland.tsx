import { useEffect, useRef, useState } from "react";

/**
 * A pine garland wrapped around the card it is placed in (the card must be `position: relative`).
 *
 * It follows the card's edge, sags in swags along the top and bottom, and carries baubles, pine cones, berries,
 * red bows and a few twinkling lights. Everything is drawn once into a canvas from a fixed random seed, so it looks
 * the same on every load and costs nothing while the page runs. The lights are the only moving part, and they
 * stand still for people who asked for reduced motion.
 */

const PAD = 28; // room around the card for the needles that stick out
const INSET = 8; // the garland's centre line sits this far inside the card's edge, so it hangs only a little over it
const THICK = 25; // thickness of the garland body

type Pt = { x: number; y: number; tx: number; ty: number };

/** Small seeded random generator, so the garland is identical every time. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The route around the card's edge, one point per pixel, with swags along the top and bottom. */
type Piece = { id: number; a: number; b: number; rev: boolean };

function buildRoute(W: number, H: number, r: number) {
  const pts: { x: number; y: number }[] = [];
  // The route is cut into eight pieces (four corners, four sides). The decoration of each piece is generated on its
  // own and measured from its start, so when the card gets taller only the sides get longer and everything else
  // stays exactly the same. Sides are measured from the top.
  const pieces: Piece[] = [];
  const seg = (id: number, rev: boolean, fn: () => void) => {
    const a = pts.length;
    fn();
    pieces.push({ id, a, b: pts.length, rev });
  };
  const line = (x0: number, y0: number, x1: number, y1: number, sag = 0, swags = 1, wave = 0, waveFromEnd = false) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.round(len));
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const v = (u * swags) % 1;
      pts.push({
        x: x0 + (x1 - x0) * u + wave * Math.sin((waveFromEnd ? len - u * len : u * len) * 0.05),
        y: y0 + (y1 - y0) * u + sag * Math.sin(Math.PI * v),
      });
    }
  };
  const arc = (cx: number, cy: number, a0: number, a1: number) => {
    const n = Math.max(2, Math.round(Math.abs(a1 - a0) * r));
    for (let i = 0; i < n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
  };
  const narrow = W < 460; // phones: shallower swags, so they stay clear of the text
  const x0 = PAD + INSET, y0 = PAD + INSET, x1 = PAD + W - INSET, y1 = PAD + H - INSET;
  seg(0, false, () => arc(x0 + r, y0 + r, Math.PI, 1.5 * Math.PI)); // top-left corner
  seg(1, false, () => line(x0 + r, y0, x1 - r, y0, narrow ? 8 : 17, 2)); // top: two swags, sagging down into the card
  seg(2, false, () => arc(x1 - r, y0 + r, 1.5 * Math.PI, 2 * Math.PI)); // top-right corner
  seg(3, false, () => line(x1, y0 + r, x1, y1 - r, 0, 1, 3.2)); // right side, with a gentle wave
  seg(4, false, () => arc(x1 - r, y1 - r, 0, 0.5 * Math.PI)); // bottom-right corner
  seg(5, false, () => line(x1 - r, y1, x0 + r, y1, narrow ? 8 : 13, 2)); // bottom: two swags, hanging below the card
  seg(6, false, () => arc(x0 + r, y1 - r, 0.5 * Math.PI, Math.PI)); // bottom-left corner
  seg(7, true, () => line(x0, y1 - r, x0, y0 + r, 0, 1, 3.2, true)); // left side, measured from the top
  // tangents from the neighbours
  const n = pts.length;
  const route = pts.map((p, i): Pt => {
    const a = pts[(i + n - 3) % n];
    const b = pts[(i + 3) % n];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: p.x, y: p.y, tx: (b.x - a.x) / l, ty: (b.y - a.y) / l };
  });
  return { route, pieces };
}

function drawBow(g: CanvasRenderingContext2D, x: number, y: number, s: number, rot = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(s, s);
  const red = g.createLinearGradient(0, -16, 0, 18);
  red.addColorStop(0, "#ec5560");
  red.addColorStop(0.5, "#c32532");
  red.addColorStop(1, "#7d111c");
  g.lineJoin = "round";

  const tail = (dir: number) => {
    g.beginPath();
    g.moveTo(dir * 2, 2);
    g.quadraticCurveTo(dir * 11, 16, dir * 17, 34);
    g.lineTo(dir * 10.5, 30);
    g.lineTo(dir * 6, 37);
    g.quadraticCurveTo(dir * 2, 20, dir * -1, 5);
    g.closePath();
    g.fillStyle = red;
    g.fill();
    g.strokeStyle = "rgba(70, 6, 14, 0.55)";
    g.lineWidth = 0.9;
    g.stroke();
  };
  tail(-1);
  tail(1);

  const loop = (dir: number) => {
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(dir * 8, -17, dir * 30, -20, dir * 33, -3);
    g.bezierCurveTo(dir * 35, 11, dir * 14, 14, 0, 2.5);
    g.closePath();
    g.fillStyle = red;
    g.fill();
    g.strokeStyle = "rgba(70, 6, 14, 0.6)";
    g.lineWidth = 1;
    g.stroke();
    // folds and a soft highlight on the ribbon
    g.beginPath();
    g.moveTo(dir * 4, -1);
    g.quadraticCurveTo(dir * 16, -9, dir * 27, -3);
    g.strokeStyle = "rgba(60, 4, 12, 0.4)";
    g.lineWidth = 1;
    g.stroke();
    g.beginPath();
    g.moveTo(dir * 7, -9);
    g.quadraticCurveTo(dir * 17, -14, dir * 26, -9);
    g.strokeStyle = "rgba(255, 190, 190, 0.5)";
    g.lineWidth = 1.3;
    g.stroke();
  };
  loop(-1);
  loop(1);

  // knot
  const knot = g.createRadialGradient(-1.5, -2, 0.5, 0, 0, 6);
  knot.addColorStop(0, "#f06a74");
  knot.addColorStop(1, "#8c1320");
  g.fillStyle = knot;
  g.beginPath();
  g.ellipse(0, 0.5, 5.6, 5, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(70, 6, 14, 0.6)";
  g.lineWidth = 0.9;
  g.stroke();
  g.restore();
}

const BALLS = [
  { base: "#c9232f", dark: "#6e0c14", light: "#ff8a8f" }, // red
  { base: "#d9a634", dark: "#7a5612", light: "#fff0b0" }, // gold
  { base: "#2f61b8", dark: "#13295a", light: "#9cc0ff" }, // blue
  { base: "#cfd7e2", dark: "#7b8799", light: "#ffffff" }, // silver
];

function drawBall(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: (typeof BALLS)[number]) {
  // contact shadow on the needles
  g.fillStyle = "rgba(0, 20, 10, 0.35)";
  g.beginPath();
  g.ellipse(x + r * 0.2, y + r * 0.55, r * 0.95, r * 0.8, 0, 0, Math.PI * 2);
  g.fill();
  const body = g.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.1, x, y, r * 1.05);
  body.addColorStop(0, c.light);
  body.addColorStop(0.28, c.base);
  body.addColorStop(1, c.dark);
  g.fillStyle = body;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  // cap
  g.fillStyle = "#d8b25a";
  g.fillRect(x - r * 0.34, y - r - 1.6, r * 0.68, 2.6);
  g.strokeStyle = "#a07a26";
  g.lineWidth = 0.8;
  g.strokeRect(x - r * 0.34, y - r - 1.6, r * 0.68, 2.6);
  // glints
  g.fillStyle = "rgba(255, 255, 255, 0.95)";
  g.beginPath();
  g.ellipse(x - r * 0.36, y - r * 0.4, r * 0.22, r * 0.13, -0.7, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(255, 255, 255, 0.28)";
  g.lineWidth = 1;
  g.beginPath();
  g.arc(x, y, r * 0.78, 0.2, 1.1);
  g.stroke();
}

function drawCone(g: CanvasRenderingContext2D, x: number, y: number, ang: number, s: number) {
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  g.scale(s, s);
  const body = g.createLinearGradient(-6, -8, 7, 9);
  body.addColorStop(0, "#9a6a3a");
  body.addColorStop(1, "#3e2410");
  g.fillStyle = body;
  g.beginPath();
  g.ellipse(0, 0, 6.5, 10.5, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "rgba(30, 15, 5, 0.75)";
  g.lineWidth = 0.9;
  for (let row = -3; row <= 3; row++) {
    for (let col = -1; col <= 1; col++) {
      const cx = col * 4.4 + (row % 2 ? 2.2 : 0);
      const cy = row * 3.1;
      if ((cx * cx) / 42 + (cy * cy) / 110 > 0.95) continue;
      g.beginPath();
      g.arc(cx, cy, 2.6, 0.15 * Math.PI, 0.85 * Math.PI);
      g.stroke();
    }
  }
  g.fillStyle = "rgba(255, 225, 180, 0.3)";
  g.beginPath();
  g.ellipse(-2.4, -3.4, 1.8, 4.2, 0.3, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function paint(canvas: HTMLCanvasElement, W: number, H: number, radius: number, dpr: number) {
  const g = canvas.getContext("2d");
  if (!g) return [] as { x: number; y: number; c: string }[];
  const OW = W + PAD * 2;
  const OH = H + PAD * 2;
  canvas.width = Math.round(OW * dpr);
  canvas.height = Math.round(OH * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, OW, OH);
  g.lineCap = "round";

  const R = rng(1225);
  const route = buildRoute(W, H, Math.max(radius - INSET, 12)).route;
  const N = route.length;

  const trace = () => {
    g.beginPath();
    route.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
  };

  // soft shadow the garland casts on the card
  g.save();
  g.shadowColor = "rgba(48, 56, 100, 0.4)";
  g.shadowBlur = 14;
  g.shadowOffsetY = 7;
  trace();
  g.strokeStyle = "rgba(48, 56, 100, 0.5)";
  g.lineWidth = THICK * 0.7;
  g.stroke();
  g.restore();

  // dark core, so there are no gaps between needles
  trace();
  g.strokeStyle = "#0e2a17";
  g.lineWidth = THICK * 0.6;
  g.stroke();

  // needles, from the dark layer at the back to bright, frosted tips on top
  const layers: { colors: string[]; width: number; reach: number; step: number }[] = [
    { colors: ["#12361e", "#173f23", "#0d2a16"], width: 2.4, reach: 0.62, step: 1.5 },
    { colors: ["#1f5230", "#276037", "#2d6b3c"], width: 2.1, reach: 0.56, step: 1.5 },
    { colors: ["#357a45", "#41874f", "#2c6b3a"], width: 1.7, reach: 0.5, step: 1.9 },
    { colors: ["#66a96a", "#7bb877", "#58a05f"], width: 1.4, reach: 0.44, step: 3 },
  ];
  for (const L of layers) {
    for (let i = 0; i < N; i += L.step) {
      const p = route[Math.floor(i)];
      const base = Math.atan2(p.ty, p.tx);
      for (let k = 0; k < 2; k++) {
        const side = R() < 0.5 ? -1 : 1;
        const a = base + side * (0.3 + R() * 1.15);
        const len = THICK * L.reach * (0.7 + R() * 0.6);
        const off = (R() - 0.5) * THICK * 0.45;
        const sx = p.x - p.ty * off;
        const sy = p.y + p.tx * off;
        g.strokeStyle = L.colors[Math.floor(R() * L.colors.length)];
        g.lineWidth = L.width;
        g.beginPath();
        g.moveTo(sx, sy);
        g.lineTo(sx + Math.cos(a) * len, sy + Math.sin(a) * len);
        g.stroke();
      }
    }
  }

  // frost: tiny white dabs, a little more on the upper side
  for (let i = 0; i < N; i += 2) {
    if (R() > 0.55) continue;
    const p = route[i];
    const a = R() * Math.PI * 2;
    const d = R() * THICK * 0.45;
    const ux = p.x + Math.cos(a) * d;
    const uy = p.y + Math.sin(a) * d - 1.5;
    g.fillStyle = `rgba(255,255,255,${0.35 + R() * 0.5})`;
    g.beginPath();
    g.arc(ux, uy, 0.7 + R() * 1.1, 0, Math.PI * 2);
    g.fill();
  }

  // cones, berries and baubles go on at spaced-out places along the route
  const keepClear: number[] = [];
  const bows: { i: number; s: number; rot: number }[] = [];
  // corners and the middle of each swag run
  const corner = (cx: number, cy: number) => {
    let best = 0, bd = Infinity;
    route.forEach((p, i) => {
      const d = (p.x - cx) ** 2 + (p.y - cy) ** 2;
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  };
  const cxL = PAD + INSET + radius * 0.3, cxR = PAD + W - INSET - radius * 0.3;
  const top = PAD + INSET, bottom = PAD + H - INSET;
  bows.push({ i: corner(cxL, top + radius * 0.3), s: 1.15, rot: -0.28 });
  bows.push({ i: corner(cxR, top + radius * 0.3), s: 1.15, rot: 0.28 });
  bows.push({ i: corner(PAD + W / 2, top), s: 0.95, rot: 0 });
  bows.push({ i: corner(cxR, bottom - radius * 0.3), s: 0.8, rot: 0.2 });
  bows.push({ i: corner(cxL, bottom - radius * 0.3), s: 0.8, rot: -0.2 });
  bows.push({ i: corner(PAD + W / 2, bottom), s: 0.8, rot: 0 });
  bows.forEach((b) => keepClear.push(b.i));
  const nearBow = (i: number) => keepClear.some((k) => Math.min(Math.abs(k - i), N - Math.abs(k - i)) < 30);

  // cones
  for (let i = 40; i < N; i += 120 + Math.floor(R() * 60)) {
    if (nearBow(i)) continue;
    const p = route[i];
    drawCone(g, p.x + p.ty * 3, p.y - p.tx * 3, Math.atan2(p.ty, p.tx) + 1.2 + R() * 0.8, 0.95 + R() * 0.25);
  }
  // berries
  for (let i = 25; i < N; i += 95 + Math.floor(R() * 60)) {
    if (nearBow(i)) continue;
    const p = route[i];
    for (let k = 0; k < 3; k++) {
      const bx = p.x + (R() - 0.5) * 10;
      const by = p.y + (R() - 0.5) * 10;
      const gr = g.createRadialGradient(bx - 1, by - 1, 0.3, bx, by, 3.2);
      gr.addColorStop(0, "#ff8a86");
      gr.addColorStop(1, "#a3121d");
      g.fillStyle = gr;
      g.beginPath();
      g.arc(bx, by, 3, 0, Math.PI * 2);
      g.fill();
    }
  }
  // baubles
  let color = 0;
  for (let i = 18; i < N; i += 52 + Math.floor(R() * 26)) {
    if (nearBow(i)) continue;
    const p = route[i];
    const side = R() < 0.5 ? -1 : 1;
    const r = 5.6 + R() * 2.4;
    drawBall(g, p.x - p.ty * side * 3, p.y + p.tx * side * 3, r, BALLS[color++ % BALLS.length]);
  }

  // bows go on last, so they sit on top
  bows.forEach((b) => drawBow(g, route[b.i].x, route[b.i].y + 3, b.s, b.rot));

  // positions for the twinkling lights
  const lights: { x: number; y: number; c: string }[] = [];
  const LC = ["#fff2b8", "#ffd27a", "#ffb4c0", "#bcd8ff"];
  for (let i = 30, n = 0; i < N; i += 64 + Math.floor(R() * 30), n++) {
    if (nearBow(i)) continue;
    const p = route[i];
    lights.push({ x: p.x + p.ty * (R() - 0.5) * 10, y: p.y - p.tx * (R() - 0.5) * 10, c: LC[n % LC.length] });
  }
  return lights;
}

export function Garland() {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [lights, setLights] = useState<{ x: number; y: number; c: string }[]>([]);

  useEffect(() => {
    const el = box.current;
    const flat = cv.current;
    const card = el?.parentElement;
    if (!el || !flat || !card) return;

    type Live = { destroy(): void; retire?(): void };
    let handle: Live | null = null;
    let gen = 0;
    let started = false;
    let raf = 0;
    let timer = 0;
    let lastW = 0;
    let lastH = 0;

    const drawFlat = (W: number, H: number, radius: number) => {
      el.style.width = `${W + PAD * 2}px`;
      el.style.height = `${H + PAD * 2}px`;
      flat.style.display = "block";
      setLights(paint(flat, W, H, Math.max(radius, 12), Math.min(2, window.devicePixelRatio || 1)));
    };

    // The garland that is on screen stays until the next one is ready, then they cross-fade. So when the card
    // changes size (Monthly / Yearly swaps its text) the garland never blinks out and rebuilds in front of you.
    const draw = async () => {
      const mine = ++gen;
      const W = card.clientWidth;
      const H = card.clientHeight;
      if (W < 120 || H < 120) return;
      lastW = W;
      lastH = H;
      const radius = Math.min(parseFloat(getComputedStyle(card).borderTopLeftRadius) || 28, W / 3, H / 3);

      // phones with little power, and anyone with the lite mode on, get the light flat version
      const lite = document.documentElement.classList.contains("perf-lite") || (navigator.hardwareConcurrency || 4) <= 2;
      if (lite) return drawFlat(W, H, radius);
      try {
        const { createGarland3D } = await import("./garland3d");
        if (mine !== gen) return;
        const built = buildRoute(W, H, Math.max(radius - INSET, 12));
        const h = await createGarland3D({
          host: el,
          route: built.route,
          pieces: built.pieces,
          OW: W + PAD * 2,
          OH: H + PAD * 2,
          dpr: Math.min(2, window.devicePixelRatio || 1),
          narrow: W < 460,
          onLost: () => {
            if (handle === h) {
              handle = null;
              h.destroy();
              drawFlat(W, H, radius);
            }
          },
        });
        if (mine !== gen) {
          h.destroy();
          return;
        }
        const old = handle;
        handle = h;
        flat.style.display = "none";
        el.style.width = `${W + PAD * 2}px`;
        el.style.height = `${H + PAD * 2}px`;
        setLights(h.lights);
        old?.retire?.();
        if (old && !old.retire) old.destroy();
      } catch (e) {
        console.warn("[garland] falling back to the flat garland", e);
        if (mine === gen) {
          handle?.destroy();
          handle = null;
          drawFlat(W, H, radius);
        }
      }
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    };

    // build it only when the card is close to the screen, so it never slows down the first load
    const io = new IntersectionObserver(
      (entries) => {
        if (started || !entries.some((e) => e.isIntersecting)) return;
        started = true;
        schedule();
      },
      { rootMargin: "700px 0px" },
    );
    io.observe(card);
    const ro = new ResizeObserver(() => {
      if (!started) return;
      if (Math.abs(card.clientWidth - lastW) < 2 && Math.abs(card.clientHeight - lastH) < 2) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(schedule, 220); // wait until the card has stopped moving
    });
    ro.observe(card);
    return () => {
      gen++;
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      io.disconnect();
      ro.disconnect();
      handle?.destroy();
    };
  }, []);

  return (
    <div ref={box} aria-hidden className="es-garland" style={{ position: "absolute", left: -PAD, top: -PAD, pointerEvents: "none", zIndex: 4 }}>
      <style>{`
        @keyframes es-gl-twinkle { 0%, 100% { opacity: .15; transform: scale(.7); } 50% { opacity: .95; transform: scale(1.2); } }
        @media (prefers-reduced-motion: reduce) { .es-gl-light { animation: none !important; opacity: .6 !important; } }
      `}</style>
      <canvas ref={cv} style={{ display: "none", width: "100%", height: "100%" }} />
      {lights.map((l, i) => (
        <span
          key={i}
          className="es-gl-light"
          style={{
            position: "absolute",
            left: l.x - 9,
            top: l.y - 9,
            width: 18,
            height: 18,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${l.c} 0%, ${l.c}aa 28%, ${l.c}00 70%)`,
            mixBlendMode: "screen",
            animation: `es-gl-twinkle ${2.4 + (i % 5) * 0.5}s ease-in-out ${(i * 0.41) % 2.6}s infinite`,
          }}
        />
      ))}
    </div>
  );
}
