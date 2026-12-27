/**
 * The way out of the film. The light at the end of the passage comes up and spreads over the screen in the page's own
 * colour; the mark comes to rest in the middle of it; then, in one movement, it goes to its place in the top bar while
 * the dashboard shows through. No cut-out, no edge, no tricks. A function of the film's clock, like the rest.
 */
import { T, clamp, inOut, mix, out, span } from "./timing";

const CENTRE = 0.48; // of the screen's height: where the passage was heading

export function createEnding(root: HTMLElement, stage: HTMLElement, barMarks: HTMLElement[]) {
  const layer = (className: string) => {
    const el = document.createElement("div");
    el.className = className;
    root.appendChild(el);
    return el;
  };
  const bloom = layer("db-intro-bloom");
  const veil = layer("db-intro-veil");
  const mark = document.createElement("img");
  mark.className = "db-intro-mark";
  mark.alt = "";
  const shown = () => barMarks.find((el) => el.getBoundingClientRect().width > 0) as HTMLImageElement | undefined;
  mark.src = shown()?.currentSrc || "/logo-mark.webp";
  root.appendChild(mark);
  // into a dark page the light is only a glow: a full flash that then went black would jar
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg-rgb").split(",").map(Number);
  const flash = bg.length === 3 && bg[0] * 0.3 + bg[1] * 0.6 + bg[2] * 0.1 < 110 ? 0.4 : 1;

  return {
    update(t: number, W: number, H: number) {
      if (t < T.portal - 0.15) return;

      // the light swells, and is gone again once the page's colour has taken over
      const swell = inOut(span(t, T.portal - 0.15, T.portal + 0.3));
      bloom.style.opacity = `${flash * swell * (1 - inOut(span(t, T.portal + 0.2, T.full + 0.1)))}`;
      bloom.style.transform = `scale(${mix(0.25, 1.7, out(span(t, T.portal - 0.15, T.full)))})`;
      bloom.style.transformOrigin = `50% ${CENTRE * 100}%`;

      // the page's colour spreads from the middle with a very soft edge, then thins to show the dashboard
      const spread = inOut(span(t, T.portal + 0.02, T.full));
      if (spread < 1) {
        const far = Math.hypot(W / 2, H * (1 - CENTRE)), soft = far * 0.6;
        const rim = spread * (far + soft), core = Math.max(0, rim - soft), a = clamp(rim / soft);
        const mask = `radial-gradient(circle at 50% ${CENTRE * 100}%, rgba(0,0,0,${a}) ${core}px, rgba(0,0,0,${a * 0.55}) ${(core + rim) / 2}px, transparent ${rim}px)`;
        veil.style.maskImage = mask;
        veil.style.setProperty("-webkit-mask-image", mask);
        veil.style.opacity = spread > 0 ? "1" : "0";
      } else {
        veil.style.maskImage = "none";
        veil.style.setProperty("-webkit-mask-image", "none");
        veil.style.opacity = `${1 - inOut(span(t, T.lift, T.lift + 0.6))}`;
        stage.style.visibility = "hidden";
      }
      if (t >= T.lift) root.classList.add("is-leaving"); // the dashboard can be used from here on

      // the mark: out of the light, still for a breath, then away to the bar
      const target = shown()?.getBoundingClientRect();
      const big = clamp(Math.min(W, H) * 0.17, 84, 190);
      mark.style.width = `${big}px`;
      const come = span(t, T.portal + 0.1, T.full + 0.16), settle = 1 - Math.pow(1 - come, 4);
      const go = span(t, T.lift, T.land), x = inOut(go), y = Math.pow(x, 1.4); // crosses first, then comes up into place from below
      const gather = Math.sin(Math.PI * span(t, T.lift - 0.2, T.lift + 0.08));
      const sit = span(t, T.land, T.end), give = Math.sin(sit * Math.PI * 2) * (1 - sit) * 0.13;
      const rest = mix(0.32, 1, settle) * (1 + 0.035 * span(t, T.full, T.lift)) * (1 - 0.07 * gather);
      let size = big * rest, cx = W / 2, cy = H * CENTRE, fade = span(t, T.portal + 0.1, T.portal + 0.34);
      if (go > 0 && target) {
        size = size * Math.pow(target.width / size, x) * (1 + give);
        cx = mix(cx, target.left + target.width / 2, x);
        cy = mix(cy, target.top + target.height / 2, y);
      } else if (go > 0) fade *= 1 - go; // no mark in the bar on this screen: it simply goes
      const k = size / big, tall = (big * (mark.naturalHeight || 1)) / (mark.naturalWidth || 1);
      mark.style.opacity = `${fade}`;
      mark.style.transform = `translate(${cx - big / 2}px, ${cy - tall / 2}px) rotate(${-48 * (1 - settle)}deg) scale(${k})`;
      mark.style.filter = go < 1 ? `blur(${(1 - settle) * 9}px) drop-shadow(0 ${mix(14, 0, x)}px ${mix(22, 0, x)}px rgba(10, 14, 28, ${mix(0.28, 0, x)}))` : "none";
    },
  };
}
