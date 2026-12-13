import { useLang } from "@/lib/i18n";
import { Link, useRouterState } from "@tanstack/react-router";
import { GalaxyIcon } from "@/components/icons/GalaxyIcon";
import { memo, useMemo } from "react";
import { CalendarDays, Newspaper, FlaskConical, LayoutDashboard, ListChecks, NotebookPen, PencilLine, PenTool, ShieldCheck } from "lucide-react";
import { useIsAdmin } from "@/hooks/use-is-admin";

const items = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  { title: "Log Trade", url: "/log", icon: PencilLine },
  { title: "Calendar", url: "/calendar", icon: CalendarDays },
  { title: "News", url: "/news", icon: Newspaper },
  { title: "Discipline", url: "/discipline", icon: ListChecks },
  { title: "Reviews", url: "/reviews", icon: NotebookPen },
  { title: "Whiteboard", url: "/board", icon: PenTool },
  { title: "Galaxy", url: "/galaxy", icon: GalaxyIcon },
] as const;

/** The key leans toward the pointer and its highlight follows it; on leave it springs back. No timers, nothing loops. */
function keyTilt(e: React.PointerEvent<HTMLElement>) {
  if (e.pointerType === "touch") return;
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  const nx = (e.clientX - r.left) / r.width - 0.5;
  const ny = (e.clientY - r.top) / r.height - 0.5;
  el.style.setProperty("--ry", `${(nx * 26).toFixed(1)}deg`);
  el.style.setProperty("--rx", `${(-ny * 26).toFixed(1)}deg`);
  el.style.setProperty("--mx", `${((nx + 0.5) * 100).toFixed(0)}%`);
  el.style.setProperty("--my", `${((ny + 0.5) * 100).toFixed(0)}%`);
  el.style.setProperty("--px", `${(nx * 3).toFixed(1)}px`);
  el.style.setProperty("--py", `${(ny * 3).toFixed(1)}px`);
}
function keyRest(e: React.PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  for (const v of ["--rx", "--ry", "--px", "--py"]) el.style.removeProperty(v);
}

function useNavItems() {
  const { isAdmin } = useIsAdmin();
  return useMemo(
    () => (isAdmin ? [...items, { title: "Backtest", url: "/backtest", icon: FlaskConical } as const, { title: "Admin", url: "/admin", icon: ShieldCheck } as const] : items),
    [isAdmin],
  );
}

/**
 * The navigation inside the top bar (desktop / tablet). Icons only; the page you are on sits in a light pill (the name shows as a tooltip).
 */
function IslandNavComponent() {
  const { t } = useLang();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const visible = useNavItems();
  return (
    <nav aria-label="Main" className="isl-nav">
      {visible.map((item) => {
        const active = pathname.startsWith(item.url);
        return (
          <Link key={item.url} to={item.url} title={t(item.title)} aria-label={t(item.title)} aria-current={active ? "page" : undefined} className={`isl-nav-item ${active ? "is-active" : ""}`} onPointerMove={keyTilt} onPointerLeave={keyRest}>
            <item.icon className="isl-nav-icon" strokeWidth={1.7} />
          </Link>
        );
      })}
    </nav>
  );
}
export const IslandNav = memo(IslandNavComponent);

/**
 * Bottom dock (phones only — wider screens use the top bar) — icons only. With a mouse it rests out of the way (just a thin handle) and rises when the pointer reaches the
 * bottom edge; on touch screens it stays visible. Only the hovered icon lifts.
 */
function AppDockComponent() {
  const { t } = useLang();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isActive = (url: string) => pathname.startsWith(url);
  const visible = useNavItems();

  return (
    <>
    <div className="dk-zone" aria-hidden />
    <nav aria-label="Main" className="dk">
      {visible.map((item) => {
        const active = isActive(item.url);
        return (
          <Link key={item.url} to={item.url} data-dk aria-label={t(item.title)} aria-current={active ? "page" : undefined} className={`dk-item ${active ? "is-active" : ""}`}>
            <span className="dk-tile">
              <item.icon className="dk-icon" strokeWidth={1.6} />
            </span>
            {active && <i className="dk-dot" />}
          </Link>
        );
      })}
    </nav>
    </>
  );
}

export const AppDock = memo(AppDockComponent);
