import { Link, useRouterState } from "@tanstack/react-router";
import { memo, useMemo } from "react";
import {
  Activity,
  Brain,
  CalendarDays,
  LayoutDashboard,
  Leaf,
  ListChecks,

  PencilLine,
  ShieldCheck,
  Sparkles,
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
  { title: "Log Trade", url: "/log", icon: PencilLine },
  { title: "Calendar", url: "/calendar", icon: CalendarDays },
  { title: "Discipline", url: "/discipline", icon: ListChecks },
  { title: "AI Insights", url: "/insights", icon: Brain },

  { title: "Vision Board", url: "/vision", icon: Sparkles },
  { title: "Zen Zone", url: "/zen", icon: Leaf },
] as const;



function AppSidebarComponent() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isAdmin } = useIsAdmin();
  const isActive = (url: string) => (url === "/" ? pathname === "/" : pathname.startsWith(url));
  const visibleItems = useMemo(
    () => isAdmin
      ? [...items, { title: "Admin", url: "/admin", icon: ShieldCheck } as const]
      : items,
    [isAdmin],
  );

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="border-b border-foreground/[0.07]">
        <div className="flex items-center gap-3 px-3 py-4 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          {/* Squircle logo with neon glow — smoothly scales with sidebar */}
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center transition-all duration-300">
            <span
              aria-hidden
              className="absolute inset-0 rounded-[14px] bg-primary/15 blur-[10px]"
            />
            <span
              aria-hidden
              className="absolute inset-0 rounded-[14px] border border-primary/30 bg-gradient-to-br from-primary/25 to-primary/5"
              style={{ boxShadow: "0 0 18px rgba(var(--theme-ui-rgb),calc(0.35*var(--glow))), inset 0 0 12px rgba(var(--theme-ui-rgb),calc(0.15*var(--glow)))" }}
            />
            <Activity className="relative h-5 w-5 text-primary drop-shadow-[0_0_6px_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]" />
          </div>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <div className="truncate text-[15px] font-semibold tracking-tight text-foreground">Trade Sentinel</div>
            <div className="truncate text-[10px] font-medium tracking-wide text-muted-foreground">
              Made for disciplined traders.
            </div>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2 py-4 group-data-[collapsible=icon]:px-1">
        <SidebarGroup className="p-0">
          <div className="px-3 pb-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/70 group-data-[collapsible=icon]:hidden">
            Menu
          </div>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {visibleItems.map((item) => {
                const active = isActive(item.url);
                return (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      tooltip={item.title}
                      className={`nav-item group/nav relative h-11 rounded-2xl px-2 transition-[background-color,transform,box-shadow] duration-300 [transition-timing-function:var(--spring)] active:scale-[0.97] group-data-[collapsible=icon]:!size-11 group-data-[collapsible=icon]:!p-1.5 ${
                        active
                          ? "!bg-primary/[0.12] !text-foreground shadow-[inset_0_0_0_1px_rgba(var(--theme-ui-rgb),0.22),0_8px_24px_-14px_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]"
                          : "text-foreground/80 hover:!bg-foreground/[0.06] hover:!text-foreground hover:translate-x-0.5 group-data-[collapsible=icon]:hover:translate-x-0"
                      }`}
                    >
                      <Link to={item.url} className="flex items-center gap-3">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] transition-all duration-300 ${
                            active
                              ? "bg-gradient-to-br from-primary to-primary/70 text-primary-foreground shadow-[0_4px_14px_-4px_rgba(var(--theme-ui-rgb),calc(0.8*var(--glow)))]"
                              : "bg-foreground/[0.06] text-foreground/75 group-hover/nav:bg-primary/15 group-hover/nav:text-primary"
                          }`}
                        >
                          <item.icon className="!h-[17px] !w-[17px]" strokeWidth={active ? 2.2 : 1.9} />
                        </span>
                        <span className={`truncate text-[14px] tracking-tight ${active ? "font-semibold" : "font-medium"}`}>
                          {item.title}
                        </span>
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
