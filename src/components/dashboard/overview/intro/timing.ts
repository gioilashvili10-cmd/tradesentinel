/** The film's clock, in seconds. */
export const T = {
  pull: 0.72, // from very close on one lobe, we start to draw back
  hero: 1.72, // the whole mark, facing us
  open: 2.02, // its middle opens: there is somewhere inside
  dive: 2.42, // we rush at the doorway
  warp: 2.84, // and are through, flying
  slow: 3.3, // easing off, so the charts on the walls can be read
  portal: 4.02, // the far end opens onto the dashboard
  arrive: 4.26, // the cards set off
  end: 4.82, // the opening is past the edges of the screen
};

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const span = (t: number, from: number, to: number) => clamp((t - from) / (to - from));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const inOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
export const out = (k: number) => 1 - Math.pow(1 - k, 3);
/** Overshoots a little and settles. */
export const spring = (k: number) => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2);
