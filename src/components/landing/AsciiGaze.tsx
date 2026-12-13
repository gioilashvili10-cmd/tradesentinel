import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./hooks";

/**
 * Hero artwork: "the Sentinel's gaze", drawn as an ordered-dither raster that shimmers.
 *
 * A watching eye is painted in code on a tiny canvas (one pixel per cell of the final grid). Each cell's brightness
 * (after a contrast boost) is then rendered as a 3x3 Bayer dither block, so tones are built from little squares.
 * Motion is kept slow and eased: a gentle wave of shimmer travels across the grid, every cell breathes on its own
 * phase, and a few cells swell into soft sparkles (smoothstep in and out, never a hard flicker). The pupil follows the
 * pointer (or wanders when there is none) and the eye blinks now and then. Plain Canvas2D, no image file.
 */

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Stable pseudo-random number in [0, 1) for an integer pair. */
function hash(i: number, j: number, salt = 0): number {
  let n = (Math.imul(i + 1, 374761393) + Math.imul(j + 1, 668265263) + Math.imul(salt + 1, 2246822519)) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// 3x3 Bayer matrix, as thresholds in 0..1
const BAYER = [[0, 7, 3], [6, 5, 2], [4, 1, 8]].map((row) => row.map((v) => (v + 0.5) / 9));
// 4x4 Bayer, used for the photo: one decision per cell, so mid tones become the checkerboard of the original
const BAYER4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]].map((row) => row.map((v) => (v + 0.5) / 16));

// Look (the values of the reference recipe: dither, cell 9, contrast 158, shimmer, speed 100, intensity 60)
const CONTRAST = 1.58;
const SHIMMER = 0.6;       // animIntensity
const SPEED = 1;           // animSpeed (1 = 100)
const INK = [241, 239, 233]; // the landing page's ink colour
// Tone of the photo: it is the finished effect rebuilt as a picture, so its brightness is used almost as it is (a light lift only)
const TONE_G = 0.92, TONE_K = 1.08;

/**
 * `photo`: optional image URL. With it the picture is dithered in its own colours; without it (or while it loads) the painted eye is used.
 * `plain`: show the photo exactly as the reference does, covering the whole canvas (face left of centre, the streak across the eyes),
 * with nothing laid over it. Without it the head is centred above the headline and the middle is kept calm.
 */
