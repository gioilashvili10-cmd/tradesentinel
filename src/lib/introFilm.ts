// The opening film is for brand-new accounts only, once: onboarding queues it when the questions are over and the
// dashboard plays it (components/dashboard/overview/intro). Everyone else goes straight to their dashboard.

const key = (userId: string) => `ts:film:${userId}`;

export const FILM_DONE = "ts:film-done";

export function queueFilm(userId: string) {
  try { localStorage.setItem(key(userId), "1"); } catch { /* storage blocked: no film, nothing else changes */ }
}

export function isFilmQueued(userId: string): boolean {
  try { return localStorage.getItem(key(userId)) === "1"; } catch { return false; }
}

/** Claims the queued film, so it can never play twice. */
export function takeFilm(userId: string): boolean {
  const queued = isFilmQueued(userId);
  if (queued) {
    try { localStorage.removeItem(key(userId)); } catch { /* ignore */ }
  }
  return queued;
}

let playing = false;
export const isFilmPlaying = () => playing;

/** Whatever waits for the film to be over (the greeting on the top bar) hears about it here. */
export function setFilmPlaying(value: boolean) {
  playing = value;
  if (!value) window.dispatchEvent(new Event(FILM_DONE));
}

/** Downloads the film while the questions are still on screen, so it starts the moment they are over. */
export function preloadFilm() {
  void import("@/components/dashboard/overview/intro/video").then((m) => m.fetchFilm()).catch(() => {});
}

let hold: HTMLElement | null = null;

/** A plain dark screen over the change of page, until the film's own first frame takes its place. */
export function holdScreen() {
  releaseScreen();
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = "position:fixed;inset:0;z-index:1999;background:#040507";
  document.body.appendChild(el);
  el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "ease" });
  hold = el;
  window.setTimeout(() => { if (hold === el) releaseScreen(); }, 6000); // never strand anyone on a dark screen
}

export function releaseScreen() {
  hold?.remove();
  hold = null;
}
