/** The film's clock, in seconds. */
export const T = {
  pull: 0.72, // from very close on one lobe, we start to draw back
  hero: 1.72, // the whole mark, facing us
  open: 2.02, // its middle opens: there is somewhere inside
  dive: 2.42, // we rush at the doorway
  warp: 2.84, // and are through, flying
  slow: 3.2, // easing off, so the shapes we pass can be seen
  portal: 3.76, // the light at the far end comes up to meet us
  full: 4.24, // and has filled the screen: the page's own colour, the mark coming to rest in the middle of it
  out: 4.56, // the flight's own last push and turn are reckoned to here
  lift: 4.66, // the mark leaves for the top bar, the page shows through and the cards set off
  land: 5.44, // it is in its place
  end: 5.7, // and has settled
};

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const span = (t: number, from: number, to: number) => clamp((t - from) / (to - from));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const inOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
export const out = (k: number) => 1 - Math.pow(1 - k, 3);
/** Overshoots a little and settles. */
export const spring = (k: number) => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2);
