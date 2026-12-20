import { useEffect, useRef } from "react";

/**
 * Snowfall for the landing page.
 *
 * - Real ice-crystal shapes (three designs) drawn once into small sprites with an embossed look.
 * - Depth: every flake has a distance. Far ones are tiny, faint soft dots and fall slowly; near ones are a little bigger,
 *   fall faster and are slightly out of focus, like a camera lens.
 * - Real tumbling: a flake is a flat plate that turns about an axis lying in its own plane (the axis itself drifts), so
 *   it narrows to a thin edge and flips over like a coin instead of just stretching. While it is edge-on you can see its
 *   thickness, and it catches a glint of light at one angle.
 * - Costs next to nothing: sprites are drawn once, one canvas, pauses when the tab is hidden, and it is skipped for
 *   people who asked for reduced motion.
 */

type Kind = "crystal" | "dot";

type Flake = {
  kind: Kind;
  sprite: number;
  z: number; // 0 = far, 1 = near
  size: number; // px on screen
  x: number;
  y: number;
  vx: number; // current velocity, px/s
  vy: number;
  vt: number; // terminal fall speed
  glide: number; // how strongly a tilted plate slides sideways
  sway: number;
  swayF: number;
  phase: number;
  rot: number; // spin in the plate's own plane
  rotV: number;
  tilt: number; // phase of the turn about the in-plane axis
  tiltV: number;
  amp: number; // how far it rocks (radians); ignored when it tumbles all the way round
  tumble: boolean;
  axis: number; // direction of the in-plane axis on screen
  axisV: number;
  alpha: number;
};

/** Crystal sprites exist at three sizes, so a small flake is never a heavily shrunk big one (that looks noisy). */
const SPRITE_SIZES = [200, 100, 52];

/** Rotates a point around the sprite centre by k sixths of a turn. */
function arm(cx: number, cy: number, k: number, x: number, y: number): [number, number] {
  const a = (k * Math.PI) / 3;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [cx + x * c - y * s, cy + x * s + y * c];
}

type Branch = { t: number; len: number; ang: number };
type Design = { main: number; branches: Branch[]; ring?: number; fork?: { t: number; len: number; ang: number } };

const DESIGNS: Design[] = [
  // classic dendrite
  { main: 1, branches: [{ t: 0.4, len: 0.3, ang: 0.95 }, { t: 0.64, len: 0.22, ang: 0.95 }] },
  // plate with a hexagon ring and forked tips
  { main: 0.8, branches: [{ t: 0.5, len: 0.28, ang: 1.05 }], ring: 0.33, fork: { t: 1, len: 0.22, ang: 0.6 } },
  // long needle arms with three pairs of side branches
  { main: 1, branches: [{ t: 0.26, len: 0.2, ang: 0.8 }, { t: 0.5, len: 0.34, ang: 0.88 }, { t: 0.74, len: 0.2, ang: 0.8 }] },
];

/** Draws one ice crystal into a square canvas. Lighting is fixed to the sprite, so spinning it keeps the 3D feel. */
function makeCrystal(design: Design, blurPx: number, s: number, edgeOnly = false): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d");
  if (!g) return c;
  const cx = s / 2;
  const cy = s / 2;
  const R = s * 0.42;
  const w = Math.max(s * 0.03, 1.9);

  if (blurPx > 0) g.filter = `blur(${blurPx}px)`;

  const strokeArms = (dx: number, dy: number, width: number, style: string | CanvasGradient, blur = 0, blurColor = "") => {
    g.save();
    g.beginPath();
    for (let k = 0; k < 6; k++) {
      const seg = (x0: number, y0: number, x1: number, y1: number) => {
        const [ax, ay] = arm(cx + dx, cy + dy, k, x0, y0);
        const [bx, by] = arm(cx + dx, cy + dy, k, x1, y1);
        g.moveTo(ax, ay);
        g.lineTo(bx, by);
      };
      const L = R * design.main;
      seg(0, 0, L, 0);
      for (const b of design.branches) {
        const px = L * b.t;
        const bl = R * b.len;
        seg(px, 0, px + Math.cos(b.ang) * bl, Math.sin(b.ang) * bl);
        seg(px, 0, px + Math.cos(b.ang) * bl, -Math.sin(b.ang) * bl);
      }
      if (design.fork) {
        const f = design.fork;
        const px = L * f.t;
        const fl = R * f.len;
        seg(px, 0, px + Math.cos(f.ang) * fl, Math.sin(f.ang) * fl);
        seg(px, 0, px + Math.cos(f.ang) * fl, -Math.sin(f.ang) * fl);
      }
      if (design.ring) {
        // one side of the hexagon per arm completes the ring
        const rr = R * design.ring;
        const a0 = -Math.PI / 6;
        const a1 = Math.PI / 6;
        seg(Math.cos(a0) * rr, Math.sin(a0) * rr, Math.cos(a1) * rr, Math.sin(a1) * rr);
      }
    }
    g.lineCap = "round";
    g.lineJoin = "round";
    g.lineWidth = width;
    g.strokeStyle = style;
    if (blur) {
      g.shadowBlur = blur;
      g.shadowColor = blurColor;
    }
    g.stroke();
    g.restore();
  };

  if (edgeOnly) {
    // just the silhouette in shade-blue: drawn behind the flake, offset, it reads as thickness
    strokeArms(0, 0, w * 1.5, "rgba(70, 90, 215, 0.9)");
    return c;
  }

  // soft halo
  strokeArms(0, 0, w * 3, "rgba(120, 140, 255, 0.1)", s * 0.045, "rgba(110, 130, 255, 0.4)");
  // shade on the lower-right edge (gives thickness)
  strokeArms(Math.max(s * 0.014, 0.6), Math.max(s * 0.02, 0.8), w * 1.2, "rgba(66, 84, 214, 0.5)");
  // body: white at the top-left, icy blue at the bottom-right
  const body = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  body.addColorStop(0, "#ffffff");
  body.addColorStop(0.55, "#e6eeff");
  body.addColorStop(1, "#b9ccff");
  strokeArms(0, 0, w, body);
  // bright edge on the upper-left
  strokeArms(-s * 0.006, -s * 0.009, w * 0.4, "rgba(255, 255, 255, 0.98)");

  // glowing centre
  const gem = g.createRadialGradient(cx - s * 0.01, cy - s * 0.012, 0, cx, cy, s * 0.06);
  gem.addColorStop(0, "#ffffff");
  gem.addColorStop(0.55, "#dbe6ff");
  gem.addColorStop(1, "rgba(150, 170, 255, 0.0)");
  g.fillStyle = gem;
  g.beginPath();
  g.arc(cx, cy, s * 0.06, 0, Math.PI * 2);
  g.fill();

  return c;
}

