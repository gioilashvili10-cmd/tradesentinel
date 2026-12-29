/**
 * Glass lens for the "Liquid" and "Droplet" card styles.
 *
 * iOS glass bends the light at its rim: the background looks pulled in and split into colours right at the edge.
 * That needs a real refraction filter, so each card gets its own tiny SVG filter (a displacement map of the card's size,
 * applied three times with slightly different strength for the red / green / blue channel = the rainbow fringe) which the CSS
 * plugs into `backdrop-filter` through `--lens`.
 *
 * `backdrop-filter: url(#filter)` only works in Chromium browsers (Chrome, Edge, Brave, Opera, Android Chrome). Everywhere
 * else this does nothing and the card keeps its plain frosted look. Cards above MAX_W x MAX_H are left plain too, to keep
 * scrolling cheap.
 */

// how deep the bent edge reaches into the card (rim), how far the background is pulled at the very edge (bend), and
// whether red / green / blue bend differently (split: the rainbow fringe, at three times the drawing cost)
const LOOKS: Record<string, { rim: number; bend: number; split: number }> = {
  liquid: { rim: 36, bend: 28, split: 0.09 },
  droplet: { rim: 34, bend: -9, split: 0 }, // negative: the edge magnifies what is under the card. Past about a quarter of the rim it smears the photo into stripes
};
const CARDS = ":is(.premium-card,.dashboard-widget,.glass-card)";
const SCOPE = Object.keys(LOOKS).map((k) => `html[data-cards="${k}"] ${CARDS}:not(.cs-stage *), .cs-stage[data-cards="${k}"] ${CARDS}`).join(", ");
// every card of the dashboard, the widest ones included, gets the lens; only something page-sized is left plain
const MAX_W = 1800;
const MAX_H = 900;
const NS = "http://www.w3.org/2000/svg";

export function lensSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  return /Chrome\//.test(navigator.userAgent) && typeof CSS !== "undefined" && CSS.supports("backdrop-filter", "url(#x)");
}

const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Displacement map of a rounded rectangle: for every pixel the direction to the nearest edge (the normal of the rounded
 * shape, so the corners curve like a real lens) scaled by how close it is to that edge. 128 = no displacement.
 * It is drawn at half size (the map is smooth) and stretched by the filter.
 */
