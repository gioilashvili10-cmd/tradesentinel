/** The film's clock, in seconds. */
export const T = {
  pull: 0.72, // from very close on one lobe, we start to draw back
  hero: 1.72, // the whole mark, facing us
  open: 2.02, // its middle opens: there is somewhere inside
  dive: 2.42, // we rush at the doorway
  warp: 2.84, // and are through, flying
  slow: 3.2, // easing off, so the shapes we pass can be seen
  portal: 3.76, // the light at the far end comes up to meet us
  cut: 4.12, // through it: the flash, and the page on the other side
  out: 4.56, // the flight's own last push and turn are reckoned to here
  lift: 4.74, // the mark jumps for the top
  pill: 5.14, // and becomes a capsule there
  unroll: 5.42, // which unrolls into the top bar
  end: 6.4, // everything is in its place
};

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const span = (t: number, from: number, to: number) => clamp((t - from) / (to - from));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const inOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
export const out = (k: number) => 1 - Math.pow(1 - k, 3);
/** Overshoots a little and settles. */
export const spring = (k: number) => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2);