/** Round soft dot: the far-away flakes and the out-of-focus ones. */
function makeDot(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const g = c.getContext("2d");
  if (!g) return c;
  const grad = g.createRadialGradient(46, 44, 0, 48, 48, 46);
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(0.35, "rgba(240, 245, 255, 0.82)");
  grad.addColorStop(0.7, "rgba(185, 202, 255, 0.34)");
  grad.addColorStop(1, "rgba(150, 170, 255, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 96, 96);
  return c;
}

function supportsCanvasFilter(): boolean {
  try {
    const g = document.createElement("canvas").getContext("2d");
    if (!g) return false;
    g.filter = "blur(2px)";
    return g.filter === "blur(2px)";
  } catch {
    return false;
  }
}

export function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let reduce = false;
    try {
      reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      /* keep animating */
    }
    if (reduce) return;

    const sharp = SPRITE_SIZES.map((px) => DESIGNS.map((d) => makeCrystal(d, 0, px)));
    const edge = SPRITE_SIZES.map((px) => DESIGNS.map((d) => makeCrystal(d, 0, px, true)));
    const soft = supportsCanvasFilter() ? DESIGNS.map((d) => makeCrystal(d, 5, SPRITE_SIZES[0])) : null;
    const dot = makeDot();

    let W = 0;
    let H = 0;
    let dpr = 1;
    let flakes: Flake[] = [];
    let raf = 0;
    let last = 0;
    let time = 0;

    const build = () => {
      const lite = document.documentElement.classList.contains("perf-lite");
      let n = Math.round(Math.min(140, Math.max(40, (W * H) / 12000)));
      if (W < 640) n = Math.round(n * 0.6);
      if (lite) n = Math.round(n * 0.45);

      flakes = Array.from({ length: n }, () => {
        const z = Math.pow(Math.random(), 1.9);
        const near = z > 0.8;
        const far = z < 0.22;
        const size = 6 + Math.pow(z, 1.5) * 32 + Math.random() * 4;
        const kind: Kind = far ? "dot" : "crystal";
        const tumble = !far && Math.random() < 0.2;
        const vt = 20 + z * 54 + Math.random() * 10;
        return {
          kind,
          sprite: Math.floor(Math.random() * DESIGNS.length),
          z,
          size,
          x: Math.random() * W,
          y: Math.random() * H,
          vx: 0,
          vy: vt,
          vt,
          glide: 0.25 + Math.random() * 0.35,
          sway: 4 + z * 10 + Math.random() * 6,
          swayF: 0.35 + Math.random() * 0.6,
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          rotV: (Math.random() - 0.5) * 0.6,
          tilt: Math.random() * Math.PI * 2,
          tiltV: tumble ? 0.55 + Math.random() * 0.8 : 0.7 + Math.random() * 1.1,
          amp: 0.95 + Math.random() * 0.5,
          tumble,
          axis: Math.random() * Math.PI,
          axisV: (Math.random() - 0.5) * 0.5,
          alpha: far ? 0.5 + Math.random() * 0.2 : near ? 0.6 + Math.random() * 0.18 : 0.8 + Math.random() * 0.18,
        };
      }).sort((a, b) => a.z - b.z); // far ones first, so near ones overlap them
    };

    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const changed = Math.abs(w - W) > W * 0.1 || Math.abs(h - H) > H * 0.2 || flakes.length === 0;
      W = w;
      H = h;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      if (changed) build();
    };

    ctx.imageSmoothingQuality = "high";

    /**
     * A wind that is the same for flakes that are close together, so they move in gusts and swirls instead of each
     * going its own way. It changes slowly with time, height and position; nearer flakes feel it more.
     */
    const windAt = (x: number, y: number, t: number, z: number) => {
      const gust = 1 + 0.7 * Math.pow(Math.max(0, Math.sin(t * 0.09 + 1.1)), 2);
      const w = 7 + Math.sin(t * 0.13) * 10 + Math.sin(t * 0.35 + y * 0.004) * 11 + Math.sin(t * 0.8 + x * 0.006 + y * 0.002) * 5;
      return w * gust * (0.4 + z * 0.9);
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      time += dt;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const f of flakes) {
        // spin and rocking are never perfectly steady
        f.rot += f.rotV * (1 + 0.6 * Math.sin(time * 0.7 + f.phase)) * dt;
        f.tilt += f.tiltV * (1 + 0.35 * Math.sin(time * 0.5 + f.phase * 1.7)) * dt;
        f.axis += f.axisV * dt;

        // 3D: a flat plate turning about an axis in its own plane. Seen from the front it is squashed only
        // across that axis (never along it), by cos(angle), so it narrows to an edge and flips over.
        const theta = f.tumble ? f.tilt : f.amp * Math.sin(f.tilt);
        const facing = Math.max(0.12, Math.abs(Math.cos(theta)));
        const nx = -Math.sin(f.axis); // direction across the axis, on screen
        const ny = Math.cos(f.axis);

        // Falling like a real plate: flat on it drags more and falls slowly, on its edge it slips through the air,
        // and a tilted plate slides toward its low side. Velocity follows these targets smoothly (it has inertia).
        const lean = Math.sin(theta);
        const tx = windAt(f.x, f.y, time, f.z) + Math.cos(time * f.swayF + f.phase) * f.sway + nx * lean * f.vt * f.glide;
        const ty = f.vt * (1.2 - 0.4 * facing) + ny * lean * f.vt * 0.12;
        const ease = 1 - Math.exp(-dt * 2.2);
        f.vx += (tx - f.vx) * ease;
        f.vy += (ty - f.vy) * ease;
        f.x += f.vx * dt;
        f.y += f.vy * dt;

        const m = f.size;
        if (f.y > H + m) {
          f.y = -m;
          f.x = Math.random() * W;
        }
        if (f.x > W + m) f.x = -m;
        else if (f.x < -m) f.x = W + m;

        const q = facing - 1;
        const p00 = 1 + q * nx * nx;
        const p01 = q * nx * ny;
        const p11 = 1 + q * ny * ny;
        const c = Math.cos(f.rot);
        const s = Math.sin(f.rot);
        const k = dpr;
        const A = p00 * c + p01 * s;
        const B = p01 * c + p11 * s;
        const C = -p00 * s + p01 * c;
        const D = -p01 * s + p11 * c;
        const shade = 0.6 + 0.4 * facing; // edge-on plates catch less light
        const half = f.size / 2;
        const base = f.alpha * shade;

        if (f.kind === "dot") {
          ctx.setTransform(A * k, B * k, C * k, D * k, f.x * k, f.y * k);
          ctx.globalAlpha = base;
          ctx.drawImage(dot, -half, -half, f.size, f.size);
          continue;
        }

        const need = f.size * k;
        const level = need > 110 ? 0 : need > 56 ? 1 : 2;

        // thickness: a shade-blue copy peeking out on the far side while the plate is turned
        if (f.size > 13 && facing < 0.96) {
          const off = (1 - facing) * f.size * 0.07 * Math.sign(Math.sin(theta) || 1);
          ctx.setTransform(A * k, B * k, C * k, D * k, (f.x + nx * off) * k, (f.y + ny * off) * k);
          ctx.globalAlpha = base * 0.55;
          ctx.drawImage(edge[level][f.sprite], -half, -half, f.size, f.size);
        }

        ctx.setTransform(A * k, B * k, C * k, D * k, f.x * k, f.y * k);
        ctx.globalAlpha = base;
        if (f.z > 0.8) {
          // close to the lens: out of focus
          if (soft) ctx.drawImage(soft[f.sprite], -half, -half, f.size, f.size);
          else ctx.drawImage(dot, -half * 1.15, -half * 1.15, f.size * 1.15, f.size * 1.15);
        } else {
          ctx.drawImage(sharp[level][f.sprite], -half, -half, f.size, f.size);
        }

        // a glint when the plate catches the light at one particular angle
        if (f.z > 0.3 && f.size > 12) {
          const g = Math.max(0, 1 - Math.abs(facing - 0.5) / 0.1);
          if (g > 0) {
            ctx.setTransform(k, 0, 0, k, f.x * k, f.y * k);
            ctx.globalAlpha = Math.min(1, g * g) * 0.9;
            const gs = f.size * 0.7;
            ctx.drawImage(dot, -gs / 2, -gs / 2, gs, gs);
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    const start = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    const onVis = () => (document.hidden ? stop() : start());

    resize();
    start();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden
      style={{ position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 45 }}
    />
  );
}
