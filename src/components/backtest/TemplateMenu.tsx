/**
 * Drawing templates, the way TradingView has them: one button, "Save drawing template as…", "Apply default drawing
 * template" and your own templates with a bin beside each. Templates belong to a tool (a rectangle's are not a line's)
 * and are kept on the account, so every browser shows the same list.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Grid2x2Plus, Trash2 } from "lucide-react";
import { editSyncedList, readSyncedList } from "@/lib/kvSync";
import { STYLE_KEYS } from "@/lib/backtest/drawDefaults";
import type { Drawing } from "@/lib/backtest/drawings";

interface Tpl { name: string; style: Partial<Drawing> }

const valid = (v: unknown): Tpl[] =>
  Array.isArray(v) ? (v as Tpl[]).filter((t) => !!t && typeof t.name === "string" && !!t.style && typeof t.style === "object") : [];
const sorted = (v: Tpl[]) => [...v].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
function localList(key: string): Tpl[] {
  try { return valid(JSON.parse(localStorage.getItem(key) || "[]")); } catch { return []; }
}

const CSS = `
.tpm{position:fixed;width:17.5rem;max-width:calc(100vw - 1rem);overflow-y:auto;padding:0.375rem 0;border-radius:0.75rem;background:#1e1e21;border:1px solid rgba(255,255,255,.1);box-shadow:0 1.125rem 3.125rem rgba(0,0,0,.55);color:#e4e4e8;font-size:0.875rem;text-align:left;pointer-events:auto}
.tpm-it{display:flex;align-items:center;width:100%;min-height:2.5rem;padding:0 1rem;gap:0.5rem;background:none;border:0;color:inherit;font:inherit;text-align:left;cursor:pointer}
.tpm-row{display:flex;align-items:center}
.tpm-row:hover,.tpm > .tpm-it:hover{background:rgba(255,255,255,.07)}
.tpm-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tpm-del{display:flex;align-items:center;justify-content:center;width:2.5rem;height:2.5rem;margin-right:0.25rem;border:0;border-radius:0.5rem;background:none;color:rgba(255,255,255,.45);cursor:pointer;flex-shrink:0}
.tpm-del:hover{color:#fff;background:rgba(255,255,255,.09)}
.tpm-line{height:1px;margin:0.375rem 0;background:rgba(255,255,255,.1)}
.tpm-note{margin:0.25rem 1rem 0.375rem;font-size:0.71875rem;line-height:1.4;color:#f0b429}
.tpd-back{position:fixed;inset:0;display:flex;align-items:flex-start;justify-content:center;padding:14vh 1rem 1rem;background:rgba(0,0,0,.5);pointer-events:auto;text-align:left}
.tpd{width:22rem;max-width:100%;padding:1.25rem;border-radius:0.875rem;background:#1e1e21;border:1px solid rgba(255,255,255,.1);box-shadow:0 1.875rem 5rem rgba(0,0,0,.65);color:#ececee;font-size:0.875rem}
.tpd h2{margin:0 0 0.875rem;font-size:1.0625rem;font-weight:600;color:#fff}
.tpd label{display:block;margin-bottom:0.375rem;font-size:0.75rem;color:rgba(255,255,255,.6)}
.tpd input{width:100%;height:2.5rem;padding:0 0.75rem;border-radius:0.5rem;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.04);color:#fff;font:inherit;font-size:1rem;outline:none}
.tpd input:focus{border-color:#2962ff}
.tpd-list{max-height:9.5rem;overflow-y:auto;margin-top:0.5rem;border-radius:0.5rem;border:1px solid rgba(255,255,255,.1)}
.tpd-list button{display:block;width:100%;padding:0.4375rem 0.75rem;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tpd-list button:hover{background:rgba(255,255,255,.07)}
.tpd p{margin:0.5rem 0 0;font-size:0.78125rem;line-height:1.45;color:rgba(255,255,255,.6)}
.tpd-acts{display:flex;justify-content:flex-end;gap:0.5rem;margin-top:1.125rem}
.tpd-btn{height:2.25rem;padding:0 1rem;border-radius:0.5rem;border:1px solid rgba(255,255,255,.18);background:none;color:#ececee;font:inherit;cursor:pointer}
.tpd-btn:hover{background:rgba(255,255,255,.07)}
.tpd-pri,.tpd-pri:hover{border-color:#2962ff;background:#2962ff;color:#fff;font-weight:600}
.tpd-pri:disabled{opacity:.45;cursor:default}
.tpd-red,.tpd-red:hover{border-color:#f23645;background:#f23645;color:#fff;font-weight:600}
`;

/** Events inside a portal still travel up the React tree: keep them away from the chart and the dialog underneath. */
const hold = {
  onPointerDown: (e: { stopPropagation(): void }) => e.stopPropagation(),
  onMouseDown: (e: { stopPropagation(): void }) => e.stopPropagation(),
  onClick: (e: { stopPropagation(): void }) => e.stopPropagation(),
};
/** the site's stylesheet paints every button and input in the theme's text colour: these windows are always dark */
const ink = { "--theme-text-accent": "#ececee", "--theme-text-rgb": "236,236,238", "--foreground": "#ececee" } as CSSProperties;

interface Props {
  d: Drawing;
  onApply: (patch: Partial<Drawing>) => void;
  className?: string;
  style?: CSSProperties;
  /** replaces the icon inside the button */
  children?: ReactNode;
}

