import { Link, useRouterState } from "@tanstack/react-router";
import { memo, useEffect, useMemo, useRef } from "react";
import { CalendarDays, LayoutDashboard, Leaf, ListChecks, NotebookPen, PencilLine, PenTool, ShieldCheck, Sparkles } from "lucide-react";
import { useIsAdmin } from "@/hooks/use-is-admin";

const items = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  { title: "Log Trade", url: "/log", icon: PencilLine },
  { title: "Calendar", url: "/calendar", icon: CalendarDays },
  { title: "Discipline", url: "/discipline", icon: ListChecks },
  { title: "Reviews", url: "/reviews", icon: NotebookPen },
  { title: "Vision Board", url: "/vision", icon: Sparkles },
  { title: "Whiteboard", url: "/board", icon: PenTool },
  { title: "Zen Zone", url: "/zen", icon: Leaf },
] as const;

/**
 * Bottom dock — icons only, labels appear on hover, icons swell towards the pointer (like the macOS Dock).
 * On the Whiteboard it tucks away so it never covers the canvas tools; hover the bottom edge to bring it back.
 */
function AppDockComponent() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isAdmin } = useIsAdmin();
  const ref = useRef<HTMLElement>(null);
  const isActive = (url: string) => pathname.startsWith(url);
  const visible = useMemo(
    () => (isAdmin ? [...items, { title: "Admin", url: "/admin", icon: ShieldCheck } as const] : items),
    [isAdmin],
  );
  const tuck = pathname.startsWith("/board");

  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let raf = 0;
    const nodes = () => Array.from(el.querySelectorAll<HTMLElement>("[data-dk]"));
    let centers: number[] = [];
    const measure = () => {
      centers = nodes().map((n) => {
        const r = n.getBoundingClientRect();
        return r.left + r.width / 2;
      });
    };
    const onMove = (e: PointerEvent) => {
      if (!centers.length) measure();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        nodes().forEach((n, i) => {
          const d = Math.abs(e.clientX - (centers[i] ?? 0));
          n.style.setProperty("--s", (1 + 0.42 * Math.exp(-(d * d) / (2 * 56 * 56))).toFixed(3));
        });
      });
    };
    const onLeave = () => {
      cancelAnimationFrame(raf);
      centers = [];
      nodes().forEach((n) => n.style.setProperty("--s", "1"));
    };
    const onEnter = () => measure();
    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    window.addEventListener("resize", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", onLeave);
    };
  }, [visible.length]);

  return (
    <nav ref={ref} aria-label="Main" className={`dk ${tuck ? "is-tuck" : ""}`}>
      {visible.map((item) => {
        const active = isActive(item.url);
        return (
          <Link key={item.url} to={item.url} data-dk aria-label={item.title} aria-current={active ? "page" : undefined} className={`dk-item ${active ? "is-active" : ""}`}>
            <span className="dk-tile">
              <item.icon className="dk-icon" strokeWidth={1.6} />
            </span>
            <span className="dk-tip dk-mono">{item.title}</span>
            {active && <i className="dk-dot" />}
          </Link>
        );
      })}
    </nav>
  );
}

export const AppDock = memo(AppDockComponent);
