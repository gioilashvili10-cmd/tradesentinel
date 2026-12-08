import { useEffect, useRef } from "react";
import { mountRolling } from "@/lib/rolling";

/** A figure whose digits roll into place like an odometer (see lib/rolling). Starts when `play` turns true. */
export function RollingText({ text, play, delay = 0, duration = 1500 }: { text: string; play: boolean; delay?: number; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    // until `play`, show the rest position so nothing flashes; once playing, restart from zero
    return mountRolling(el, text, { delay, duration, reduced: reduced || !play });
  }, [text, play, delay, duration]);
  return <span ref={ref} className="roll" aria-label={text} />;
}
