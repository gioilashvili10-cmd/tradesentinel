import { useEffect, useRef, useState } from "react";
import { syncedSet } from "@/lib/storage";
import { createPortal } from "react-dom";
import { Eye, EyeOff, GripVertical, LayoutTemplate, Lock, LockOpen, Magnet, MousePointer2, Star, Trash2, PaintBucket, Pencil } from "lucide-react";
import { ColorPicker, joinColor, paintOver, splitColor } from "./ColorPicker";
import { BG_KINDS, POS_STATS, TOOL_GROUPS, TOOL_HOTKEY, TOOL_META, posOpts, type DrawKind, type Drawing, type PosStat } from "@/lib/backtest/drawings";

/** Small line icons for every drawing tool (24x24 grid, stroke = currentColor). */
export function ToolIcon({ kind, size = 20 }: { kind: DrawKind; size?: number }) {
  const dot = (cx: number, cy: number) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.9" fill="currentColor" stroke="none" />;
  let body: React.ReactNode = null;
  switch (kind) {
    case "trend": body = <><path d="M5.5 18.5 18.5 5.5" />{dot(5.5, 18.5)}{dot(18.5, 5.5)}</>; break;
    case "ray": body = <><path d="M5.5 18.5 21 3" />{dot(5.5, 18.5)}</>; break;
    case "infoline": body = <><path d="M5 19 17 7" />{dot(5, 19)}<rect x="14" y="14.5" width="8" height="5.5" rx="1.5" /></>; break;
    case "extended": body = <><path d="M3 21 21 3" />{dot(9, 15)}{dot(15, 9)}</>; break;
    case "arrow": body = <><path d="M5 19 18 6" /><path d="M10 6h8v8" /></>; break;
    case "hline": body = <><path d="M3 12h18" />{dot(12, 12)}</>; break;
    case "hray": body = <><path d="M6 12h15" />{dot(6, 12)}</>; break;
    case "vline": body = <><path d="M12 3v18" />{dot(12, 12)}</>; break;
    case "cross": body = <><path d="M3 12h18M12 3v18" />{dot(12, 12)}</>; break;
    case "channel": body = <><path d="M4 14 20 5" /><path d="M4 21 20 12" /></>; break;
    case "fib": body = <><path d="M3 5h18M3 10h18M3 15h18M3 20h18" opacity=".55" /><path d="M5 20 19 5" strokeDasharray="2 2" /></>; break;
    case "fibext": body = <><path d="M3 4h18M3 9h18M3 14h18" opacity=".55" /><path d="M4 21l5-8 4 4 6-9" /></>; break;
    case "measure": body = <><path d="M4 16 16 4l4 4L8 20z" /><path d="M8 12l2 2M11 9l2 2M14 6l2 2" /></>; break;
    case "pricerange": body = <><path d="M12 4v16M8 7l4-3 4 3M8 17l4 3 4-3M6 4h12M6 20h12" /></>; break;
    case "daterange": body = <><path d="M4 12h16M7 8l-3 4 3 4M17 8l3 4-3 4M4 6v12M20 6v12" /></>; break;
    case "long": body = <><rect x="4" y="4" width="16" height="8" rx="1" fill="currentColor" fillOpacity=".25" /><rect x="4" y="12" width="16" height="8" rx="1" /><path d="M4 12h16" /></>; break;
    case "short": body = <><rect x="4" y="4" width="16" height="8" rx="1" /><rect x="4" y="12" width="16" height="8" rx="1" fill="currentColor" fillOpacity=".25" /><path d="M4 12h16" /></>; break;
    case "avwap": body = <><path d="M5 17c3-1 4-7 8-7s4 3 8 1" />{dot(5, 17)}<path d="M5 6v8" strokeDasharray="2 2" opacity=".6" /></>; break;
    case "brush": body = <><path d="M4 20c4-1 4-5 6-7l7-7 3 3-7 7c-2 2-6 2-9 4z" /></>; break;
    case "highlighter": body = <><path d="M5 19l1-4 9-9 3 3-9 9z" /><path d="M13 8l3 3" /><path d="M4 21h9" strokeWidth="2.6" opacity=".45" /></>; break;
    case "arrowup": body = <path d="M12 20v-9M7 14l5-9 5 9z" fill="currentColor" fillOpacity=".3" />; break;
    case "arrowdown": body = <path d="M12 4v9M7 10l5 9 5-9z" fill="currentColor" fillOpacity=".3" />; break;
    case "rect": body = <rect x="4.5" y="6" width="15" height="12" rx="1" />; break;
    case "circle": body = <circle cx="12" cy="12" r="7.5" />; break;
    case "ellipse": body = <ellipse cx="12" cy="12" rx="9" ry="6" />; break;
    case "triangle": body = <path d="M4 19 12 5l8 14z" />; break;
    case "pitchfork": case "schiff": case "modschiff": body = <><path d="M4 20 20 4M9 20l11-11M4 15 15 4" /></>; break;
    case "fibchannel": body = <><path d="M3 18 21 9" /><path d="M3 14 21 5M3 22 21 13" opacity=".55" /></>; break;
    case "fibtz": body = <><path d="M5 4v16M9 4v16M13 4v16M20 4v16" opacity=".8" /></>; break;
    case "fibfan": body = <><path d="M4 20 20 6M4 20 20 12M4 20 20 17M4 20V5" /></>; break;
    case "fibcircles": body = <><circle cx="12" cy="12" r="3.5" /><circle cx="12" cy="12" r="8" opacity=".6" /></>; break;
    case "gannbox": body = <><rect x="4" y="4" width="16" height="16" /><path d="M4 4l16 16M20 4 4 20M12 4v16M4 12h16" opacity=".6" /></>; break;
    case "gannfan": body = <><path d="M4 20 20 4M4 20 20 10M4 20 20 15M4 20 10 4" /></>; break;
    case "cycle": body = <><path d="M5 4v16M10 4v16M15 4v16M20 4v16" /></>; break;
    case "datepricerange": body = <><rect x="4" y="6" width="16" height="12" /><path d="M4 12h16M12 6v12" opacity=".6" /></>; break;
    case "rotrect": body = <path d="M5 14 14 5l5 5-9 9z" />; break;
    case "arc": body = <path d="M4 18c2-12 14-12 16 0" />; break;
    case "projection": body = <><path d="M4 18 10 8M12 20 18 10" /><path d="M10 8 18 10" strokeDasharray="2 2" /></>; break;
    case "pricelabel": body = <><path d="M3 12h5" /><rect x="8" y="7" width="13" height="10" rx="2" /></>; break;
    case "flag": body = <><path d="M6 21V4" /><path d="M6 5h12l-3 4 3 4H6" fill="currentColor" fillOpacity=".3" /></>; break;
    case "note": body = <><rect x="4" y="5" width="16" height="12" rx="2" /><path d="M8 9h8M8 13h5" /></>; break;
    case "abcd": body = <><path d="M4 18 9 6l6 12 5-12" /><path d="M4 18 15 18M9 6 20 6" strokeDasharray="2 2" opacity=".6" /></>; break;
    case "xabcd": body = <><path d="M3 16 7 5l4 10 4-8 5 9" /><path d="M3 16 11 15M7 5 15 7" strokeDasharray="2 2" opacity=".6" /></>; break;
    case "threedrives": body = <><path d="M3 17 6 8l3 7 3-9 3 8 3-6 3 5" /></>; break;
    case "headshoulders": body = <><path d="M3 17 7 10l3 6 3-12 3 12 3-6 2 7" /><path d="M3 16h18" strokeDasharray="2 2" opacity=".6" /></>; break;
    case "elliottimpulse": body = <><path d="M3 19 7 12l2 4 6-11 2 6 4-3" /></>; break;
    case "elliottcorrection": body = <><path d="M4 7 9 17l4-6 7 8" /></>; break;
    case "text": body = <path d="M6 7V5h12v2M12 5v14M9 19h6" />; break;
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {body}
    </svg>
  );
}

