/**
 * Liquid-glass lens for the "Liquid" card style.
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

const SCOPE = 'html[data-cards="liquid"] :is(.premium-card,.dashboard-widget,.glass-card):not(.cs-stage *), .cs-stage[data-cards="liquid"] :is(.premium-card,.dashboard-widget,.glass-card)';
const MAX_W = 760;
const MAX_H = 420;
const RIM = 24; // px: how deep the bent edge reaches into the card
const BEND = 30; // px: how far the background is pulled at the very edge
const NS = "http://www.w3.org/2000/svg";

export function lensSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  return /Chrome\//.test(navigator.userAgent) && typeof CSS !== "undefined" && CSS.supports("backdrop-filter", "url(#x)");
}

function mapUri(w: number, h: number): string {
  const r = Math.min(RIM, Math.floor(w / 3), Math.floor(h / 3));
  // One horizontal field (red channel) and one vertical field (green channel), screened together so the corners stay
  // smooth. 128 = no displacement; below it (left/top edge) light is taken from outside the card, above it (right/bottom) likewise.
  const axis = (id: string, len: number, vertical: boolean) => {
    const f = (n: number) => (n / len).toFixed(4);
    const c = (v: number) => (vertical ? `rgb(0,${v},0)` : `rgb(${v},0,0)`);
    return (
      `<linearGradient id='${id}' x1='0' y1='0' x2='${vertical ? 0 : 1}' y2='${vertical ? 1 : 0}'>` +
      `<stop offset='0' stop-color='${c(0)}'/><stop offset='${f(r * 0.35)}' stop-color='${c(84)}'/><stop offset='${f(r)}' stop-color='${c(128)}'/>` +
      `<stop offset='${f(len - r)}' stop-color='${c(128)}'/><stop offset='${f(len - r * 0.35)}' stop-color='${c(172)}'/><stop offset='1' stop-color='${c(255)}'/></linearGradient>`
    );
  };
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'><defs>${axis("x", w, false)}${axis("y", h, true)}</defs>` +
    `<rect width='${w}' height='${h}' fill='url(#x)'/><rect width='${w}' height='${h}' fill='url(#y)' style='mix-blend-mode:screen'/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const CH = {
  r: "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0",
  g: "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0",
  b: "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0",
} as const;

function buildFilter(id: string, w: number, h: number): SVGFilterElement {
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
  add("feImage", { href: mapUri(w, h), x: "0", y: "0", width: String(w), height: String(h), preserveAspectRatio: "none", result: "m" });
  (["r", "g", "b"] as const).forEach((c, i) => {
    add("feDisplacementMap", { in: "SourceGraphic", in2: "m", scale: String(BEND * (1 - i * 0.07)), xChannelSelector: "R", yChannelSelector: "G", result: `d${c}` });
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

  type Rec = { id: string; w: number; h: number };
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
    if (prev && prev.w === w && prev.h === h) return;
    const id = prev?.id ?? `tl-${++seq}`;
    defs.querySelector(`#${id}`)?.remove();
    defs.appendChild(buildFilter(id, w, h));
    recs.set(el, { id, w, h });
    el.style.setProperty("--lens", `url(#${id})`);
  };

  const ro = new ResizeObserver((entries) => {
    for (const e of entries) {
      const el = e.target as HTMLElement;
      if (!el.isConnected) continue;
      const b = e.borderBoxSize?.[0];
      apply(el, b ? b.inlineSize : el.offsetWidth, b ? b.blockSize : el.offsetHeight);
    }
  });
  const watched = new Set<HTMLElement>();
  const scan = () => {
    const now = new Set(document.querySelectorAll<HTMLElement>(SCOPE));
    for (const el of now) if (!watched.has(el)) { watched.add(el); ro.observe(el); }
    for (const el of [...watched]) if (!now.has(el)) { watched.delete(el); ro.unobserve(el); release(el); }
  };
  let raf = 0;
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; scan(); }); };
  const mo = new MutationObserver(schedule);
  mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-cards"] });
  scan();

  return () => {
    mo.disconnect();
    ro.disconnect();
    if (raf) cancelAnimationFrame(raf);
    for (const el of [...recs.keys()]) release(el);
    svg.remove();
  };
}
