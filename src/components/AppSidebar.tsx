import { LogoMark } from "@/components/LogoMark";
import { useLang } from "@/lib/i18n";
import { Link, useRouterState } from "@tanstack/react-router";
import { GalaxyIcon } from "@/components/icons/GalaxyIcon";
import { memo, useMemo } from "react";
import {
  CalendarDays, Newspaper, FlaskConical,
  ChartPie, LayoutDashboard,
  ListChecks,

  PencilLine,
  PenTool,
  NotebookPen,
  ShieldCheck,
} from "lucide-react";
import { useIsAdmin } from "@/hooks/use-is-admin";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

const items = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
  { title: "Statistics", url: "/statistics", icon: ChartPie },
  { title: "Log Trade", url: "/log", icon: PencilLine },
  { title: "Calendar", url: "/calendar", icon: CalendarDays },
  { title: "News", url: "/news", icon: Newspaper },
  { title: "Discipline", url: "/discipline", icon: ListChecks },
  { title: "Reviews", url: "/reviews", icon: NotebookPen },

  { title: "Whiteboard", url: "/board", icon: PenTool },
  { title: "Galaxy", url: "/galaxy", icon: GalaxyIcon },
] as const;



function AppSidebarComponent() {
  const { t } = useLang();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isAdmin } = useIsAdmin();
  const isActive = (url: string) => (url === "/" ? pathname === "/" : pathname.startsWith(url));
  const visibleItems = useMemo(
    () => isAdmin
      ? [...items, { title: "Backtest", url: "/backtest", icon: FlaskConical } as const, { title: "Admin", url: "/admin", icon: ShieldCheck } as const]
      : items,
    [isAdmin],
  );

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="flex items-center gap-3 px-2 py-3 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          {/* Squircle logo with neon glow — smoothly scales with sidebar */}
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center transition-all duration-300">
            <span
              aria-hidden
              className="absolute inset-0 rounded-[0.875rem] bg-primary/15 blur-[0.625rem]"
            />
            <span
              aria-hidden
              className="absolute inset-0 rounded-[0.875rem] border border-primary/40 bg-gradient-to-br from-primary/20 to-primary/5"
              style={{ boxShadow: "0 0 1.125rem rgba(var(--theme-ui-rgb),calc(0.35*var(--glow))), inset 0 0 0.75rem rgba(var(--theme-ui-rgb),calc(0.15*var(--glow)))" }}
            />
            <LogoMark className="relative h-6 w-6" />
          </div>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <div className="truncate text-sm font-semibold tracking-tight text-foreground">Realm</div>
            <div className="truncate text-[0.625rem] font-medium tracking-wide text-muted-foreground">
              Made for disciplined traders.
            </div>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="py-3">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="space-y-1.5">
              {visibleItems.map((item) => {
                const active = isActive(item.url);
                return (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      tooltip={t(item.title)}
                      className="relative h-10 rounded-xl data-[active=true]:bg-primary/8 data-[active=true]:text-primary"
                    >
                      <Link to={item.url} className="flex items-center gap-3">
                        {active && (
                          <span
                            className="absolute left-0 top-1/2 h-6 w-[2px] -translate-y-1/2 rounded-r bg-primary"
                            style={{ boxShadow: "0 0 0.625rem rgba(var(--theme-ui-rgb),calc(0.8*var(--glow)))" }}
                          />
                        )}
                        <item.icon
                          className={`h-4 w-4 shrink-0 ${active ? "text-primary drop-shadow-[0_0_0.375rem_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]" : ""}`}
                        />
                        <span className={`truncate ${active ? "font-semibold" : "text-foreground/85"}`}>{t(item.title)}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {/*
        Footer intentionally left empty: the Discord link and account menu
        now live in the top header's user dropdown. The old "v1 · TRADE
        SENTINEL" tag was removed per design cleanup.
      */}
      <SidebarFooter className="border-t border-sidebar-border/40 p-2 group-data-[collapsible=icon]:p-1" />


    </Sidebar>
  );
}

export const AppSidebar = memo(AppSidebarComponent);
