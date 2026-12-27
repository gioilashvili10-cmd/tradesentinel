/**
 * The dashboard's opening: light slides over the Realm mark, its middle opens like a door, we fly through it down a
 * passage walled with candlestick charts and come out through a logo-shaped opening onto the dashboard. A click or any
 * key skips it.
 * The 3D part (scene.ts, three.js) is only fetched when the intro actually plays.
 */
import { logoPath } from "./outline";
import { T, clamp, inOut, span } from "./timing";
import "./intro.css";

const LOAD_LIMIT = 3500; // on a slow line, don't keep anyone waiting for a film

export function playIntro(onArrive: () => void) {
  const root = document.createElement("div");
  root.className = "db-intro";
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = `<div class="db-intro-stage"><canvas></canvas><div class="db-intro-word">${[..."REALM"].map((c, i) => `<span style="--i:${i}">${c}</span>`).join("")}</div><div class="db-intro-skip">click to skip</div></div><svg class="db-intro-rim"><path /></svg>`;
  document.body.appendChild(root);
  const stage = root.firstElementChild as HTMLElement;
  const canvas = stage.querySelector("canvas") as HTMLCanvasElement;
  const rim = root.querySelector("path") as SVGPathElement;

  // the mark in the top bar is away until ours flies there
  const bar = () => Array.from(document.querySelectorAll<HTMLElement>(".isl-brand .lm-img"));
  const barMarks = bar();
  barMarks.forEach((el) => { el.style.visibility = "hidden"; });

  let frame = 0, arrived = false, over = false, started = false;
  let scene: { dispose: () => void } | null = null;
  const extras: HTMLElement[] = [];
  const timers: number[] = [];

  const arrive = () => {
    if (arrived) return;
    arrived = true;
    onArrive();
  };
  const showBar = () => barMarks.forEach((el) => { el.style.visibility = ""; });
  const close = () => {
    over = true;
    cancelAnimationFrame(frame);
    timers.forEach(window.clearTimeout);
    window.removeEventListener("keydown", skip, true);
    root.remove();
    scene?.dispose();
    scene = null;
  };

  /** The mark comes out of the middle of the screen and jumps to its place in the bar. */
  const fly = () => {
    const target = barMarks.find((el) => el.getBoundingClientRect().width > 0);
    if (!target) return showBar();
    const to = target.getBoundingClientRect();
    const img = document.createElement("img");
    img.src = (target as HTMLImageElement).currentSrc || "/logo-mark.webp";
    img.className = "db-intro-flyer";
    img.style.cssText = `left:${to.left}px;top:${to.top}px;width:${to.width}px;height:${to.height}px`;
    document.body.appendChild(img);
    extras.push(img);
    const dx = window.innerWidth / 2 - (to.left + to.width / 2), dy = window.innerHeight * 0.46 - (to.top + to.height / 2);
    const big = Math.min(window.innerWidth, window.innerHeight) * 0.2 / to.width;
    const run = img.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(0) rotate(-240deg)`, easing: "cubic-bezier(.16, 1, .3, 1)" },
        { transform: `translate(${dx}px, ${dy}px) scale(${big}) rotate(0deg)`, offset: 0.38, easing: "cubic-bezier(.7, 0, .2, 1)" },
        { transform: "translate(0, 0) scale(1.5) rotate(360deg)", offset: 0.86 },
        { transform: "translate(0, 0) scale(1) rotate(360deg)" },
      ],
      { duration: 1250, fill: "forwards" },
    );
    run.onfinish = () => {
      showBar();
      img.remove();
      const ripple = document.createElement("i");
      ripple.className = "db-intro-ripple";
      ripple.style.setProperty("--film-up", root.style.getPropertyValue("--film-up"));
      ripple.style.cssText += `left:${to.left + to.width / 2}px;top:${to.top + to.height / 2}px`;
      document.body.appendChild(ripple);
      extras.push(ripple);
      timers.push(window.setTimeout(() => ripple.remove(), 800));
    };
  };

  const skip = () => {
    if (over) return;
    close();
    showBar();
    arrive();
  };
  root.addEventListener("pointerdown", skip);
  window.addEventListener("keydown", skip, true);
  timers.push(window.setTimeout(() => { if (!started) skip(); }, LOAD_LIMIT));

  import("./scene")
    .then(({ createScene }) => {
      if (over) return;
      // the charts on the walls and every glow take the colours the viewer chose in Appearance
      const style = getComputedStyle(document.querySelector(".db-wrap") ?? document.documentElement);
      const up = style.getPropertyValue("--theme-metric-rgb").trim(), down = style.getPropertyValue("--theme-neg-rgb").trim();
      if (up) root.style.setProperty("--film-up", up);
      const film = createScene(canvas, { up, down });
      scene = film;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.35);
      let W = 0, H = 0;
      const fit = () => {
        if (W === window.innerWidth && H === window.innerHeight) return;
        W = window.innerWidth;
        H = window.innerHeight;
        film.resize(W, H, ratio);
      };
      fit();
      // every shader is built before the clock starts, or the film would stick where it first needs one
      film.render(T.open + 0.2);
      film.render(T.warp + 0.1);
      film.render(0);

      let start = 0, last = 0, slow = 0, count = 0, light = false, flew = false;
      const tick = (now: number) => {
        if (over) return;
        if (!start) {
          start = now;
          started = true;
          root.classList.add("is-playing");
        }
        // watch the pace all the way through: the flight asks more of a machine than the opening does
        if (!light && last) {
          slow += Math.min(now - last, 100);
          if (++count === 12) {
            if (slow / count > 30) {
              light = true;
              film.lighten();
            }
            slow = count = 0;
          }
        }
        last = now;
        const t = (now - start) / 1000;
        fit();
        const roll = film.render(Math.min(t, T.end));

        // the opening at the end of the tunnel: grows as a real one would, faster the nearer it gets
        if (t > T.portal) {
          const k = span(t, T.portal, T.end), full = Math.hypot(W, H) * 1.25;
          const size = 6 * Math.pow(full / 6, k * k * 0.35 + inOut(k) * 0.65);
          const hole = logoPath(W / 2, H / 2, size, -roll); // turned as the passage is
          stage.style.clipPath = `path(evenodd, "M0 0H${W}V${H}H0Z${hole}")`;
          rim.setAttribute("d", hole);
          rim.style.strokeWidth = `${clamp(size / 45, 2, 14)}px`;
        }
        if (t >= T.arrive) arrive();
        if (t >= T.arrive + 0.1 && !flew) {
          flew = true;
          fly();
        }
        if (t >= T.end) return close();
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    })
    .catch(skip); // no WebGL, or the code did not arrive: straight to the dashboard

  return {
    started: () => started,
    stop() {
      if (!over) close();
      extras.forEach((el) => el.remove());
      showBar();
    },
  };
}