export function TemplateMenu({ d, onApply, className, style, children }: Props) {
  const key = `bt.drawTpl.${d.kind}`;
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Tpl[]>([]);
  const [ask, setAsk] = useState<{ save: true } | { remove: string } | null>(null);
  const [name, setName] = useState("");
  const [offline, setOffline] = useState(false);
  const [pos, setPos] = useState({ x: 8, y: 8, h: 400 });
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  /** counts changes made here, so a slow answer from the account never puts an older list back */
  const rev = useRef(0);

  // another drawing got selected: whatever was open belonged to the previous one
  useEffect(() => { setOpen(false); setAsk(null); }, [d.id]);

  const show = () => {
    setList(sorted(localList(key)));
    setOpen(true);
    const at = rev.current;
    void readSyncedList<Tpl>(key).then((v) => { if (v && rev.current === at) setList(sorted(valid(v))); });
  };
  const change = async (fn: (cur: Tpl[]) => Tpl[]) => {
    const at = ++rev.current;
    setList((cur) => sorted(fn(cur)));
    const res = await editSyncedList<Tpl>(key, (cur) => fn(valid(cur)));
    if (rev.current !== at) return;
    setList(sorted(valid(res.list)));
    setOffline(!res.saved);
  };

  const applyTemplate = (s: Partial<Drawing>) => {
    const patch = Object.fromEntries(STYLE_KEYS.map((k) => [k, undefined])) as Record<string, unknown>;
    Object.assign(patch, structuredClone(s));
    onApply(patch as Partial<Drawing>);
    setOpen(false);
  };
  const trimmed = name.trim().slice(0, 30);
  const existing = list.find((t) => same(t.name, trimmed));
  const save = () => {
    if (!trimmed) return;
    const style: Record<string, unknown> = {};
    for (const k of STYLE_KEYS) if (d[k] !== undefined) style[k] = structuredClone(d[k]);
    const tpl: Tpl = { name: trimmed, style: style as Partial<Drawing> };
    void change((cur) => [...cur.filter((t) => !same(t.name, trimmed)), tpl]);
    setAsk(null);
    setOpen(false);
  };
  const remove = (n: string) => {
    void change((cur) => cur.filter((t) => t.name !== n));
    setAsk(null);
  };

  // under the button, or above it when there is no room, always inside the screen
  useLayoutEffect(() => {
    if (!open || !btn.current || !menu.current) return;
    const r = btn.current.getBoundingClientRect();
    const w = menu.current.offsetWidth;
    const want = menu.current.scrollHeight + 2;
    const below = window.innerHeight - r.bottom - 16, above = r.top - 16;
    const down = want <= below || below >= above;
    const h = Math.max(120, Math.min(want, down ? below : above));
    setPos({ x: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), y: down ? r.bottom + 8 : Math.max(8, r.top - 8 - h), h });
  }, [open, list.length, offline]);

  useEffect(() => {
    if (!open && !ask) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ask && !menu.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // only the top window closes: the drawing and its settings stay
      e.stopPropagation();
      if (ask) setAsk(null);
      else setOpen(false);
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open, ask]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label="Drawing templates"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Templates"
        className={className}
        style={style}
        onClick={() => (open ? setOpen(false) : show())}
      >
        {children ?? <Grid2x2Plus className="h-4 w-4" />}
      </button>
      {open && !ask && createPortal(
        <div ref={menu} role="menu" aria-label="Drawing templates" className="tpm" {...hold} style={{ ...ink, left: pos.x, top: pos.y, maxHeight: pos.h, zIndex: 1000 }}>
          <style>{CSS}</style>
          <button type="button" role="menuitem" className="tpm-it" onClick={() => { setName(""); setAsk({ save: true }); }}>Save drawing template as…</button>
          <button type="button" role="menuitem" className="tpm-it" onClick={() => applyTemplate({})}>Apply default drawing template</button>
          {list.length > 0 && <div className="tpm-line" />}
          {list.map((t) => (
            <div key={t.name} className="tpm-row">
              <button type="button" role="menuitem" className="tpm-it" style={{ flex: 1, minWidth: 0 }} onClick={() => applyTemplate(t.style)}>
                <span className="tpm-name">{t.name}</span>
              </button>
              <button type="button" className="tpm-del" aria-label={`Delete template ${t.name}`} title="Delete" onClick={() => setAsk({ remove: t.name })}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          {offline && <div className="tpm-note" role="status">Couldn't reach your account, so this is saved in this browser only for now. It will be sent again.</div>}
        </div>,
        document.body,
      )}
      {ask && createPortal(
        <div className="tpd-back" style={{ ...ink, zIndex: 1100 }} {...hold} onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) setAsk(null); }}>
          <style>{CSS}</style>
          {"save" in ask ? (
            <form className="tpd" role="dialog" aria-label="Save drawing template" onSubmit={(e) => { e.preventDefault(); save(); }}>
              <h2>Save drawing template as</h2>
              <label htmlFor="tpd-name">Template name</label>
              <input id="tpd-name" autoFocus autoComplete="off" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
              {list.length > 0 && (
                <div className="tpd-list">
                  {list.map((t) => <button key={t.name} type="button" onClick={() => setName(t.name)}>{t.name}</button>)}
                </div>
              )}
              {existing && <p role="status">“{existing.name}” already exists and will be replaced.</p>}
              <div className="tpd-acts">
                <button type="button" className="tpd-btn" onClick={() => setAsk(null)}>Cancel</button>
                <button type="submit" className="tpd-btn tpd-pri" disabled={!trimmed}>{existing ? "Replace" : "Save"}</button>
              </div>
            </form>
          ) : (
            <div className="tpd" role="alertdialog" aria-label="Delete template">
              <h2>Delete template</h2>
              <div>Delete “{ask.remove}”? This removes it on all your devices.</div>
              <div className="tpd-acts">
                <button type="button" className="tpd-btn" onClick={() => setAsk(null)}>Cancel</button>
                <button type="button" autoFocus className="tpd-btn tpd-red" onClick={() => remove(ask.remove)}>Delete</button>
              </div>
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
