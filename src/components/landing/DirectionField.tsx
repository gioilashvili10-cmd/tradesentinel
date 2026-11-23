import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./hooks";

/**
 * Hero artwork: a field of velocity vectors.
 *
 * Every tick is one tiny vector — its angle is its direction, its length and brightness its speed. The whole field
 * slowly turns like a tide, a soft band of "speed" drifts across it, and near the cursor the vectors lean toward it
 * (speed means nothing until something gives it a direction). Plain 2D canvas, quiet by design; the edges dissolve
 * into the page through a CSS mask, so there is no frame.
 */

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export function DirectionField({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const still = prefersReducedMotion();
    const coarse = window.matchMedia?.("(hover: none)").matches ?? false;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = 1, H = 1, gap = 40;
    type Cell = { x: number; y: number; k: number };
    let cells: Cell[] = [];
    let t0 = performance.now(), raf = 0, visible = true, running = false;
    let px = 0.5, py = 0.5, tx = 0.5, ty = 0.5, hover = 0; // pointer in 0..1 of the canvas, smoothed

    const build = () => {
      const r = canvas.getBoundingClientRect();
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      gap = W < 700 ? 34 : W < 1200 ? 42 : 50;
      cells = [];
      const rows = Math.ceil(H / (gap * 0.866)) + 2;
      const cols = Math.ceil(W / gap) + 2;
      for (let j = -1; j < rows; j++)
        for (let i = -1; i < cols; i++) {
          const x = i * gap + (j & 1 ? gap / 2 : 0), y = j * gap * 0.866;
          cells.push({ x, y, k: Math.hypot(x - W / 2, y - H / 2) });
        }
    };
    build();
    const ro = new ResizeObserver(build); ro.observe(canvas);

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      tx = (e.clientX - r.left) / r.width; ty = (e.clientY - r.top) / r.height;
    };
    if (!coarse) window.addEventListener("pointermove", onMove, { passive: true });

    const LEVELS = 7;
    const draw = (now: number) => {
      const t = still ? 6 : (now - t0) / 1000;
      const k = 0.06;
      px += (tx - px) * k; py += (ty - py) * k;
      const near = !coarse && tx >= -0.05 && tx <= 1.05 && ty >= -0.05 && ty <= 1.05;
      hover += ((near ? 1 : 0) - hover) * 0.04;
      const mx = px * W, my = py * H;
      const intro = still ? 1 : smooth(0, 3.4, t);
      const reach = (Math.hypot(W, H) / 2) * 1.15 * intro;
      const sig2 = 2 * 240 * 240;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = "round";

      const buckets: number[][] = Array.from({ length: LEVELS }, () => []);
      const dots: number[][] = Array.from({ length: LEVELS }, () => []);
      for (const c of cells) {
        // the tide: a few slow, overlapping waves give every vector its direction
        let a = 1.5 * Math.sin(c.x * 0.0021 + t * 0.07) + 1.25 * Math.cos(c.y * 0.0027 - t * 0.055) + 0.8 * Math.sin((c.x + c.y) * 0.0011 + t * 0.04);
        // near the cursor the vectors lean toward it
        let lean = 0;
        if (hover > 0.01) {
          const dx = mx - c.x, dy = my - c.y, d2 = dx * dx + dy * dy;
          lean = Math.exp(-d2 / sig2) * hover;
          if (lean > 0.002) {
            const target = Math.atan2(dy, dx);
            let da = target - a; da = Math.atan2(Math.sin(da), Math.cos(da));
            a += da * lean * 0.9;
          }
        }
        // the band of speed that drifts across the field
        const ph = (c.x * 0.00085 + c.y * 0.00055) - t * 0.045;
        const band = Math.pow(0.5 + 0.5 * Math.sin(ph * Math.PI * 2), 3);
        const speed = 0.35 + 0.65 * band + lean * 0.5;
        const len = (6 + 11 * speed) * (still ? 1 : 0.9 + 0.1 * Math.sin(t * 0.5 + c.x * 0.01));
        // fade in from the centre, and keep the middle quiet so the headline stays readable
        const reveal = smooth(c.k - 140, c.k, reach);
        const quiet = 0.12 + 0.88 * smooth(150, 470, Math.hypot(c.x - W / 2, (c.y - H * 0.47) * 1.6));
        const alpha = (0.07 + 0.5 * speed * speed + lean * 0.35) * reveal * quiet;
        const lv = Math.min(LEVELS - 1, Math.floor(alpha * 11));
        if (lv < 1) continue;
        const ca = Math.cos(a), sa = Math.sin(a), h = len / 2;
        buckets[lv].push(c.x - ca * h, c.y - sa * h, c.x + ca * h, c.y + sa * h);
        dots[lv].push(c.x + ca * h, c.y + sa * h);
      }
      for (let lv = 1; lv < LEVELS; lv++) {
        const b = buckets[lv];
        if (!b.length) continue;
        const al = Math.min(0.9, lv / 8.2);
        ctx.strokeStyle = `rgba(241,239,233,${al.toFixed(3)})`;
        ctx.fillStyle = ctx.strokeStyle;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i < b.length; i += 4) { ctx.moveTo(b[i], b[i + 1]); ctx.lineTo(b[i + 2], b[i + 3]); }
        ctx.stroke();
        // the head of each vector
        const d = dots[lv];
        ctx.beginPath();
        for (let i = 0; i < d.length; i += 2) { ctx.moveTo(d[i] + 1.1, d[i + 1]); ctx.arc(d[i], d[i + 1], 1.1, 0, Math.PI * 2); }
        ctx.fill();
      }
    };

    const loop = (now: number) => { raf = requestAnimationFrame(loop); draw(now); };
    const start = () => { if (still) { draw(performance.now()); return; } if (running || !visible || document.hidden) return; running = true; t0 = performance.now() - (t0 ? 0 : 0); raf = requestAnimationFrame(loop); };
    const stop = () => { running = false; cancelAnimationFrame(raf); };
    const io = new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); visible ? start() : stop(); }, { threshold: 0 });
    io.observe(canvas);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);
    start();
    return () => { stop(); io.disconnect(); ro.disconnect(); window.removeEventListener("pointermove", onMove); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  return <canvas ref={ref} className={`lp-field ${className}`} aria-hidden />;
}
