import { useEffect, useRef, useState, type CSSProperties } from "react";
import { BOTTOM_INNER, BOTTOM_OUTER, TOP_INNER, TOP_OUTER } from "./heroWaves";

/**
 * The hero picture in layers (public/landing/hero/): a still background and six soft 3D forms cut out of it, each floating
 * slowly on its own. Only CSS transforms move (no WebGL, nothing repaints), so it stays light on weak PCs. It pauses when
 * scrolled out of view and stands still for reduced motion / performance mode.
 *
 * Arriving: once the pictures are decoded, the two waves of each corner slide in one after the other and the forms fly in
 * after them ("wait" → "go" → "settle" → "done"). The waves are temporary cut-outs of the same background picture; when they
 * have landed, the whole picture takes their place and they are removed.
 *
 * Wide screens: one picture, "cover" fitted. Portrait screens: the same picture twice, pinned to the top-left and
 * bottom-right corners, so both groups of forms stay visible around the text.
 */
const PIC_W = 2688;
const PIC_H = 1512;

/* Every layer ships in two sizes, AI-upscaled from the original art: 4K (3840 px wide) and 8K (7680 px). The browser picks by how
   many pixels the screen really has, so an 8K file is only downloaded where it can actually be seen (5K, 4K at 2x and up). */
const K4 = 3840 / PIC_W;
const K8 = 7680 / PIC_W;
const art = (name: string, w: number) => ({
  src: `/landing/hero/${name}-4k.webp`,
  srcSet: `/landing/hero/${name}-4k.webp ${Math.round(w * K4)}w, /landing/hero/${name}-8k.webp ${Math.round(w * K8)}w`,
});

/** x, y, width in picture pixels, including the room each image leaves for its baked shadow (wide: where it goes on landscape
 *  screens, so it keeps clear of the text); drift (share of the
 *  form's own size), tilt, duration and phase; from: where it flies in from (share of the screen's width) and its spin. */
type Form = { id: string; x: number; y: number; w: number; wide?: { x: number; y: number }; dx: number; dy: number; r: number; t: number; d: number; origin?: string; from: [number, number, number]; in: number };
const TOP: Form[] = [
  { id: "a", x: 36, y: 28, w: 757, dx: 1.8, dy: -2.9, r: 4, t: 15, d: -2, from: [-45, -50, -70], in: 0.3 },
  { id: "b", x: 538, y: 409, w: 299, wide: { x: 474, y: 659 }, dx: -3.5, dy: -5.6, r: -9, t: 11, d: -6, from: [-58, -62, 160], in: 0.52 },
  { id: "c", x: -45, y: 601, w: 295, dx: -2.1, dy: 2.4, r: 0, t: 13, d: -4, origin: "0% 50%", from: [-34, 0, 0], in: 0.66 },
];
const BOTTOM: Form[] = [
  { id: "d", x: 2409, y: 413, w: 330, dx: 2.1, dy: -2.8, r: 0, t: 14, d: -9, origin: "100% 50%", from: [34, 0, 0], in: 0.72 },
  { id: "e", x: 1609, y: 784, w: 422, wide: { x: 1736, y: 996 }, dx: 2.8, dy: -4.5, r: 7, t: 12, d: -3, from: [48, 62, -160], in: 0.58 },
  { id: "f", x: 2004, y: 821, w: 629, dx: -1.8, dy: -2.8, r: -4, t: 17, d: -11, from: [42, 52, 70], in: 0.4 },
];

const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;

const BG = { ...art("bg-soft", PIC_W), sizes: "(orientation: portrait) 1100px, 100vw", width: PIC_W, height: PIC_H, alt: "", draggable: false, decoding: "async" as const };

function Layer({ side, forms, waves }: { side: "tl" | "br"; forms: Form[]; waves: boolean }) {
  const [outer, inner] = side === "tl" ? [TOP_OUTER, TOP_INNER] : [BOTTOM_OUTER, BOTTOM_INNER];
  return (
    <div className={`es-art-p es-art-${side}`}>
      <img className="es-art-bg" {...BG} />
      {waves && (
        <>
          {/* the outer wave, with a dark patch where the inner one will land */}
          <div className="es-wave es-wave-back">
            <img {...BG} style={{ clipPath: outer }} />
            <i style={{ clipPath: inner }} />
          </div>
          <div className="es-wave es-wave-front">
            <img {...BG} style={{ clipPath: inner }} />
          </div>
        </>
      )}
      {forms.map((f) => (
        <img
          key={f.id}
          className={`es-art-f es-art-f-${f.id}`}
          {...art(`form-${f.id}`, f.w)}
          sizes={`(orientation: portrait) ${Math.ceil((f.w / PIC_W) * 1100)}px, ${((f.w / PIC_W) * 100).toFixed(1)}vw`}
          alt=""
          draggable={false}
          decoding="async"
          style={{
            "--x": pct(f.x, PIC_W),
            "--y": pct(f.y, PIC_H),
            ...(f.wide ? { "--wx": pct(f.wide.x, PIC_W), "--wy": pct(f.wide.y, PIC_H) } : null),
            width: pct(f.w, PIC_W),
            transformOrigin: f.origin,
            "--fx": `${f.from[0]}cqw`,
            "--fy": `${f.from[1]}cqh`,
            "--fr": `${f.from[2]}deg`,
            "--in": `${f.in}s`,
            "--dx": `${f.dx}%`,
            "--dy": `${f.dy}%`,
            "--r": `${f.r}deg`,
            "--t": `${f.t}s`,
            "--d": `${f.d}s`,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}

export function HeroArt() {
  const ref = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<"wait" | "go" | "settle" | "done">("wait");

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => el.classList.toggle("is-paused", !e?.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("perf-lite")) {
      setStage("done");
      return;
    }
    let dead = false;
    const timers: number[] = [];
    const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(() => { if (!dead) fn(); }, ms));
    // start when the pictures can really be drawn (but never wait long for a slow connection)
    const ready = Promise.all(Array.from(el.querySelectorAll("img"), (img) => img.decode().catch(() => {})));
    void Promise.race([ready, new Promise((r) => later(2500, () => r(null)))]).then(() => {
      if (dead) return;
      setStage("go");
      later(1950, () => setStage("settle")); // the whole picture fades in underneath (with its soft edge shadows)…
      later(2550, () => setStage("done")); // …and the cut-outs are dropped
    });
    return () => {
      dead = true;
      timers.forEach(clearTimeout);
    };
  }, []);

  const waves = stage !== "done";
  return (
    <div ref={ref} className="es-art" data-stage={stage} aria-hidden>
      <Layer side="tl" forms={TOP} waves={waves} />
      <Layer side="br" forms={BOTTOM} waves={waves} />
    </div>
  );
}
