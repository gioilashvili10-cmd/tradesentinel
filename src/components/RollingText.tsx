import { useEffect, useRef } from "react";
import { mountRolling } from "@/lib/rolling";

/** A figure whose digits roll into place like an odometer (see lib/rolling). The DOM is built once; the roll starts when `play` turns true. */
export function RollingText({ text, play, delay = 0, duration = 1500 }: { text: string; play: boolean; delay?: number; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const api = useRef<ReturnType<typeof mountRolling> | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    api.current = mountRolling(el, text, { duration, reduced });
    return () => api.current?.stop();
  }, [text, duration]);
  useEffect(() => {
    if (play) api.current?.play(delay);
  }, [play, delay, text, duration]);
  return <span ref={ref} className="roll" aria-label={text} />;
}
