import { useEffect, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { CornerDownLeft, Search, User } from "lucide-react";

export interface Command { id: string; label: string; hint?: string; run: () => void }
export interface PaletteUser { id: string; email: string; name: string | null; plan: string }

/** Ctrl/⌘ K: type to find a user or an action, arrows to move, Enter to run. */
export function CommandPalette({ open, onOpenChange, commands, users, onUser }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  commands: Command[];
  users: PaletteUser[];
  onUser: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  useEffect(() => { if (open) { setQ(""); setAt(0); } }, [open]);

  const items = useMemo(() => {
    const t = q.trim().toLowerCase();
    const cmds = commands
      .filter((c) => !t || c.label.toLowerCase().includes(t))
      .map((c) => ({ key: c.id, group: "Actions", title: c.label, sub: c.hint ?? "", run: c.run }));
    const found = t
      ? users
        .filter((u) => u.email.toLowerCase().includes(t) || (u.name ?? "").toLowerCase().includes(t) || u.id.toLowerCase().startsWith(t))
        .slice(0, 8)
        .map((u) => ({ key: u.id, group: "Users", title: u.name || u.email, sub: u.name ? `${u.email} · ${u.plan}` : u.plan, run: () => onUser(u.id) }))
      : [];
    return t ? [...found, ...cmds] : cmds;
  }, [q, commands, users, onUser]);

  useEffect(() => { setAt(0); }, [q]);
  const pick = (i: number) => { const it = items[i]; if (!it) return; onOpenChange(false); it.run(); };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="admx-veil" />
        <Dialog.Content className="admx-palette" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">Search users and actions</Dialog.Title>
          <div className="admx-pal-input">
            <Search aria-hidden />
            <input
              autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email, user id or an action…"
              role="combobox" aria-expanded="true" aria-controls="admx-pal-list" aria-activedescendant={items[at] ? `admx-opt-${at}` : undefined}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); setAt((i) => Math.min(items.length - 1, i + 1)); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
                else if (e.key === "Enter") { e.preventDefault(); pick(at); }
              }}
            />
          </div>
          <ul className="admx-pal-list" id="admx-pal-list" role="listbox">
            {items.length === 0 && <li className="admx-pal-none">Nothing matches “{q}”.</li>}
            {items.map((it, i) => (
              <li key={it.key} role="presentation">
                {(i === 0 || items[i - 1].group !== it.group) && <p className="admx-pal-group">{it.group}</p>}
                <button
                  type="button" role="option" id={`admx-opt-${i}`} aria-selected={i === at} className="admx-pal-row"
                  onMouseMove={() => setAt(i)} onClick={() => pick(i)}
                  ref={(el) => { if (el && i === at) el.scrollIntoView({ block: "nearest" }); }}
                >
                  {it.group === "Users" && <User aria-hidden />}
                  <span><b>{it.title}</b>{it.sub && <small>{it.sub}</small>}</span>
                  <CornerDownLeft aria-hidden className="admx-pal-enter" />
                </button>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
