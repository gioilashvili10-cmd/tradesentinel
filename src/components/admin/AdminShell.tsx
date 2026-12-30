import type { ReactNode } from "react";
import { Banknote, Gauge, Inbox, LineChart, Search, Users, Wrench } from "lucide-react";

export type AdminSection = "overview" | "users" | "revenue" | "insights" | "feedback" | "tools";

export const ADMIN_SECTIONS: { id: AdminSection; label: string; sub: string; icon: typeof Gauge }[] = [
  { id: "overview", label: "Overview", sub: "What is happening right now.", icon: Gauge },
  { id: "users", label: "Users", sub: "Find anyone, sort, select and act.", icon: Users },
  { id: "revenue", label: "Revenue", sub: "Money in, plans and subscriptions.", icon: Banknote },
  { id: "insights", label: "Insights", sub: "Funnel, weekly cohorts and when people sign in.", icon: LineChart },
  { id: "feedback", label: "Feedback", sub: "Bug reports and suggestions from users.", icon: Inbox },
  { id: "tools", label: "Tools", sub: "Grant access and maintenance.", icon: Wrench },
];

export function sectionFromHash(hash: string): AdminSection {
  const id = hash.replace("#", "");
  return ADMIN_SECTIONS.some((s) => s.id === id) ? (id as AdminSection) : "overview";
}

export function AdminShell({ section, onSection, counts, onSearch, actions, footer, children }: {
  section: AdminSection;
  onSection: (s: AdminSection) => void;
  counts: Partial<Record<AdminSection, number>>;
  onSearch: () => void;
  actions: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) {
  const current = ADMIN_SECTIONS.find((s) => s.id === section)!;
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <div className="admx">
      <aside className="admx-side" aria-label="Admin sections">
        <div className="admx-brand"><img src="/logo-mark.webp" width="30" height="30" alt="" /><div><b>Realm</b><span>Admin</span></div></div>
        <nav className="admx-nav">
          {ADMIN_SECTIONS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className="admx-item" aria-current={id === section ? "page" : undefined} onClick={() => onSection(id)}>
              <Icon aria-hidden /><span>{label}</span>
              {counts[id] ? <em>{counts[id]}</em> : null}
            </button>
          ))}
        </nav>
        <div className="admx-foot">{footer}</div>
      </aside>

      <div className="admx-main">
        <header className="admx-top">
          <div className="admx-title">
            <h1>{current.label}</h1>
            <p>{current.sub}</p>
          </div>
          <button type="button" className="admx-search" onClick={onSearch}>
            <Search aria-hidden /><span>Search users or jump to…</span><kbd>{mac ? "⌘" : "Ctrl"} K</kbd>
          </button>
          <div className="admx-actions">{actions}</div>
        </header>
        <div className="admx-body" key={section}>{children}</div>
      </div>
    </div>
  );
}
