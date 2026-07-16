import { useEffect, useLayoutEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function ScrollToTop() {
  const href = useRouterState({ select: (s) => s.location.href });
  const previousHref = useRef(href);

  useIsomorphicLayoutEffect(() => {
    if (previousHref.current === href) return;
    previousHref.current = href;

    window.scrollTo({ top: 0, left: 0, behavior: "auto" });

    const frame = window.requestAnimationFrame(() => {
      document
        .querySelectorAll<HTMLElement>("[data-route-scroll-container]")
        .forEach((element) => element.scrollTo({ top: 0, left: 0, behavior: "auto" }));
    });

    return () => window.cancelAnimationFrame(frame);
  }, [href]);

  return null;
}