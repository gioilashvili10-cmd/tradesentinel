import { useEffect, useRef, useState } from "react";
import { Icicles } from "./Icicles";
import type { IceHandle } from "./ice3d";

/**
 * Real 3D (Three.js) icicles on the nav. Three.js loads lazily, so it never blocks first paint;
 * if WebGL or the module is unavailable, the lightweight SVG icicles are shown instead.
 */
export function IceScene({ hidden = false }: { hidden?: boolean }) {
  const [fallback, setFallback] = useState(false);
  const handle = useRef<IceHandle | null>(null);
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;

  useEffect(() => {
    let dead = false;
    const fail = (e: unknown) => {
      console.warn("[ice3d] falling back to 2D icicles", e);
      document.querySelectorAll("canvas[data-ice3d]").forEach((n) => n.remove());
      if (!dead) setFallback(true);
    };
    import("./ice3d")
      .then((m) => m.mountIce3D(() => document.querySelector<HTMLElement>(".es-nav-in"), fail))
      .then((h) => {
        if (dead) return h.destroy();
        handle.current = h;
        h.setHidden(hiddenRef.current);
      })
      .catch(fail);
    return () => {
      dead = true;
      handle.current?.destroy();
      handle.current = null;
    };
  }, []);

  useEffect(() => { handle.current?.setHidden(hidden); }, [hidden]);

  return fallback ? <Icicles hidden={hidden} /> : null;
}
