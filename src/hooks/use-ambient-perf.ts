import { useEffect } from "react";
import { hasStoredPerfPreference } from "@/lib/theme-preferences";

/**
 * Ambient animation budget.
 *
 * Decorative, always-running layers (auroras, scanlines, orbits, marquees,
 * shimmer) are the main source of dropped frames. This hook:
 *  - pauses every animation while the tab is hidden
 *  - pauses decorative layers while they are scrolled out of view
 *
 * Pausing happens through `animation-play-state`, so nothing re-mounts and no
 * visual state is lost — the layer resumes exactly where it stopped.
 */
const AMBIENT_SELECTOR = [
  "[data-ambient]",
  ".dash-aura",
  ".goals-aura",
  ".goals-aura-2",
  ".goals-scan",
  ".goals-orbit",
  ".goals-target-spin",
  ".goals-cta-shine",
  ".goals-bar-shine",
  ".goals-empty-glow",
  ".dsc-aurora",
  ".dsc-halo",
  ".dsc-scan",
  ".zen-glow",
  ".auth-aura",
  ".ts-float",
  ".ts-float-alt",
  ".ts-aurora",
  ".ts-marquee",
  ".ts-scanline",
  ".ts-beam",
  ".ts-breathe",
  ".ts-scroll-col",
  ".ts-badge-float",
  ".ts-cta",
  ".radar-pulse",
  ".animate-neon-pulse",
].join(",");

export function useAmbientPerf() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    const root = document.documentElement;

    // 1. Tab visibility — stop all motion when the user is not looking.
    const onVisibility = () => {
      root.classList.toggle("tab-hidden", document.visibilityState === "hidden");
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);

    // 2. Auto performance mode for weak devices (user can still override).
    try {
      if (hasStoredPerfPreference()) throw new Error("user-choice");
      // Only honour the OS "reduce motion" setting. Core-count guessing used to switch
      // phones into performance mode, which silently changed their look vs. the desktop.
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) {
        root.classList.add("perf-auto", "perf-lite");
      }
    } catch {
      /* ignore */
    }

    // 3. Off-screen pausing for decorative layers.
    if (typeof IntersectionObserver === "undefined") {
      return () => document.removeEventListener("visibilitychange", onVisibility);
    }

    const seen = new WeakSet<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          entry.target.classList.toggle("anim-paused", !entry.isIntersecting);
        }
      },
      { rootMargin: "120px" },
    );

    const scan = () => {
      const nodes = document.querySelectorAll(AMBIENT_SELECTOR);
      nodes.forEach((node) => {
        if (seen.has(node)) return;
        seen.add(node);
        io.observe(node);
      });
    };

    scan();

    let frame = 0;
    const mo = new MutationObserver(() => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        scan();
      });
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (frame) window.cancelAnimationFrame(frame);
      mo.disconnect();
      io.disconnect();
    };
  }, []);
}
