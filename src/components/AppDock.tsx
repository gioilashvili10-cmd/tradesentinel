import { Link, useRouterState } from "@tanstack/react-router";
import { memo, useMemo, useRef, type PointerEvent as RPointerEvent } from "react";
import { CalendarDays, Newspaper, FlaskConical, LayoutDashboard, Leaf, ListChecks, NotebookPen, PencilLine, PenTool, ShieldCheck, Telescope } from "lucide-react";
import { useIsAdmin } from "@/hooks/use-is-admin";

const items = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  { title: "Log Trade", url: "/log", icon: PencilLine },
  { title: "Calendar", url: "/calendar", icon: CalendarDays },
  { title: "News", url: "/news", icon: Newspaper },
  { title: "Backtest", url: "/backtest", icon: FlaskConical },
  { title: "Discipline", url: "/discipline", icon: ListChecks },
  { title: "Reviews", url: "/reviews", icon: NotebookPen },
  { title: "Vision Board", url: "/vision", icon: Telescope },
  { title: "Whiteboard", url: "/board", icon: PenTool },
  { title: "Zen Zone", url: "/zen", icon: Leaf },
] as const;

/**
 * Bottom dock — icons only. With a mouse it rests out of the way (just a thin handle) and rises when the pointer reaches the
 * bottom edge; on touch screens it stays visible. Only the hovered icon lifts.
 */
function AppDockComponent() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isAdmin } = useIsAdmin();
  const isActive = (url: string) => pathname.startsWith(url);
  const visible = useMemo(
    () => (isAdmin ? [...items, { title: "Admin", url: "/admin", icon: ShieldCheck } as const] : items),
    [isAdmin],
  );

  const navRef = useRef<HTMLElement>(null);
  // macOS-style magnification: icons near the pointer swell smoothly (mouse only)
  const onMove = (e: RPointerEvent) => {
    if (e.pointerType !== "mouse" || !navRef.current) return;
    navRef.current.querySelectorAll<HTMLElement>("[data-dk]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const d = Math.abs(e.clientX - (r.left + r.width / 2));
      const k = Math.max(0, 1 - d / 96);
      el.style.setProperty("--mag", String(1 + 0.42 * k * k));
    });
  };
  const onLeave = () => navRef.current?.querySelectorAll<HTMLElement>("[data-dk]").forEach((el) => el.style.removeProperty("--mag"));
  const GROUP_STARTS = new Set(["/backtest", "/vision", "/admin"]);

  return (
    <>
    <div className="dk-zone" aria-hidden />
    <nav aria-label="Main" className="dk" ref={navRef} onPointerMove={onMove} onPointerLeave={onLeave}>
      {visible.map((item) => {
        const active = isActive(item.url);
        return (
          <span key={item.url} className="dk-cell">
            {GROUP_STARTS.has(item.url) && <i className="dk-div" aria-hidden />}
          <Link to={item.url} data-dk aria-label={item.title} aria-current={active ? "page" : undefined} className={`dk-item ${active ? "is-active" : ""}`}>
            <span className="dk-tile">
              <item.icon className="dk-icon" strokeWidth={1.6} />
            </span>
            <span className="dk-tip dk-mono">{item.title}</span>
            {active && <i className="dk-dot" />}
          </Link>
          </span>
        );
      })}
    </nav>
    </>
  );
}

export const AppDock = memo(AppDockComponent);
