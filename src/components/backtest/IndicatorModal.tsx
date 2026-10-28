import { useState } from "react";
import { Eye, EyeOff, Search, Trash2, X } from "lucide-react";
import { INDICATOR_CATALOG, indicatorName, newIndicator, type IndConfig } from "@/lib/backtest/indicators";

export function IndicatorModal({ inds, onChange, onClose }: { inds: IndConfig[]; onChange: (v: IndConfig[]) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const list = INDICATOR_CATALOG.filter((c) => (c.name + " " + c.desc + " " + c.kind).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="bt-modal-back" onPointerDown={onClose}>
      <div role="dialog" aria-label="Indicators" className="bt-modal" onPointerDown={(e) => e.stopPropagation()}>
        <div className="bt-modal-head">
          <div>
            <div style={{ fontSize: 18, fontWeight: 600 }}>Indicators</div>
            <div style={{ fontSize: 12.5, opacity: 0.6, marginTop: 2 }}>Search the library, then add what you need to the chart.</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="bt-tbtn"><X className="h-4 w-4" /></button>
        </div>
        <div style={{ padding: "0 20px" }}>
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
                  <span style={{ flex: 1, fontSize: 13.5 }}>{indicatorName(c)}</span>
                  {c.period > 0 && (
                    <input type="number" min={2} max={500} value={c.period} aria-label={`${indicatorName(c)} period`} className="ctl"
                      style={{ width: 64, height: 28, padding: "0 8px", fontSize: 12 }}
                      onChange={(e) => onChange(inds.map((x) => (x.id === c.id ? { ...x, period: Math.max(2, Math.min(500, Math.round(Number(e.target.value)) || 2)) } : x)))} />
                  )}
                  <input type="color" value={c.color} aria-label="Colour" onChange={(e) => onChange(inds.map((x) => (x.id === c.id ? { ...x, color: e.target.value } : x)))}
                    style={{ width: 28, height: 24, padding: 0, border: "1px solid rgba(255,255,255,.2)", borderRadius: 6, background: "transparent", cursor: "pointer" }} />
                  <button type="button" className="bt-tbtn" aria-label={c.on ? "Hide" : "Show"} onClick={() => onChange(inds.map((x) => (x.id === c.id ? { ...x, on: !x.on } : x)))}>
                    {c.on ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                  </button>
                  <button type="button" className="bt-tbtn" aria-label={`Remove ${indicatorName(c)}`} onClick={() => onChange(inds.filter((x) => x.id !== c.id))}><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </>
          )}
          <div className="bt-cap">Library</div>
          {list.length === 0 && <div style={{ padding: "14px 0", opacity: 0.6, fontSize: 13 }}>No indicator matches “{q}”.</div>}
          {list.map((c) => (
            <div key={c.kind} className="bt-row">
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13.5 }}>{c.name}</div>
                <div style={{ fontSize: 11.5, opacity: 0.55 }}>{c.desc}</div>
              </div>
              <button type="button" className="btn-ghost" onClick={() => onChange([...inds, newIndicator(c.kind, inds)])}>Add</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
