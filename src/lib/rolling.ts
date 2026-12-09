/**
 * Odometer-style number roll: every digit is a tall strip (0‑9 repeated) that spins upward fast and brakes into its
 * place, softened by a small blur on the digit window that fades with the speed. Built imperatively (no React re-renders) so the 60 fps writes go straight to the DOM. Digits stagger
 * left → right so the figure settles like a wave. `mountRolling` builds the DOM once; `play(delay)` starts the roll.
 */
const LH = 1.3; // row height in em

type Col = { col: HTMLElement; strip: HTMLElement; target: number; dur: number };

export function mountRolling(
  host: HTMLElement,
  text: string,
  opts: { duration?: number; reduced?: boolean } = {},
): { play: (delay: number) => void; stop: () => void } {
  const { duration = 1500, reduced = false } = opts;
  host.textContent = "";
  host.setAttribute("aria-label", text);
  host.style.setProperty("--lh", `${LH}em`);

  const cols: Col[] = [];
  let k = 0;
  for (const ch of text) {
    if (!/\d/.test(ch)) {
      const s = document.createElement("span");
      s.className = "roll-s";
      s.setAttribute("aria-hidden", "true");
      s.textContent = ch;
      host.appendChild(s);
      continue;
    }
    const d = Number(ch);
    const spins = 2 + (k % 2);
    const col = document.createElement("span");
    col.className = "roll-c";
    col.setAttribute("aria-hidden", "true");
    const strip = document.createElement("span");
    strip.className = "roll-t";
    for (let r = 0; r < (spins + 1) * 10; r++) {
      const cell = document.createElement("span");
      cell.textContent = String(r % 10);
      strip.appendChild(cell);
    }
    col.appendChild(strip);
    host.appendChild(col);
    const target = spins * 10 + d;
    strip.style.transform = reduced ? `translate3d(0,${-target * LH}em,0)` : "translate3d(0,0,0)";
    cols.push({ col, strip, target, dur: duration + k * 170 });
    k++;
  }

  let raf = 0;
  const stop = () => cancelAnimationFrame(raf);
  const play = (delay: number) => {
    stop();
    if (reduced || cols.length === 0) return;
    const t0 = performance.now() + delay;
    const frame = (now: number) => {
      let live = false;
      for (const c of cols) {
        const t = Math.min(1, Math.max(0, (now - t0) / c.dur));
        const inv = 1 - t;
        const e = 1 - inv * inv * inv * inv; // easeOutQuart: fast start, long soft brake
        c.strip.style.transform = `translate3d(0,${(-c.target * e * LH).toFixed(3)}em,0)`;
        // speed in px/s → size of the vertical smear
        const px = ((c.target * 4 * inv * inv * inv) / c.dur) * 1000 * LH * 15;
        // The blur sits on the small column window (cheap), not on the tall strip; it fades out as the digit brakes.
        const s = Math.min(2.6, px / 520);
        if (s > 0.25 && t < 1) {
          c.col.style.filter = `blur(${s.toFixed(2)}px)`;
          c.strip.style.opacity = String(1 - Math.min(0.2, s * 0.08));
        } else if (c.col.style.filter) {
          c.col.style.filter = "";
          c.strip.style.opacity = "";
        }
        if (t < 1) live = true;
      }
      if (live) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  };
  return { play, stop };
}
