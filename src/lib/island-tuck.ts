import { setIslandAway } from "@/lib/island-toast";

/**
 * Puts the top bar away while a full window or the payment page is open: it draws in to a small pill round the mark, then rises out of sight.
 * Returns the function that brings it back the same way (drop, then open out).
 *
 * Only transform and opacity move. The browser runs those off the main thread, so the movement stays smooth on a slow
 * machine while the window is being built (animating the bar's width froze half-way there). The pill is therefore a
 * separate little element, not the bar itself resized.
 */
let clear: (() => void) | null = null;

export function tuckIsland(pace = 1): () => void {
  const bar = document.querySelector<HTMLElement>("header .isl");
  const header = bar?.closest("header");
  const row = bar?.querySelector<HTMLElement>(".isl-row");
  // both versions of the mark (for light and dark backgrounds): the stylesheet shows the right one
  const marks = Array.from(bar?.querySelectorAll(".isl-brand .lm-img") ?? []);
  if (!bar || !header || !row || !marks.length || !bar.animate) return () => {};
  clear?.();

  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pill = document.createElement("div");
  pill.className = "isl isl-pill";
  pill.setAttribute("aria-hidden", "true");
  pill.append(...marks.map((m) => m.cloneNode(true)));
  // offset* ignores transforms, so this finds the bar's home even while a page has it hidden
  const place = () => {
    const h = row.offsetHeight + 2 * (row.offsetTop + bar.clientTop);
    const w = row.offsetHeight * 1.7;
    Object.assign(pill.style, { width: `${w}px`, height: `${h}px`, top: `${header.offsetTop + bar.offsetTop}px`, left: `${bar.offsetLeft + (bar.offsetWidth - w) / 2}px` });
  };

  let running: Animation[] = [];
  const stop = () => {
    running.forEach((a) => a.cancel());
    running = [];
  };
  const play = (el: HTMLElement, frames: Keyframe[], ms: number, fill: FillMode, delay = 0) => {
    const a = el.animate(frames, { duration: calm ? 1 : ms * pace, delay: calm ? 0 : delay * pace, fill });
    running.push(a);
    return a;
  };
  const finish = () => {
    stop();
    pill.remove();
    bar.classList.remove("isl-away");
    clear = null;
  };

  const up = "translateY(-5.5rem) scale(0.72)";
  const wide = "scale(1.3, 1)";
  const thin = "scaleX(0.14)";

  delete bar.dataset.open; // it comes back folded
  place();
  document.body.appendChild(pill);
  bar.classList.add("isl-away");
  setIslandAway(true); // messages go to the corner meanwhile: the bar cannot show them
  play(bar, [
    { transform: "none", opacity: 1, easing: "cubic-bezier(.6, 0, .35, 1)" },
    { transform: thin, opacity: 0 },
  ], 300, "forwards");
  play(pill, [
    { transform: wide, opacity: 0 },
    { transform: "none", opacity: 1, offset: 0.42 },
    { transform: "none", opacity: 1, offset: 0.54, easing: "cubic-bezier(.55, 0, .85, .35)" },
    { transform: up, opacity: 0 },
  ], 700, "forwards");
  clear = finish;

  return () => {
    stop();
    // the whole app shell is gone (signed out, or off to a public page): nothing to bring back
    if (!bar.isConnected) return finish();
    // the window is portalled from inside the bar, so pointing at it counted as pointing at the bar
    delete bar.dataset.open;
    setIslandAway(false);
    place();
    play(pill, [
      { transform: up, opacity: 0, easing: "cubic-bezier(.22, 1.25, .36, 1)" },
      { transform: "none", opacity: 1, offset: 0.46 },
      { transform: "none", opacity: 1, offset: 0.53, easing: "ease-out" },
      { transform: wide, opacity: 0, offset: 0.66 },
      { transform: wide, opacity: 0 },
    ], 760, "both", 120);
    const back = play(bar, [
      { transform: thin, opacity: 0 },
      { transform: thin, opacity: 0, offset: 0.54, easing: "cubic-bezier(.25, 1.12, .4, 1)" },
      { transform: "none", opacity: 1 },
    ], 760, "backwards", 120);
    back.finished.then(() => {
      finish();
      // on pages where the bar hides itself (Reviews) it says hello, then slips away again instead of blinking out
      if (header.classList.contains("isl-hide")) bar.animate([{ transform: "none", opacity: 1 }, { transform: up, opacity: 0 }], { duration: calm ? 1 : 460, delay: 900, fill: "backwards" });
    }, () => {});
  };
}
