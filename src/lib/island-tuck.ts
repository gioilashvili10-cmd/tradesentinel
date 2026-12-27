import { setIslandAway } from "@/lib/island-toast";

/**
 * Puts the top bar away while a full window is open: it draws in to a small pill round the mark, then rises out of sight.
 * Returns the function that brings it back the same way (drop, then open out).
 */
let running: Animation[] = [];

export function tuckIsland(): () => void {
  const bar = document.querySelector<HTMLElement>("header .isl");
  const header = bar?.closest("header");
  const row = bar?.querySelector<HTMLElement>(".isl-row");
  const mark = bar?.querySelector<HTMLElement>(".isl-tuck");
  if (!bar || !header || !row || !mark || !bar.animate) return () => {};

  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const stop = () => {
    running.forEach((a) => a.cancel());
    running = [];
  };
  const play = (el: HTMLElement, frames: Keyframe[], ms: number, fill: FillMode, delay = 0) => {
    const a = el.animate(frames, { duration: calm ? 1 : ms, delay: calm ? 0 : delay, fill });
    running.push(a);
    return a;
  };
  const up = "translateY(-5.5rem) scale(0.72)";

  stop();
  const full = `${bar.offsetWidth}px`;
  const tall = `${bar.offsetHeight}px`; // taller than its row only while it greets or reports
  const low = `${row.offsetHeight + 2 * (row.offsetTop + bar.clientTop)}px`;
  const small = `${Math.round(row.offsetHeight * 1.7)}px`;
  delete bar.dataset.open; // it comes back folded
  header.classList.add("isl-away");
  setIslandAway(true); // messages go to the corner meanwhile: the bar cannot show them
  play(bar, [
    { width: full, height: tall, transform: "none", opacity: 1, easing: "cubic-bezier(.65, 0, .25, 1)" },
    { width: small, height: low, transform: "scale(0.94)", opacity: 1, offset: 0.56, easing: "cubic-bezier(.55, 0, .85, .35)" },
    { width: small, height: low, transform: up, opacity: 0 },
  ], 780, "forwards");
  play(row, [{ opacity: 1 }, { opacity: 0, offset: 0.22 }, { opacity: 0 }], 780, "forwards");
  play(mark, [{ opacity: 0 }, { opacity: 0, offset: 0.18 }, { opacity: 1, offset: 0.46 }, { opacity: 1 }], 780, "forwards");

  return () => {
    stop(); // back to its own size for a moment (nothing is painted in between), so it can be measured
    // the window is portalled from inside the bar, so pointing at it counted as pointing at the bar
    delete bar.dataset.open;
    const home = `${bar.offsetWidth}px`;
    const rest = `${bar.offsetHeight}px`;
    setIslandAway(false);
    const back = play(bar, [
      { width: small, height: low, transform: up, opacity: 0, easing: "cubic-bezier(.22, 1.25, .36, 1)" },
      { width: small, height: low, transform: "none", opacity: 1, offset: 0.44, easing: "cubic-bezier(.65, 0, .2, 1)" },
      { width: home, height: rest, transform: "none", opacity: 1 },
    ], 940, "backwards", 120);
    play(row, [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], 940, "backwards", 120);
    play(mark, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.72 }, { opacity: 0 }], 940, "backwards", 120);
    back.finished.then(() => {
      header.classList.remove("isl-away");
      // on pages where the bar hides itself (Reviews) it says hello, then slips away again instead of blinking out
      if (header.classList.contains("isl-hide")) play(bar, [{ transform: "none", opacity: 1 }, { transform: up, opacity: 0 }], 460, "backwards", 900);
    }, () => {});
  };
}
