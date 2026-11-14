import { useEffect, useRef } from "react";

/**
 * "Ridge field" — the Trade Sentinel hero backdrop.
 * A stack of fine price-contours rolling toward the viewer, each one occluding the one behind it, with a slow
 * champagne "scan" travelling across them (the sentinel watching the market). The cursor lifts the terrain.
 *
 * Pure 2D canvas, no libraries. Pauses off-screen / on hidden tab, renders one still frame for reduced motion.
 */
type Props = {
  /** phase offset so two instances never look identical */
  seed?: number;
  /** 0..1 overall height of the terrain */
  amp?: number;
  /** where the horizon sits, as a fraction of the canvas height (lower = more empty space on top) */
  horizon?: number;
  /** multiplies stroke brightness */
  glow?: number;
  className?: string;
};

const BG = "#050505";

export function RidgeField({ seed = 0, amp = 1, horizon = 0.4, glow = 1, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let w = 0, h = 0, dpr = 1;
    let rows = 56;
    let step = 6;
    let raf = 0;
    let visible = true;
    let running = false;
    const mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999, on: 0, ton: 0 };
    const t0 = performance.now();

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      w = Math.max(1, Math.round(r.width));
      h = Math.max(1, Math.round(r.height));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const small = w < 700;
      rows = small ? 38 : 58;
      step = small ? 7 : 5;
    };

    const draw = (now: number) => {
      const T = reduce ? 6 + seed : (now - t0) / 1000 + seed * 7;
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, w, h);

      // soft ambient light behind the ridges
      const amb = ctx.createRadialGradient(w * 0.7, h * 0.62, 0, w * 0.7, h * 0.62, Math.max(w, h) * 0.7);
      amb.addColorStop(0, "rgba(214,190,140,0.075)");
      amb.addColorStop(0.5, "rgba(255,255,255,0.018)");
      amb.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = amb;
      ctx.fillRect(0, 0, w, h);

      // mouse easing
      mouse.x += (mouse.tx - mouse.x) * 0.08;
      mouse.y += (mouse.ty - mouse.y) * 0.08;
      mouse.on += (mouse.ton - mouse.on) * 0.06;

      // the scan: a slow sweep of light across the ridges, plus a faint static sheen
      const cycle = 11;
      const ph = ((T % cycle) / cycle);
      const beamX = -0.25 * w + ph * 1.5 * w;
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      const stops = 14;
      for (let s = 0; s <= stops; s++) {
        const x = (s / stops) * w;
        const d = (x - beamX) / (w * 0.16);
        const beam = Math.exp(-d * d);
        const base = 0.46 + 0.12 * Math.sin((s / stops) * 3.1 + seed);
        const r = Math.round(240 + beam * 0);
        const g = Math.round(236 - beam * 22);
        const b = Math.round(226 - beam * 80);
        const a = Math.min(1, (base + beam * 0.66) * glow);
        grad.addColorStop(s / stops, `rgba(${r},${g},${b},${a.toFixed(3)})`);
      }

      const top = h * horizon;
      const bottom = h * 1.04;
      const span = bottom - top;
      const cols = Math.ceil(w / step) + 1;
      const mxn = mouse.x, myn = mouse.y;
      const lift = h * 0.07 * mouse.on;

      ctx.lineJoin = "round";
      ctx.lineCap = "round";

      for (let i = 0; i < rows; i++) {
        const t = i / (rows - 1); // 0 = far, 1 = near
        const depth = Math.pow(t, 1.55);
        const baseY = top + depth * span;
        const scale = (0.22 + 0.78 * depth) * amp * h * 0.52;

        const line = new Path2D();
        for (let c = 0; c < cols; c++) {
          const x = c * step;
          const u = x / w;
          // envelope: terrain builds toward the right, calm on the left where the headline lives
          const env = 0.1 + 0.9 * Math.exp(-Math.pow((u - 0.72) / 0.34, 2)) + 0.12 * Math.sin(u * 5 + 1);
          // flowing ridged noise; phase advances with row index so the terrain rolls toward the viewer
          const f = i * 0.145 - T * 0.34 + seed;
          const a = Math.sin(u * 7.2 + f * 1.0);
          const b = Math.sin(u * 15.5 - f * 1.7 + 1.3);
          const d = Math.sin(u * 3.1 + f * 0.55 + 2.4);
          let n = 0.5 + 0.5 * (0.55 * a + 0.28 * b + 0.45 * d) / 1.28;
          n = Math.pow(n, 1.9);
          let y = baseY - n * env * scale;

          if (lift > 0.01) {
            const dx = (x - mxn) / (w * 0.13);
            const dy = (baseY - myn) / (h * 0.22);
            y -= lift * Math.exp(-(dx * dx + dy * dy));
          }
          if (c === 0) line.moveTo(x, y);
          else line.lineTo(x, y);
        }
        // close below so this ridge hides the ones behind it
        const body = new Path2D(line);
        body.lineTo(w + step, h + 4);
        body.lineTo(0, h + 4);
        body.closePath();
        ctx.fillStyle = BG;
        ctx.fill(body);

        // the contour itself: nearer = brighter, far = whisper
        ctx.globalAlpha = 0.16 + 0.84 * Math.pow(t, 0.8);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 0.55 + 0.75 * t;
        ctx.stroke(line);
        ctx.globalAlpha = 1;
      }

      // vignette
      const vg = ctx.createRadialGradient(w * 0.5, h * 0.55, h * 0.25, w * 0.5, h * 0.55, Math.max(w, h) * 0.78);
      vg.addColorStop(0, "rgba(5,5,5,0)");
      vg.addColorStop(1, "rgba(5,5,5,0.75)");
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);
    };

    const loop = (now: number) => {
      if (!running) return;
      draw(now);
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (running || reduce) return;
      running = true;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    resize();
    draw(performance.now());

    const ro = new ResizeObserver(() => {
      resize();
      draw(performance.now());
    });
    ro.observe(canvas);

    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting;
        if (visible && !document.hidden) start();
        else stop();
      },
      { threshold: 0 },
    );
    io.observe(canvas);

    const onVis = () => {
      if (document.hidden) stop();
      else if (visible) start();
    };
    document.addEventListener("visibilitychange", onVis);

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      mouse.tx = e.clientX - r.left;
      mouse.ty = e.clientY - r.top;
      mouse.ton = e.clientY >= r.top && e.clientY <= r.bottom ? 1 : 0;
      if (mouse.x < -1000) { mouse.x = mouse.tx; mouse.y = mouse.ty; }
    };
    const onLeave = () => { mouse.ton = 0; };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, [seed, amp, horizon, glow]);

  return <canvas ref={ref} className={className} aria-hidden style={{ display: "block", width: "100%", height: "100%" }} />;
}
