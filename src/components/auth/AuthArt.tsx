import { useEffect, useRef } from "react";
import { startAuthArt } from "./artScene";

/** Animated paper-cut backdrop for the sign-in page. Falls back to the static CSS photo without WebGL2. */
export function AuthArt() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let stop: (() => void) | null = null;
    try {
      stop = startAuthArt(el);
    } catch {
      stop = null;
    }
    return () => stop?.();
  }, []);
  return <div ref={ref} className="au-art" aria-hidden="true" />;
}
