/** Puts the 3D object and the typography together. Preview and every export go through this one function of time. */
import { money, dayLabel, type Genome, type MetricKey, type SignatureStats } from "./data";
import { createSignatureScene, DURATION } from "./scene";

export type Format = "9:16" | "1:1" | "16:9";
export const SIZES: Record<Format, [number, number]> = { "9:16": [1080, 1920], "1:1": [1080, 1080], "16:9": [1920, 1080] };

export type ComposeInput = {
  format: Format;
  width: number;
  height: number;
  genome: Genome;
  stats: SignatureStats;
  shown: Set<MetricKey>;
  name: string;
  periodName: string;
};

export type Composition = { canvas: HTMLCanvasElement; render(t: number): void; dispose(): void };

const SANS = '"Inter", system-ui, sans-serif';
const SERIF = '"Instrument Serif", "Fraunces", Georgia, serif';
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (a: number, b: number, t: number) => 1 - Math.pow(1 - clamp01((t - a) / (b - a)), 3);

function layout(format: Format, W: number, H: number) {
  if (format === "9:16")
    return { cx: W / 2, cy: H * 0.36, radius: W * 0.47, head: { x: W / 2, y: H * 0.064, align: "center" as const }, hero: { x: W / 2, y: H * 0.655 }, grid: { x: W * 0.1, y: H * 0.708, w: W * 0.8, cols: 2, rowH: H * 0.064 }, foot: H * 0.952 };
  if (format === "1:1")
    return { cx: W / 2, cy: H * 0.38, radius: H * 0.35, head: { x: W / 2, y: H * 0.07, align: "center" as const }, hero: { x: W / 2, y: H * 0.705 }, grid: { x: W * 0.08, y: H * 0.76, w: W * 0.84, cols: 4, rowH: H * 0.076 }, foot: H * 0.955 };
  return { cx: W * 0.31, cy: H * 0.5, radius: H * 0.44, head: { x: W * 0.6, y: H * 0.13, align: "left" as const }, hero: { x: W * 0.6, y: H * 0.44 }, grid: { x: W * 0.6, y: H * 0.53, w: W * 0.34, cols: 2, rowH: H * 0.098 }, foot: H * 0.915 };
}

