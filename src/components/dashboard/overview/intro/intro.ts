/**
 * A new account's first sight of the dashboard: light slides over the Realm mark, its middle opens like a door, we fly
 * through it down openings of its own shape in the same matte black, and straight on into the dashboard, whose pieces
 * come at us out of the far end while the mark unrolls into the top bar (ending.ts). A click or any key skips it.
 * The 3D part (scene.ts, three.js) is only fetched when the film actually plays.
 */
import { releaseScreen } from "@/lib/introFilm";
import { createEnding } from "./ending";
import { T } from "./timing";
import "./intro.css";

const LOAD_LIMIT = 3500; // on a slow line, don't keep anyone waiting for a film

/** `onArrive(skipped)`: the dashboard must be there now; after a skip it may make its own entrance. */
export function playIntro(onArrive: (skipped: boolean) => void, onDone: () => void) {
  const root = document.createElement("div");
  root.className = "db-intro";
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = `<div class="db-intro-stage"><canvas></canvas><div class="db-intro-word">${[..."Realm"].map((c, i) => `<span style="--i:${i}">${c}</span>`).join("")}</div><div class="db-intro-skip">click to skip</div></div>`;
  document.body.appendChild(root);
  releaseScreen(); // the dark screen that covered the change of page: ours is in its place now
  const stage = root.firstElementChild as HTMLElement;
  const canvas = stage.querySelector("canvas") as HTMLCanvasElement;

  // the mark in the top bar is away until ours flies there
  const bar = () => Array.from(document.querySelectorAll<HTMLElement>(".isl-brand .lm-img"));
  const barMarks = bar();
  barMarks.forEach((el) => { el.style.visibility = "hidden"; });

  let frame = 0, arrived = false, over = false, started = false;
  let scene: { dispose: () => void } | null = null;
  const timers: number[] = [];
  const ending = createEnding(root, stage, barMarks);

  const arrive = (skipped: boolean) => {
    if (arrived) return;
    arrived = true;
    onArrive(skipped);
  };
  const showBar = () => barMarks.forEach((el) => { el.style.visibility = ""; });
  const close = () => {
    over = true;
    cancelAnimationFrame(frame);
    timers.forEach(window.clearTimeout);
    window.removeEventListener("keydown", skip, true);
    ending.dispose();
    root.remove();
    scene?.dispose();
    scene = null;
    showBar();
  };

  const skip = () => {
    if (over) return;
    close();
    arrive(true);
    onDone();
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
        if (t <= T.cut + 0.2) film.render(t);
        if (t >= T.portal - 0.1) arrive(false); // behind the film, so the ending has the pieces to move
        ending.update(t, W, H);
        if (t >= T.end) {
          close();
          return onDone();
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    })
    .catch(skip); // no WebGL, or the code did not arrive: straight to the dashboard

  return {
    /** A frame has been shown, or the film is already over. */
    started: () => started || over,
    stop() {
      if (!over) close();
    },
  };
}
