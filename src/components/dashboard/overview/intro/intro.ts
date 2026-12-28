/**
 * A new account's first sight of the dashboard: light slides over the Realm mark, its middle opens like a door, we fly
 * through it down openings of its own shape in the same matte black, and straight on into the dashboard, whose pieces
 * come at us out of the far end while the mark unrolls into the top bar (ending.ts). A click or any key skips it.
 * The 3D part is a video (video.ts); what happens on the page itself is done live.
 */
import { releaseScreen } from "@/lib/introFilm";
import { createEnding } from "./ending";
import { T } from "./timing";
import { fetchFilm } from "./video";
import "./intro.css";

const LOAD_LIMIT = 3500; // on a slow line, don't keep anyone waiting for a film

/** `onArrive(skipped)`: the dashboard must be there now; after a skip it may make its own entrance. */
export function playIntro(onArrive: (skipped: boolean) => void, onDone: () => void) {
  const root = document.createElement("div");
  root.className = "db-intro";
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = `<div class="db-intro-stage"><video muted playsinline preload="auto"></video><div class="db-intro-word">${[..."Realm"].map((c, i) => `<span style="--i:${i}">${c}</span>`).join("")}</div><div class="db-intro-skip">click to skip</div></div>`;
  document.body.appendChild(root);
  releaseScreen(); // the dark screen that covered the change of page: ours is in its place now
  const stage = root.firstElementChild as HTMLElement;
  const video = stage.querySelector("video") as HTMLVideoElement;
  video.muted = true; // or the browser will not start it by itself

  // the mark in the top bar is away until ours flies there
  const bar = () => Array.from(document.querySelectorAll<HTMLElement>(".isl-brand .lm-img"));
  const barMarks = bar();
  barMarks.forEach((el) => { el.style.visibility = "hidden"; });

  let frame = 0, arrived = false, over = false, started = false;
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
    video.pause();
    video.removeAttribute("src");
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

  // The clock is the video's own until the ending begins, so the two cannot drift; from there it is the page's.
  let start = 0, seen = -1, since = 0;
  const tick = (now: number) => {
    if (over) return;
    let t: number;
    if (start) t = (now - start) / 1000;
    else {
      t = video.currentTime;
      if (t >= T.portal - 0.1 || video.ended) start = now - t * 1000;
      else if (t !== seen) {
        seen = t;
        since = now;
      } else if (now - since > 2500) return skip(); // stuck
    }
    if (t >= T.portal - 0.1) arrive(false); // behind the film, so the ending has the pieces to move
    ending.update(t, window.innerWidth, window.innerHeight);
    if (t >= T.end) {
      close();
      return onDone();
    }
    frame = requestAnimationFrame(tick);
  };

  video.addEventListener("error", () => { if (!over) skip(); });
  video.addEventListener("playing", () => {
    if (over || started) return;
    started = true;
    root.classList.add("is-playing");
    frame = requestAnimationFrame(tick);
  }, { once: true });
  void fetchFilm().then((url) => {
    if (over) return;
    video.src = url;
    video.play().catch(skip); // not allowed to play: straight to the dashboard
  });

  return {
    /** A frame has been shown, or the film is already over. */
    started: () => started || over,
    stop() {
      if (!over) close();
    },
  };
}
