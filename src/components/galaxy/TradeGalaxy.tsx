import { useEffect, useMemo, useRef, useState } from "react";
import type { Trade } from "@/lib/trades";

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
    case "setup": return t.confluences?.[0] ?? "No setup";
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
  grd.addColorStop(0.1, `rgba(${(r + 255 * 2) / 3 | 0},${(gg + 255 * 2) / 3 | 0},${(b + 255 * 2) / 3 | 0},0.95)`);
  grd.addColorStop(0.28, `rgba(${r},${gg},${b},0.45)`);
  grd.addColorStop(0.6, `rgba(${r},${gg},${b},0.09)`);
  grd.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, 96, 96);
  return c;
}

export function TradeGalaxy({ trades, onOpenTrade }: { trades: Trade[]; onOpenTrade: (id: string) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<Mode>("session");
  const [focus, setFocus] = useState<number | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [panel, setPanel] = useState(false);
  const [hide, setHide] = useState({ win: false, loss: false });
  const [groupsUi, setGroupsUi] = useState<{ key: string; n: number; net: number; wins: number }[]>([]);

  const E = useRef({
    stars: [] as Star[], groups: [] as Grp[], dust: [] as Dust[], clouds: [] as Cloud[],
    yaw: 0.55, pitch: -0.42, dist: 1000, tdist: 1000,
    cx: 0, cy: 0, cz: 0, tx: 0, ty: 0, tz: 0,
    W: 0, H: 0, dpr: 1, f: 700,
    drag: null as null | { x: number; y: number; moved: number; t: number },
    pinch: 0, pointers: new Map<number, { x: number; y: number }>(),
    idle: 0, mx: -1, my: -1, inside: false,
    hoverId: null as string | null, labels: [] as { gi: number; x: number; y: number; w: number; h: number }[],
    core: { x: 0, y: 0, r: 0 }, coreHot: false,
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
          t, id: t.id, g: gi, x: prev ? prev.x : x * 0.35, y: prev ? prev.y : y * 0.35, z: prev ? prev.z : z * 0.35, gx: x, gy: y, gz: z,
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
    e.tx = e.ty = e.tz = 0; e.tdist = 1000;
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
      e.sprites = { win: sprite(e.colors.win), loss: sprite(e.colors.loss), flat: sprite([210, 214, 226]) };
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

    let last = performance.now(), raf = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const tt = now / 1000;
      const kc = 1 - Math.exp(-dt * 3.4);
      e.cx += (e.tx - e.cx) * kc; e.cy += (e.ty - e.cy) * kc; e.cz += (e.tz - e.cz) * kc;
      e.dist += (e.tdist - e.dist) * kc;
      e.idle += dt;
      if (!e.drag && e.idle > 2.2 && !e.panel) e.yaw += dt * 0.045;
      cy_ = Math.cos(e.yaw); sy_ = Math.sin(e.yaw); cp = Math.cos(e.pitch); sp = Math.sin(e.pitch);
      const km = 1 - Math.exp(-dt * 4.2);
      for (const s of e.stars) { s.x += (s.gx - s.x) * km; s.y += (s.gy - s.y) * km; s.z += (s.gz - s.z) * km; }

      const W = e.W, H = e.H;
      ctx.setTransform(e.dpr, 0, 0, e.dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#020205";
      ctx.fillRect(0, 0, W, H);
      const bg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
      bg.addColorStop(0, rgba(e.colors.ui, 0.07)); bg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

      ctx.globalCompositeOperation = "lighter";
      // nebula clouds
      for (const c of e.clouds) {
        if (!proj(c.x, c.y, c.z)) continue;
        const rad = c.r * P[2];
        const col: [number, number, number] = c.hue > 0.5 ? e.colors.ui : [200, 190, 175];
        const g = ctx.createRadialGradient(P[0], P[1], 0, P[0], P[1], rad);
        g.addColorStop(0, rgba(col, c.a)); g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g; ctx.fillRect(P[0] - rad, P[1] - rad, rad * 2, rad * 2);
      }
      // dust
      for (const d of e.dust) {
        if (!proj(d.x, d.y, d.z)) continue;
        const a = d.a * (0.7 + 0.3 * Math.sin(tt * 0.8 + d.ph)) * Math.min(1, 1500 / P[3]);
        ctx.fillStyle = `rgba(225,228,240,${a})`;
        const s = Math.max(0.45, Math.min(1.7, d.s * P[2] * 1.4));
        ctx.beginPath(); ctx.arc(P[0], P[1], s, 0, 6.2832); ctx.fill();
      }

      // project stars
      const coreOk = proj(0, 0, 0);
      const cX = P[0], cY = P[1], cK = P[2], cZ = P[3];
      const R0 = 46 * cK;
      e.core.x = cX; e.core.y = cY; e.core.r = R0 * 3.2;
      const hideWin = e.hide.win, hideLoss = e.hide.loss, fcs = e.focus;
      let nearest: Star | null = null, nd = 1e9;
      for (const s of e.stars) {
        s.vis = false;
        if ((hideWin && s.pnl > 0) || (hideLoss && s.pnl < 0)) continue;
        if (!proj(s.x, s.y, s.z)) continue;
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
        return a;
      };
      const drawStars = (front: boolean) => {
        for (const s of e.stars) {
          if (!s.vis || (s.sz > cZ) === front) continue;
          const a = alphaOf(s);
          const sp = e.sprites!;
          const spr = s.pnl > 0 ? sp.win : s.pnl < 0 ? sp.loss : sp.flat;
          const sel = e.sel === s.id || e.hoverId === s.id;
          const d = Math.max(7, s.sr * 7.5) * (sel ? 1.5 : 1);
          ctx.globalAlpha = Math.min(1, a);
          ctx.drawImage(spr, s.sx - d / 2, s.sy - d / 2, d, d);
          ctx.globalAlpha = Math.min(1, a * 0.95);
          ctx.fillStyle = "#fff";
          ctx.beginPath(); ctx.arc(s.sx, s.sy, Math.max(0.7, s.sr * 0.42), 0, 6.283); ctx.fill();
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
        ctx.strokeStyle = `rgba(210,214,230,${dim ? 0.02 : hot ? 0.26 : 0.075})`;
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
        const warm: [number, number, number] = [255, 226, 190];
        const halo = ctx.createRadialGradient(cX, cY, R0 * 0.5, cX, cY, R0 * 7);
        halo.addColorStop(0, rgba(warm, 0.22)); halo.addColorStop(0.35, rgba(e.colors.ui, 0.07)); halo.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = halo; ctx.fillRect(cX - R0 * 7, cY - R0 * 7, R0 * 14, R0 * 14);
        const ringPts = (rad: number, behind: boolean, fn: (x: number, y: number, ang: number) => void) => {
          const N = 90;
          for (let i = 0; i <= N; i++) {
            const a = (i / N) * 6.2832;
            if (!proj(Math.cos(a) * rad, 0, Math.sin(a) * rad) || (P[3] > cZ) !== behind) { fn(NaN, NaN, a); continue; }
            fn(P[0], P[1], a);
          }
        };
        const disc = (behind: boolean) => {
          for (let i = 0; i < 13; i++) {
            const rad = (1.5 + i * 0.2) * 40;
            ctx.lineWidth = Math.max(1, (2.4 + (12 - i) * 0.2) * cK * 2.6);
            let prev: [number, number, number] | null = null;
            ringPts(rad, behind, (x, y, a) => {
              if (Number.isNaN(x)) { prev = null; return; }
              const flick = 0.55 + 0.45 * Math.sin(a * 2 - tt * 1.7 + i);
              const heat = 1 - i / 14;
              if (prev) {
                ctx.strokeStyle = `rgba(${255},${(200 + heat * 40) | 0},${(150 + heat * 80) | 0},${0.14 + 0.42 * heat * flick})`;
                ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(x, y); ctx.stroke();
              }
              prev = [x, y, a];
            });
          }
        };
        disc(true);
        // lens flare streak
        const fl = ctx.createLinearGradient(cX - R0 * 5, cY, cX + R0 * 5, cY);
        fl.addColorStop(0, "rgba(255,230,200,0)"); fl.addColorStop(0.5, "rgba(255,236,214,0.35)"); fl.addColorStop(1, "rgba(255,230,200,0)");
        ctx.fillStyle = fl; ctx.fillRect(cX - R0 * 5, cY - 0.8, R0 * 10, 1.6);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#000";
        ctx.beginPath(); ctx.arc(cX, cY, R0 * 1.02, 0, 6.283); ctx.fill();
        ctx.globalCompositeOperation = "lighter";
        const pr = ctx.createRadialGradient(cX, cY, R0 * 0.98, cX, cY, R0 * 1.45);
        pr.addColorStop(0, "rgba(255,246,232,1)"); pr.addColorStop(0.14, "rgba(255,224,184,0.62)"); pr.addColorStop(0.5, "rgba(255,200,150,0.16)"); pr.addColorStop(1, "rgba(255,200,150,0)");
        ctx.fillStyle = pr;
        ctx.beginPath(); ctx.arc(cX, cY, R0 * 1.45, 0, 6.2832); ctx.arc(cX, cY, R0 * 0.98, 0, 6.2832, true); ctx.fill("evenodd");
        disc(false);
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
        const dim = fcs != null && fcs !== gi;
        const fade = Math.min(1, 1900 / P[3]) * (dim ? 0.3 : 1);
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
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.clearInterval(themeTimer); };
  }, []);

  /* ---------- input ---------- */
  const rel = (ev: React.PointerEvent | React.WheelEvent) => {
    const r = cv.current!.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };
  const onDown = (ev: React.PointerEvent) => {
    const e = E.current, p = rel(ev);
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
      e.yaw += dx * 0.0052;
      e.pitch = Math.max(-1.35, Math.min(1.35, e.pitch + dy * 0.0042));
    }
  };
  const onUp = (ev: React.PointerEvent) => {
    const e = E.current, p = rel(ev);
    const d = e.drag;
    e.pointers.delete(ev.pointerId);
    e.pinch = 0;
    if (e.pointers.size === 0) e.drag = null;
    if (!d || d.moved > 6 || performance.now() - d.t > 600) return;
    // a click
    if (e.hoverId) { setSel(e.hoverId); setPanel(false); return; }
    const lab = e.labels.find((l) => p.x >= l.x && p.x <= l.x + l.w && p.y >= l.y && p.y <= l.y + l.h);
    if (lab) { focusGroup(lab.gi); return; }
    if (Math.hypot(p.x - e.core.x, p.y - e.core.y) < e.core.r) { setPanel((v) => !v); setSel(null); return; }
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
    if (gi == null) { e.tx = e.ty = e.tz = 0; e.tdist = 1000; return; }
    const g = e.groups[gi];
    if (!g) return;
    e.tx = g.cx; e.ty = g.cy; e.tz = g.cz; e.tdist = 520;
    setPanel(false);
  };
  const reset = () => { focusGroup(null); setSel(null); setPanel(false); const e = E.current; e.yaw = 0.55; e.pitch = -0.42; };

  const selTrade = sel ? trades.find((t) => t.id === sel) ?? null : null;
  const hovTrade = hover ? trades.find((t) => t.id === hover.id) ?? null : null;
  const fmtDate = (s: string) => { const d = new Date(s); return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); };
  const empty = trades.length === 0;

  return (
    <div ref={wrap} className="absolute inset-0 select-none overflow-hidden bg-black" style={{ touchAction: "none" }}>
      <canvas ref={cv} aria-label="Your trades as a galaxy" role="img"
        className="block h-full w-full cursor-grab active:cursor-grabbing"
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onPointerLeave={() => { E.current.inside = false; E.current.mx = -1; E.current.my = -1; }} onWheel={onWheel} />

      {/* header */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-3 p-4 sm:p-6">
        <div>
          <div className="text-[15px] font-medium tracking-tight text-white/90">Galaxy</div>
          <div className="mt-0.5 text-[12px] text-white/45">{empty ? "No trades yet" : `${trades.length} trade${trades.length === 1 ? "" : "s"} · grouped by ${MODES.find((m) => m.id === mode)!.label.toLowerCase()}`}</div>
        </div>
        <div className="pointer-events-auto flex max-w-full flex-wrap gap-1 rounded-full border border-white/10 bg-black/40 p-1 backdrop-blur-xl">
          {MODES.map((m) => (
            <button key={m.id} type="button" onClick={() => setMode(m.id)}
              className={`rounded-full px-3 py-1 text-[12px] transition-colors ${mode === m.id ? "bg-white/90 text-black" : "text-white/60 hover:text-white"}`}>{m.label}</button>
          ))}
        </div>
      </div>

      {/* focus chip */}
      {focus != null && E.current.groups[focus] && (
        <button type="button" onClick={() => focusGroup(null)}
          className="absolute left-1/2 top-[76px] -translate-x-1/2 rounded-full border border-white/15 bg-black/50 px-3.5 py-1.5 text-[12px] text-white/85 backdrop-blur-xl transition-colors hover:bg-black/70 sm:top-[68px]">
          {E.current.groups[focus].key} · {E.current.groups[focus].n} trade{E.current.groups[focus].n === 1 ? "" : "s"} · {money(E.current.groups[focus].net, true)} <span className="ml-1 text-white/50">✕</span>
        </button>
      )}

      {/* hover tag */}
      {hovTrade && hover && !sel && (
        <div className="pointer-events-none absolute z-10 rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-[12px] backdrop-blur-xl"
          style={{ left: Math.min(hover.x + 14, (wrap.current?.clientWidth ?? 600) - 190), top: Math.max(8, hover.y - 54) }}>
          <div className="flex items-baseline justify-between gap-6">
            <span className="font-medium text-white/95">{hovTrade.ticker} · {hovTrade.direction}</span>
            <span className="tabular-nums" style={{ color: hovTrade.returned >= 0 ? "rgb(var(--theme-metric-rgb))" : "rgb(var(--theme-neg-rgb))" }}>{money2(hovTrade.returned, true)}</span>
          </div>
          <div className="mt-0.5 text-white/50">{fmtDate(hovTrade.datetime)}{hovTrade.session ? ` · ${hovTrade.session}` : ""}</div>
        </div>
      )}

      {/* legend + hint */}
      <div className="absolute bottom-4 left-4 flex items-center gap-4 text-[12px] text-white/55 sm:bottom-6 sm:left-6">
        <button type="button" onClick={() => setHide((h) => ({ ...h, win: !h.win }))} className={`flex items-center gap-2 transition-opacity ${hide.win ? "opacity-35" : ""}`}>
          <span className="h-2 w-2 rounded-full" style={{ background: "rgb(var(--theme-metric-rgb))", boxShadow: "0 0 8px rgb(var(--theme-metric-rgb))" }} />Wins
        </button>
        <button type="button" onClick={() => setHide((h) => ({ ...h, loss: !h.loss }))} className={`flex items-center gap-2 transition-opacity ${hide.loss ? "opacity-35" : ""}`}>
          <span className="h-2 w-2 rounded-full" style={{ background: "rgb(var(--theme-neg-rgb))", boxShadow: "0 0 8px rgb(var(--theme-neg-rgb))" }} />Losses
        </button>
        <span className="hidden text-white/35 sm:inline">Size = result</span>
      </div>
      <div className="pointer-events-none absolute bottom-4 left-1/2 hidden -translate-x-1/2 text-[11.5px] text-white/35 md:block md:bottom-6">Drag to orbit · scroll to zoom · click a star, a cluster or the black hole</div>
      <div className="absolute bottom-4 right-4 flex gap-2 sm:bottom-6 sm:right-6">
        <button type="button" onClick={() => { setPanel((v) => !v); setSel(null); }} className="rounded-full border border-white/12 bg-black/40 px-3.5 py-1.5 text-[12px] text-white/75 backdrop-blur-xl transition-colors hover:text-white">Overview</button>
        <button type="button" onClick={reset} className="rounded-full border border-white/12 bg-black/40 px-3.5 py-1.5 text-[12px] text-white/75 backdrop-blur-xl transition-colors hover:text-white">Reset</button>
      </div>

      {empty && (
        <div className="pointer-events-none absolute inset-x-0 top-[58%] text-center text-[13px] text-white/50">Log your first trade and it will appear here as a star.</div>
      )}

      {/* trade card */}
      {selTrade && (
        <div className="absolute bottom-16 left-4 right-4 z-20 rounded-2xl border border-white/12 bg-black/65 p-5 backdrop-blur-2xl sm:bottom-20 sm:left-6 sm:right-auto sm:w-[340px]">
          <button type="button" onClick={() => setSel(null)} className="absolute right-4 top-3.5 text-[13px] text-white/40 hover:text-white/80" aria-label="Close">✕</button>
          <div className="text-[11px] uppercase tracking-[0.16em] text-white/40">{fmtDate(selTrade.datetime)}{selTrade.session ? ` · ${selTrade.session}` : ""}</div>
          <div className="mt-2 flex items-baseline gap-3">
            <div className="text-[26px] font-medium leading-none tabular-nums text-white">{money2(selTrade.returned, true)}</div>
            <div className="text-[13px] text-white/55">{selTrade.ticker} · {selTrade.direction}</div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3 text-[12px]">
            <div><div className="text-white/40">Result</div><div className="mt-0.5 text-white/90">{selTrade.status}</div></div>
            <div><div className="text-white/40">R</div><div className="mt-0.5 tabular-nums text-white/90">{selTrade.risked > 0 ? `${(selTrade.returned / selTrade.risked).toFixed(2)}R` : "—"}</div></div>
            <div><div className="text-white/40">Mood</div><div className="mt-0.5 text-white/90">{selTrade.emotion ?? "—"}</div></div>
          </div>
          {!!selTrade.confluences?.length && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {selTrade.confluences.map((c) => <span key={c} className="rounded-full border border-white/12 px-2.5 py-0.5 text-[11px] text-white/65">{c}</span>)}
            </div>
          )}
          {selTrade.notes ? <p className="mt-3 line-clamp-3 text-[12px] leading-relaxed text-white/55">{selTrade.notes}</p> : null}
          <button type="button" onClick={() => onOpenTrade(selTrade.id)} className="mt-4 w-full rounded-xl bg-white/90 py-2 text-[12.5px] font-medium text-black transition-colors hover:bg-white">Open trade</button>
        </div>
      )}

      {/* overview (the black hole) */}
      {panel && !empty && (
        <div className="absolute inset-x-3 bottom-16 top-20 z-20 overflow-auto rounded-2xl border border-white/12 bg-black/65 p-5 backdrop-blur-2xl sm:inset-x-auto sm:bottom-20 sm:right-6 sm:top-20 sm:w-[360px]">
          <button type="button" onClick={() => setPanel(false)} className="absolute right-4 top-3.5 text-[13px] text-white/40 hover:text-white/80" aria-label="Close">✕</button>
          <div className="text-[11px] uppercase tracking-[0.16em] text-white/40">Net P&amp;L</div>
          <div className="mt-2 text-[36px] font-medium leading-none tabular-nums text-white">{money2(stats.net, true)}</div>
          <div className="mt-1.5 text-[12px] text-white/45">{stats.n} trades</div>
          <svg viewBox="0 0 300 64" className="mt-4 h-16 w-full" preserveAspectRatio="none" aria-hidden>
            {stats.curve.length > 1 && (() => {
              const lo = Math.min(0, ...stats.curve), hi = Math.max(0, ...stats.curve), span = hi - lo || 1;
              const pts = stats.curve.map((v, i) => `${(i / (stats.curve.length - 1)) * 300},${58 - ((v - lo) / span) * 52}`).join(" ");
              return (<><line x1="0" x2="300" y1={58 - ((0 - lo) / span) * 52} y2={58 - ((0 - lo) / span) * 52} stroke="rgba(255,255,255,.12)" strokeDasharray="2 4" /><polyline points={pts} fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" /></>);
            })()}
          </svg>
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 text-[12px]">
            {[
              ["Win rate", `${stats.winRate.toFixed(1)}%`],
              ["Profit factor", stats.pf == null ? "—" : stats.pf === Infinity ? "∞" : stats.pf.toFixed(2)],
              ["Average R", stats.avgR == null ? "—" : `${stats.avgR >= 0 ? "+" : ""}${stats.avgR.toFixed(2)}R`],
              ["Best / worst", `${money(stats.best, true)} / ${money(stats.worst, true)}`],
            ].map(([k, v]) => (<div key={k}><div className="text-white/40">{k}</div><div className="mt-0.5 text-[15px] tabular-nums text-white/90">{v}</div></div>))}
          </div>
          <div className="mt-6 text-[11px] uppercase tracking-[0.16em] text-white/40">Clusters · {MODES.find((m) => m.id === mode)!.label}</div>
          <div className="mt-3 space-y-3">
            {groupsUi.map((g, i) => {
              const max = Math.max(1, ...groupsUi.map((x) => Math.abs(x.net)));
              return (
                <button key={g.key} type="button" onClick={() => focusGroup(i)} className="block w-full text-left">
                  <div className="flex items-baseline justify-between text-[12.5px]"><span className="text-white/85">{g.key}</span><span className="tabular-nums text-white/70">{money(g.net, true)}</span></div>
                  <div className="mt-1.5 h-[2px] overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full" style={{ width: `${(Math.abs(g.net) / max) * 100}%`, background: g.net >= 0 ? "rgba(255,255,255,.8)" : "rgb(var(--theme-neg-rgb))" }} /></div>
                  <div className="mt-1 text-[11px] text-white/35">{g.n} trade{g.n === 1 ? "" : "s"} · {Math.round((g.wins / g.n) * 100)}% win</div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
