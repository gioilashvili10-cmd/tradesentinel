import { Link, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  Brain,
  CalendarDays,
  History,
  LayoutDashboard,
  Leaf,
  ListChecks,
  NotebookPen,
  PencilLine,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trophy,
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
  { title: "Dashboard", url: "/", icon: LayoutDashboard },
  { title: "Log Trade", url: "/log", icon: PencilLine },
  { title: "Calendar", url: "/calendar", icon: CalendarDays },
  { title: "Risk Desk", url: "/risk", icon: ShieldAlert },
  { title: "AI Insights", url: "/insights", icon: Brain },
  { title: "Daily Playbook", url: "/playbook", icon: NotebookPen },
  { title: "Vision Board", url: "/vision", icon: Sparkles },
  { title: "Zen Zone", url: "/zen", icon: Leaf },
  { title: "Pre-Market Rules", url: "/rules", icon: ListChecks },
  { title: "Milestones", url: "/milestones", icon: Trophy },
  { title: "Backtest", url: "/backtest", icon: History },
] as const;

export function AppSidebar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isAdmin } = useIsAdmin();
  const isActive = (url: string) => (url === "/" ? pathname === "/" : pathname.startsWith(url));
  const visibleItems = isAdmin
    ? [...items, { title: "Admin", url: "/admin", icon: ShieldCheck } as const]
    : items;

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="flex items-center gap-3 px-2 py-3 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          {/* Squircle logo with neon glow — smoothly scales with sidebar */}
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center transition-all duration-300">
            <span
              aria-hidden
              className="absolute inset-0 rounded-[14px] bg-primary/15 blur-[10px]"
            />
            <span
              aria-hidden
              className="absolute inset-0 rounded-[14px] border border-primary/40 bg-gradient-to-br from-primary/20 to-primary/5"
              style={{ boxShadow: "0 0 18px rgba(0,255,102,0.35), inset 0 0 12px rgba(0,255,102,0.15)" }}
            />
            <Activity className="relative h-5 w-5 text-primary drop-shadow-[0_0_6px_rgba(0,255,102,0.7)]" />
          </div>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <div className="truncate text-sm font-semibold tracking-tight text-foreground">Trade Sentinel</div>
            <div className="truncate text-[10px] font-medium tracking-wide text-muted-foreground">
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
                      tooltip={item.title}
                      className="relative h-10 data-[active=true]:bg-primary/8 data-[active=true]:text-primary"
                    >
                      <Link to={item.url} className="flex items-center gap-3">
                        {active && (
                          <span
                            className="absolute left-0 top-1/2 h-6 w-[2px] -translate-y-1/2 rounded-r bg-primary"
                            style={{ boxShadow: "0 0 10px rgba(0,255,102,0.8)" }}
                          />
                        )}
                        <item.icon
                          className={`h-4 w-4 shrink-0 ${active ? "text-primary drop-shadow-[0_0_6px_rgba(0,255,102,0.7)]" : ""}`}
                        />
                        <span className={`truncate ${active ? "font-semibold" : "text-foreground/85"}`}>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-3 group-data-[collapsible=icon]:p-2">
        <a
          href="https://discord.gg/Fhxf3Y6pR"
          target="_blank"
          rel="noopener noreferrer"
          className="group/discord mb-2 flex items-center gap-2.5 rounded-lg border border-border/40 bg-background/40 px-3 py-2.5 text-xs text-zinc-400 transition-all duration-200 hover:border-purple-400/50 hover:bg-purple-500/5 hover:text-purple-400 hover:shadow-[0_0_18px_rgba(168,85,247,0.18)] group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:py-2"
          title="Any issues? Join our Discord"
        >
          <svg
            viewBox="0 0 24 24"
            fill="currentColor"
            className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover/discord:scale-110"
            aria-hidden
          >
            <path d="M20.317 4.369A19.79 19.79 0 0 0 16.558 3a.075.075 0 0 0-.079.037c-.34.604-.71 1.39-.97 2.01a18.27 18.27 0 0 0-5.018 0 12.59 12.59 0 0 0-.984-2.01.077.077 0 0 0-.079-.037 19.74 19.74 0 0 0-3.76 1.369.07.07 0 0 0-.032.027C2.79 8.046 2.117 11.61 2.45 15.13a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.2 14.2 0 0 0 1.226-1.994.076.076 0 0 0-.042-.106 13.12 13.12 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.371-.291a.074.074 0 0 1 .077-.01c3.927 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.009c.12.099.246.198.372.292a.077.077 0 0 1-.006.128 12.32 12.32 0 0 1-1.873.891.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-4.087-.838-7.62-3.549-10.734a.061.061 0 0 0-.031-.028zM8.02 12.99c-1.182 0-2.157-1.085-2.157-2.419 0-1.333.956-2.418 2.157-2.418 1.21 0 2.176 1.094 2.157 2.418 0 1.334-.956 2.419-2.157 2.419zm7.974 0c-1.182 0-2.157-1.085-2.157-2.419 0-1.333.956-2.418 2.157-2.418 1.21 0 2.176 1.094 2.157 2.418 0 1.334-.946 2.419-2.157 2.419z" />
          </svg>
          <span className="truncate font-medium group-data-[collapsible=icon]:hidden">
            Any issues? Join our Discord
          </span>
        </a>
        <div className="text-center text-[10px] font-medium tracking-widest text-muted-foreground/70 group-data-[collapsible=icon]:hidden">
          v1 · TRADE SENTINEL
        </div>
      </SidebarFooter>

    </Sidebar>
  );
}
