import { useEffect, useMemo, useRef, useState } from "react";
import { createBlackHoleGL } from "./blackholeShader";
import { plainConfluences, tradeStrategy, type Trade } from "@/lib/trades";

/* A trading journal as a galaxy: every trade is a star (size = how much it made or lost, colour = win / loss),
   grouped into clusters that orbit a black hole that stands for the account. Pure canvas, no dependencies. */

type Mode = "session" | "setup" | "day" | "symbol" | "emotion" | "result";
const MODES: { id: Mode; label: string }[] = [
  { id: "session", label: "Session" },
  { id: "setup", label: "Setup" },
  { id: "day", label: "Weekday" },
  { id: "symbol", label: "Symbol" },
  { id: "emotion", label: "Emotion" },
  { id: "result", label: "Result" },
];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const keyOf = (t: Trade, m: Mode): string => {
  switch (m) {
    case "session": return t.session ?? "No session";
    case "setup": return tradeStrategy(t) ?? "No setup";
    case "day": { const d = new Date(t.datetime); return Number.isNaN(d.getTime()) ? "Unknown" : DAYS[d.getDay()]; }
    case "symbol": return t.ticker || "Unknown";
    case "emotion": return t.emotion ?? "Not tagged";
    case "result": return t.status;
  }
};

const money = (n: number, signed = false) =>
  `${n < 0 ? "-" : signed && n > 0 ? "+" : ""}$${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const money2 = (n: number, signed = false) =>
  `${n < 0 ? "-" : signed && n > 0 ? "+" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed: number) {
  let a = seed || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());

interface Star {
  t: Trade; id: string; g: number;
  x: number; y: number; z: number; gx: number; gy: number; gz: number;
  r: number; pnl: number; ph: number; time: number;
  sx: number; sy: number; sk: number; sz: number; sr: number; vis: boolean;
}
interface Grp { key: string; n: number; net: number; wins: number; cx: number; cy: number; cz: number; sx: number; sy: number; sk: number; ok: boolean; stars: Star[] }
interface Dust { x: number; y: number; z: number; s: number; a: number; ph: number }
interface Cloud { x: number; y: number; z: number; r: number; hue: number; a: number }

const parseRgb = (v: string, fb: [number, number, number]): [number, number, number] => {
  const m = v.match(/[\d.]+/g);
  return m && m.length >= 3 ? [Number(m[0]), Number(m[1]), Number(m[2])] : fb;
};
function sprite(rgb: [number, number, number]): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const g = c.getContext("2d")!;
  const [r, gg, b] = rgb;
  const grd = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.07, `rgba(${(r + 255 * 3) / 4 | 0},${(gg + 255 * 3) / 4 | 0},${(b + 255 * 3) / 4 | 0},0.9)`);
  grd.addColorStop(0.18, `rgba(${r},${gg},${b},0.38)`);
  grd.addColorStop(0.42, `rgba(${r},${gg},${b},0.07)`);
  grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, 96, 96);
  return c;
}

// Interstellar palette: champagne-gold for wins, cool ice-steel for losses
const STAR_WIN: [number, number, number] = [255, 226, 168];
const STAR_LOSS: [number, number, number] = [150, 176, 222];

