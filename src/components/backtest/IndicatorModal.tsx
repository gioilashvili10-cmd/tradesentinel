import { useState } from "react";
import { Eye, EyeOff, Search, Settings2, Trash2, X, ChevronLeft } from "lucide-react";
import { INSTRUMENTS } from "@/lib/backtest/core";
import { SCRIPTS, isScriptKind } from "@/lib/backtest/scripts";
import { defaultsOf, type Field } from "@/lib/backtest/scripts/types";
import { INDICATOR_CATALOG, indicatorName, newIndicator, type IndConfig } from "@/lib/backtest/indicators";
import { cleanOpts, clearIndDefault, effectiveIndDefaults, sameOpts, saveIndDefault, savedIndDefault } from "@/lib/backtest/indDefaults";

/** Period box that can be cleared and retyped (a clamped controlled input turned "14" into "2" at the first keystroke). */
function PeriodInput({ value, label, onCommit }: { value: number; label: string; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => Math.max(2, Math.min(500, Math.round(n)));
  const commit = (txt: string) => {
    const n = Number(txt);
    if (txt.trim() !== "" && Number.isFinite(n) && n >= 2) onCommit(clamp(n));
  };
  return (
    <input
      type="number" inputMode="numeric" min={2} max={500}
      value={draft ?? String(value)} aria-label={label} className="ctl"
      style={{ width: 64, height: 28, padding: "0 0.5rem", fontSize: "0.75rem" }}
      onChange={(e) => { setDraft(e.target.value); commit(e.target.value); }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
    />
  );
}

/** Number box for script settings: free typing while editing, clamped when committed. */
function NumField({ value, min, max, int, label, onCommit }: { value: number; min?: number; max?: number; int: boolean; label: string; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number" className="ctl" value={draft ?? String(value)} min={min} max={max} step={int ? 1 : 0.1} aria-label={label}
      style={{ width: 76, height: 28, padding: "0 0.5rem", fontSize: "0.75rem" }}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value.trim() !== "" && Number.isFinite(n)) onCommit(Math.max(min ?? -1e9, Math.min(max ?? 1e9, int ? Math.round(n) : n)));
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
    />
  );
}

export function IndicatorModal({ inds, onChange, onClose, initialEdit = null, multi = false, all = false, onAll }: { inds: IndConfig[]; onChange: (v: IndConfig[]) => void; onClose: () => void; initialEdit?: string | null; multi?: boolean; all?: boolean; onAll?: (v: boolean) => void }) {
  const [q, setQ] = useState("");
  const [editId, setEditId] = useState<string | null>(initialEdit);
  const [note, setNote] = useState<string | null>(null);
  const flash = (t: string) => { setNote(t); window.setTimeout(() => setNote((n) => (n === t ? null : n)), 2600); };
  const editing = inds.find((x) => x.id === editId && isScriptKind(x.kind));
  if (editing && isScriptKind(editing.kind)) {
    const def = SCRIPTS[editing.kind];
    const vals = { ...defaultsOf(def.schema), ...(editing.opts ?? {}) };
    const setOpt = (k: string, v: unknown) => onChange(inds.map((x) => (x.id === editing.id ? { ...x, opts: { ...vals, [k]: v } } : x)));
    const groups: string[] = [];
    for (const f of def.schema) if (!groups.includes(f.group)) groups.push(f.group);
    const ctl = (f: Field) => {
      const v = vals[f.k];
      if (f.type === "bool") return <input type="checkbox" checked={!!v} aria-label={f.label} onChange={(e) => setOpt(f.k, e.target.checked)} style={{ width: 18, height: 18 }} />;
      if (f.type === "color") return <input type="color" value={String(v)} aria-label={f.label} onChange={(e) => setOpt(f.k, e.target.value)} style={{ width: 32, height: 24, padding: 0, border: "1px solid rgba(255,255,255,.2)", borderRadius: 6, background: "transparent", cursor: "pointer" }} />;
      if (f.type === "int" || f.type === "float") return <NumField value={Number(v)} min={f.min} max={f.max} int={f.type === "int"} label={f.label} onCommit={(n) => setOpt(f.k, n)} />;
      if (f.type === "select") return <select className="ctl" value={String(v)} aria-label={f.label} onChange={(e) => setOpt(f.k, e.target.value)} style={{ minWidth: 110, height: 28, fontSize: "0.75rem" }}>{f.options!.map((o) => <option key={o} value={o}>{o}</option>)}</select>;
      if (f.type === "symbol") return <select className="ctl" value={String(v)} aria-label={f.label} onChange={(e) => setOpt(f.k, e.target.value)} style={{ minWidth: 150, height: 28, fontSize: "0.75rem" }}>{INSTRUMENTS.map((i) => <option key={i.symbol} value={i.symbol}>{i.name}</option>)}</select>;
      return <input type="text" className="ctl" value={String(v)} aria-label={f.label} placeholder={f.type === "session" ? "HHMM-HHMM" : ""} onChange={(e) => setOpt(f.k, e.target.value)} style={{ width: f.type === "session" ? 110 : 130, height: 28, padding: "0 0.5rem", fontSize: "0.75rem" }} />;
    };
    return (
      <div className="bt-modal-back" onPointerDown={onClose}>
        <div role="dialog" aria-label={`${def.name} settings`} className="bt-modal" onPointerDown={(e) => e.stopPropagation()}>
          <div className="bt-modal-head">
            <button type="button" onClick={() => setEditId(null)} aria-label="Back" className="bt-tbtn"><ChevronLeft className="h-4 w-4" /></button>
            <div style={{ flex: 1, marginLeft: 8 }}>
              <div style={{ fontSize: "1.0625rem", fontWeight: 600 }}>{def.name}</div>
              <div style={{ fontSize: "0.75rem", opacity: 0.6, marginTop: 2 }}>Settings</div>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="bt-tbtn"><X className="h-4 w-4" /></button>
          </div>
          <div className="bt-modal-body">
            {groups.map((g) => (
              <div key={g}>
                <div className="bt-cap">{g}</div>
                {def.schema.filter((f) => f.group === g).map((f) => (
                  <div key={f.k} className="bt-row" title={f.hint}>
                    <span style={{ flex: 1, fontSize: "0.8125rem" }}>{f.label}</span>
                    {ctl(f)}
                  </div>
                ))}
              </div>
            ))}
            {(() => {
              // "My default": saved once, every new copy of this indicator starts with it, on every device
              const saved = savedIndDefault(editing.kind, def.schema);
              const target = effectiveIndDefaults(editing.kind, def.schema);
              const cur = { ...defaultsOf(def.schema), ...cleanOpts(def.schema, vals) };
              const atDefault = sameOpts(cur, target);
              const isSaved = saved !== null && sameOpts(cur, { ...defaultsOf(def.schema), ...saved });
              return (
                <div style={{ padding: "0.875rem 0", display: "grid", gap: 10 }}>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <button
                      type="button" className="btn-ghost" disabled={isSaved}
                      title="New copies of this indicator will start with these settings"
                      onClick={() => { saveIndDefault(editing.kind, def.schema, vals); flash("Saved. New indicators start with these settings."); }}
                    >
                      {isSaved ? "Saved as default" : "Save as default"}
                    </button>
                    <button
                      type="button" className="btn-ghost" disabled={atDefault}
                      onClick={() => { onChange(inds.map((x) => (x.id === editing.id ? { ...x, opts: { ...target } } : x))); flash(saved ? "Back to your saved default." : "Back to the default settings."); }}
                    >
                      {saved ? "Reset to my default" : "Reset to default"}
                    </button>
                  </div>
                  {saved && (
                    <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: "0.75rem", opacity: 0.75 }}>
                      <span>New indicators start with your saved default.</span>
                      <button
                        type="button" style={{ background: "none", border: 0, padding: 0, color: "inherit", textDecoration: "underline", cursor: "pointer", font: "inherit" }}
                        onClick={() => { clearIndDefault(editing.kind); onChange(inds.map((x) => (x.id === editing.id ? { ...x, opts: defaultsOf(def.schema) } : x))); flash("Factory settings restored."); }}
                      >
                        Restore factory settings
                      </button>
                    </div>
                  )}
                  <div role="status" aria-live="polite" style={{ minHeight: 18, fontSize: "0.78125rem", color: "#4ade80" }}>{note}</div>
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    );
  }
  const list = INDICATOR_CATALOG.filter((c) => (c.name + " " + c.desc + " " + c.kind).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="bt-modal-back" onPointerDown={onClose}>
      <div role="dialog" aria-label="Indicators" className="bt-modal" onPointerDown={(e) => e.stopPropagation()}>
        <div className="bt-modal-head">
          <div>
            <div style={{ fontSize: "1.125rem", fontWeight: 600 }}>Indicators</div>
            <div style={{ fontSize: "0.78125rem", opacity: 0.6, marginTop: 2 }}>Search the library, then add what you need to the chart.</div>
            {multi && onAll && (
              <label style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 10, fontSize: "0.8125rem", cursor: "pointer", padding: "0.375rem 0.625rem", borderRadius: 8, background: all ? "rgba(41,98,255,.18)" : "rgba(255,255,255,.06)", border: `1px solid ${all ? "rgba(41,98,255,.6)" : "rgba(255,255,255,.12)"}` }}>
                <input type="checkbox" checked={all} onChange={(e) => onAll(e.target.checked)} style={{ width: 16, height: 16 }} />
                Apply to all charts <span style={{ opacity: 0.55, fontSize: "0.75rem" }}>{all ? "· every open chart" : "· this chart only"}</span>
              </label>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="bt-tbtn"><X className="h-4 w-4" /></button>
        </div>
        <div style={{ padding: "0 1.25rem" }}>
          <div className="bt-search">
            <Search className="h-4 w-4" style={{ opacity: 0.6 }} />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search indicators…" aria-label="Search indicators" />
          </div>
        </div>
        <div className="bt-modal-body">
          {inds.length > 0 && (
            <>
              <div className="bt-cap">On chart</div>
              {inds.map((c) => (
                <div key={c.id} className="bt-row">
                  <span style={{ width: 10, height: 10, borderRadius: 99, background: c.color, flexShrink: 0 }} />
                  <span style={{ flex: 1, fontSize: "0.84375rem" }}>{indicatorName(c)}</span>
                  {isScriptKind(c.kind) && (
                    <button type="button" className="bt-tbtn" aria-label={`${indicatorName(c)} settings`} onClick={() => setEditId(c.id)}><Settings2 className="h-4 w-4" /></button>
                  )}
                  {c.period > 0 && (
                    <PeriodInput value={c.period} label={`${indicatorName(c)} period`} onCommit={(n) => onChange(inds.map((x) => (x.id === c.id ? { ...x, period: n } : x)))} />
                  )}
                  {!isScriptKind(c.kind) && <input type="color" value={c.color} aria-label="Colour" onChange={(e) => onChange(inds.map((x) => (x.id === c.id ? { ...x, color: e.target.value } : x)))}
                    style={{ width: 28, height: 24, padding: 0, border: "1px solid rgba(255,255,255,.2)", borderRadius: 6, background: "transparent", cursor: "pointer" }} />}
                  {/* "visible" = on and not hidden from the chart legend; showing it always clears both, so it can never stay stuck */}
                  <button type="button" className="bt-tbtn" aria-label={c.on && !c.hide ? "Hide" : "Show"} onClick={() => onChange(inds.map((x) => (x.id === c.id ? { ...x, on: !(x.on && !x.hide), hide: false } : x)))}>
                    {c.on && !c.hide ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                  </button>
                  <button type="button" className="bt-tbtn" aria-label={`Remove ${indicatorName(c)}`} onClick={() => onChange(inds.filter((x) => x.id !== c.id))}><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </>
          )}
          <div className="bt-cap">Library</div>
          {list.length === 0 && <div style={{ padding: "0.875rem 0", opacity: 0.6, fontSize: "0.8125rem" }}>No indicator matches “{q}”.</div>}
          {list.map((c) => (
            <div key={c.kind} className="bt-row">
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: "0.84375rem" }}>{c.name}</div>
                <div style={{ fontSize: "0.71875rem", opacity: 0.55 }}>{c.desc}</div>
              </div>
              <button type="button" className="btn-ghost" onClick={() => onChange([...inds, newIndicator(c.kind, inds)])}>Add</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
