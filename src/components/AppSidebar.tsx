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
  ShieldAlert,
  Sparkles,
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
  { title: "Dashboard", url: "/", icon: LayoutDashboard },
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

function DiscordIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M20.317 4.369A19.79 19.79 0 0 0 16.558 3a14.5 14.5 0 0 0-.66 1.343 18.27 18.27 0 0 0-5.797 0A14 14 0 0 0 9.44 3a19.74 19.74 0 0 0-3.76 1.37C2.04 9.86 1.05 15.21 1.54 20.49a19.94 19.94 0 0 0 5.99 3.02c.49-.66.92-1.36 1.29-2.1-.71-.27-1.39-.6-2.04-.99.17-.12.34-.25.5-.38 3.93 1.81 8.18 1.81 12.07 0 .17.13.33.26.5.38-.65.39-1.34.72-2.05.99.37.74.8 1.44 1.29 2.1a19.9 19.9 0 0 0 6-3.02c.57-6.13-.97-11.43-4.77-16.12ZM8.52 16.88c-1.18 0-2.16-1.08-2.16-2.41 0-1.33.95-2.42 2.16-2.42 1.21 0 2.18 1.09 2.16 2.42 0 1.33-.96 2.41-2.16 2.41Zm6.96 0c-1.18 0-2.16-1.08-2.16-2.41 0-1.33.95-2.42 2.16-2.42 1.21 0 2.18 1.09 2.16 2.42 0 1.33-.95 2.41-2.16 2.41Z" />
    </svg>
  );
}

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
            <div className="truncate text-sm font-semibold tracking-tight text-foreground">Trade Sentinel</div>
            <div className="truncate text-[11px] text-muted-foreground">Discipline. Measured.</div>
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
                          : "text-foreground/85"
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
        <a
          href="#"
          target="_blank"
          rel="noreferrer"
          className="group mx-2 my-2 flex items-center gap-3 rounded-md border border-border/60 bg-background/60 px-3 py-2 text-sm font-medium text-foreground transition-all hover:border-primary/60 hover:bg-primary/5 hover:shadow-[0_0_20px_oklch(0.85_0.22_145/0.35)]"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#5865F2]/15 text-[#5865F2] transition-colors group-hover:bg-primary/15 group-hover:text-primary">
            <DiscordIcon />
          </span>
          <span className="truncate group-data-[collapsible=icon]:hidden">Join Community</span>
        </a>
        <div className="px-3 pb-2 text-[10px] uppercase tracking-widest text-muted-foreground group-data-[collapsible=icon]:hidden">
          Discord Server
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
