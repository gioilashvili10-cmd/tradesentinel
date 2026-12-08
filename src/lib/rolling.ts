/**
 * Odometer-style number roll: every digit is a tall strip (0‑9 repeated) that spins upward fast and brakes into its
 * place, with a vertical-only motion blur that fades with the speed. Built imperatively (no React re-renders) so the
 * 60 fps writes go straight to the DOM. Digits stagger left → right so the figure settles like a wave.
 */
const LH = 1.3; // row height in em
const SVG_NS = "http://www.w3.org/2000/svg";
let uid = 0;

type Col = { strip: HTMLElement; blur: SVGFEGaussianBlurElement; target: number; dur: number };

export function mountRolling(
  host: HTMLElement,
  text: string,
  opts: { delay?: number; duration?: number; reduced?: boolean } = {},
): () => void {
  const { delay = 0, duration = 1500, reduced = false } = opts;
  host.textContent = "";
  host.setAttribute("aria-label", text);
  host.style.setProperty("--lh", `${LH}em`);

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText = "position:absolute;pointer-events:none";
  const defs = document.createElementNS(SVG_NS, "defs");
  svg.appendChild(defs);
  host.appendChild(svg);

  const cols: Col[] = [];
  let k = 0;
  for (const ch of text) {
    if (!/\d/.test(ch)) {
      const s = document.createElement("span");
      s.className = "roll-s";
      s.setAttribute("aria-hidden", "true");
      s.textContent = ch;
      host.appendChild(s);
      continue;
    }
    const d = Number(ch);
    const spins = 2 + (k % 2);
    const col = document.createElement("span");
    col.className = "roll-c";
    col.setAttribute("aria-hidden", "true");
    const strip = document.createElement("span");
    strip.className = "roll-t";
    for (let r = 0; r < (spins + 1) * 10; r++) {
      const cell = document.createElement("span");
      cell.textContent = String(r % 10);
      strip.appendChild(cell);
    }
    col.appendChild(strip);
    host.appendChild(col);

    const id = `rl${++uid}`;
    const f = document.createElementNS(SVG_NS, "filter");
    f.setAttribute("id", id);
    f.setAttribute("x", "-30%");
    f.setAttribute("y", "-60%");
    f.setAttribute("width", "160%");
    f.setAttribute("height", "220%");
    f.setAttribute("color-interpolation-filters", "sRGB");
    const g = document.createElementNS(SVG_NS, "feGaussianBlur") as SVGFEGaussianBlurElement;
    g.setAttribute("stdDeviation", "0 0");
    f.appendChild(g);
    defs.appendChild(f);

    const target = spins * 10 + d;
    strip.style.transform = reduced ? `translate3d(0,${-target * LH}em,0)` : "translate3d(0,0,0)";
    cols.push({ strip, blur: g, target, dur: duration + k * 170 });
    (strip as HTMLElement & { _f?: string })._f = `url(#${id})`;
    k++;
  }
  if (reduced || cols.length === 0) return () => {};

  let raf = 0;
  const t0 = performance.now() + delay;
  const frame = (now: number) => {
    let live = false;
    for (const c of cols) {
      const t = Math.min(1, Math.max(0, (now - t0) / c.dur));
      const inv = 1 - t;
      const e = 1 - inv * inv * inv * inv; // easeOutQuart: fast start, long soft brake
      c.strip.style.transform = `translate3d(0,${(-c.target * e * LH).toFixed(3)}em,0)`;
      // px/s speed of the strip, mapped to a vertical-only blur
      const px = ((c.target * 4 * inv * inv * inv) / c.dur) * 1000 * LH * 15;
      const s = Math.min(3.4, px / 230);
      if (s > 0.2 && t < 1) {
        c.blur.setAttribute("stdDeviation", `0 ${s.toFixed(2)}`);
        c.strip.style.filter = (c.strip as HTMLElement & { _f?: string })._f!;
        c.strip.style.opacity = String(1 - Math.min(0.35, s * 0.06));
      } else {
        c.strip.style.filter = "none";
        c.strip.style.opacity = "1";
      }
      if (t < 1) live = true;
    }
    if (live) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}