interface Props {
  tool: DrawKind | null;
  onTool: (t: DrawKind | null) => void;
  magnet: boolean;
  onMagnet: (v: boolean) => void;
  locked: boolean;
  onLocked: (v: boolean) => void;
  hidden: boolean;
  onHidden: (v: boolean) => void;
  hasObjects: boolean;
  onClear: () => void;
  /** Focus mode: the rail is hidden, only the floating favourites bar stays. */
  compact?: boolean;
  /** Open the flyouts straight under the page body (needed when the rail sits inside a card). */
  portal?: boolean;
  /** No floating favourites bar (it belongs to a full-screen workspace). */
  noFavBar?: boolean;
}

/** TradingView-style left toolbar: tool groups with flyout menus, magnet, lock, hide, remove all. */
export function DrawToolbar({ tool, onTool, magnet, onMagnet, locked, onLocked, hidden, onHidden, hasObjects, onClear, compact, portal, noFavBar }: Props) {
  const [last, setLast] = useState<Record<string, DrawKind>>(() => Object.fromEntries(TOOL_GROUPS.map((g) => [g.id, g.sections[0].tools[0]])));
  const [open, setOpen] = useState<{ id: string; top: number; left: number } | null>(null);
  const railRef = useRef<HTMLDivElement>(null);
  // favourite tools: starred in the flyouts, shown in a floating bar you can drag anywhere
  const [favs, setFavs] = useState<DrawKind[]>([]);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem("bt.favTools") || "null");
      const ok = Array.isArray(v) ? v.filter((k): k is DrawKind => typeof k === "string" && k in TOOL_META) : [];
      setFavs(ok.length ? ok : ["trend", "hline", "rect", "fib", "long", "short"]); // a ready-made bar until you pick your own (star a tool in its menu)
    } catch { /* storage blocked */ }
  }, []);
  const toggleFav = (k: DrawKind) =>
    setFavs((f) => {
      const n = f.includes(k) ? f.filter((x) => x !== k) : [...f, k];
      try { syncedSet("bt.favTools", JSON.stringify(n)); } catch { /* ignore */ }
      return n;
    });
  const [barPos, setBarPos] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem("bt.favBarPos") || "null");
      // a position saved on a bigger screen must never put the bar out of sight
      if (v && typeof v.x === "number" && typeof v.y === "number") setBarPos({ x: Math.max(0, Math.min(window.innerWidth - 120, v.x)), y: Math.max(0, Math.min(window.innerHeight - 60, v.y)) });
    } catch { /* ignore */ }
  }, []);
  const [barOn, setBarOn] = useState(true);
  useEffect(() => { try { if (localStorage.getItem("bt.favBarOn") === "0") setBarOn(false); } catch { /* ignore */ } }, []);
  const toggleBar = () => setBarOn((v) => { try { syncedSet("bt.favBarOn", v ? "0" : "1"); } catch { /* ignore */ } return !v; });
  const barRef = useRef<HTMLDivElement>(null);
  // entering / leaving full screen or resizing the window must never leave the bar outside the visible area
  useEffect(() => {
    const fix = () => setBarPos((p) => {
      if (!p) return p;
      const el = barRef.current;
      const w = el?.offsetWidth ?? 200, h = el?.offsetHeight ?? 46;
      const x = Math.max(0, Math.min(window.innerWidth - w, p.x)), y = Math.max(0, Math.min(window.innerHeight - h, p.y));
      return x === p.x && y === p.y ? p : { x, y };
    });
    window.addEventListener("resize", fix);
    document.addEventListener("fullscreenchange", fix);
    return () => { window.removeEventListener("resize", fix); document.removeEventListener("fullscreenchange", fix); };
  }, []);
  const dragBar = (e: React.PointerEvent) => {
    const el = barRef.current;
    if (!el) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    let pos = { x: r.left, y: r.top };
    const mv = (ev: PointerEvent) => {
      pos = {
        x: Math.max(0, Math.min(window.innerWidth - r.width, ev.clientX - dx)),
        y: Math.max(0, Math.min(window.innerHeight - r.height, ev.clientY - dy)),
      };
      setBarPos(pos);
    };
    const up = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
      try { localStorage.setItem("bt.favBarPos", JSON.stringify(pos)); } catch { /* ignore */ }
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
  };

  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (!t.closest("[data-flyout]") && !t.closest("[data-flyout-btn]")) setOpen(null);
    };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    window.addEventListener("pointerdown", h);
    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("pointerdown", h); window.removeEventListener("keydown", k); };
  }, [open]);

  const pick = (gid: string, k: DrawKind) => {
    setLast((l) => ({ ...l, [gid]: k }));
    onTool(k);
    setOpen(null);
  };
  const grp = open ? TOOL_GROUPS.find((g) => g.id === open.id) : null;
  const inBody = (node: React.ReactNode) => (portal ? createPortal(<div className="lc-dark lc-over">{node}</div>, document.body) : node);

  return (
    <div className="bt-left" ref={railRef} style={compact ? { display: "none" } : undefined}>
      <button type="button" title="Cursor" aria-label="Cursor" aria-pressed={tool === null} className="bt-tool" onClick={() => onTool(null)}>
        <MousePointer2 className="h-[1.125rem] w-[1.125rem]" />
      </button>
      <div className="bt-hsep" />
      {TOOL_GROUPS.map((g) => {
        const shown = last[g.id];
        const active = tool != null && g.sections.some((s) => s.tools.includes(tool));
        const multi = g.sections.reduce((n, s) => n + s.tools.length, 0) > 1;
        return (
          <div key={g.id} className="bt-tgroup">
            <button type="button" title={TOOL_META[shown].name} aria-label={TOOL_META[shown].name} aria-pressed={active && tool === shown} data-active={active ? "1" : undefined} className="bt-tool"
              onClick={() => onTool(tool === shown ? null : shown)}>
              <ToolIcon kind={shown} />
            </button>
            {multi && (
              <button type="button" data-flyout-btn aria-label={`${g.name} tools`} aria-expanded={open?.id === g.id} className="bt-tchev"
                onClick={(e) => { const r = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect(); setOpen(open?.id === g.id ? null : { id: g.id, top: r.top, left: r.right + 6 }); }}>
                <svg width="7" height="10" viewBox="0 0 7 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M1.5 1.5 5 5l-3.5 3.5" /></svg>
              </button>
            )}
          </div>
        );
      })}
      <div className="bt-hsep" />
      <button type="button" title="Magnet — snap to candle open/high/low/close" aria-label="Magnet" aria-pressed={magnet} className="bt-tool" onClick={() => onMagnet(!magnet)}><Magnet className="h-[1.125rem] w-[1.125rem]" /></button>
      <button type="button" title={locked ? "Unlock drawings" : "Lock drawings"} aria-label="Lock drawings" aria-pressed={locked} className="bt-tool" onClick={() => onLocked(!locked)}>
        {locked ? <Lock className="h-[1.125rem] w-[1.125rem]" /> : <LockOpen className="h-[1.125rem] w-[1.125rem]" />}
      </button>
      {!noFavBar && <button type="button" title={barOn ? "Hide favourite tools bar" : "Show favourite tools bar"} aria-label="Favourite tools bar" aria-pressed={barOn} className="bt-tool" onClick={toggleBar}><Star className="h-[1.125rem] w-[1.125rem]" fill={barOn ? "currentColor" : "none"} /></button>}
      <button type="button" title={hidden ? "Show drawings" : "Hide drawings"} aria-label="Hide drawings" aria-pressed={hidden} className="bt-tool" onClick={() => onHidden(!hidden)}>
        {hidden ? <EyeOff className="h-[1.125rem] w-[1.125rem]" /> : <Eye className="h-[1.125rem] w-[1.125rem]" />}
      </button>
      <div className="bt-hsep" />
      <button type="button" title="Remove all drawings" aria-label="Clear all drawings" disabled={!hasObjects} className="bt-tool" onClick={onClear}><Trash2 className="h-[1.125rem] w-[1.125rem]" /></button>

      {grp && open && inBody(
        <div data-flyout role="menu" aria-label={grp.name} className="bt-fly" style={{ left: open.left, top: Math.max(8, Math.min(open.top - 6, (typeof window !== "undefined" ? window.innerHeight : 800) - 420)) }}>
          {grp.sections.map((sec) => (
            <div key={sec.title}>
              <div className="bt-fly-h">{sec.title}</div>
              {sec.tools.map((k) => (
                <button key={k} type="button" role="menuitem" className="bt-fly-i" aria-label={TOOL_META[k].name} data-on={tool === k ? "1" : undefined} onClick={() => pick(grp.id, k)}>
                  <ToolIcon kind={k} size={22} />
                  <span style={{ flex: 1 }}>{TOOL_META[k].name}</span>
                  {TOOL_HOTKEY[k] && <span className="bt-fly-k">{TOOL_HOTKEY[k]!.label}</span>}
                  <span
                    role="button"
                    aria-label={favs.includes(k) ? "Remove from favourites" : "Add to favourites"}
                    title={favs.includes(k) ? "Remove from favourites" : "Add to favourites"}
                    onClick={(e) => { e.stopPropagation(); toggleFav(k); }}
                    style={{ display: "inline-flex", padding: 3, marginLeft: 6, color: favs.includes(k) ? "#f5c542" : "rgba(255,255,255,0.55)" }}
                  >
                    <Star className="h-[0.9375rem] w-[0.9375rem]" fill={favs.includes(k) ? "currentColor" : "none"} />
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
      {!noFavBar && barOn && favs.length > 0 && typeof document !== "undefined" &&
        createPortal(
          <div className={portal ? "lc-dark" : undefined} style={{ display: "contents" }}>
          <div
            ref={barRef}
            className="bt-favbar"
            onPointerDown={(e) => { if (e.target === e.currentTarget) dragBar(e); }}
            style={{
              position: "fixed",
              zIndex: 120, // above the full-screen workspace (z-index 100), below its menus and dialogs
              cursor: "grab",
              left: barPos ? barPos.x : "50%",
              top: barPos ? barPos.y : 96,
              transform: barPos ? undefined : "translateX(-50%)",
              display: "flex",
              alignItems: "center",
              gap: 2,
              padding: "0.3125rem 0.625rem 0.3125rem 2px",
              borderRadius: 12,
              background: "rgba(14,14,17,0.97)",
              border: "1px solid rgba(255,255,255,0.08)",
              boxShadow: "0 0.875rem 2.75rem rgba(0,0,0,0.6)",
              backdropFilter: "blur(0.625rem)",
              color: "#e8e8ea",
            }}
          >
            <span onPointerDown={dragBar} title="Drag" style={{ cursor: "grab", padding: "0.5625rem 0.375rem", display: "inline-flex", color: "rgba(255,255,255,0.4)", touchAction: "none" }}>
              <GripVertical className="h-4 w-4" />
            </span>
            {favs.map((k) => (
              <button
                key={k}
                type="button"
                title={TOOL_META[k].name}
                aria-label={TOOL_META[k].name}
                aria-pressed={tool === k}
                onClick={() => onTool(tool === k ? null : k)}
                onContextMenu={(e) => { e.preventDefault(); toggleFav(k); }}
                style={{
                  display: "inline-flex", alignItems: "center", justifyContent: "center", width: 38, height: 36, borderRadius: 8, border: 0, cursor: "pointer",
                  color: "inherit", background: tool === k ? "rgba(255,255,255,0.18)" : "transparent",
                }}
                onMouseEnter={(e) => { if (tool !== k) e.currentTarget.style.background = "rgba(255,255,255,0.09)"; }}
                onMouseLeave={(e) => { if (tool !== k) e.currentTarget.style.background = "transparent"; }}
              >
                <ToolIcon kind={k} size={22} />
              </button>
            ))}
          </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

function TplItem({ children, onClick, onRemove }: { key?: string; children: React.ReactNode; onClick: () => void; onRemove?: () => void }) {
  return (
    <div
      role="menuitem"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === "Enter") onClick(); }}
      style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.5rem 1rem", cursor: "pointer" }}
      onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.07)")}
      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
    >
      <span>{children}</span>
      {onRemove && (
        <button type="button" aria-label="Delete template" title="Delete template" onClick={(e) => { e.stopPropagation(); onRemove(); }} style={{ border: 0, background: "transparent", color: "rgba(255,255,255,0.45)", cursor: "pointer", fontSize: "1rem", lineHeight: 1 }}>×</button>
      )}
    </div>
  );
}

/** The line colour (or the default one) at the light opacity a shape is filled with until a fill colour is picked. */
const faint = (c: string, a: number) => joinColor(splitColor(c || "#808080").hex, a);

/** Floating style bar for the selected drawing. */
export function DrawStyleBar({ d, onChange, onDelete, onClone }: { d: Drawing; onChange: (patch: Partial<Drawing>) => void; onDelete: () => void; onClone: () => void }) {
  const col = d.color || "";
  const isPos = d.kind === "long" || d.kind === "short";
  const [cfg, setCfg] = useState<{ x: number; y: number } | null>(null);
  const po = isPos ? posOpts(d) : null;
  const setPos = (patch: Partial<NonNullable<Drawing["pos"]>>) => onChange({ pos: { ...(d.pos ?? {}), ...patch } });
  // drawing templates: saved style presets per tool, like TradingView
  const TPL_KEYS = ["color", "bg", "w", "dash", "fill", "levels", "lab", "ext", "rev", "pos"] as const;
  type Tpl = { name: string; style: Partial<Drawing> };
  const tplKey = `bt.drawTpl.${d.kind}`;
  const readTpls = (): Tpl[] => {
    try { const v = JSON.parse(localStorage.getItem(tplKey) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
  };
  const [tplMenu, setTplMenu] = useState<{ x: number; y: number } | null>(null);
  const [tpls, setTpls] = useState<Tpl[]>([]);
  const writeTpls = (n: Tpl[]) => { setTpls(n); try { syncedSet(tplKey, JSON.stringify(n)); } catch { /* ignore */ } };
  const applyStyle = (style: Partial<Drawing>) => {
    const patch: Record<string, unknown> = {};
    for (const k of TPL_KEYS) patch[k] = (style as Record<string, unknown>)[k];
    onChange(patch as Partial<Drawing>);
    setTplMenu(null);
  };
  const saveTpl = () => {
    const name = window.prompt("Template name", "")?.trim().slice(0, 30);
    if (!name) return;
    const style: Record<string, unknown> = {};
    for (const k of TPL_KEYS) if (d[k] !== undefined) style[k] = d[k];
    writeTpls([...readTpls().filter((t) => t.name !== name), { name, style: style as Partial<Drawing> }]);
    setTplMenu(null);
  };
  const toggleStat = (k: PosStat) => { if (po) setPos({ stats: po.stats.includes(k) ? po.stats.filter((x) => x !== k) : [...po.stats, k] }); };
  const hasWidth = !["text", "arrowup", "arrowdown", "long", "short"].includes(d.kind);
  const canDash = !["text", "arrowup", "arrowdown", "brush", "highlighter", "avwap"].includes(d.kind);
  return (
    <div className="bt-style" role="toolbar" aria-label="Drawing style" onPointerDown={(e) => e.stopPropagation()}>
      <span className="bt-style-n">{TOOL_META[d.kind].name}</span>
      <button type="button" aria-label="Drawing templates" aria-pressed={!!tplMenu} className="bt-sbtn" title="Templates"
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setTpls(readTpls()); setTplMenu((v) => (v ? null : { x: Math.max(8, Math.min(r.left, window.innerWidth - 250)), y: r.bottom + 8 })); }}>
        <LayoutTemplate className="h-4 w-4" />
        <span style={{ marginLeft: 6, fontSize: "0.75rem" }}>Save</span>
      </button>
      {tplMenu && createPortal(
        <div
          role="menu"
          aria-label="Drawing templates"
          onPointerDown={(e) => e.stopPropagation()}
          style={{ position: "fixed", top: tplMenu.y, left: tplMenu.x, zIndex: 90, width: 240, padding: "0.375rem 0", borderRadius: 12, background: "rgba(20,20,23,0.98)", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 1.125rem 3.125rem rgba(0,0,0,0.6)", color: "#e8e8ea", fontSize: "0.8125rem" }}
        >
          <TplItem onClick={saveTpl}>Save Drawing Template As…</TplItem>
          <TplItem onClick={() => applyStyle({})}>Apply Default Drawing Template</TplItem>
          {tpls.length > 0 && <div style={{ height: 1, margin: "0.375rem 0", background: "rgba(255,255,255,0.1)" }} />}
          {tpls.map((t) => (
            <TplItem key={t.name} onClick={() => applyStyle(t.style)} onRemove={() => writeTpls(tpls.filter((x) => x.name !== t.name))}>{t.name}</TplItem>
          ))}
        </div>,
        document.body,
      )}
      <span className="bt-style-sep" />
      {isPos && po ? (
        <div className="bt-swatches" style={{ gap: 10 }}>
          <label title="Target colour" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.6875rem", opacity: 0.85 }}>
            Target
            <ColorPicker label="Target colour" value={po.targetColor || ""} fallback="#22ab94" onChange={(c) => setPos({ targetColor: c })} />
          </label>
          <label title="Stop colour" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.6875rem", opacity: 0.85 }}>
            Stop
            <ColorPicker label="Stop colour" value={po.stopColor || ""} fallback="#f23645" onChange={(c) => setPos({ stopColor: c })} />
          </label>
        </div>
      ) : (
      <div className="bt-swatches">
        {/* TradingView's two buttons: the line's colour and, on shapes, the inside's */}
        <ColorPicker label={d.kind === "text" ? "Text colour" : "Line colour"} value={col} onChange={(c) => onChange({ color: c })} className="bt-sbtn bt-cbtn">
          <Pencil className="h-3.5 w-3.5" />
          <i style={{ background: paintOver(col || "var(--theme-ui-accent, #f2f2ee)") }} />
        </ColorPicker>
        {BG_KINDS.includes(d.kind) && (
          <ColorPicker label="Fill colour" value={d.bg || ""} fallback={faint(col, d.fill ?? 0.1)} onChange={(c) => onChange({ bg: c })} className="bt-sbtn bt-cbtn">
            <PaintBucket className="h-3.5 w-3.5" />
            <i style={{ background: paintOver(d.bg || faint(col, d.fill ?? 0.1)) }} />
          </ColorPicker>
        )}
      </div>
      )}
      {hasWidth && (
        <>
          <span className="bt-style-sep" />
          <div className="bt-widths">
            {[1, 2, 3, 4].map((w) => (
              <button key={w} type="button" aria-label={`Width ${w}`} aria-pressed={(d.w || 1.4) === (w === 1 ? 1.4 : w)} className="bt-wd" onClick={() => onChange({ w: w === 1 ? 1.4 : w })}>
                <span style={{ height: w === 1 ? 1.4 : w }} />
              </button>
            ))}
          </div>
        </>
      )}
      {canDash && (
        <button type="button" aria-label="Dashed" aria-pressed={!!d.dash} className="bt-sbtn" onClick={() => onChange({ dash: !d.dash })} title="Dashed line">
          <svg width="20" height="12" viewBox="0 0 20 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M2 6h4M8 6h4M14 6h4" /></svg>
        </button>
      )}
      {d.kind === "text" && (
        <button type="button" aria-label="Edit text" className="bt-sbtn" title="Edit text" onClick={() => { const t = window.prompt("Text", d.text || ""); if (t && t.trim()) onChange({ text: t.trim().slice(0, 80) }); }}>Aa</button>
      )}
      {isPos && po && (
        <>
          <span className="bt-style-sep" />
          <button type="button" aria-label="Position settings" aria-pressed={!!cfg} className="bt-sbtn" title="Settings" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setCfg((v) => (v ? null : { x: Math.max(8, Math.min(r.left, window.innerWidth - 290)), y: r.bottom + 8 })); }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
          </button>
          {cfg && createPortal(
            <div
              role="dialog"
              aria-label="Position settings"
              onPointerDown={(e) => e.stopPropagation()}
              style={{ position: "fixed", top: cfg.y, left: cfg.x, zIndex: 90, width: 270, padding: 14, borderRadius: 14, background: "rgba(22,22,26,0.98)", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 1.125rem 3.125rem rgba(0,0,0,0.6)", color: "#e8e8ea", fontSize: "0.8125rem", display: "grid", gap: 10 }}
            >
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto", alignItems: "center", rowGap: 8 }}>
                <span>Stop color</span>
                <ColorPicker label="Stop colour" value={po.stopColor || ""} fallback="#f23645" onChange={(c) => setPos({ stopColor: c })} />
                <span>Target color</span>
                <ColorPicker label="Target colour" value={po.targetColor || ""} fallback="#22ab94" onChange={(c) => setPos({ targetColor: c })} />
                <span>Zone opacity</span>
                <input type="range" min={5} max={60} value={Math.round(po.fill * 100)} onChange={(e) => setPos({ fill: Number(e.target.value) / 100 })} style={{ width: 110 }} />
              </div>
              <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
                <input type="checkbox" checked={po.labels} onChange={(e) => setPos({ labels: e.target.checked })} /> Price labels
              </label>
              <div style={{ fontSize: "0.625rem", letterSpacing: "0.18em", textTransform: "uppercase", opacity: 0.5 }}>Stats</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                {POS_STATS.map((s) => (
                  <label key={s.k} style={{ display: "flex", gap: 6, alignItems: "center", cursor: "pointer", fontSize: "0.75rem" }}>
                    <input type="checkbox" checked={po.stats.includes(s.k)} onChange={() => toggleStat(s.k)} /> {s.name}
                  </label>
                ))}
              </div>
              {po.stats.includes("qty") && (
                <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  Qty <input type="number" min={1} value={po.qty} onChange={(e) => setPos({ qty: Math.max(1, Math.round(Number(e.target.value) || 1)) })} style={{ width: 70, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 6, padding: "2px 0.375rem", color: "inherit" }} />
                </label>
              )}
              <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
                <input type="checkbox" checked={po.compact} onChange={(e) => setPos({ compact: e.target.checked })} /> Compact stats mode
              </label>
              <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
                <input type="checkbox" checked={po.always} onChange={(e) => setPos({ always: e.target.checked })} /> Always show stats
              </label>
            </div>,
            document.body,
          )}
        </>
      )}
      <span className="bt-style-sep" />
      <button type="button" aria-label="Clone drawing" className="bt-sbtn" title="Clone" onClick={onClone}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg>
      </button>
      <button type="button" aria-label="Delete drawing" className="bt-sbtn" title="Delete (Del)" onClick={onDelete}><Trash2 className="h-4 w-4" /></button>
    </div>
  );
}
