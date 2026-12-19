/**
 * Icicles hanging from the landing nav.
 *
 * Data is generated from a fixed seed, so the server render and the browser agree (no hydration mismatch).
 * `attachIcicles` adds the behaviour: pointer parallax, press-to-drop physics, shattering, and regrowth.
 */

export interface Ice { id: number; x: number; w: number; h: number; sk: number; fx: 1 | -1; drip: boolean; dd: number; d: string; hl: string; hl2: string; sh: string; rip: string }

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}


/** Smooth closed/open curve through points (Catmull-Rom converted to cubic Béziers). */
function curve(pts: [number, number][], move = true): string {
  const f = (n: number) => n.toFixed(2);
  let d = move ? `M${f(pts[0][0])} ${f(pts[0][1])}` : "";
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}

const YS = [0, 14, 30, 48, 64, 78, 90, 100];
const HW = [11.2, 10.4, 8.9, 6.9, 4.8, 3.0, 1.4, 0];

/** One organic icicle in a 24 x 100 box: its own bend, bumps, highlight lines and growth rings. */
function shape(r: () => number) {
  const bend = (r() - 0.5) * 5;
  const cx = (y: number) => 12 + bend * Math.pow(y / 100, 1.6);
  const hw = HW.map((w, i) => (i === 0 || i === HW.length - 1 ? w : Math.max(0.6, w + (r() - 0.5) * 1.3)));
  const L: [number, number][] = YS.map((y, i) => [cx(y) - hw[i], y]);
  const R: [number, number][] = YS.map((y, i) => [cx(y) + hw[i], y]).reverse() as [number, number][];
  const d = curve(L) + curve(R, false).replace(/^/, " L" + R[0][0].toFixed(2) + " " + R[0][1].toFixed(2)) + " Z";
  const at = (y: number) => {
    let i = 0;
    while (i < YS.length - 2 && YS[i + 1] < y) i++;
    const t = (y - YS[i]) / (YS[i + 1] - YS[i]);
    return { c: cx(y), w: hw[i] + (hw[i + 1] - hw[i]) * t };
  };
  const line = (k: number, y0: number, y1: number, n = 6) => curve(Array.from({ length: n }, (_, j) => { const y = y0 + ((y1 - y0) * j) / (n - 1); const a = at(y); return [a.c + a.w * k, y] as [number, number]; }));
  let rip = "";
  for (const y of [22 + r() * 6, 40 + r() * 6, 58 + r() * 6]) {
    const a = at(y);
    rip += `M${(a.c - a.w * 0.86).toFixed(2)} ${y.toFixed(2)} Q${a.c.toFixed(2)} ${(y + 3).toFixed(2)} ${(a.c + a.w * 0.86).toFixed(2)} ${y.toFixed(2)} `;
  }
  return { d, hl: line(-0.55, 3, 82), hl2: line(-0.2, 4, 88), sh: line(0.6, 6, 80), rip };
}

export const ICES: Ice[] = (() => {
  const r = mulberry32(2026);
  const n = 21;
  const out: Ice[] = [];
  for (let i = 0; i < n; i++) {
    const x = 2 + (i + (r() - 0.5) * 0.62) * (96 / (n - 1));
    const big = r() > 0.7;
    out.push({
      id: i,
      x: Math.min(98, Math.max(2, x)),
      w: big ? 20 + r() * 7 : 11 + r() * 8,
      h: big ? 58 + r() * 28 : 22 + r() * 30,
      sk: (r() - 0.5) * 7,
      fx: r() > 0.5 ? 1 : -1,
      drip: r() > 0.68,
      dd: r() * 5,
      ...shape(r),
    });
  }
  return out;
})();


type Body = {
  n: HTMLElement; kind: "ice" | "shard";
  x: number; y: number; vx: number; vy: number; r: number; vr: number;
  tip: number; floor: number; bounces: number; age: number; life: number;
};