export function TradeGalaxy({ trades, onOpenTrade, onExit }: { trades: Trade[]; onOpenTrade: (id: string) => void; onExit?: () => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<Mode>("session");
  const [focus, setFocus] = useState<number | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [panel, setPanel] = useState(false);
  const [touched, setTouched] = useState(false);
  const [introOn, setIntroOn] = useState(true);
  useEffect(() => { const t = setTimeout(() => setIntroOn(false), 3900); return () => clearTimeout(t); }, []);
  const [hide, setHide] = useState({ win: false, loss: false });
  const [groupsUi, setGroupsUi] = useState<{ key: string; n: number; net: number; wins: number }[]>([]);

  const E = useRef({
    stars: [] as Star[], groups: [] as Grp[], dust: [] as Dust[], clouds: [] as Cloud[],
    yaw: 0.55, pitch: 0.2, dist: 760, tdist: 760,
    cx: 0, cy: 0, cz: 0, tx: 0, ty: 0, tz: 0,
    W: 0, H: 0, dpr: 1, f: 700,
    vyaw: 0, vpitch: 0, lm: 0,
    drag: null as null | { x: number; y: number; moved: number; t: number },
    pinch: 0, pointers: new Map<number, { x: number; y: number }>(),
    idle: 0, mx: -1, my: -1, inside: false,
    hoverId: null as string | null, labels: [] as { gi: number; x: number; y: number; w: number; h: number }[],
    core: { x: 0, y: 0, r: 0 }, coreHot: false, ripple: -1e9,
    hide: { win: false, loss: false }, focus: null as number | null, sel: null as string | null, panel: false,
    net: 0, colors: { win: [120, 200, 150] as [number, number, number], loss: [232, 110, 110] as [number, number, number], ui: [160, 150, 255] as [number, number, number] },
    sprites: null as null | { win: HTMLCanvasElement; loss: HTMLCanvasElement; flat: HTMLCanvasElement },
    maxAbs: 1,
  });
  E.current.hide = hide; E.current.focus = focus; E.current.sel = sel; E.current.panel = panel;

  const stats = useMemo(() => {
    const n = trades.length;
    const net = trades.reduce((a, t) => a + t.returned, 0);
    const wins = trades.filter((t) => t.returned > 0), losses = trades.filter((t) => t.returned < 0);
    const gw = wins.reduce((a, t) => a + t.returned, 0), gl = Math.abs(losses.reduce((a, t) => a + t.returned, 0));
    const rs = trades.filter((t) => t.risked > 0).map((t) => t.returned / t.risked);
    const sorted = [...trades].sort((a, b) => a.datetime.localeCompare(b.datetime));
    let eq = 0;
    const curve = sorted.map((t) => (eq += t.returned));
    return {
      n, net, winRate: n ? (wins.length / n) * 100 : 0, pf: gl > 0 ? gw / gl : gw > 0 ? Infinity : null,
      avgR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
      best: n ? Math.max(...trades.map((t) => t.returned)) : 0, worst: n ? Math.min(...trades.map((t) => t.returned)) : 0, curve,
    };
  }, [trades]);
  E.current.net = stats.net;

  /* ---------- layout: stars into clusters (re-run on data / grouping change) ---------- */
  useEffect(() => {
    const e = E.current;
    const maxAbs = Math.max(1, ...trades.map((t) => Math.abs(t.returned)));
    e.maxAbs = maxAbs;
    const buckets = new Map<string, Trade[]>();
    for (const t of trades) { const k = keyOf(t, mode); (buckets.get(k) ?? buckets.set(k, []).get(k)!).push(t); }
    let entries = [...buckets.entries()].sort((a, b) => b[1].length - a[1].length);
    if (entries.length > 12) {
      const rest = entries.slice(11).flatMap(([, v]) => v);
      entries = [...entries.slice(0, 11), ["Other", rest]];
    }
    const old = new Map(e.stars.map((s) => [s.id, s]));
    const stars: Star[] = [];
    const groups: Grp[] = [];
    const G = entries.length;
    entries.forEach(([key, list], gi) => {
      const fy = G === 1 ? 0 : 1 - ((gi + 0.5) * 2) / G;
      const rr = Math.sqrt(Math.max(0, 1 - fy * fy));
      const phi = gi * 2.399963 + 0.6;
      const R = G === 1 ? 0 : 300 + 36 * (gi % 3);
      const cx = G === 1 ? 300 : Math.cos(phi) * rr * R * 1.15;
      const cy = G === 1 ? 0 : fy * R * 0.5;
      const cz = G === 1 ? 0 : Math.sin(phi) * rr * R * 1.15;
      const sig = Math.max(42, Math.min(118, 34 + 13 * Math.sqrt(list.length)));
      const grp: Grp = { key, n: list.length, net: 0, wins: 0, cx, cy, cz, sx: 0, sy: 0, sk: 1, ok: false, stars: [] };
      const sorted = [...list].sort((a, b) => a.datetime.localeCompare(b.datetime));
      for (const t of sorted) {
        const r = rng(hash(t.id + "|" + key));
        let x = cx + gauss(r) * sig, y = cy + gauss(r) * sig * 0.62, z = cz + gauss(r) * sig;
        const d = Math.hypot(x, y, z);
        if (d < 150) { const k = 150 / Math.max(1, d); x *= k; y *= k; z *= k; }
        const prev = old.get(t.id);
        const tm = new Date(t.datetime).getTime();
        const s: Star = {
          t, id: t.id, g: gi, x: prev ? prev.x : x * (e.stars.length ? 0.35 : 0.02), y: prev ? prev.y : y * (e.stars.length ? 0.35 : 0.02), z: prev ? prev.z : z * (e.stars.length ? 0.35 : 0.02), gx: x, gy: y, gz: z,
          r: 1.5 + Math.sqrt(Math.abs(t.returned) / maxAbs) * 6.2, pnl: t.returned, ph: r() * 6.283, time: Number.isNaN(tm) ? 0 : tm,
          sx: 0, sy: 0, sk: 1, sz: 0, sr: 0, vis: false,
        };
        stars.push(s); grp.stars.push(s);
        grp.net += t.returned; if (t.returned > 0) grp.wins++;
      }
      groups.push(grp);
    });
    e.stars = stars; e.groups = groups;
    if (!e.dust.length) {
      const r = rng(7);
      for (let i = 0; i < 1100; i++) {
        const u = r() * 2 - 1, th = r() * 6.283, rad = 520 + r() * 1100, s = Math.sqrt(1 - u * u);
        e.dust.push({ x: s * Math.cos(th) * rad, y: u * rad * 0.7, z: s * Math.sin(th) * rad, s: 0.4 + r() * 1.3, a: 0.12 + r() * 0.5, ph: r() * 6.28 });
      }
      for (let i = 0; i < 9; i++) {
        const u = r() * 2 - 1, th = r() * 6.283, rad = 420 + r() * 700, s = Math.sqrt(1 - u * u);
        e.clouds.push({ x: s * Math.cos(th) * rad, y: u * rad * 0.5, z: s * Math.sin(th) * rad, r: 260 + r() * 360, hue: r(), a: 0.05 + r() * 0.05 });
      }
    }
    setGroupsUi(groups.map((g) => ({ key: g.key, n: g.n, net: g.net, wins: g.wins })));
    setFocus(null); setSel(null);
    e.tx = e.ty = e.tz = 0; e.tdist = 760;
  }, [trades, mode]);

  /* ---------- render loop ---------- */
  useEffect(() => {
    const e = E.current;
    const canvas = cv.current!, box = wrap.current!;
    const ctx = canvas.getContext("2d")!;
    const readTheme = () => {
      const cs = getComputedStyle(document.documentElement);
      e.colors.win = parseRgb(cs.getPropertyValue("--theme-metric-rgb"), e.colors.win);
      e.colors.loss = parseRgb(cs.getPropertyValue("--theme-neg-rgb"), e.colors.loss);
      e.colors.ui = parseRgb(cs.getPropertyValue("--theme-ui-rgb"), e.colors.ui);
      e.sprites = { win: sprite(STAR_WIN), loss: sprite(STAR_LOSS), flat: sprite([226, 226, 232]) };
    };
    readTheme();
    const themeTimer = window.setInterval(readTheme, 4000);
    const font = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const resize = () => {
      const r = box.getBoundingClientRect();
      e.dpr = Math.min(2, window.devicePixelRatio || 1);
      e.W = Math.max(280, r.width); e.H = Math.max(300, r.height);
      canvas.width = Math.round(e.W * e.dpr); canvas.height = Math.round(e.H * e.dpr);
      canvas.style.width = `${e.W}px`; canvas.style.height = `${e.H}px`;
      e.f = Math.min(e.W, e.H) * 0.95;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);

    let cy_ = 0, sy_ = 0, cp = 0, sp = 0;
    const P = [0, 0, 0, 0];
    const proj = (x: number, y: number, z: number): boolean => {
      x -= e.cx; y -= e.cy; z -= e.cz;
      const x1 = x * cy_ + z * sy_, z1 = -x * sy_ + z * cy_;
      const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      const zz = z2 + e.dist;
      if (zz < 40) return false;
      const k = e.f / zz;
      P[0] = e.W / 2 + x1 * k; P[1] = e.H / 2 + y2 * k; P[2] = k; P[3] = zz;
      return true;
    };
    const rgba = (c: [number, number, number], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

    // ---- black hole: per-pixel lensed accretion disc (offscreen, upscaled) ----
    const BH_W = 448, BH_H = 224, BH_U = 6.4, ROLL = 0.1, BHR = 54; // BHR: world radius of the shadow
    const bh = document.createElement("canvas"); bh.width = BH_W; bh.height = BH_H;
    const bhc = bh.getContext("2d")!;
    const bhImg = bhc.createImageData(BH_W, BH_H);
    const bhd = bhImg.data;
    // The real thing: a null-geodesic ray tracer on the GPU (blackholeShader.ts). The CPU renderer below stays as the fallback
    // for browsers without WebGL.
    const GL_W = 704, GL_H = 352;
    const bhGL = createBlackHoleGL(GL_W, GL_H, BH_U);
    if (bhGL) { bh.width = GL_W; bh.height = GL_H; }
    const mkSmall = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
    const bl1 = mkSmall(96, 48), bl2 = mkSmall(24, 12);
    const bl1c = bl1.getContext("2d")!, bl2c = bl2.getContext("2d")!;
    let bhFrame = 0, bhS = 0.1, bhPhase = 0, bhProx = 0, slowAvg = 0.016, every = 2;
    const reduce = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const born = performance.now();
    // stars from the background that fall into the hole (redshifting as they go)
    type Faller = { rho: number; a: number; y: number; vr: number; hold: number; hist: number[][] };
    const spawnF = (f: Faller, first: boolean) => {
      f.rho = 7 + Math.random() * 8; f.a = Math.random() * 6.2832; f.y = (Math.random() - 0.5) * 1.1 * f.rho * BHR;
      f.vr = 0.9 + Math.random() * 0.9; f.hold = first ? Math.random() * 4 : 0.2 + Math.random() * 2.6; f.hist = [];
    };
    const fallers: Faller[] = Array.from({ length: 44 }, () => { const f = { rho: 0, a: 0, y: 0, vr: 1, hold: 0, hist: [] as number[][] }; spawnF(f, true); return f; });
    const meteors: { x: number; y: number; vx: number; vy: number; t: number }[] = [];
    let nextMeteor = 2, nextFlare = 6, flare = 0, lastRipple = -1e9;
    const ringDust = Array.from({ length: 900 }, () => {
      const rho = 1.9 + Math.pow(Math.random(), 1.2) * 8.4;
      const g = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
      return { rho, a: Math.random() * 6.2832, w: 0.8 + Math.random() * 0.4, y: g * 0.4 * rho * BHR, al: 0.2 + Math.random() * 0.55 };
    });
    const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    // hot-body colour ramp: deep ember -> orange -> warm white (not a flat yellow)
    const RAMP: [number, number, number, number][] = [[0, 40, 8, 2], [0.2, 150, 42, 12], [0.42, 244, 110, 36], [0.64, 255, 170, 88], [0.82, 255, 220, 168], [0.94, 255, 243, 222], [1, 255, 253, 248]];
    const ramp = (x: number, o: number, arr: Uint8ClampedArray) => {
      let k = 1;
      while (k < RAMP.length - 1 && x > RAMP[k][0]) k++;
      const A = RAMP[k - 1], B = RAMP[k], f = Math.max(0, Math.min(1, (x - A[0]) / (B[0] - A[0])));
      arr[o] = A[1] + (B[1] - A[1]) * f; arr[o + 1] = A[2] + (B[2] - A[2]) * f; arr[o + 2] = A[3] + (B[3] - A[3]) * f;
    };
    const renderBH = (tt: number, s: number, sgn: number) => {
      bhS = s;
      const VH = 3.1 + 2.9 * s;
      const kLine = 1 - smooth(0.05, 0.26, s);
      const nearK = 0.5 + 0.5 * smooth(0.05, 0.7, s); // how strong the lifted image UNDER the shadow is
      const faceK = smooth(0.35, 0.95, s); // seen from above, the lensed image becomes a full ring
      for (let j = 0; j < BH_H; j++) {
        const v = ((j + 0.5) / BH_H * 2 - 1) * VH;
        const vs = v / s;
        for (let i = 0; i < BH_W; i++) {
          const u = ((i + 0.5) / BH_W * 2 - 1) * BH_U;
          const r = Math.sqrt(u * u + v * v);
          const rho = Math.sqrt(u * u + vs * vs);
          let I = 0;
          let dop = 0.5; // 1 = approaching (left), 0 = receding
          // 1. the disc itself: hot inner edge, spiral turbulence and dust lanes, brighter on the approaching side
          if (rho > 1.2 && rho < 6.3) {
            const cosp = u / rho, sinp = -sgn * vs / rho;
            const farHalf = sinp >= 0;
            if (!farHalf || r > 1.02) {
              const a = Math.atan2(sinp, cosp) - tt * 0.6 * Math.pow(rho, -1.5);
              const fall = Math.pow(1.4 / rho, 1.7) * smooth(1.2, 1.5, rho) * (1 - smooth(3.6, 6.2, rho));
              const arm = 0.72 + 0.16 * Math.sin(2 * a + rho * 3.1) + 0.1 * Math.sin(5 * a - rho * 7.5 + 1.3);
              const lane = 0.93 + 0.07 * Math.sin(rho * 9 + 2.2 * Math.sin(2 * a));
              const knot = 1 + 0.35 * Math.pow(0.5 + 0.5 * Math.sin(2 * a + rho * 3.2 - 1), 7);
              dop = 0.5 - 0.5 * cosp;
              const D = 0.5 + 1.05 * dop;
              const fh = farHalf ? 1 - (1 - smooth(1.0, 2.3, r)) * smooth(0, 0.55, sinp) : 1;
              I += 1.55 * fall * arm * lane * knot * D * D * fh;
            }
          }
          // 2. seen edge-on the disc is a razor-thin bright streak
          if (kLine > 0.01) {
            const D = 0.7 + 1.0 * (0.5 - 0.5 * (u / Math.max(rho, 1e-3)));
            const th = 0.016 + 0.007 * Math.min(rho, 6);
            const dv = Math.max(0, Math.abs(u) - 1) / 3.8;
            const taper = Math.exp(-dv * dv) * (1 - smooth(4.6, 6.2, Math.abs(u))) * (0.5 + 0.5 * smooth(0.9, 1.35, Math.abs(u)));
            const st = kLine * 2.4 * Math.exp(-(v * v) / (2 * th * th)) * taper * D * D * (0.8 + 0.2 * Math.sin(u * 4.5 - tt * 2.6));
            I += st; if (st > 0.05) dop = 0.5 - 0.5 * u / Math.max(rho, 1e-3);
          }
          // 3. gravitational lensing: the far side of the disc is bent up and over the shadow (and a fainter copy under it),
          //    so a luminous loop wraps the hole all the way round
          if (r > 0.99 && r < 3.4) {
            const sinT = v / r, cosT = u / r, aT = Math.atan2(sinT, cosT);
            const dl = 0.5 - 0.5 * cosT;
            const Dd = 0.55 + 1.0 * dl;
            const farSide = sgn * v < 0;
            const side = farSide ? 1 : nearK;
            const wid = (0.45 + 2.3 * Math.pow(Math.abs(sinT), 1.3)) * (1 + 0.9 * faceK) + 0.15;
            const e1 = (r - 1) / (0.07 * wid), e2 = (r - 1) / (0.26 * wid);
            const prof = (1.45 * Math.exp(-e1) + 0.62 * Math.exp(-e2)) * smooth(0.99, 1.025, r) * (1 - smooth(2.6, 3.3, r));
            const turb = 0.9 + 0.1 * Math.sin(3 * aT + r * 6 - tt * 0.6) + 0.05 * Math.sin(7 * aT - r * 11 + tt * 0.4);
            const lit = faceK > 0.01 ? (side * (1 - faceK) + faceK) : side;
            const L = 1.25 * prof * lit * Dd * Dd * turb;
            I += L; if (L > 0.04) dop = dop * 0.4 + dl * 0.6;
            // the photon ring: one thin, near-white thread hugging the shadow all the way round
            I += 1.1 * Math.exp(-Math.pow((r - 1.03) / 0.032, 2)) * (0.6 + 0.4 * dl);
          }
          const o = (j * BH_W + i) * 4;
          if (I < 0.002) { bhd[o + 3] = 0; continue; }
          const x = 1 - Math.exp(-I * 1.2);
          // Doppler: the approaching side runs hotter (whiter), the receding side cooler (redder)
          const temp = Math.min(1, x * (0.74 + 0.5 * dop));
          ramp(temp, o, bhd);
          bhd[o + 3] = 255 * Math.min(1, x * 1.7);
        }
      }
      bhc.putImageData(bhImg, 0, 0);
    };

    // ---- deep sky: an endless starfield + milky-way band, so there is no visible "frame" ----
    const sr = (() => { let t = 12345; return () => { t = (t * 16807) % 2147483647; return t / 2147483647; }; })();
    const nrm = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
    const bandN = nrm([0.34, 0.82, 0.46]);
    const bandU = nrm([bandN[1] * 1 - bandN[2] * 0, -bandN[0], 0]);
    const bandW = [bandN[1] * bandU[2] - bandN[2] * bandU[1], bandN[2] * bandU[0] - bandN[0] * bandU[2], bandN[0] * bandU[1] - bandN[1] * bandU[0]];
    const sky = Array.from({ length: 3400 }, (_, i) => {
      let x: number, y: number, z: number;
      if (i % 100 < 52) { // milky-way band
        const a = sr() * 6.2832, b = (sr() + sr() + sr() - 1.5) * 0.2, cb = Math.cos(b), sb = Math.sin(b);
        x = cb * (Math.cos(a) * bandU[0] + Math.sin(a) * bandW[0]) + sb * bandN[0];
        y = cb * (Math.cos(a) * bandU[1] + Math.sin(a) * bandW[1]) + sb * bandN[1];
        z = cb * (Math.cos(a) * bandU[2] + Math.sin(a) * bandW[2]) + sb * bandN[2];
      } else {
        const u = sr() * 2 - 1, th = sr() * 6.2832, q = Math.sqrt(1 - u * u);
        x = q * Math.cos(th); y = u; z = q * Math.sin(th);
      }
      const big = sr() < 0.035;
      return { x, y, z, s: big ? 1.3 + sr() * 0.9 : 0.5 + sr() * 0.7, a: big ? 0.55 + sr() * 0.4 : 0.1 + sr() * 0.5, ph: sr() * 6.28, tn: sr() < 0.5 ? 0 : sr() < 0.6 ? 1 : 2 };
    });
    const TINTS = ["255,238,214", "206,220,255", "238,238,244"];
    const haze = Array.from({ length: 30 }, (_, i) => { const a = (i / 30) * 6.2832, b = (sr() - 0.5) * 0.16; return { x: Math.cos(b) * (Math.cos(a) * bandU[0] + Math.sin(a) * bandW[0]) + Math.sin(b) * bandN[0], y: Math.cos(b) * (Math.cos(a) * bandU[1] + Math.sin(a) * bandW[1]) + Math.sin(b) * bandN[1], z: Math.cos(b) * (Math.cos(a) * bandU[2] + Math.sin(a) * bandW[2]) + Math.sin(b) * bandN[2], k: 0.6 + sr() * 0.8 }; });
    const easeOut = (t: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3.2);
    let popped = false;
    if (!reduce) e.dist = 2900;

    let last = performance.now(), raf = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const tt = now / 1000;
      slowAvg += (dt - slowAvg) * 0.04;
      every = slowAvg > 0.026 ? 4 : slowAvg > 0.02 ? 3 : 2;
      const kc = 1 - Math.exp(-dt * 3.4);
      const it = reduce ? 99 : (now - born) / 1000; // seconds since the page opened
      const io = 1 - easeOut(it / 3.8);
      e.cx += (e.tx - e.cx) * kc; e.cy += (e.ty - e.cy) * kc; e.cz += (e.tz - e.cz) * kc;
      e.dist += (e.tdist - e.dist) * (it < 3.8 ? 1 - Math.exp(-dt * 1.7) : kc);
      if (!e.drag && (e.vyaw || e.vpitch)) {
        e.yaw += e.vyaw * dt; e.pitch = Math.max(-1.35, Math.min(1.35, e.pitch + e.vpitch * dt));
        const dk = Math.exp(-dt * 2.8); e.vyaw *= dk; e.vpitch *= dk;
        if (Math.abs(e.vyaw) < 0.002 && Math.abs(e.vpitch) < 0.002) { e.vyaw = 0; e.vpitch = 0; }
      }
      e.idle += dt;
      if (!reduce && !e.drag && e.idle > 2.2 && !e.panel) e.yaw += dt * 0.045;
      const yE = e.yaw - 1.25 * io, pE = e.pitch + 0.5 * io;
      cy_ = Math.cos(yE); sy_ = Math.sin(yE); cp = Math.cos(pE); sp = Math.sin(pE);
      const km = 1 - Math.exp(-dt * (it < 4.2 ? 1.5 : 4.2));
      for (const s of e.stars) { s.x += (s.gx - s.x) * km; s.y += (s.gy - s.y) * km; s.z += (s.gz - s.z) * km; }

      const W = e.W, H = e.H;
      ctx.setTransform(e.dpr, 0, 0, e.dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      const bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
      bg.addColorStop(0, "rgba(255,238,210,0.022)"); bg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

      ctx.globalCompositeOperation = "lighter";
      const coreOk = proj(0, 0, 0);
      const cX = P[0], cY = P[1], cK = P[2], cZ = P[3];
      const R0 = BHR * cK;
      e.core.x = cX; e.core.y = cY; e.core.r = R0 * 3.2;
      // gravitational lensing: light from behind the hole is bent into an Einstein ring
      const thE = R0 * 1.05;
      const lens = () => {
        if (!coreOk) return;
        const dx = P[0] - cX, dy = P[1] - cY, d = Math.hypot(dx, dy);
        if (d < 1e-3 || d > R0 * 10) return;
        const k = (d + Math.sqrt(d * d + 4 * thE * thE)) / 2 / d;
        P[0] = cX + dx * k; P[1] = cY + dy * k;
      };
      // deep sky (rotation only: it wraps all the way round, so the screen is never empty)
      {
        const Fs = Math.max(W, H) * 0.64 * (0.72 + 0.28 * easeOut(it / 3.8));
        const rot = (x: number, y: number, z: number): boolean => {
          const x1 = x * cy_ + z * sy_, z1 = -x * sy_ + z * cy_;
          const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
          if (z2 < 0.2) return false;
          P[0] = W / 2 + (x1 / z2) * Fs; P[1] = H / 2 + (y2 / z2) * Fs; P[2] = z2;
          return true;
        };
        const skyIn = smooth(0, 1.6, it);
        for (const h of haze) {
          if (!rot(h.x, h.y, h.z)) continue;
          const rad = Fs * 0.3 * h.k;
          const g = ctx.createRadialGradient(P[0], P[1], 0, P[0], P[1], rad);
          g.addColorStop(0, `rgba(255,236,214,${0.045 * skyIn})`); g.addColorStop(0.5, `rgba(214,222,255,${0.012 * skyIn})`); g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g; ctx.fillRect(P[0] - rad, P[1] - rad, rad * 2, rad * 2);
        }
        for (let tn = 0; tn < 3; tn++) {
          ctx.fillStyle = `rgb(${TINTS[tn]})`;
          for (const d of sky) {
            if (d.tn !== tn || !rot(d.x, d.y, d.z)) continue;
            const sx = P[0], sy = P[1];
            if (sx < -4 || sy < -4 || sx > W + 4 || sy > H + 4) continue;
            ctx.globalAlpha = Math.min(1, d.a * (0.72 + 0.28 * Math.sin(tt * 1.1 + d.ph)) * skyIn);
            if (d.s < 1.2) ctx.fillRect(sx - d.s / 2, sy - d.s / 2, d.s, d.s);
            else { ctx.beginPath(); ctx.arc(sx, sy, d.s * 0.7, 0, 6.2832); ctx.fill(); }
          }
        }
        ctx.globalAlpha = 1;
      }
      // nebula clouds
      for (const c of e.clouds) {
        if (!proj(c.x, c.y, c.z)) continue;
        const rad = c.r * P[2];
        const col: [number, number, number] = [214, 200, 182];
        const g = ctx.createRadialGradient(P[0], P[1], 0, P[0], P[1], rad);
        g.addColorStop(0, rgba(col, c.a * 0.22)); g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g; ctx.fillRect(P[0] - rad, P[1] - rad, rad * 2, rad * 2);
      }
      // dust
      for (const d of e.dust) {
        if (!proj(d.x, d.y, d.z)) continue;
        if (P[3] > cZ) lens();
        const a = d.a * (0.7 + 0.3 * Math.sin(tt * 0.8 + d.ph)) * Math.min(1, 1500 / P[3]);
        const tn = d.ph < 2.1 ? "255,238,214" : d.ph < 4.2 ? "206,220,255" : "236,236,242";
        ctx.fillStyle = `rgba(${tn},${a})`;
        const s = Math.max(0.45, Math.min(1.7, d.s * P[2] * 1.4));
        ctx.beginPath(); ctx.arc(P[0], P[1], s, 0, 6.2832); ctx.fill();
      }

      // shooting stars across the deep background
      if (!reduce && tt > nextMeteor) {
        const ang = 0.35 + Math.random() * 0.6, dir = Math.random() < 0.5 ? 1 : -1;
        meteors.push({ x: Math.random() * W, y: Math.random() * H * 0.5, vx: Math.cos(ang) * dir * (650 + Math.random() * 450), vy: Math.sin(ang) * (650 + Math.random() * 450), t: 0 });
        nextMeteor = tt + 1.4 + Math.random() * 3.6;
      }
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i]; m.t += dt; m.x += m.vx * dt; m.y += m.vy * dt;
        if (m.t > 0.9) { meteors.splice(i, 1); continue; }
        const al = Math.sin(Math.min(1, m.t / 0.9) * Math.PI) * 0.85;
        const L = 0.14;
        // a real shooting star: a tapered needle that is brightest at the front and melts into nothing
        const tx = m.x - m.vx * L, ty = m.y - m.vy * L;
        const len = Math.hypot(m.vx, m.vy) * L, ux = (m.x - tx) / (len || 1), uy = (m.y - ty) / (len || 1);
        const w = 0.9, px = -uy * w, py = ux * w;
        const g = ctx.createLinearGradient(m.x, m.y, tx, ty);
        g.addColorStop(0, `rgba(255,250,240,${al})`); g.addColorStop(0.18, `rgba(255,232,200,${al * 0.55})`); g.addColorStop(1, "rgba(255,226,190,0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(m.x + px, m.y + py); ctx.lineTo(m.x - px, m.y - py); ctx.lineTo(tx, ty); ctx.closePath(); ctx.fill();
      }

      // project stars
      const hideWin = e.hide.win, hideLoss = e.hide.loss, fcs = e.focus;
      let nearest: Star | null = null, nd = 1e9;
      for (const s of e.stars) {
        s.vis = false;
        if ((hideWin && s.pnl > 0) || (hideLoss && s.pnl < 0)) continue;
        if (!proj(s.x, s.y, s.z)) continue;
        if (P[3] > cZ) lens();
        s.sx = P[0]; s.sy = P[1]; s.sk = P[2]; s.sz = P[3]; s.sr = Math.max(1.1, s.r * P[2]); s.vis = true;
        if (e.inside && !e.drag) {
          const d = Math.hypot(s.sx - e.mx, s.sy - e.my);
          const lim = Math.max(9, s.sr * 2.2);
          if (d < lim && d < nd && (fcs == null || s.g === fcs)) { nd = d; nearest = s; }
        }
      }
      const hid = nearest ? (nearest as Star).id : null;
      if (hid !== e.hoverId) {
        e.hoverId = hid;
        setHover(hid ? { id: hid, x: (nearest as Star).sx, y: (nearest as Star).sy } : null);
      } else if (hid && nearest) {
        // keep the tag glued to the star while the galaxy turns
        setHover((h) => (h && h.id === hid && (Math.abs(h.x - (nearest as Star).sx) > 1.5 || Math.abs(h.y - (nearest as Star).sy) > 1.5) ? { id: hid, x: (nearest as Star).sx, y: (nearest as Star).sy } : h));
      }

      const alphaOf = (s: Star) => {
        let a = Math.min(1, 1700 / s.sz) * (0.86 + 0.14 * Math.sin(tt * 1.4 + s.ph));
        if (fcs != null && s.g !== fcs) a *= 0.16;
        const dn = Math.hypot(s.gx, s.gy, s.gz) / 600;
        return a * smooth(1.0 + dn * 1.1, 2.1 + dn * 1.1, it);
      };
      const drawStars = (front: boolean) => {
        for (const s of e.stars) {
          if (!s.vis || (s.sz > cZ) === front) continue;
          const a = alphaOf(s);
          const sp = e.sprites!;
          const spr = s.pnl > 0 ? sp.win : s.pnl < 0 ? sp.loss : sp.flat;
          const sel = e.sel === s.id || e.hoverId === s.id;
          const d = Math.max(6, s.sr * 6) * (sel ? 1.6 : 1);
          ctx.globalAlpha = Math.min(1, a * (sel ? 0.9 : 0.5));
          ctx.drawImage(spr, s.sx - d / 2, s.sy - d / 2, d, d);
          ctx.globalAlpha = Math.min(1, a * (sel ? 0.95 : 0.62));
          ctx.fillStyle = "#fff";
          ctx.beginPath(); ctx.arc(s.sx, s.sy, Math.max(0.6, s.sr * 0.34), 0, 6.283); ctx.fill();
          if (s.sr > 2.1 || sel) {
            // fine diffraction cross, only on the brighter stars
            const L = d * (sel ? 1.3 : 1.05) * 0.5, k = Math.min(1, a) * (sel ? 0.55 : 0.34);
            const col = s.pnl > 0 ? STAR_WIN : STAR_LOSS;
            for (let q = 0; q < 2; q++) {
              const dx = q ? 0 : L, dy = q ? L : 0;
              const lg = ctx.createLinearGradient(s.sx - dx, s.sy - dy, s.sx + dx, s.sy + dy);
              lg.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},0)`); lg.addColorStop(0.5, `rgba(255,255,255,${k})`); lg.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
              ctx.strokeStyle = lg; ctx.lineWidth = 0.7;
              ctx.beginPath(); ctx.moveTo(s.sx - dx, s.sy - dy); ctx.lineTo(s.sx + dx, s.sy + dy); ctx.stroke();
            }
          }
          if (sel) {
            ctx.globalAlpha = 0.9; ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(s.sx, s.sy, s.sr * 2.3 + 3, 0, 6.283); ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
      };
      // faint paths: each group's trades in time order
      ctx.lineWidth = 0.7;
      for (const g of e.groups) {
        const hot = e.hoverId != null && e.stars.find((s) => s.id === e.hoverId)?.g === g.stars[0]?.g;
        const dim = fcs != null && g.stars[0] && g.stars[0].g !== fcs;
        ctx.strokeStyle = `rgba(210,214,230,${dim ? 0.015 : hot ? 0.24 : 0.05})`;
        ctx.beginPath();
        let pen = false;
        for (const s of g.stars) {
          if (!s.vis) { pen = false; continue; }
          if (pen) ctx.lineTo(s.sx, s.sy); else ctx.moveTo(s.sx, s.sy);
          pen = true;
        }
        ctx.stroke();
      }

      drawStars(false); // behind the hole

      if (coreOk) {
        const warm: [number, number, number] = [255, 170, 110];
        const halo = ctx.createRadialGradient(cX, cY, R0 * 0.6, cX, cY, R0 * 6.5);
        halo.addColorStop(0, rgba(warm, 0.16)); halo.addColorStop(0.28, rgba([240, 120, 60], 0.06)); halo.addColorStop(0.6, rgba([200, 80, 40], 0.018)); halo.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = halo; ctx.fillRect(cX - R0 * 6.5, cY - R0 * 6.5, R0 * 13, R0 * 13);
        // the shadow: clean, pure black
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#000";
        ctx.beginPath(); ctx.arc(cX, cY, R0, 0, 6.2832); ctx.fill();
        ctx.globalCompositeOperation = "lighter";
        // lensed accretion disc rendered per-pixel, slightly rolled
        // the hole reacts to the cursor (brighter, spins faster) and ignites on load
        const proxT = e.inside ? 1 - smooth(R0 * 2.5, R0 * 8, Math.hypot(e.mx - cX, e.my - cY)) : 0;
        bhProx += (proxT - bhProx) * kc;
        bhPhase += dt * (1 + 2.6 * bhProx);
        const ig = smooth(0.5, 3.2, it);
        if (!popped && it > 2.7) { popped = true; flare = 1.2; }
        const breath = 0.88 + 0.12 * Math.sin(tt * 0.9);
        if (tt > nextFlare) { flare = Math.max(flare, 0.9); nextFlare = tt + 8 + Math.random() * 7; }
        flare *= Math.exp(-dt * 1.0);
        if (e.ripple !== lastRipple) { lastRipple = e.ripple; flare = Math.max(flare, 0.6); }
        if ((bhFrame++ % every) === 0) {
          if (bhGL) {
            const sAbs = Math.max(Math.abs(sp), 0.04);
            bhS = sAbs;
            bhGL.render(bhPhase, (e.pitch >= 0 ? 1 : -1) * Math.asin(Math.min(0.999, sAbs)), 3.1 + 2.9 * sAbs, 1);
            bhc.clearRect(0, 0, GL_W, GL_H);
            bhc.drawImage(bhGL.canvas, 0, 0);
          } else renderBH(bhPhase, Math.max(Math.abs(sp), 0.04), e.pitch >= 0 ? 1 : -1);
          bl1c.clearRect(0, 0, 96, 48); bl1c.drawImage(bh, 0, 0, 96, 48);
          bl2c.clearRect(0, 0, 24, 12); bl2c.drawImage(bl1, 0, 0, 24, 12);
        }
        const VH = 3.1 + 2.9 * bhS;
        ctx.save();
        ctx.translate(cX, cY); ctx.rotate(ROLL);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.globalAlpha = ig;
        ctx.drawImage(bh, -BH_U * R0, -VH * R0, BH_U * 2 * R0, VH * 2 * R0);
        if (flare > 0.03) { ctx.globalAlpha = Math.min(1, ig * flare * 0.55); ctx.drawImage(bh, -BH_U * R0, -VH * R0, BH_U * 2 * R0, VH * 2 * R0); }
        ctx.globalAlpha = Math.min(1, ig * breath * (0.5 + 0.4 * bhProx + 0.8 * flare));
        ctx.drawImage(bl2, -BH_U * R0, -VH * R0, BH_U * 2 * R0, VH * 2 * R0);
        ctx.restore();
        ctx.globalAlpha = 1;
        // a wide, warm bloom: the glow the whole flow throws on the surrounding sky
        const bloom = ctx.createRadialGradient(cX, cY, R0 * 0.9, cX, cY, R0 * 7.5);
        bloom.addColorStop(0, `rgba(255,176,96,${0.2 * ig * breath * (1 + 0.6 * flare)})`);
        bloom.addColorStop(0.22, `rgba(236,106,44,${0.075 * ig * breath})`);
        bloom.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = bloom; ctx.fillRect(cX - R0 * 7.5, cY - R0 * 7.5, R0 * 15, R0 * 15);
        // hot-spot where the approaching side of the disc beams toward us
        const hx = cX - Math.cos(ROLL) * R0 * 1.15, hy = cY - Math.sin(ROLL) * R0 * 1.15;
        const hs = ctx.createRadialGradient(hx, hy, 0, hx, hy, R0 * 1.0);
        hs.addColorStop(0, `rgba(255,246,232,${Math.min(1, 0.22 + 0.35 * flare)})`); hs.addColorStop(0.35, `rgba(255,170,100,${0.08 + 0.14 * flare})`); hs.addColorStop(1, "rgba(240,110,50,0)");
        ctx.fillStyle = hs; ctx.fillRect(hx - R0, hy - R0, R0 * 2, R0 * 2);
        // crisp inner rim of the photon ring
        const rl = ctx.createLinearGradient(cX - R0, cY, cX + R0, cY);
        rl.addColorStop(0, "rgba(255,252,246,1)"); rl.addColorStop(1, "rgba(255,230,190,0.7)");
        ctx.strokeStyle = rl; ctx.lineWidth = Math.max(1.2, R0 * 0.028);
        ctx.beginPath(); ctx.arc(cX, cY, R0 * 1.004, 0, 6.2832); ctx.stroke();
        // orbiting specks: short tangential dashes, a swirl of dust around the hole
        const cr = Math.cos(ROLL), sr = Math.sin(ROLL);
        ctx.lineWidth = 1; ctx.lineCap = "round";
        for (const d of ringDust) {
          // dust spirals slowly inward and is reborn at the rim
          d.a += dt * 0.55 * d.w * Math.pow(d.rho, -1.5) * (1 + 2.6 * bhProx);
          d.rho -= dt * (0.05 + 0.5 / (d.rho * d.rho)) * d.w * (1 + 1.2 * bhProx);
          if (d.rho < 1.3) { d.rho = 7.5 + Math.random() * 2.2; d.a = Math.random() * 6.2832; }
          const ang = d.a;
          if (!proj(Math.cos(ang) * d.rho * BHR, d.y, Math.sin(ang) * d.rho * BHR)) continue;
          const x1 = P[0] - cX, y1 = P[1] - cY, z1 = P[3];
          if (x1 * x1 + y1 * y1 < R0 * R0 * 1.12) continue;
          const cs = Math.max(-1, Math.min(1, x1 / (R0 * d.rho)));
          const al = Math.min(1, d.al * (0.45 + 0.8 * (0.5 - 0.5 * cs)) * Math.min(1, 1500 / z1)) * ig * smooth(1.25, 1.8, d.rho) * (1 - smooth(8.4, 9.8, d.rho));
          // each speck is drawn as a streak along its orbit: the nearer the hole, the longer and whiter it gets (matter being dragged in)
          const near = 1 - smooth(1.4, 6, d.rho);
          if (!proj(Math.cos(ang - (0.025 + 0.2 * near)) * d.rho * BHR, d.y, Math.sin(ang - (0.025 + 0.2 * near)) * d.rho * BHR)) continue;
          const x2 = P[0] - cX, y2 = P[1] - cY;
          ctx.strokeStyle = `rgba(255,${(150 + 100 * near + 40 * al) | 0},${(95 + 130 * near) | 0},${Math.min(1, al * (0.8 + 0.6 * near))})`;
          ctx.lineWidth = 0.5 + 0.6 * al + 0.5 * near;
          ctx.beginPath(); ctx.moveTo(cX + x1 * cr - y1 * sr, cY + x1 * sr + y1 * cr); ctx.lineTo(cX + x2 * cr - y2 * sr, cY + x2 * sr + y2 * cr); ctx.stroke();
        }
        // infalling stars: comet trails that stretch and redden toward the horizon
        ctx.lineCap = "round";
        for (const f of fallers) {
          if (reduce) break;
          if (f.hold > 0) { f.hold -= dt; continue; }
          const rate = f.vr * (0.5 + 9 / (f.rho * f.rho));
          f.rho -= dt * rate;
          f.a += dt * 1.25 * Math.pow(f.rho, -1.5) * 2.4;
          f.y *= Math.exp(-dt * 0.32 * (1 + 3 / f.rho));
          f.hist.push([f.rho, f.a, f.y]);
          if (f.hist.length > 46) f.hist.shift();
          if (f.rho < 1.1) { flare = Math.min(1.2, flare + 0.35); spawnF(f, false); continue; }
          const red = smooth(1.1, 2.6, f.rho), fadeIn = Math.min(1, f.hist.length / 8);
          let px = NaN, py = NaN;
          const n = f.hist.length;
          for (let i = 0; i < n; i++) {
            const h = f.hist[i];
            if (!proj(Math.cos(h[1]) * h[0] * BHR, h[2], Math.sin(h[1]) * h[0] * BHR)) { px = NaN; continue; }
            if (P[3] > cZ) lens();
            const x = P[0], y = P[1];
            if (!Number.isNaN(px)) {
              const k = i / (n - 1);
              const al = k * k * 0.95 * (0.35 + 0.65 * red) * fadeIn * ig;
              ctx.strokeStyle = `rgba(255,${(120 + 120 * red) | 0},${(70 + 130 * red) | 0},${al})`;
              ctx.lineWidth = 0.3 + 1.5 * k;
              ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
            }
            px = x; py = y;
          }
        }
      }
      drawStars(true); // in front of the hole

      // labels
      ctx.globalCompositeOperation = "source-over";
      e.labels = [];
      ctx.textAlign = "center";
      ctx.shadowColor = "rgba(0,0,0,0.95)"; ctx.shadowBlur = 7;
      e.groups.forEach((g, gi) => {
        if (!proj(g.cx, g.cy - 40, g.cz)) { g.ok = false; return; }
        g.ok = true; g.sx = P[0]; g.sy = P[1]; g.sk = P[2];
        if (coreOk) {
          // keep captions clear of the black hole and its disc
          const ex = (P[0] - cX) / (R0 * 5.2), ey = (P[1] - cY) / (R0 * 2.3);
          if (ex * ex + ey * ey < 1) P[1] = cY + (ey >= 0 ? 1 : -1) * R0 * 2.3 * Math.sqrt(Math.max(0.0, 1 - ex * ex)) + (ey >= 0 ? 6 : -34);
        }
        const dim = fcs != null && fcs !== gi;
        const fade = Math.min(1, 1900 / P[3]) * (dim ? 0.3 : 1) * smooth(2.5, 3.5, it);
        const name = g.key;
        ctx.font = `600 ${Math.max(10.5, Math.min(14, 12.5 * P[2] * 2.2))}px ${font}`;
        const w = ctx.measureText(name).width;
        ctx.fillStyle = `rgba(245,246,250,${0.9 * fade})`;
        ctx.fillText(name, P[0], P[1]);
        ctx.font = `400 11px ${font}`;
        const sub = `${g.n} trade${g.n === 1 ? "" : "s"} · ${money(g.net, true)}`;
        ctx.fillStyle = `rgba(190,194,208,${0.75 * fade})`;
        ctx.fillText(sub, P[0], P[1] + 15);
        e.labels.push({ gi, x: P[0] - Math.max(w, 70) / 2, y: P[1] - 14, w: Math.max(w, 70), h: 34 });
      });
      if (coreOk) {
        const hot = Math.hypot(e.mx - cX, e.my - cY) < R0 * 3.2 && e.inside;
        e.coreHot = hot;
        ctx.font = `500 10px ${font}`;
        ctx.fillStyle = `rgba(200,204,216,${hot ? 0.95 : 0.6})`;
        ctx.fillText("NET P&L", cX, cY + R0 * 3.05);
        ctx.font = `600 ${Math.max(13, Math.min(19, 15 * cK * 2.2))}px ${font}`;
        ctx.fillStyle = `rgba(250,250,252,${hot ? 1 : 0.9})`;
        ctx.fillText(money(e.net, true), cX, cY + R0 * 3.05 + 19);
      }
      ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.clearInterval(themeTimer); bhGL?.dispose(); };
  }, []);

  /* ---------- input ---------- */
  const rel = (ev: React.PointerEvent | React.WheelEvent) => {
    const r = cv.current!.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const onDown = (ev: React.PointerEvent) => {
    const e = E.current, p = rel(ev);
    setTouched(true);
    E.current.vyaw = 0; E.current.vpitch = 0; E.current.lm = 0;
    (ev.currentTarget as HTMLElement).setPointerCapture?.(ev.pointerId);
    e.pointers.set(ev.pointerId, p);
    e.idle = 0;
    if (e.pointers.size === 1) e.drag = { x: p.x, y: p.y, moved: 0, t: performance.now() };
    if (e.pointers.size === 2) {
      const [a, b] = [...e.pointers.values()];
      e.pinch = Math.hypot(a.x - b.x, a.y - b.y);
      e.drag = null;
    }
  };
  const onMove = (ev: React.PointerEvent) => {
    const e = E.current, p = rel(ev);
    e.mx = p.x; e.my = p.y; e.inside = true;
    if (!e.pointers.has(ev.pointerId)) return;
    e.pointers.set(ev.pointerId, p);
    e.idle = 0;
    if (e.pointers.size === 2) {
      const [a, b] = [...e.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (e.pinch > 0) e.tdist = Math.max(260, Math.min(1900, e.tdist * (e.pinch / d)));
      e.pinch = d;
      return;
    }
    if (e.drag) {
      const dx = p.x - e.drag.x, dy = p.y - e.drag.y;
      e.drag.moved += Math.abs(dx) + Math.abs(dy);
      e.drag.x = p.x; e.drag.y = p.y;
      e.yaw -= dx * 0.0052;
      e.pitch = Math.max(-1.35, Math.min(1.35, e.pitch + dy * 0.0042));
      const nm = performance.now(), dtm = Math.max(8, nm - (e.lm || nm - 16)) / 1000; e.lm = nm;
      const cl = (v: number) => Math.max(-3.2, Math.min(3.2, v));
      e.vyaw = cl(e.vyaw * 0.55 + (-dx * 0.0052 / dtm) * 0.45); e.vpitch = cl(e.vpitch * 0.55 + (dy * 0.0042 / dtm) * 0.45);
    }
  };
  const onUp = (ev: React.PointerEvent) => {
    const e = E.current, p = rel(ev);
    const d = e.drag;
    e.pointers.delete(ev.pointerId);
    e.pinch = 0;
    if (performance.now() - e.lm > 90) { e.vyaw = 0; e.vpitch = 0; }
    if (e.pointers.size === 0) e.drag = null;
    if (!d || d.moved > (ev.pointerType === "touch" ? 12 : 6) || performance.now() - d.t > 2000) return;
    // a click
    // hit-test at the release point (pressing clears the hover highlight, and touch screens have no hover)
    let hit: Star | null = null, best = 1e9;
    for (const st of e.stars) {
      if (!st.vis || (e.focus != null && st.g !== e.focus)) continue;
      const d = Math.hypot(st.sx - p.x, st.sy - p.y);
      const lim = Math.max(e.pointers.size === 0 && ev.pointerType === "touch" ? 22 : 12, st.sr * 2.4);
      if (d < lim && d < best) { best = d; hit = st; }
    }
    if (hit) { setSel(hit.id); setPanel(false); return; }
    const lab = e.labels.find((l) => p.x >= l.x && p.x <= l.x + l.w && p.y >= l.y && p.y <= l.y + l.h);
    if (lab) { focusGroup(lab.gi); return; }
    if (Math.hypot(p.x - e.core.x, p.y - e.core.y) < e.core.r) { e.ripple = performance.now() / 1000; setPanel((v) => !v); setSel(null); return; }
    setSel(null);
  };
  const onWheel = (ev: React.WheelEvent) => {
    const e = E.current;
    e.idle = 0;
    e.tdist = Math.max(260, Math.min(1900, e.tdist * Math.exp(ev.deltaY * 0.0011)));
  };
  const focusGroup = (gi: number | null) => {
    const e = E.current;
    setFocus(gi);
    if (gi == null) { e.tx = e.ty = e.tz = 0; e.tdist = 760; return; }
    const g = e.groups[gi];
    if (!g) return;
    e.tx = g.cx; e.ty = g.cy; e.tz = g.cz; e.tdist = 520;
    setPanel(false);
  };
  const reset = () => { focusGroup(null); setSel(null); setPanel(false); const e = E.current; e.yaw = 0.55; e.pitch = 0.2; };

  useEffect(() => {
    const k = (ev: KeyboardEvent) => {
      if ((ev.key === "r" || ev.key === "R") && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !(ev.target instanceof HTMLInputElement) && !(ev.target instanceof HTMLTextAreaElement)) { reset(); return; }
      if (ev.key !== "Escape") return;
      if (sel) setSel(null); else if (panel) setPanel(false); else if (E.current.focus != null) focusGroup(null); else onExit?.();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const selTrade = sel ? trades.find((t) => t.id === sel) ?? null : null;
  const hovTrade = hover ? trades.find((t) => t.id === hover.id) ?? null : null;
  const fmtDate = (s: string) => { const d = new Date(s); return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); };
  const empty = trades.length === 0;

  const GOLD = "246,226,184", STEEL = "169,191,230";
  const tone = (v: number) => `rgb(${v >= 0 ? GOLD : STEEL})`;
  const glass = "border border-white/[.09] bg-[rgba(9,9,13,.6)] backdrop-blur-2xl shadow-[0_1.5rem_3.75rem_-1.5rem_rgba(0,0,0,.9),inset_0_1px_0_rgba(255,255,255,.06)]";
  const chip = `${glass} rounded-full px-4 py-1.5 text-[0.71875rem] font-medium tracking-wide text-[rgba(255,255,255,.70)] transition-all duration-200 hover:border-white/20 hover:bg-white/[.07] hover:text-[rgb(255,255,255)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[rgba(246,226,184,.5)]`;
  const label = "text-[0.625rem] font-medium uppercase tracking-[0.2em] text-[rgba(255,255,255,.38)]";
  const hairline = <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-[rgba(246,226,184,.55)] to-transparent" />;

  return (
    <div ref={wrap} className="absolute inset-0 select-none overflow-hidden bg-black" style={{ touchAction: "none" }}>
      <style>{`@keyframes gxFade{from{opacity:0;transform:translateY(0.5rem)}to{opacity:1;transform:none}}.gx-fade{animation:gxFade .9s cubic-bezier(.2,.8,.2,1) both}@keyframes gxTitle{0%{opacity:0;letter-spacing:.9em;filter:blur(0.625rem);transform:translateY(0.375rem)}22%{opacity:1;letter-spacing:.5em;filter:blur(0);transform:none}68%{opacity:1;letter-spacing:.46em}100%{opacity:0;letter-spacing:.42em;filter:blur(0.25rem);transform:translateY(-0.625rem)}}.gx-title{animation:gxTitle 3.7s cubic-bezier(.22,.8,.22,1) both}@keyframes gxLine{0%{transform:scaleX(0);opacity:0}30%{opacity:1}100%{transform:scaleX(1);opacity:0}}.gx-line{animation:gxLine 3.2s cubic-bezier(.22,.8,.22,1) both}@media (prefers-reduced-motion:reduce){.gx-fade,.gx-title,.gx-line{animation:none}}@keyframes gxIn{from{opacity:0;transform:translateY(0.625rem) scale(.985)}to{opacity:1;transform:none}}.gx-in{animation:gxIn .42s cubic-bezier(.2,.8,.2,1) both}@media (prefers-reduced-motion:reduce){.gx-in{animation:none}}`}</style>
      <canvas ref={cv} aria-label="Your trades as a galaxy" role="img"
        className="block h-full w-full cursor-grab active:cursor-grabbing"
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onPointerLeave={() => { E.current.inside = false; E.current.mx = -1; E.current.my = -1; }} onWheel={onWheel} />
      <div className="pointer-events-none absolute inset-0" style={{ boxShadow: "inset 0 0 10rem 2.5rem rgba(0,0,0,.65)" }} />

      {introOn && !empty && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-start pt-[17vh]" aria-hidden>
          <div className="gx-title text-center text-[0.8125rem] font-medium uppercase text-[rgba(255,255,255,.85)] sm:text-[0.9375rem]" style={{ animationDelay: ".25s" }}>Your trading universe</div>
          <div className="gx-line mt-5 h-px w-40 origin-center bg-gradient-to-r from-transparent via-[rgba(246,226,184,.7)] to-transparent" style={{ animationDelay: ".5s" }} />
          <div className="gx-title mt-4 text-[0.65625rem] uppercase text-[rgba(255,255,255,.40)]" style={{ animationDelay: ".6s" }}>{trades.length} trade{trades.length === 1 ? "" : "s"} · {E.current.groups.length || ""} orbits</div>
        </div>
      )}

      {/* back: a small glass ring level with the island */}
      {onExit && (
        <button type="button" onClick={onExit} aria-label="Back to dashboard" title="Back (Esc)"
          className="gx-fade group absolute left-3 top-2 z-10 flex h-[2.125rem] w-[2.125rem] items-center justify-center rounded-full border border-[rgba(255,255,255,.10)] bg-[rgba(10,10,12,.55)] text-[rgba(255,255,255,.55)] shadow-[inset_0_1px_0_rgba(255,255,255,.06),0_0.625rem_1.75rem_-0.875rem_rgba(0,0,0,.9)] backdrop-blur-xl transition-all duration-300 hover:border-[rgba(246,226,184,.35)] hover:text-[rgba(246,226,184,.95)] hover:shadow-[0_0_1.375rem_-0.375rem_rgba(246,226,184,.35)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[rgba(246,226,184,.5)] sm:left-4"
          style={{ animationDelay: "2.6s" }}>
          <svg viewBox="0 0 24 24" className="h-[0.9375rem] w-[0.9375rem] transition-transform duration-300 group-hover:-translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 6.5L9 12l5.5 5.5" /></svg>
        </button>
      )}

      {/* grouping: bare words, top right, level with the island */}
      <div className="gx-fade pointer-events-auto absolute right-3 top-[3.25rem] z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap justify-end gap-x-0.5 sm:right-4 lg:top-[0.6875rem]" role="tablist" aria-label="Group by" style={{ animationDelay: "2.8s" }}>
        {MODES.map((m) => (
          <button key={m.id} type="button" role="tab" aria-selected={mode === m.id} onClick={() => setMode(m.id)}
            className="group relative rounded-full px-2.5 py-1.5 text-[0.65625rem] font-medium tracking-[0.06em] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[rgba(246,226,184,.4)]">
            <span className={`transition-colors duration-300 ${mode === m.id ? "text-[rgba(246,226,184,.92)]" : "text-[rgba(255,255,255,.34)] group-hover:text-[rgba(255,255,255,.72)]"}`}>{m.label}</span>
            <span aria-hidden className={`absolute inset-x-2.5 -bottom-px h-px origin-center bg-gradient-to-r from-transparent via-[rgba(246,226,184,.7)] to-transparent transition-transform duration-500 ${mode === m.id ? "scale-x-100" : "scale-x-0"}`} />
          </button>
        ))}
      </div>

      {/* focus chip */}
      {focus != null && E.current.groups[focus] && (
        <button type="button" onClick={() => focusGroup(null)}
          className={`gx-in absolute left-1/2 top-[5.75rem] -translate-x-1/2 lg:top-[3.5rem] ${chip} text-[rgba(255,255,255,.85)]`}>
          {E.current.groups[focus].key} · {E.current.groups[focus].n} trade{E.current.groups[focus].n === 1 ? "" : "s"} · <span className="tabular-nums" style={{ color: tone(E.current.groups[focus].net) }}>{money(E.current.groups[focus].net, true)}</span> <span className="ml-1 text-[rgba(255,255,255,.45)]">✕</span>
        </button>
      )}

      {/* hover tag */}
      {hovTrade && hover && !sel && (
        <div className={`pointer-events-none absolute z-10 rounded-xl px-3.5 py-2.5 text-[0.75rem] ${glass}`}
          style={{ left: Math.max(8, Math.min(hover.x + 14, (wrap.current?.clientWidth ?? 600) - 200)), top: Math.max(8, hover.y - 56) }}>
          <div className="flex items-baseline justify-between gap-6">
            <span className="font-medium tracking-wide text-[rgba(255,255,255,.95)]">{hovTrade.ticker} · {hovTrade.direction}</span>
            <span className="tabular-nums" style={{ color: tone(hovTrade.returned) }}>{money2(hovTrade.returned, true)}</span>
          </div>
          <div className="mt-0.5 text-[rgba(255,255,255,.45)]">{fmtDate(hovTrade.datetime)}{hovTrade.session ? ` · ${hovTrade.session}` : ""}</div>
        </div>
      )}

      {/* hint */}
      <div className={`pointer-events-none absolute bottom-4 left-1/2 hidden -translate-x-1/2 text-[0.6875rem] tracking-[0.12em] text-[rgba(255,255,255,.32)] transition-opacity duration-700 md:block md:bottom-6 ${touched ? "opacity-0" : "opacity-100"}`}>DRAG TO ORBIT · SCROLL TO ZOOM · CLICK THE BLACK HOLE · R TO RESET</div>
      {empty && (
        <div className="pointer-events-none absolute inset-x-0 top-[62%] text-center text-[0.78125rem] tracking-wide text-[rgba(255,255,255,.45)]">Log your first trade and it will appear here as a star.</div>
      )}

      {/* trade card */}
      {selTrade && (
        <div className={`gx-in absolute bottom-16 left-4 right-4 z-20 rounded-2xl p-5 sm:bottom-20 sm:left-6 sm:right-auto sm:w-[21.5rem] ${glass}`}>
          {hairline}
          <button type="button" onClick={() => setSel(null)} className="absolute right-4 top-3.5 text-[0.75rem] text-[rgba(255,255,255,.35)] transition-colors hover:text-[rgba(255,255,255,.80)]" aria-label="Close">✕</button>
          <div className={label}>{fmtDate(selTrade.datetime)}{selTrade.session ? ` · ${selTrade.session}` : ""}</div>
          <div className="mt-3 flex items-baseline gap-3">
            <div className="text-[1.75rem] font-medium leading-none tabular-nums" style={{ color: tone(selTrade.returned) }}>{money2(selTrade.returned, true)}</div>
            <div className="text-[0.78125rem] tracking-wide text-[rgba(255,255,255,.50)]">{selTrade.ticker} · {selTrade.direction}</div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3 border-t border-white/[.07] pt-4 text-[0.75rem]">
            <div><div className={label}>Result</div><div className="mt-1.5 text-[rgba(255,255,255,.90)]">{selTrade.status}</div></div>
            <div><div className={label}>R</div><div className="mt-1.5 tabular-nums text-[rgba(255,255,255,.90)]">{selTrade.risked > 0 ? `${(selTrade.returned / selTrade.risked).toFixed(2)}R` : "—"}</div></div>
            <div><div className={label}>Mood</div><div className="mt-1.5 text-[rgba(255,255,255,.90)]">{selTrade.emotion ?? "—"}</div></div>
          </div>
          {plainConfluences(selTrade).length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {plainConfluences(selTrade).map((c) => <span key={c} className="rounded-full border border-white/10 bg-white/[.03] px-2.5 py-0.5 text-[0.6875rem] text-[rgba(255,255,255,.65)]">{c}</span>)}
            </div>
          )}
          {selTrade.notes ? <p className="mt-4 line-clamp-3 text-[0.75rem] leading-relaxed text-[rgba(255,255,255,.50)]">{selTrade.notes}</p> : null}
          <button type="button" onClick={() => onOpenTrade(selTrade.id)} className="mt-5 w-full rounded-xl bg-gradient-to-b from-[#fbeccb] to-[#e6c88c] py-2.5 text-[0.75rem] font-semibold tracking-wide shadow-[0_0.5rem_1.5rem_-0.5rem_rgba(246,226,184,.5)] transition-all duration-200 hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(246,226,184,.6)]"><span className="text-[#17120a]">Open trade</span></button>
        </div>
      )}

      {/* overview (the black hole) */}
      {panel && !empty && (
        <div className={`gx-in absolute inset-x-3 bottom-16 top-24 z-20 overflow-auto rounded-2xl p-6 sm:inset-x-auto sm:bottom-20 sm:right-6 sm:top-20 sm:w-[23.25rem] ${glass}`}>
          {hairline}
          <button type="button" onClick={() => setPanel(false)} className="absolute right-4 top-3.5 text-[0.75rem] text-[rgba(255,255,255,.35)] transition-colors hover:text-[rgba(255,255,255,.80)]" aria-label="Close">✕</button>
          <div className={label}>Net P&amp;L</div>
          <div className="mt-3 text-[2.375rem] font-medium leading-none tabular-nums tracking-tight" style={{ color: tone(stats.net) }}>{money2(stats.net, true)}</div>
          <div className="mt-2 text-[0.71875rem] tracking-wide text-[rgba(255,255,255,.40)]">{stats.n} trades</div>
          <svg viewBox="0 0 300 64" className="mt-5 h-16 w-full overflow-visible" preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id="gxArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={`rgb(${GOLD})`} stopOpacity=".22" /><stop offset="1" stopColor={`rgb(${GOLD})`} stopOpacity="0" /></linearGradient>
              <linearGradient id="gxLine" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor={`rgb(${GOLD})`} stopOpacity=".35" /><stop offset="1" stopColor={`rgb(${GOLD})`} /></linearGradient>
            </defs>
            {stats.curve.length > 1 && (() => {
              const lo = Math.min(0, ...stats.curve), hi = Math.max(0, ...stats.curve), span = hi - lo || 1;
              const ys = (v: number) => 58 - ((v - lo) / span) * 52;
              const pts = stats.curve.map((v, i) => `${(i / (stats.curve.length - 1)) * 300},${ys(v)}`).join(" ");
              return (<><line x1="0" x2="300" y1={ys(0)} y2={ys(0)} stroke="rgba(255,255,255,.1)" strokeDasharray="2 5" vectorEffect="non-scaling-stroke" /><polygon points={`0,${ys(0)} ${pts} 300,${ys(0)}`} fill="url(#gxArea)" /><polyline points={pts} fill="none" stroke="url(#gxLine)" strokeWidth="1.4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></>);
            })()}
          </svg>
          <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-5 border-t border-white/[.07] pt-5 text-[0.75rem]">
            {[
              ["Win rate", `${stats.winRate.toFixed(1)}%`],
              ["Profit factor", stats.pf == null ? "—" : stats.pf === Infinity ? "∞" : stats.pf.toFixed(2)],
              ["Average R", stats.avgR == null ? "—" : `${stats.avgR >= 0 ? "+" : ""}${stats.avgR.toFixed(2)}R`],
              ["Best / worst", `${money(stats.best, true)} / ${money(stats.worst, true)}`],
            ].map(([k, v]) => (<div key={k}><div className={label}>{k}</div><div className="mt-1.5 text-[0.9375rem] tabular-nums text-[rgba(255,255,255,.90)]">{v}</div></div>))}
          </div>
          <div className={`mt-7 ${label}`}>Clusters · {MODES.find((m) => m.id === mode)!.label}</div>
          <div className="mt-4 space-y-4">
            {groupsUi.map((g, i) => {
              const max = Math.max(1, ...groupsUi.map((x) => Math.abs(x.net)));
              const c = g.net >= 0 ? GOLD : STEEL;
              return (
                <button key={g.key} type="button" onClick={() => focusGroup(i)} className="group block w-full text-left">
                  <div className="flex items-baseline justify-between text-[0.78125rem]"><span className="text-[rgba(255,255,255,.80)] transition-colors group-hover:text-[rgb(255,255,255)]">{g.key}</span><span className="tabular-nums" style={{ color: `rgb(${c})` }}>{money(g.net, true)}</span></div>
                  <div className="mt-2 h-[2px] overflow-hidden rounded-full bg-white/[.07]"><div className="h-full rounded-full transition-all duration-500" style={{ width: `${(Math.abs(g.net) / max) * 100}%`, background: `linear-gradient(90deg, rgba(${c},.2), rgba(${c},.95))` }} /></div>
                  <div className="mt-1.5 text-[0.6875rem] text-[rgba(255,255,255,.32)]">{g.n} trade{g.n === 1 ? "" : "s"} · {Math.round((g.wins / g.n) * 100)}% win</div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
