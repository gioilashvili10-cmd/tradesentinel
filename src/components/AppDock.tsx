import { Link, useRouterState } from "@tanstack/react-router";
import { memo, useMemo } from "react";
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
 * Bottom dock — icons only, label appears on hover, only the hovered icon lifts (calm, no swelling).
 * On the Whiteboard it tucks away so it never covers the canvas tools; hover the bottom edge to bring it back.
 */
function AppDockComponent() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isAdmin } = useIsAdmin();
  const isActive = (url: string) => pathname.startsWith(url);
  const visible = useMemo(
    () => (isAdmin ? [...items, { title: "Admin", url: "/admin", icon: ShieldCheck } as const] : items),
    [isAdmin],
  );
  const tuck = pathname.startsWith("/board");

  return (
    <nav aria-label="Main" className={`dk ${tuck ? "is-tuck" : ""}`}>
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
