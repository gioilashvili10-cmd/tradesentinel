/**
 * The way out of the film: we do not stop at the end of the passage, we fly on into the dashboard.
 *   - a flash at full speed, and on the other side of it the page, its pieces far off at the vanishing point
 *   - they come at us and settle into place while the last openings of the passage rush past
 *   - the mark arrives with them, goes up to the top, becomes a small capsule and unrolls into the top bar
 * The pieces are the real dashboard's own elements, moved by the film's clock and left exactly as they were found.
 */
import { radiusAt } from "./outline";
import { T, clamp, inOut, mix, out, span, spring } from "./timing";

const CENTRE = 0.48; // of the screen's height: where the passage was heading
const DEPTH = 1400; // how strong the perspective is
const FAR = 9000; // how far off the pieces start
const RINGS = [-0.2, 0, 0.22]; // when each last opening sets off, from the cut

/** Arrives a touch past its place and comes back. */
const arriveBack = (k: number) => 1 + 1.9 * Math.pow(k - 1, 3) + 0.9 * Math.pow(k - 1, 2);

export function createEnding(root: HTMLElement, stage: HTMLElement, barMarks: HTMLElement[]) {
  const layer = (className: string) => {
    const el = document.createElement("div");
    el.className = className;
    root.appendChild(el);
    return el;
  };
  const flash = layer("db-intro-flash");

  let outline = "";
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2, r = radiusAt(a) * 100;
    outline += `${i ? "L" : "M"}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
  }
  // each is drawn once and from then on only moved and resized
  const rings = RINGS.map((_, i) => {
    const el = layer("db-intro-ring");
    el.innerHTML = `<svg viewBox="-112 -112 224 224">${["shade", "body", "lip"].map((part) => `<path class="${part}${i % 2 ? " is-accent" : ""}" d="${outline}Z" />`).join("")}</svg>`;
    return el;
  });

  const shown = () => barMarks.find((el) => el.getBoundingClientRect().width > 0) as HTMLImageElement | undefined;
  const mark = document.createElement("img");
  mark.className = "db-intro-mark";
  mark.alt = "";
  mark.src = shown()?.currentSrc || "/logo-mark.webp";
  root.appendChild(mark);

  // a dark page gets only a gentle flash: all white and then black again would jar
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg-rgb").split(",").map(Number);
  const dim = bg.length === 3 && bg[0] * 0.3 + bg[1] * 0.6 + bg[2] * 0.1 < 110;
  if (dim) root.classList.add("is-dim");

  // everything we move on the page is put back as it was
  const before = new Map<HTMLElement, Map<string, string>>();
  const set = (el: HTMLElement, prop: string, value: string) => {
    let old = before.get(el);
    if (!old) before.set(el, (old = new Map()));
    if (!old.has(prop)) old.set(prop, el.style.getPropertyValue(prop));
    el.style.setProperty(prop, value);
  };
  const free = (el: HTMLElement) => {
    before.get(el)?.forEach((value, prop) => (value ? el.style.setProperty(prop, value) : el.style.removeProperty(prop)));
    before.delete(el);
  };

  /* ---- the pieces of the page, flying in from the far end ---- */
  const places = new Map<HTMLElement, { wait: number; landed: boolean }>();
  const pieces = (W: number, H: number) => {
    document.querySelectorAll<HTMLElement>(".dashboard-shell > div > section:first-child, .db-wrap .db-card").forEach((el) => {
      if (places.has(el)) return;
      const r = el.getBoundingClientRect();
      // the nearer the middle, the sooner it gets here
      const wait = clamp(Math.hypot(r.left + r.width / 2 - W / 2, r.top + r.height / 2 - H * CENTRE) / Math.hypot(W / 2, H / 2));
      places.set(el, { wait, landed: false });
      set(el, "transform-origin", `${W / 2 - r.left}px ${H * CENTRE - r.top}px`);
      set(el, "transition", "none");
      set(el, "will-change", "transform"); // its own layer while it is still full size, so it stays sharp when moved
    });
  };
  const fly = (t: number) => {
    places.forEach((place, el) => {
      if (place.landed || !el.isConnected || t < T.cut - 0.12) return;
      const from = T.cut - 0.1 + place.wait * 0.45, k = span(t, from, from + 1.05);
      if (k >= 1) {
        place.landed = true;
        return free(el);
      }
      const e = arriveBack(k), left = 1 - e;
      set(el, "transform", `perspective(${DEPTH}px) rotate(${-16 * left}deg) translateZ(${-FAR * left}px)`);
      set(el, "opacity", `${span(t, from, from + 0.22)}`);
    });
  };

  /* ---- the top bar: a capsule round the mark, which unrolls ---- */
  let measured: { isl: HTMLElement; box: DOMRect; target?: DOMRect; others: HTMLElement[] } | null = null;
  const measure = () => {
    const target = shown()?.getBoundingClientRect();
    const isl = shown()?.closest<HTMLElement>(".isl") ?? document.querySelector<HTMLElement>(".isl");
    if (!isl) return null;
    const others = Array.from(isl.querySelectorAll<HTMLElement>(".isl-row > :not(.isl-brand):not(.isl-nav), .isl-nav > :not(.isl-thumb), .isl-brand .isl-x-word"));
    return { isl, box: isl.getBoundingClientRect(), target, others };
  };
  const bar = (t: number) => {
    // early on it is measured again each time, in case the page is still settling
    if (!measured || t < T.lift - 0.1) measured = measure();
    if (!measured) return null;
    const { isl, box, others } = measured;
    const born = span(t, T.pill, T.pill + 0.3), open = inOut(span(t, T.unroll, T.unroll + 0.6));
    const holder = isl.parentElement;
    if (t >= T.end - 0.02) {
      free(isl);
      if (holder) free(holder);
      others.forEach(free);
    } else {
      const size = box.height * (born > 0 ? Math.max(0, spring(born)) : 0);
      const width = mix(size, box.width, open), height = mix(size, box.height, open);
      const x = (box.width - width) / 2, y = (box.height - height) / 2;
      if (holder) set(holder, "filter", "drop-shadow(0 8px 14px rgba(40, 52, 78, 0.22)) drop-shadow(0 1px 1px rgba(40, 52, 78, 0.18))");
      set(isl, "transition", "none");
      set(isl, "backdrop-filter", "none"); // blurring what is behind while changing shape is heavy
      set(isl, "-webkit-backdrop-filter", "none");
      set(isl, "clip-path", `inset(${y}px ${x}px round ${height / 2}px)`);
      set(isl, "opacity", born > 0 ? "1" : "0");
      others.forEach((el, i) => {
        // the name waits until the mark, riding past where it is written, is clear of it
        const from = T.unroll + (el.matches(".isl-x-word") ? 0.5 : 0.2 + i * 0.04);
        const k = span(t, from, from + 0.36);
        set(el, "transition", "none");
        set(el, "opacity", `${clamp(k * 2.5)}`);
        set(el, "scale", `${k <= 0 ? 0.3 : mix(0.3, 1, spring(k))}`);
      });
    }
    return { box, born, open, target: measured.target };
  };

  const docks = (t: number) => {
    document.querySelectorAll<HTMLElement>(".sdx-left, .sdx-right").forEach((el) => {
      const k = span(t, T.unroll + 0.05, T.unroll + 0.75);
      if (k >= 1) return free(el);
      set(el, "translate", `${(el.classList.contains("sdx-left") ? -1 : 1) * 7 * (1 - arriveBack(k))}rem 0`);
    });
  };

  return {
    update(t: number, W: number, H: number) {
      if (t < T.portal - 0.1) return;
      const cy = H * CENTRE;

      // through the end at full speed: the picture rushes past us into a flash
      const rush = span(t, T.portal - 0.1, T.cut + 0.2);
      stage.style.transform = `scale(${1 + 0.9 * rush * rush})`;
      stage.style.transformOrigin = `50% ${CENTRE * 100}%`;
      stage.style.opacity = `${1 - inOut(span(t, T.cut - 0.06, T.cut + 0.2))}`;
      if (t > T.cut + 0.2) stage.style.visibility = "hidden";
      flash.style.opacity = `${(dim ? 0.3 : 1) * inOut(span(t, T.portal, T.cut)) * (1 - out(span(t, T.cut, T.cut + 0.55)))}`;

      pieces(W, H);
      fly(t);

      // the last openings of the passage go by
      rings.forEach((el, i) => {
        const k = span(t, T.cut + RINGS[i], T.cut + RINGS[i] + 1.05);
        const size = 0.04 * Math.pow(70, k * k * 0.5 + k * 0.5);
        el.style.opacity = `${k <= 0 || k >= 1 ? 0 : Math.min(1, k * 5) * (1 - k * k)}`;
        el.style.transform = `translate(${W / 2}px, ${cy}px) rotate(${i * 40 + k * 70}deg) scale(${size})`;
      });

      const state = bar(t);
      docks(t);
      if (t >= T.cut + 0.6) root.classList.add("is-leaving"); // the dashboard can be used from here on

      /* ---- the mark: at us, up to the top, into its place ---- */
      const target = state?.target?.width ? state.target : undefined;
      const big = clamp(Math.min(W, H) * 0.2, 96, 220);
      mark.style.width = `${big}px`;
      const come = span(t, T.cut - 0.08, T.cut + 0.6), near = come <= 0 ? 0 : spring(come);
      const go = span(t, T.lift, T.pill + 0.08), x = inOut(go);
      let size = big * mix(0.12, 1, near), px = W / 2, py = cy + 0;
      let turn = -240 * Math.pow(1 - come, 3), sx = 1, sy = 1;
      let opacity = span(t, T.cut - 0.08, T.cut + 0.08);
      if (target && state) {
        const mid = state.box.left + state.box.width / 2, level = target.top + target.height / 2;
        const gather = Math.sin(Math.PI * span(t, T.lift - 0.16, T.lift + 0.06)); // a dip before the jump
        py += gather * 26;
        sx *= 1 + 0.14 * gather;
        sy *= 1 - 0.16 * gather;
        if (go > 0) {
          const speed = Math.sin(Math.PI * x);
          size = size * Math.pow((target.width * 1.12) / size, x);
          px = mix(W / 2, mid, x);
          py = mix(py, level, x);
          turn = 240 * x;
          sx *= 1 - 0.22 * speed;
          sy *= 1 + 0.34 * speed;
        }
        const landed = span(t, T.pill + 0.08, T.pill + 0.42), jelly = Math.sin(landed * Math.PI * 3) * (1 - landed) * 0.2;
        sx *= 1 + jelly;
        sy *= 1 - jelly;
        if (state.open > 0) {
          px = mix(mid, target.left + target.width / 2, state.open); // rides the left end of the bar as it unrolls
          size = mix(target.width * 1.12, target.width, state.open);
          sx *= 1 + 0.3 * Math.sin(Math.PI * state.open);
          turn = 240 + 120 * state.open; // a full turn in all: it ends the way it is drawn
        }
      } else if (go > 0) opacity *= 1 - go; // no mark in the bar on this screen: it simply goes
      const k = size / big, tall = (big * (mark.naturalHeight || 1)) / (mark.naturalWidth || 1);
      mark.style.opacity = `${opacity}`;
      mark.style.transform = `translate(${px - big / 2}px, ${py - tall / 2}px) scale(${k * sx}, ${k * sy}) rotate(${turn}deg)`;
    },
    /** Leaves the page as it was found. */
    dispose() {
      Array.from(before.keys()).forEach(free);
    },
  };
}
