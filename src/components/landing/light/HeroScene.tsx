import { useEffect, useRef } from "react";

/**
 * The hero's real 3D scene (hero3d.ts: three.js, loaded lazily). The panel behind it is plain off-white paper, so nothing flashes
 * while the 3D chunk loads; the canvas fades in once the first frame is drawn. If WebGL is missing or the context is lost,
 * `onFail` lets the page fall back to the still picture.
 */
export function HeroScene({ onFail }: { onFail: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let dead = false;
    let scene: { destroy(): void } | null = null;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("perf-lite");
    import("./hero3d")
      .then((m) => m.createHeroScene(canvas, { still, onLost: () => { if (!dead) onFail(); } }))
      .then((s) => {
        if (dead) { s.destroy(); return; }
        scene = s;
        canvas.classList.add("is-on");
      })
      .catch(() => { if (!dead) onFail(); });
    return () => {
      dead = true;
      scene?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <canvas ref={ref} className="es-hero-canvas" aria-hidden />;
}
