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

type NavItem = { title: string; url: string; icon: typeof LayoutDashboard };
type NavSection = { label: string; items: readonly NavItem[] };

const SECTIONS: readonly NavSection[] = [
  {
    label: "Journal",
    items: [
      { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
      { title: "Log Trade", url: "/log", icon: PencilLine },
      { title: "Calendar", url: "/calendar", icon: CalendarDays },
    ],
  },
  {
    label: "Growth",
    items: [
      { title: "Discipline", url: "/discipline", icon: ListChecks },
      { title: "AI Insights", url: "/insights", icon: Brain },
    ],
  },
  {
    label: "Mindset",
    items: [
      { title: "Vision Board", url: "/vision", icon: Sparkles },
      { title: "Zen Zone", url: "/zen", icon: Leaf },
    ],
  },
];

const ADMIN_SECTION: NavSection = {
  label: "System",
  items: [{ title: "Admin", url: "/admin", icon: ShieldCheck }],
};

function AppSidebarComponent() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isAdmin } = useIsAdmin();
  const isActive = (url: string) => (url === "/" ? pathname === "/" : pathname.startsWith(url));
  const sections = useMemo(() => (isAdmin ? [...SECTIONS, ADMIN_SECTION] : SECTIONS), [isAdmin]);

  return (
    <Sidebar collapsible="icon" className="border-r border-foreground/[0.07]">
      <SidebarHeader className="border-b-0 pb-0">
        <div className="flex items-center gap-2.5 px-3 pb-2 pt-5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <Activity
            className="h-[22px] w-[22px] shrink-0 text-primary"
            strokeWidth={2.2}
            style={{ filter: "drop-shadow(0 0 8px rgba(var(--theme-ui-rgb),calc(0.55*var(--glow))))" }}
          />
          <div className="truncate text-[17px] font-semibold tracking-[-0.02em] text-foreground group-data-[collapsible=icon]:hidden">
            Trade Sentinel
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="gap-5 px-3 pb-4 pt-3 group-data-[collapsible=icon]:gap-2 group-data-[collapsible=icon]:px-1.5">
        {sections.map((section) => (
          <SidebarGroup key={section.label} className="p-0">
            <div className="px-3 pb-1.5 text-[11px] font-semibold tracking-[0.01em] text-muted-foreground/60 group-data-[collapsible=icon]:hidden">
              {section.label}
            </div>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {section.items.map((item) => {
                  const active = isActive(item.url);
                  return (
                    <SidebarMenuItem key={item.url}>
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        tooltip={item.title}
                        className={`group/nav h-9 rounded-[10px] px-3 transition-[background-color,color,transform] duration-300 [transition-timing-function:var(--spring)] active:scale-[0.98] group-data-[collapsible=icon]:!size-10 group-data-[collapsible=icon]:!px-0 group-data-[collapsible=icon]:justify-center ${
                          active
                            ? "!bg-primary/[0.15] !text-foreground"
                            : "text-foreground/65 hover:!bg-foreground/[0.05] hover:!text-foreground"
                        }`}
                      >
                        <Link to={item.url} className="flex items-center gap-3 group-data-[collapsible=icon]:justify-center">
                          <item.icon
                            className={`!h-[18px] !w-[18px] shrink-0 transition-colors duration-300 ${
                              active ? "text-primary" : "text-foreground/55 group-hover/nav:text-foreground/85"
                            }`}
                            strokeWidth={active ? 2 : 1.75}
                          />
                          <span className={`truncate text-[14px] tracking-[-0.01em] ${active ? "font-semibold" : "font-medium"}`}>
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
        ))}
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
