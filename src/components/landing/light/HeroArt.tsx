import { useEffect, useRef, type CSSProperties } from "react";

/**
 * The hero picture in layers (public/landing/hero/): a still background and six soft 3D forms cut out of it, each floating
 * slowly on its own. Only CSS transforms move (no WebGL, nothing repaints), so it stays light on weak PCs. It pauses when
 * scrolled out of view and stands still for reduced motion / performance mode.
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

/** x, y, width in picture pixels (wide: where it goes on landscape screens, so it keeps clear of the text); drift (share of the
 *  form's own size), tilt, duration and phase. */
type Form = { id: string; x: number; y: number; w: number; wide?: { x: number; y: number }; dx: number; dy: number; r: number; t: number; d: number; origin?: string };
const TOP: Form[] = [
  { id: "a", x: 151, y: 143, w: 526, dx: 2.6, dy: -4.2, r: 4, t: 15, d: -2 },
  { id: "b", x: 584, y: 455, w: 208, wide: { x: 520, y: 705 }, dx: -5, dy: -8, r: -9, t: 11, d: -6 },
  { id: "c", x: 0, y: 646, w: 205, dx: -3, dy: 3.5, r: 0, t: 13, d: -4, origin: "0% 50%" },
];
const BOTTOM: Form[] = [
  { id: "d", x: 2459, y: 463, w: 229, dx: 3, dy: -4, r: 0, t: 14, d: -9, origin: "100% 50%" },
  { id: "e", x: 1673, y: 848, w: 293, wide: { x: 1800, y: 1060 }, dx: 4, dy: -6.5, r: 7, t: 12, d: -3 },
  { id: "f", x: 2100, y: 917, w: 437, dx: -2.6, dy: -4, r: -4, t: 17, d: -11 },
];

const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;

function Layer({ side, forms }: { side: "tl" | "br"; forms: Form[] }) {
  return (
    <div className={`es-art-p es-art-${side}`}>
      <img className="es-art-bg" {...art("bg-clean", PIC_W)} sizes="(orientation: portrait) 1100px, 100vw" width={PIC_W} height={PIC_H} alt="" draggable={false} decoding="async" />
      {forms.map((f) => (
        <img
          key={f.id}
          className={`es-art-f es-art-f-${f.id}`}
          {...art(`blob-${f.id}`, f.w)}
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
            "--dx": `${f.dx}%`,
            "--dy": `${f.dy}%`,
            "--r": `${f.r}deg`,
            animationDuration: `${f.t}s`,
            animationDelay: `${f.d}s`,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}

export function HeroArt() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => el.classList.toggle("is-paused", !e?.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className="es-art" aria-hidden>
      <Layer side="tl" forms={TOP} />
      <Layer side="br" forms={BOTTOM} />
    </div>
  );
}
