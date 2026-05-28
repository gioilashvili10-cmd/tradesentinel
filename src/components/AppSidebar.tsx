import { Link, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  Brain,
  CalendarDays,
  History,
  LayoutDashboard,
  Leaf,
  ListChecks,
  ShieldAlert,
  Trophy,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

const items = [
  { title: "Dashboard", url: "/", icon: LayoutDashboard, desc: "Metrics & trade log" },
  { title: "Calendar", url: "/calendar", icon: CalendarDays, desc: "PnL calendar" },
  { title: "Risk Desk", url: "/risk", icon: ShieldAlert, desc: "Risk & size calculator" },
  { title: "AI Insights", url: "/insights", icon: Brain, desc: "Weekly audit" },
  { title: "Zen Zone", url: "/zen", icon: Leaf, desc: "Breathing & reset" },
  { title: "Pre-Market Rules", url: "/rules", icon: ListChecks, desc: "Daily checklist" },
  { title: "Milestones", url: "/milestones", icon: Trophy, desc: "Level & achievements" },
  { title: "Backtest", url: "/backtest", icon: History, desc: "Replay sessions" },
] as const;

export function AppSidebar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isActive = (url: string) => (url === "/" ? pathname === "/" : pathname.startsWith(url));

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="flex items-center gap-3 px-2 py-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-primary/40 bg-primary/10 text-primary shadow-[0_0_24px_oklch(0.85_0.22_145/0.25)]">
            <Activity className="h-5 w-5" />
          </div>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <div className="truncate text-sm font-semibold tracking-tight">Trade Sentinel</div>
            <div className="truncate text-[11px] text-muted-foreground">
              Discipline. Measured.
            </div>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => {
                const active = isActive(item.url);
                return (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      tooltip={item.title}
                      className={
                        active
                          ? "bg-primary/10 text-primary data-[active=true]:bg-primary/15 data-[active=true]:text-primary"
                          : ""
                      }
                    >
                      <Link to={item.url} className="flex items-center gap-3">
                        <item.icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <div className="px-2 py-2 text-[11px] text-muted-foreground group-data-[collapsible=icon]:hidden">
          Built for disciplined traders.
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
