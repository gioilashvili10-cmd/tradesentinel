import { useLang } from "@/lib/i18n";
import { Link, useRouterState } from "@tanstack/react-router";
import { GalaxyIcon } from "@/components/icons/GalaxyIcon";
import { ISLAND_ICONS } from "@/components/icons/IslandIcons";
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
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
  const navRef = useRef<HTMLElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const lastUrl = useRef<string | null>(null);
  const anim = useRef<Animation | null>(null);

  /**
   * When the page changes, a "liquid" thumb glides from the old key to the new one: it stretches across both, blurs a touch in
   * flight, then settles into the new key (which only shows its own background once the thumb has landed).
   */
  const activeUrl = visible.find((i) => pathname.startsWith(i.url))?.url ?? null;
  useLayoutEffect(() => {
    const nav = navRef.current;
    const thumb = thumbRef.current;
    const prevUrl = lastUrl.current;
    lastUrl.current = activeUrl;
    if (!nav || !thumb || !activeUrl || !prevUrl || prevUrl === activeUrl) return;
    if (typeof thumb.animate !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // With a mouse the other keys are folded away unless the pointer is on the bar; then the keys are still moving and there is
    // nothing stable to glide to, so the page simply changes. (Touch screens always show every key.)
    const isl = nav.closest<HTMLElement>(".isl");
    const open = !!isl && (isl.matches(":hover, :focus-within") || isl.hasAttribute("data-open"));
    if (window.matchMedia("(hover: hover)").matches && !open) return;
    const next = nav.querySelector<HTMLElement>(`[data-url="${activeUrl}"]`);
    const prev = nav.querySelector<HTMLElement>(`[data-url="${prevUrl}"]`);
    if (!next || !prev) return;
    const nr = nav.getBoundingClientRect();
    const a = anim.current ? thumb.getBoundingClientRect() : prev.getBoundingClientRect();
    const b = next.getBoundingClientRect();
    if (!b.width || !a.width) return;
    const from = { l: a.left - nr.left, w: a.width };
    const to = { l: b.left - nr.left, w: b.width };
    const lo = Math.min(from.l, to.l);
    const hi = Math.max(from.l + from.w, to.l + to.w);
    anim.current?.cancel();
    delete nav.dataset.landed;
    nav.dataset.sliding = "";
    thumb.style.opacity = "1";
    const run = thumb.animate(
      [
        { left: `${from.l}px`, width: `${from.w}px`, transform: "scale(1, 1)", filter: "blur(0px)", offset: 0 },
        { left: `${lo}px`, width: `${hi - lo}px`, transform: "scale(1, .84)", filter: "blur(1.4px)", offset: 0.4 },
        { left: `${to.l}px`, width: `${to.w}px`, transform: "scale(1, 1)", filter: "blur(0px)", offset: 1 },
      ],
      { duration: 620, easing: "cubic-bezier(.32,.72,.24,1)", fill: "forwards" },
    );
    anim.current = run;
    // hand over to the key itself without a blink: the key shows its own background first (no transitions), then the thumb goes
    const reset = () => {
      delete nav.dataset.sliding;
      delete nav.dataset.landed;
      thumb.style.opacity = "0";
    };
    run.onfinish = () => {
      if (anim.current !== run) return;
      nav.dataset.landed = "";
      delete nav.dataset.sliding;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (anim.current !== run) return;
          anim.current = null;
          reset();
          run.cancel();
        }),
      );
    };
    run.oncancel = () => {
      if (anim.current === run) {
        anim.current = null;
        reset();
      }
    };
  }, [activeUrl]);
  useEffect(() => () => anim.current?.cancel(), []);

  return (
    <nav ref={navRef} aria-label="Main" className="isl-nav">
      <span ref={thumbRef} className="isl-thumb" aria-hidden />
      {visible.map((item) => {
        const active = pathname.startsWith(item.url);
        return (
          <Link key={item.url} to={item.url} data-url={item.url} title={t(item.title)} aria-label={t(item.title)} aria-current={active ? "page" : undefined} className={`isl-nav-item ${active ? "is-active" : ""}`} onPointerMove={keyTilt} onPointerLeave={keyRest}>
            {(() => { const Soft = ISLAND_ICONS[item.url]; return Soft ? <Soft className="isl-nav-icon" /> : <item.icon className="isl-nav-icon" strokeWidth={1.7} />; })()}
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