function mapUri(w: number, h: number, rim: number, radius: number): string {
  const k = w * h > 60000 ? 0.5 : 1;
  const mw = Math.max(2, Math.round(w * k)), mh = Math.max(2, Math.round(h * k));
  const cv = document.createElement("canvas");
  cv.width = mw; cv.height = mh;
  const c = cv.getContext("2d");
  if (!c) return "";
  const img = c.createImageData(mw, mh);
  const d = img.data;
  const rad = Math.min(radius, w / 2, h / 2);
  const hx = w / 2 - rad, hy = h / 2 - rad;
  for (let j = 0; j < mh; j++) {
    const py = (j + 0.5) / k - h / 2;
    for (let i = 0; i < mw; i++) {
      const px = (i + 0.5) / k - w / 2;
      const qx = Math.abs(px) - hx, qy = Math.abs(py) - hy;
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0);
      const depth = -(Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - rad); // px inside the edge
      let nx = 0, ny = 0;
      if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; nx = (qx / l) * Math.sign(px); ny = (qy / l) * Math.sign(py); }
      else if (qx > qy) nx = Math.sign(px);
      else ny = Math.sign(py);
      // lens profile: full strength right at the rim, easing to nothing RIM px inside
      const t = 1 - sstep(0, rim, depth);
      const m = depth < 0 ? 1 : Math.pow(t, 1.7);
      const o = (j * mw + i) * 4;
      d[o] = 128 + 127 * nx * m;
      d[o + 1] = 128 + 127 * ny * m;
      d[o + 2] = 128;
      d[o + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  return cv.toDataURL("image/png");
}

const CH = {
  r: "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0",
  g: "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0",
  b: "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0",
} as const;

function buildFilter(id: string, w: number, h: number, look: (typeof LOOKS)[string], radius: number): SVGFilterElement {
  const f = document.createElementNS(NS, "filter");
  f.setAttribute("id", id);
  f.setAttribute("x", "0");
  f.setAttribute("y", "0");
  f.setAttribute("width", "1");
  f.setAttribute("height", "1");
  f.setAttribute("color-interpolation-filters", "sRGB");
  const add = (name: string, attrs: Record<string, string>) => {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    f.appendChild(e);
  };
  const rim = Math.min(look.rim, h * 0.3); // a short card keeps a calm middle
  const pull = look.bend < 0 ? Math.max(look.bend, -rim * 0.28) : look.bend;
  add("feImage", { href: mapUri(w, h, rim, radius), x: "0", y: "0", width: String(w), height: String(h), preserveAspectRatio: "none", result: "m" });
  const bend = (result: string, scale: number) => add("feDisplacementMap", { in: "SourceGraphic", in2: "m", scale: String(scale), xChannelSelector: "R", yChannelSelector: "G", result });
  if (!look.split) {
    bend("d", 2 * pull);
    return f;
  }
  // the three colour channels bend by slightly different amounts: the rainbow fringe of real glass
  (["r", "g", "b"] as const).forEach((c, i) => {
    bend(`d${c}`, 2 * look.bend * (1 - i * look.split));
    add("feColorMatrix", { in: `d${c}`, type: "matrix", values: CH[c], result: `c${c}` });
  });
  add("feComposite", { in: "cr", in2: "cg", operator: "arithmetic", k1: "0", k2: "1", k3: "1", k4: "0", result: "rg" });
  add("feComposite", { in: "rg", in2: "cb", operator: "arithmetic", k1: "0", k2: "1", k3: "1", k4: "0" });
  return f;
}

/** Starts watching cards inside a liquid scope. Returns the cleanup. */
export function startLiquidLens(): () => void {
  if (!lensSupported()) return () => {};
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = "position:absolute;width:0;height:0;pointer-events:none";
  const defs = document.createElementNS(NS, "defs");
  svg.appendChild(defs);
  document.body.appendChild(svg);

  type Rec = { id: string; key: string };
  const recs = new Map<HTMLElement, Rec>();
  let seq = 0;

  const release = (el: HTMLElement) => {
    const r = recs.get(el);
    if (!r) return;
    defs.querySelector(`#${r.id}`)?.remove();
    el.style.removeProperty("--lens");
    recs.delete(el);
  };

  const apply = (el: HTMLElement, w: number, h: number) => {
    w = Math.round(w);
    h = Math.round(h);
    const prev = recs.get(el);
    if (w < 40 || h < 40 || w > MAX_W || h > MAX_H) return release(el);
    const style = el.closest("[data-cards]")?.getAttribute("data-cards") ?? "";
    const look = LOOKS[style];
    if (!look) return release(el);
    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 24;
    const key = `${w}x${h} ${style} ${radius}`;
    if (prev?.key === key) return;
    const id = prev?.id ?? `tl-${++seq}`;
    defs.querySelector(`#${id}`)?.remove();
    defs.appendChild(buildFilter(id, w, h, look, radius));
    recs.set(el, { id, key });
    el.style.setProperty("--lens", `url(#${id})`);
  };

  // a card is rebuilt only once its size has settled (dragging the window would otherwise redraw every map every frame)
  const timers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) {
      const el = e.target as HTMLElement;
      if (!el.isConnected) continue;
      const b = e.borderBoxSize?.[0];
      const w = b ? b.inlineSize : el.offsetWidth, h = b ? b.blockSize : el.offsetHeight;
      const t = timers.get(el);
      if (t) clearTimeout(t);
      timers.set(el, setTimeout(() => { timers.delete(el); if (el.isConnected) apply(el, w, h); }, recs.has(el) ? 140 : 0));
    }
  });
  const watched = new Set<HTMLElement>();
  const scan = () => {
    const now = new Set(document.querySelectorAll<HTMLElement>(SCOPE));
    for (const el of now) {
      if (!watched.has(el)) { watched.add(el); ro.observe(el); }
      else if (recs.has(el)) apply(el, el.offsetWidth, el.offsetHeight); // the style or the corners may have changed
    }
    for (const el of [...watched]) if (!now.has(el)) { watched.delete(el); ro.unobserve(el); release(el); }
  };
  let raf = 0;
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; scan(); }); };
  const mo = new MutationObserver(schedule);
  mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-cards", "data-radius"] });
  scan();

  return () => {
    mo.disconnect();
    ro.disconnect();
    for (const t of timers.values()) clearTimeout(t);
    if (raf) cancelAnimationFrame(raf);
    for (const el of [...recs.keys()]) release(el);
    svg.remove();
  };
}