export async function createComposition(o: ComposeInput): Promise<Composition> {
  const { width: W, height: H, stats: s, shown } = o;
  const L = layout(o.format, W, H);
  const u = Math.min(W, H) / 1080;

  await Promise.all(
    [`500 40px ${SANS}`, `700 40px ${SANS}`, `300 40px ${SANS}`, `italic 400 40px ${SERIF}`].map((f) => document.fonts?.load(f).catch(() => [])),
  );
  const logo = new Image();
  logo.src = "/logo-mark-light.webp";
  await logo.decode().catch(() => undefined);

  const scene = await createSignatureScene({ genome: o.genome, stats: s, width: W, height: H, cx: L.cx, cy: L.cy, radius: L.radius });
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d", { alpha: false })!;

  const text = (str: string, x: number, y: number, size: number, opts: { weight?: number; color?: string; align?: CanvasTextAlign; track?: number; serif?: boolean; alpha?: number; max?: number } = {}) => {
    const { weight = 500, color = "#eef4ff", align = "left", track = 0, serif = false, alpha = 1, max } = opts;
    if (alpha <= 0.001) return;
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = color;
    let px = size * u;
    const font = () => `${serif ? "italic " : ""}${weight} ${px}px ${serif ? SERIF : SANS}`;
    g.font = font();
    g.textBaseline = "alphabetic";
    const chars = Array.from(str);
    const measure = () => (track ? chars.reduce((a, c) => a + g.measureText(c).width + track * px, -track * px) : g.measureText(str).width);
    let w = measure();
    if (max && w > max) {
      px *= max / w;
      g.font = font();
      w = measure();
    }
    let cur = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    if (!track) g.fillText(str, cur, y);
    else
      for (const c of chars) {
        g.fillText(c, cur, y);
        cur += g.measureText(c).width + track * px;
      }
    g.restore();
  };

  const pf = (v: number) => (v === Infinity ? "∞" : Number.isNaN(v) ? "—" : v.toFixed(2));
  const cells: { key: MetricKey; label: string; value: (k: number) => string }[] = (
    [
      { key: "winRate", label: "WIN RATE", value: (k: number) => `${(s.winRate * k).toFixed(1)}%` },
      { key: "trades", label: "TOTAL TRADES", value: (k: number) => String(Math.round(s.trades * k)) },
      { key: "profitFactor", label: "PROFIT FACTOR", value: (k: number) => (Number.isFinite(s.profitFactor) ? (s.profitFactor * k).toFixed(2) : pf(s.profitFactor)) },
      { key: "avgR", label: "AVERAGE R", value: (k: number) => `${s.avgR * k >= 0 ? "+" : "−"}${Math.abs(s.avgR * k).toFixed(2)}R` },
      { key: "best", label: "BEST TRADE", value: (k: number) => money(s.best * k) },
      { key: "maxDD", label: "MAX DRAWDOWN", value: (k: number) => money(s.maxDD * k) },
    ] as const
  ).filter((c) => shown.has(c.key));

  const range = s.from && s.to ? `${dayLabel(s.from)}  —  ${dayLabel(s.to)}` : "";

  return {
    canvas,
    render(t: number) {
      scene.render(t);
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = 1;
      g.drawImage(scene.canvas, 0, 0, W, H);

      // the screen starts completely black
      if (t < 0.5) {
        g.fillStyle = `rgba(0,0,0,${1 - t / 0.5})`;
        g.fillRect(0, 0, W, H);
      }

      // quiet darkening behind the figures so they stay readable over light
      const veil = ease(4.6, 6.2, t);
      if (veil > 0) {
        const grad = o.format === "16:9" ? g.createLinearGradient(W * 0.48, 0, W * 0.66, 0) : g.createLinearGradient(0, H * 0.55, 0, H * 0.72);
        grad.addColorStop(0, "rgba(1,2,6,0)");
        grad.addColorStop(1, `rgba(1,2,6,${0.82 * veil})`);
        g.fillStyle = grad;
        g.fillRect(o.format === "16:9" ? W * 0.48 : 0, o.format === "16:9" ? 0 : H * 0.55, W, H);
      }

      // header: whose signature, and when
      const head = ease(5.0, 6.2, t);
      const rise = (k: number) => (1 - k) * 22 * u;
      const a = L.head.align;
      text("REALM SIGNATURE", L.head.x, L.head.y + rise(head), 19, { weight: 700, color: "#7fd8ff", align: a, track: 0.42, alpha: head });
      text(o.name || "Trader", L.head.x, L.head.y + 76 * u + rise(head), 68, { serif: true, weight: 400, align: a, alpha: ease(5.3, 6.6, t), max: o.format === "16:9" ? W * 0.34 : W * 0.86 });
      if (shown.has("period")) {
        const k = ease(5.6, 6.8, t);
        text(`${o.periodName.toUpperCase()}${range ? `   ·   ${range.toUpperCase()}` : ""}`, L.head.x, L.head.y + 118 * u + rise(k), 17, {
          color: "#8c9bb8",
          align: a,
          track: 0.14,
          alpha: k,
          max: o.format === "16:9" ? W * 0.36 : W * 0.88,
        });
      }

      // headline figure
      if (shown.has("netPnL")) {
        const k = ease(5.5, 6.4, t);
        const count = ease(5.6, 8.0, t);
        const x = L.hero.x;
        text("NET P&L", x, L.hero.y - 128 * u, 21, { color: "#8c9bb8", align: a, track: 0.36, alpha: k });
        g.save();
        g.shadowColor = s.netPnL < 0 ? "rgba(170,100,255,0.65)" : "rgba(60,200,255,0.65)";
        g.shadowBlur = 34 * u;
        text(money(s.netPnL * count), x, L.hero.y + rise(k), o.format === "9:16" ? 140 : 112, { weight: 300, align: a, alpha: k, max: o.format === "16:9" ? W * 0.36 : W * 0.88 });
        g.restore();
      }

      // the other figures, one after another
      const cw = L.grid.w / L.grid.cols;
      cells.forEach((c, i) => {
        const start = 6.2 + i * 0.28;
        const k = ease(start, start + 0.9, t);
        if (k <= 0) return;
        const col = i % L.grid.cols;
        const row = Math.floor(i / L.grid.cols);
        const x = L.grid.x + col * cw;
        const y = L.grid.y + row * L.grid.rowH;
        g.save();
        g.globalAlpha = 0.5 * k;
        g.fillStyle = "#6fc8ff";
        g.fillRect(x, y - 14 * u, cw * 0.82 * ease(start, start + 1.2, t), Math.max(1, u));
        g.restore();
        const big = o.format === "9:16";
        text(c.label, x, y + (big ? 18 : 10) * u + rise(k), big ? 20 : 14, { color: "#9aabca", track: 0.22, alpha: k, max: cw * 0.92 });
        text(c.value(ease(start, start + 1.7, t)), x, y + (big ? 76 : 50) * u + rise(k), big ? 52 : 36, { weight: 500, alpha: k, max: cw * 0.9 });
      });

      // certificate frame draws itself
      const fr = ease(9.0, 11.6, t);
      if (fr > 0) {
        const m = 34 * u;
        const len = 2 * (W - 2 * m + H - 2 * m);
        g.save();
        g.strokeStyle = "rgba(170,205,255,0.28)";
        g.lineWidth = Math.max(1, u);
        g.setLineDash([len * fr, len]);
        g.strokeRect(m, m, W - 2 * m, H - 2 * m);
        g.setLineDash([]);
        g.strokeStyle = `rgba(190,230,255,${0.8 * fr})`;
        const c = 30 * u;
        [
          [m, m, 1, 1],
          [W - m, m, -1, 1],
          [W - m, H - m, -1, -1],
          [m, H - m, 1, -1],
        ].forEach(([x, y, dx, dy]) => {
          g.beginPath();
          g.moveTo(x + dx * c, y + dy * 10 * u);
          g.lineTo(x + dx * 10 * u, y + dy * 10 * u);
          g.lineTo(x + dx * 10 * u, y + dy * c);
          g.stroke();
        });
        g.restore();
      }

      // brand reveal
      const br = ease(11.9, 13.2, t);
      if (br > 0) {
        const y = L.foot;
        const leftX = o.format === "16:9" ? L.grid.x : 74 * u;
        const rightX = W - 74 * u;
        const size = 46 * u;
        g.save();
        g.globalAlpha = br;
        if (logo.naturalWidth) g.drawImage(logo, leftX, y - size * 0.76, size, (size * logo.naturalHeight) / logo.naturalWidth);
        g.restore();
        text("REALM", leftX + size + 16 * u, y - 2 * u, 28, { weight: 700, track: 0.34, alpha: br });
        text(`SIG ${o.genome.serial}`, rightX, y - 14 * u, 16, { color: "#aab8d6", align: "right", track: 0.22, alpha: br });
        text("SELF-LOGGED JOURNAL DATA", rightX, y + 12 * u, 11, { color: "#66748f", align: "right", track: 0.2, alpha: br });
        // one sweep of light across the finished piece
        const sw = (t - 12.3) / 1.2;
        if (sw > 0 && sw < 1) {
          const x = -W * 0.4 + sw * W * 1.8;
          const grad = g.createLinearGradient(x - W * 0.16, 0, x + W * 0.16, H * 0.12);
          grad.addColorStop(0, "rgba(120,200,255,0)");
          grad.addColorStop(0.5, `rgba(150,210,255,${0.09 * Math.sin(Math.PI * sw)})`);
          grad.addColorStop(1, "rgba(120,200,255,0)");
          g.globalCompositeOperation = "lighter";
          g.fillStyle = grad;
          g.fillRect(0, 0, W, H);
          g.globalCompositeOperation = "source-over";
        }
      }
    },
    dispose: () => scene.dispose(),
  };
}

export { DURATION };
