/**
 * The dashboard's opening: light slides over the Realm mark, its middle opens like a door, we fly through it down a
 * openings of its own shape in the same matte black and come out through one of them onto the dashboard. A click or any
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
  root.innerHTML = `<div class="db-intro-stage"><canvas></canvas><div class="db-intro-word">${[..."Realm"].map((c, i) => `<span style="--i:${i}">${c}</span>`).join("")}</div><div class="db-intro-skip">click to skip</div></div><svg class="db-intro-rim"><defs><linearGradient id="db-intro-sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75" /><stop offset=".45" stop-color="#fff" stop-opacity=".04" /><stop offset="1" style="stop-color: rgb(var(--film-up, 47, 224, 168))" stop-opacity=".8" /></linearGradient></defs><path class="shade" /><path class="lip" /><path class="sheen" /></svg>`;
  document.body.appendChild(root);
  const stage = root.firstElementChild as HTMLElement;
  const canvas = stage.querySelector("canvas") as HTMLCanvasElement;
  const [shade, lip, sheen] = Array.from(root.querySelectorAll<SVGPathElement>("path"));

  // the mark in the top bar is away until ours flies there
  const bar = () => Array.from(document.querySelectorAll<HTMLElement>(".isl-brand .lm-img"));
  const barMarks = bar();
  barMarks.forEach((el) => { el.style.visibility = "hidden"; });

  let frame = 0, arrived = false, over = false, started = false;
  let scene: { dispose: () => void } | null = null;
  const extras: HTMLElement[] = [];
  const moves: Animation[] = [];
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
    const at = (x: number, y: number, turn: number, sx: number, sy: number) => `translate(${x}px, ${y}px) rotate(${turn}deg) scale(${sx}, ${sy})`;
    const run = img.animate(
      [
        { transform: at(dx, dy, -120, 0, 0), easing: "cubic-bezier(.2, 1.5, .4, 1)" }, // it pops up out of the doorway
        { transform: at(dx, dy, 0, big, big), offset: 0.24, easing: "ease-in-out" },
        { transform: at(dx, dy + 34, 8, big * 1.2, big * 0.78), offset: 0.38, easing: "cubic-bezier(.5, 0, .9, .5)" }, // gathers itself
        { transform: at(dx * 0.74, dy * 0.45, -52, big * 0.48, big * 0.82), offset: 0.56, easing: "cubic-bezier(.1, .5, .4, 1)" }, // leaps
        { transform: at(dx * 0.16, -18, -112, 1.25, 2.1), offset: 0.74, easing: "cubic-bezier(.6, 0, 1, .6)" },
        { transform: at(0, 2, -120, 2, 0.95), offset: 0.82, easing: "ease-out" }, // lands flat (a third of a turn leaves it as it was)
        { transform: at(0, -5, -120, 0.86, 1.18), offset: 0.9 },
        { transform: at(0, 0, -120, 1, 1) },
      ],
      { duration: 1250, fill: "forwards" },
    );
    // the bar takes the blow as it lands
    const bar_ = target.closest<HTMLElement>(".isl") ?? target.parentElement;
    const give = bar_?.animate(
      [
        { transform: "translateY(0) scale(1, 1)" },
        { transform: "translateY(7px) scale(1.035, .9)", offset: 0.22 },
        { transform: "translateY(-4px) scale(.985, 1.05)", offset: 0.48 },
        { transform: "translateY(2px) scale(1.008, .985)", offset: 0.72 },
        { transform: "translateY(0) scale(1, 1)" },
      ],
      { duration: 620, delay: 1250 * 0.82, easing: "ease-in-out", composite: "add" },
    );
    if (give) moves.push(give);
    run.onfinish = () => {
      showBar();
      img.remove();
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
      // every glow takes the viewer's own accent from Appearance (their profit colour)
      const style = getComputedStyle(document.querySelector(".db-wrap") ?? document.documentElement);
      const up = style.getPropertyValue("--theme-metric-rgb").trim();
      if (up) root.style.setProperty("--film-up", up);
      const film = createScene(canvas, up);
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
          const wide = clamp(size / 16, 2.5, Math.min(W, H) * 0.034);
          shade.setAttribute("d", hole);
          lip.setAttribute("d", hole);
          sheen.setAttribute("d", hole);
          shade.style.strokeWidth = `${wide * 3}px`;
          lip.style.strokeWidth = `${wide}px`;
          sheen.style.strokeWidth = `${wide * 0.2}px`;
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
      moves.forEach((m) => m.cancel());
      showBar();
    },
  };
}