export function AsciiGaze({ className = "", photo, plain = false }: { className?: string; photo?: string; plain?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const canvasCtx: CanvasRenderingContext2D = ctx;
    const still = prefersReducedMotion();
    const coarse = window.matchMedia?.("(hover: none)").matches ?? false;

    const src = document.createElement("canvas");              // the painted eye, one pixel per cell
    const sctx = src.getContext("2d", { willReadFrequently: true });
    const dith = document.createElement("canvas");             // the dither, three pixels per cell
    const dctx = dith.getContext("2d");
    if (!sctx || !dctx) return;
    const sourceCtx: CanvasRenderingContext2D = sctx;
    const ditherCtx: CanvasRenderingContext2D = dctx;

    // a soft round glow used for the sparkles
    const glow = document.createElement("canvas");
    glow.width = glow.height = 64;
    {
      const g = glow.getContext("2d")!;
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, "rgba(255,255,255,0.9)");
      grad.addColorStop(0.25, "rgba(255,255,255,0.32)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    }

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = 1, H = 1, cell = 9, cols = 1, rows = 1, S = 3;
    let h1 = new Float32Array(0), h2 = new Float32Array(0);
    let img: ImageData | null = null;
    let raf = 0, visible = true, running = false, lastDraw = 0;
    let tx = 0, ty = 0, gx = 0, gy = 0, haveMouse = false; // gaze: target and smoothed, each -1..1
    let nextBlink = 2.4, blinkStart = -10;
    let pic: HTMLImageElement | null = null;
    if (photo) { const im = new Image(); im.onload = () => { pic = im; }; im.src = photo; }
    const t0 = performance.now();

    const build = () => {
      const r = canvas.getBoundingClientRect();
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      // the photo is rendered with small cells so the face reads; the painted eye can stay chunkier
      if (photo && !plain) {
        // each cell is a small square dot with a gap (3 of 4 sub-pixels); the cell is a whole multiple of 4 device pixels so every dot is identical
        const want = W < 700 ? 4 : Math.min(6, Math.max(4, Math.round(W / 380)));
        S = 4;
        cell = Math.max(4, Math.round((want * dpr) / 4) * 4) / dpr;
      } else { S = 3; cell = W < 700 ? 7 : 9; }
      cols = Math.max(8, Math.ceil(W / cell)); rows = Math.max(8, Math.ceil(H / cell));
      src.width = cols; src.height = rows;
      dith.width = cols * S; dith.height = rows * S;
      img = dctx.createImageData(cols * S, rows * S);
      h1 = new Float32Array(cols * rows); h2 = new Float32Array(cols * rows);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { h1[j * cols + i] = hash(i, j, 1); h2[j * cols + i] = hash(i, j, 2); }
      draw(performance.now());
    };

    const g = (v: number, a = 1) => { const n = Math.round(clamp01(v) * 255); return `rgba(${n},${n},${n},${a})`; };

    /** Paint the eye into the small canvas. `open` 0..1 is the eyelid, (gx, gy) the gaze. */
    /** The photo, covering the grid, with a very small drift against the gaze. */
    const paintPhoto = (im: HTMLImageElement) => {
      const c = sctx, w = cols, h = rows;
      c.globalCompositeOperation = "source-over";
      c.fillStyle = "#000"; c.fillRect(0, 0, w, h);
      // The eyes (and the streak across them) are the point, so they are placed first: centred, in the clear band between
      // the nav and the headline. The rest of the face then runs down behind the headline, dimmed.
      if (plain) {
        // cover, like drawing the photo into a canvas of the target size; on tall screens the crop keeps the eyes and the streak in view
        const kc = Math.max(w / im.width, h / im.height);
        const cw = im.width * kc, ch = im.height * kc;
        const ox = cw > w ? Math.min(0, Math.max(w - cw, w * 0.4 - 0.34 * cw)) : (w - cw) / 2;
        c.drawImage(im, ox - gx * w * 0.01, (h - ch) / 2 - gy * h * 0.01, cw, ch);
        return;
      }
      const portrait = w < h * 0.9;
      // The whole head, centred sideways: the eyes sit in the clear band above the headline (the headline is centred in the hero),
      // and the rest of the face runs down behind it.
      const k = portrait ? (w * 2.2) / im.width : (h * 0.9) / im.height;
      const dw = im.width * k, dh = im.height * k;
      const AX = 0.36, AY = 0.38; // the point between the eyes, as a fraction of the picture
      const tx = w * 0.5 - gx * w * 0.012, ty = h * (portrait ? 0.27 : 0.215) - gy * h * 0.012;
      c.drawImage(im, tx - AX * dw, ty - AY * dh, dw, dh);
      // keep the middle calm so the headline reads over the face
      c.save();
      c.translate(w / 2, h * 0.54); c.scale(1, 0.34);
      const sh = c.createRadialGradient(0, 0, 0, 0, 0, w * 0.34);
      sh.addColorStop(0, "rgba(0,0,0,0.2)"); sh.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = sh; c.fillRect(-w, -w * 3, w * 2, w * 6);
      c.restore();
    };

    const paintEye = (T: number, open: number) => {
      if (pic) { paintPhoto(pic); return; }
      const c = sctx, w = cols, h = rows;
      c.globalCompositeOperation = "source-over";
      c.fillStyle = "#000"; c.fillRect(0, 0, w, h);

      const cx = w / 2, cy = h * 0.47;
      const ew = Math.min(w * (w < h ? 0.96 : 0.84), h * 1.5);           // eye width
      const eh = ew * 0.19 * Math.max(0.04, open);      // half height of the almond
      const half = ew / 2;

      // corona: thin rays that breathe slowly around the eye
      c.lineCap = "round";
      const N = 44;
      for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2 + 0.07;
        const n = (0.5 + 0.5 * Math.sin(T * 0.7 * SPEED + k * 2.3)) * (0.5 + 0.5 * Math.sin(T * 0.37 * SPEED + k * 0.77));
        const len = ew * (0.03 + 0.14 * n);
        const sx = cx + Math.cos(a) * half * 1.06, sy = cy + Math.sin(a) * ew * 0.19 * 1.6;
        c.strokeStyle = g(1, 0.14 + 0.34 * n);
        c.lineWidth = 0.7;
        c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + Math.cos(a) * len, sy + Math.sin(a) * len * 0.8); c.stroke();
      }

      const almond = () => {
        c.beginPath();
        c.moveTo(cx - half, cy);
        c.quadraticCurveTo(cx, cy - eh * 2, cx + half, cy);
        c.quadraticCurveTo(cx, cy + eh * 1.75, cx - half, cy);
        c.closePath();
      };

      // glow behind the lid
      almond(); c.strokeStyle = g(1, 0.1); c.lineWidth = 3.5; c.stroke();

      c.save();
      almond(); c.clip();

      // sclera: dark, a touch lighter in the middle
      const sg = c.createRadialGradient(cx, cy, 0, cx, cy, half);
      sg.addColorStop(0, g(0.3)); sg.addColorStop(1, g(0.06));
      c.fillStyle = sg; c.fillRect(0, 0, w, h);

      // iris (follows the gaze)
      const R = ew * 0.19 * 0.98;                        // iris radius (the almond at full height is ~0.19 ew)
      const ix = cx + gx * half * 0.2, iy = cy + gy * ew * 0.045;
      const breathe = 1 + 0.05 * Math.sin(T * 0.8 * SPEED);
      const pupil = R * 0.4 * breathe;
      const ig = c.createRadialGradient(ix, iy, pupil * 0.9, ix, iy, R);
      ig.addColorStop(0, g(0.5)); ig.addColorStop(0.45, g(0.74)); ig.addColorStop(0.8, g(0.42)); ig.addColorStop(0.94, g(0.2)); ig.addColorStop(1, g(0.05));
      c.fillStyle = ig; c.beginPath(); c.arc(ix, iy, R, 0, Math.PI * 2); c.fill();
      // fibres
      for (let k = 0; k < 96; k++) {
        const a = (k / 96) * Math.PI * 2 + hash(k, 3) * 0.05;
        const r0 = pupil * (1.05 + hash(k, 4) * 0.2), r1 = R * (0.62 + hash(k, 5) * 0.34);
        c.strokeStyle = g(0.35 + 0.65 * hash(k, 6), 0.5);
        c.lineWidth = 0.55;
        c.beginPath(); c.moveTo(ix + Math.cos(a) * r0, iy + Math.sin(a) * r0); c.lineTo(ix + Math.cos(a) * r1, iy + Math.sin(a) * r1); c.stroke();
      }
      // pupil
      c.fillStyle = "#000"; c.beginPath(); c.arc(ix, iy, pupil, 0, Math.PI * 2); c.fill();
      // highlights
      c.fillStyle = g(1); c.beginPath(); c.arc(ix - R * 0.34, iy - R * 0.36, R * 0.15, 0, Math.PI * 2); c.fill();
      c.fillStyle = g(1, 0.6); c.beginPath(); c.arc(ix + R * 0.3, iy + R * 0.34, R * 0.07, 0, Math.PI * 2); c.fill();

      // upper lid shadow
      const ls = c.createLinearGradient(0, cy - eh * 1.1, 0, cy + eh * 0.2);
      ls.addColorStop(0, "rgba(0,0,0,0.75)"); ls.addColorStop(0.55, "rgba(0,0,0,0)");
      c.fillStyle = ls; c.fillRect(0, 0, w, h);
      c.restore();

      // lid line
      almond(); c.strokeStyle = g(0.8, 0.8); c.lineWidth = 0.85; c.stroke();

      // keep the middle calm so the headline reads over it
      c.save();
      c.translate(cx, h * 0.54); c.scale(1, 0.34);
      const sh = c.createRadialGradient(0, 0, 0, 0, 0, w * 0.34);
      sh.addColorStop(0, "rgba(0,0,0,0.72)"); sh.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = sh; c.fillRect(-w, -w * 3, w * 2, w * 6);
      c.restore();
    };

    function draw(now: number) {
      if (!img) return;
      const T = still ? 3.2 : (now - t0) / 1000;

      // gaze: toward the pointer, otherwise a slow wander
      if (!haveMouse) { tx = Math.sin(T * 0.3 * SPEED) * 0.55; ty = Math.sin(T * 0.21 * SPEED + 1) * 0.5; }
      gx = lerp(gx, tx, 0.06); gy = lerp(gy, ty, 0.06);

      // blink: quick, eased close and open
      let open = 1;
      if (!still) {
        if (T > nextBlink) { blinkStart = T; nextBlink = T + 4.5 + Math.random() * 4.5; }
        const p = (T - blinkStart) / 0.3;
        if (p >= 0 && p <= 1) open = 1 - Math.sin(Math.PI * p) * 0.96;
      }

      paintEye(T, open);
      const data = sourceCtx.getImageData(0, 0, cols, rows).data;
      const out = img.data;
      const w3 = cols * S;
      const sparkles: number[] = [];

      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const idx = j * cols + i;
          const r0 = data[idx * 4], g0 = data[idx * 4 + 1], b0 = data[idx * 4 + 2];
          const L0 = pic ? (0.299 * r0 + 0.587 * g0 + 0.114 * b0) / 255 : r0 / 255;
          let L: number;
          if (pic) {
            // this picture already carries the recipe's contrast (it was rebuilt from the finished effect): use its tones as they are
            L = clamp01(Math.pow(L0, TONE_G) * TONE_K);
            const sat = (Math.max(r0, g0, b0) - Math.min(r0, g0, b0)) / 255;
            if (sat > 0.18) L = Math.max(clamp01(L + sat * 0.3), 0.42 + 0.5 * sat); // the cyan streak: dense and unbroken, like the original
            if (L < 0.075) L = 0.075; // the faint dot grid that covers the dark areas
          } else L = clamp01((L0 - 0.5) * CONTRAST + 0.5);
          if (!still && L > 0.04) {
            // shimmer: a slow wave across the grid, plus each cell breathing on its own phase, both eased
            const wave = smooth(0, 1, 0.5 + 0.5 * Math.sin(i * 0.13 + j * 0.09 - T * 0.9 * SPEED));
            const own = smooth(0, 1, 0.5 + 0.5 * Math.sin(T * 0.8 * SPEED + h1[idx] * 6.2832));
            L += ((own * 0.65 + wave * 0.35) - 0.5) * 0.55 * SHIMMER * 2 * Math.min(1, L * 3) * (pic ? 0.4 : 1);
          }
          // sparkles: a few cells swell up softly and fade back, never a hard flicker
          if (!still && h2[idx] < (pic ? 0.004 : 0.014)) {
            const s = 0.5 + 0.5 * Math.sin(T * 0.42 * SPEED + h2[idx] * 1500);
            const f = smooth(0.7, 1, s);
            if (f > 0.02) {
              L += f * 0.6;
              if (f > 0.12) sparkles.push(i, j, f);
            }
          }
          L = clamp01(L);
          // the empty dark areas carry only a very faint, uneven dot grid (as in the reference)
          const alpha = pic && L0 <= 0.05 ? 0.03 + 0.1 * h1[idx] * h1[idx] : 0.3 + 0.7 * L;
          // colour: the photo's own hue, brightened to match the contrast boost; dark cells stay neutral ink
          let cr = INK[0], cg = INK[1], cb = INK[2];
          if (pic && L0 > 0.05) {
            const gain = Math.min(2.4, Math.max(1, L / L0));
            cr = Math.min(255, r0 * gain); cg = Math.min(255, g0 * gain); cb = Math.min(255, b0 * gain);
          }
          if (photo && !plain) {
            const lit = L > BAYER4[j & 3][i & 3];
            const a8 = Math.round(255 * Math.min(1, alpha * 0.95));
            for (let sy = 0; sy < 4; sy++) {
              for (let sx = 0; sx < 4; sx++) {
                const o = ((j * 4 + sy) * w3 + i * 4 + sx) * 4;
                if (lit && sx < 3 && sy < 3) { out[o] = cr; out[o + 1] = cg; out[o + 2] = cb; out[o + 3] = a8; } else out[o + 3] = 0;
              }
            }
          } else {
            for (let sy = 0; sy < 3; sy++) {
              for (let sx = 0; sx < 3; sx++) {
                const o = ((j * 3 + sy) * w3 + i * 3 + sx) * 4;
                if (L > BAYER[sy][sx]) {
                  out[o] = cr; out[o + 1] = cg; out[o + 2] = cb; out[o + 3] = Math.round(255 * alpha * (pic ? 0.95 : 0.7));
                } else out[o + 3] = 0;
              }
            }
          }
        }
      }
      ditherCtx.putImageData(img, 0, 0);

      canvasCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      canvasCtx.clearRect(0, 0, W, H);
      canvasCtx.globalCompositeOperation = "source-over";
      canvasCtx.globalAlpha = 1;
      canvasCtx.imageSmoothingEnabled = false;
      canvasCtx.drawImage(dith, 0, 0, cols * S, rows * S, 0, 0, cols * cell, rows * cell);
      // a faint soft copy on top: the squares bloom a little
      canvasCtx.globalCompositeOperation = "lighter";
      canvasCtx.imageSmoothingEnabled = true;
      canvasCtx.globalAlpha = 0.12;
      canvasCtx.drawImage(dith, 0, 0, cols * S, rows * S, 0, 0, cols * cell, rows * cell);
      // sparkle halos
      for (let k = 0; k < sparkles.length; k += 3) {
        const f = sparkles[k + 2];
        const sz = cell * (2.5 + 5 * f);
        canvasCtx.globalAlpha = (pic ? 0.14 : 0.22) * f;
        canvasCtx.drawImage(glow, (sparkles[k] + 0.5) * cell - sz / 2, (sparkles[k + 1] + 0.5) * cell - sz / 2, sz, sz);
      }
      canvasCtx.globalAlpha = 1;
      canvasCtx.globalCompositeOperation = "source-over";
    }

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      if (r.width < 1) return;
      haveMouse = true;
      tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2));
      ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2));
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - lastDraw < (coarse || cols * rows > 40000 ? 29 : 20)) return; // big grids and phones draw a little less often
      lastDraw = now;
      draw(now);
    };
    const start = () => { if (still) { draw(performance.now()); return; } if (running || !visible || document.hidden) return; running = true; raf = requestAnimationFrame(loop); };
    const stop = () => { running = false; cancelAnimationFrame(raf); };
    const onVis = () => (document.hidden ? stop() : start());

    build();
    const ro = new ResizeObserver(build); ro.observe(canvas);
    const io = new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); visible ? start() : stop(); }, { threshold: 0 });
    io.observe(canvas);
    if (!coarse && !still) window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", onVis);
    start();

    return () => { stop(); io.disconnect(); ro.disconnect(); window.removeEventListener("pointermove", onMove); document.removeEventListener("visibilitychange", onVis); };
  }, [photo, plain]);

  return <canvas ref={ref} className={`lp-field${plain ? " lp-field--plain" : ""} ${className}`} aria-hidden />;
}