const G = 2600;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export function attachIcicles(root: HTMLElement): () => void {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Fixed layer for shards. It lives on <body>: the nav has a backdrop-filter, which would turn "fixed" into "relative to the nav".
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:70";
  document.body.appendChild(layer);

  const bodies: Body[] = [];
  const timers: number[] = [];
  let raf = 0;
  let last = 0;
  let pRaf = 0;

  const SHAPES = [
    "polygon(50% 0, 100% 100%, 0 100%)",
    "polygon(18% 0, 100% 28%, 72% 100%, 0 72%)",
    "polygon(40% 0, 100% 60%, 55% 100%, 0 45%)",
    "polygon(0 0, 100% 40%, 35% 100%)",
  ];

  const spawnShard = (cx: number, cy: number, big: boolean) => {
    const n = document.createElement("i");
    n.className = "es-ice-shard";
    const w = big ? rnd(8, 15) : rnd(3, 7);
    const h = big ? rnd(9, 19) : rnd(3, 8);
    n.style.width = `${w}px`;
    n.style.height = `${h}px`;
    n.style.clipPath = SHAPES[(Math.random() * SHAPES.length) | 0];
    layer.appendChild(n);
    const ang = rnd(-Math.PI * 0.92, -Math.PI * 0.08);
    const sp = big ? rnd(160, 430) : rnd(200, 560);
    bodies.push({
      n, kind: "shard", x: cx, y: cy, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
      r: rnd(0, 360), vr: rnd(-720, 720), tip: 0, floor: window.innerHeight - 4,
      bounces: 0, age: 0, life: rnd(1.0, 1.7),
    });
  };

  const impact = (cx: number, floor: number, w: number) => {
    const ring = document.createElement("i");
    ring.className = "es-ice-ring";
    ring.style.left = `${cx}px`;
    ring.style.top = `${floor}px`;
    layer.appendChild(ring);
    window.setTimeout(() => ring.remove(), 700);
    const big = 6 + Math.round(w / 6);
    for (let i = 0; i < big; i++) spawnShard(cx + rnd(-6, 6), floor - 2, true);
    for (let i = 0; i < 12; i++) spawnShard(cx + rnd(-8, 8), floor - 2, false);
  };

  const tick = (now: number) => {
    const dt = Math.min(0.034, (now - last) / 1000 || 0.016);
    last = now;
    for (let i = bodies.length - 1; i >= 0; i--) {
      const b = bodies[i];
      b.age += dt;
      b.vy += G * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.r += b.vr * dt;
      if (b.kind === "ice") {
        if (b.tip + b.y >= b.floor) {
          const rect = b.n.dataset.cx ? Number(b.n.dataset.cx) : 0;
          impact(rect + b.x, b.floor, Number(b.n.dataset.w || 14));
          b.n.dataset.state = "gone";
          b.n.style.transform = "";
          bodies.splice(i, 1);
          const t = window.setTimeout(() => {
            b.n.dataset.state = "regrow";
            const t2 = window.setTimeout(() => { delete b.n.dataset.state; }, 1900);
            timers.push(t2);
          }, rnd(5200, 8200));
          timers.push(t);
          continue;
        }
        b.n.style.transform = `translate3d(${b.x}px, ${b.y}px, 0) rotate(${b.r}deg)`;
      } else {
        if (b.y >= b.floor) {
          b.y = b.floor;
          if (b.bounces < 2) { b.vy *= -0.3; b.vx *= 0.7; b.vr *= 0.6; b.bounces++; }
          else { b.vy = 0; b.vx *= 0.86; b.vr *= 0.8; }
        }
        const fade = b.life - b.age < 0.45 ? Math.max(0, (b.life - b.age) / 0.45) : 1;
        b.n.style.transform = `translate3d(${b.x}px, ${b.y}px, 0) rotate(${b.r}deg)`;
        b.n.style.opacity = String(fade);
        if (b.age >= b.life) { b.n.remove(); bodies.splice(i, 1); }
      }
    }
    raf = bodies.length ? requestAnimationFrame(tick) : 0;
  };

  const drop = (n: HTMLElement) => {
    if (n.dataset.state) return;
    if (reduce) {
      n.dataset.state = "gone";
      timers.push(window.setTimeout(() => { n.dataset.state = "regrow"; timers.push(window.setTimeout(() => { delete n.dataset.state; }, 1900)); }, 4500));
      return;
    }
    const rect = n.getBoundingClientRect();
    n.dataset.state = "fall";
    n.dataset.cx = String(rect.left + rect.width / 2);
    n.dataset.w = String(rect.width);
    bodies.push({
      n, kind: "ice", x: 0, y: 0, vx: rnd(-26, 26), vy: rnd(20, 70), r: 0, vr: rnd(-26, 26),
      tip: rect.bottom, floor: window.innerHeight - 6, bounces: 0, age: 0, life: 99,
    });
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  };

  const onDown = (e: PointerEvent) => {
    const t = (e.target as HTMLElement | null)?.closest<HTMLElement>(".es-ice-i");
    if (!t || !root.contains(t)) return;
    e.preventDefault();
    drop(t);
  };

  // 3D parallax: every icicle turns slightly towards the pointer.
  const onMove = (e: PointerEvent) => {
    if (pRaf) return;
    pRaf = requestAnimationFrame(() => {
      pRaf = 0;
      const px = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      root.style.setProperty("--px", px.toFixed(3));
    });
  };

  root.addEventListener("pointerdown", onDown);
  if (!reduce) window.addEventListener("pointermove", onMove, { passive: true });

  return () => {
    root.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointermove", onMove);
    if (raf) cancelAnimationFrame(raf);
    if (pRaf) cancelAnimationFrame(pRaf);
    timers.forEach((t) => window.clearTimeout(t));
    layer.remove();
    root.querySelectorAll<HTMLElement>(".es-ice-i").forEach((n) => { delete n.dataset.state; n.style.transform = ""; });
  };
}
