import { useState } from "react";
import { X } from "lucide-react";
import { DRAW_COLORS, TOOL_META, defaultLevels, hasLevels, levelsOf, type DPoint, type Drawing } from "@/lib/backtest/drawings";

const NO_WIDTH = ["text", "arrowup", "arrowdown", "long", "short", "flag", "note", "pricelabel"];
const NO_DASH = ["text", "arrowup", "arrowdown", "brush", "highlighter", "avwap", "flag", "note", "pricelabel"];
const HAS_FILL = ["rect", "ellipse", "circle", "triangle", "channel", "pricerange", "daterange", "datepricerange", "rotrect", "arc", "projection", "gannbox", "pitchfork", "schiff", "modschiff", "xabcd", "fib"];

const hex = (c?: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : "#f2f2ee");
const pad = (n: number) => String(n).padStart(2, "0");
const toLocal = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromLocal = (v: string) => { const t = new Date(v).getTime(); return Number.isFinite(t) ? t : null; };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-1.5">
      <span className="flex-1 text-[13px]">{label}</span>
      {children}
    </div>
  );
}
function ColorInput({ value, onChange, label }: { value: string; onChange: (c: string) => void; label: string }) {
  return <input type="color" aria-label={label} value={hex(value)} onChange={(e) => onChange(e.target.value)} style={{ width: 34, height: 26, padding: 0, border: "1px solid rgba(255,255,255,.2)", borderRadius: 7, background: "transparent", cursor: "pointer" }} />;
}

/** TradingView-style settings dialog for one drawing (opened from its right-click menu). */
export function DrawSettings({ d, onChange, onClose, onCancel }: { d: Drawing; onChange: (patch: Partial<Drawing>) => void; onClose: () => void; onCancel: (orig: Drawing) => void }) {
  const [orig] = useState(d);
  const [tab, setTab] = useState<"style" | "coords">("style");
  const col = d.color || "";
  const name = TOOL_META[d.kind].name;
  const isFib = d.kind === "fib" || d.kind === "fibext" || d.kind === "fibchannel";
  const levels = hasLevels(d.kind) ? levelsOf(d) : [];
  const setLevel = (i: number, patch: Partial<{ v: number; on: boolean; c?: string }>) => onChange({ levels: levels.map((l, k) => (k === i ? { ...l, ...patch } : l)) });

  const pts: { label: string; key: string; p: DPoint }[] = [];
  if (d.m) d.m.forEach((p, i) => pts.push({ label: `Point ${i + 1}`, key: `m${i}`, p }));
  else {
    pts.push({ label: "Point 1", key: "a", p: d.a });
    if (d.b) pts.push({ label: "Point 2", key: "b", p: d.b });
    if (d.c) pts.push({ label: "Point 3", key: "c", p: d.c });
  }
  const setPoint = (key: string, p: DPoint) => {
    if (key.startsWith("m") && d.m) {
      const m = d.m.slice();
      m[Number(key.slice(1))] = p;
      onChange({ m, a: m[0], b: m[1] });
    } else onChange({ [key]: p } as Partial<Drawing>);
  };

  const tabBtn = (id: "style" | "coords", t: string) => (
    <button type="button" onClick={() => setTab(id)} className="px-3 py-2 text-[13px]" style={{ borderBottom: tab === id ? "2px solid #2962ff" : "2px solid transparent", color: tab === id ? "#fff" : "rgba(255,255,255,.6)" }}>{t}</button>
  );
  const input = { height: 28, borderRadius: 7, border: "1px solid rgba(255,255,255,.18)", background: "rgba(255,255,255,.05)", color: "inherit", padding: "0 8px", fontSize: 12 } as const;

  return (
    <div role="dialog" aria-label={`${name} settings`} onPointerDown={(e) => e.stopPropagation()}
      style={{ position: "fixed", left: "50%", top: "50%", transform: "translate(-50%,-50%)", zIndex: 200, width: 380, maxWidth: "calc(100vw - 2rem)", maxHeight: "calc(100vh - 4rem)", display: "flex", flexDirection: "column", background: "rgba(14,14,17,.98)", border: "1px solid rgba(255,255,255,.14)", borderRadius: 14, boxShadow: "0 24px 64px rgba(0,0,0,.65)" }}>
      <div className="flex items-center justify-between px-4 pt-3">
        <div className="text-[14px] font-semibold">{name}</div>
        <button type="button" aria-label="Close" onClick={() => onCancel(orig)} className="rounded-md p-1.5 text-muted-foreground hover:bg-white/[0.08]"><X className="h-4 w-4" /></button>
      </div>
      <div className="flex border-b border-white/[0.08] px-2">{tabBtn("style", "Style")}{tabBtn("coords", "Coordinates")}</div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {tab === "style" ? (
          <>
            {!["long", "short"].includes(d.kind) && (
              <Row label="Colour">
                <div className="flex items-center gap-1.5">
                  {DRAW_COLORS.map((c) => (
                    <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => onChange({ color: c })}
                      style={{ width: 16, height: 16, borderRadius: 4, background: c, border: col === c ? "2px solid #fff" : "1px solid rgba(255,255,255,.2)", padding: 0 }} />
                  ))}
                  <ColorInput value={col} onChange={(c) => onChange({ color: c })} label="Custom colour" />
                </div>
              </Row>
            )}
            {!NO_WIDTH.includes(d.kind) && (
              <Row label="Line width">
                <select value={d.w || 1.4} onChange={(e) => onChange({ w: Number(e.target.value) })} aria-label="Line width" style={{ ...input, width: 110 }}>
                  {[[1.4, "1 px"], [2, "2 px"], [3, "3 px"], [4, "4 px"], [6, "6 px"]].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              </Row>
            )}
            {!NO_DASH.includes(d.kind) && (
              <Row label="Line style">
                <select value={d.dash ? "dash" : "solid"} onChange={(e) => onChange({ dash: e.target.value === "dash" })} aria-label="Line style" style={{ ...input, width: 110 }}>
                  <option value="solid">Solid</option>
                  <option value="dash">Dashed</option>
                </select>
              </Row>
            )}
            {HAS_FILL.includes(d.kind) && (
              <Row label={`Fill opacity (${Math.round((d.fill ?? 0.1) * 100)}%)`}>
                <input type="range" min={0} max={50} value={Math.round((d.fill ?? 0.1) * 100)} onChange={(e) => onChange({ fill: Number(e.target.value) / 100 })} aria-label="Fill opacity" style={{ width: 130 }} />
              </Row>
            )}
            {(d.kind === "text" || d.kind === "note") && (
              <Row label="Text">
                <input value={d.text ?? ""} maxLength={80} onChange={(e) => onChange({ text: e.target.value })} aria-label="Text" style={{ ...input, width: 190 }} />
              </Row>
            )}
            {isFib && (
              <>
                <div className="mb-1 mt-4 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Levels</div>
                {levels.map((l, i) => (
                  <div key={i} className="flex items-center gap-2 py-1">
                    <input type="checkbox" checked={l.on} onChange={(e) => setLevel(i, { on: e.target.checked })} aria-label={`Level ${l.v}`} />
                    <input type="number" step="0.001" value={l.v} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) setLevel(i, { v }); }} aria-label="Level value" style={{ ...input, width: 90 }} />
                    <ColorInput value={l.c || col} onChange={(c) => setLevel(i, { c })} label={`Level ${l.v} colour`} />
                    {l.c && <button type="button" onClick={() => setLevel(i, { c: undefined })} className="text-[11px] text-muted-foreground underline-offset-2 hover:underline">Auto</button>}
                    <span className="flex-1" />
                    <button type="button" aria-label="Remove level" onClick={() => onChange({ levels: levels.filter((_, k) => k !== i) })} className="text-[12px] text-muted-foreground hover:text-foreground">✕</button>
                  </div>
                ))}
                <div className="flex gap-2 pt-1">
                  <button type="button" className="btn-ghost" onClick={() => onChange({ levels: [...levels, { v: 1.5, on: true }] })}>+ Add level</button>
                  <button type="button" className="btn-ghost" onClick={() => onChange({ levels: defaultLevels(d.kind) })}>Reset levels</button>
                </div>
                <div className="mb-1 mt-4 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Options</div>
                <Row label="Labels">
                  <select value={d.lab ?? "both"} onChange={(e) => onChange({ lab: e.target.value as Drawing["lab"] })} aria-label="Labels" style={{ ...input, width: 130 }}>
                    <option value="both">Level + price</option>
                    <option value="level">Level</option>
                    <option value="price">Price</option>
                    <option value="off">Hidden</option>
                  </select>
                </Row>
                {d.kind !== "fibchannel" && (
                  <Row label="Extend lines across chart">
                    <input type="checkbox" checked={!!d.ext} onChange={(e) => onChange({ ext: e.target.checked })} aria-label="Extend lines" />
                  </Row>
                )}
                {d.kind === "fib" && (
                  <Row label="Reverse">
                    <input type="checkbox" checked={!!d.rev} onChange={(e) => onChange({ rev: e.target.checked })} aria-label="Reverse" />
                  </Row>
                )}
              </>
            )}
          </>
        ) : (
          <>
            {pts.map((pt) => (
              <div key={pt.key} className="py-1.5">
                <div className="mb-1 text-[12px] text-muted-foreground">{pt.label}</div>
                <div className="flex items-center gap-2">
                  <input type="number" step="any" value={pt.p.p} onChange={(e) => { const p = parseFloat(e.target.value); if (Number.isFinite(p)) setPoint(pt.key, { ...pt.p, p }); }} aria-label={`${pt.label} price`} style={{ ...input, width: 110 }} />
                  <input type="datetime-local" value={toLocal(pt.p.t)} onChange={(e) => { const t = fromLocal(e.target.value); if (t != null) setPoint(pt.key, { ...pt.p, t }); }} aria-label={`${pt.label} time`} style={{ ...input, flex: 1, minWidth: 0 }} />
                </div>
              </div>
            ))}
            {d.kind === "long" || d.kind === "short" ? (
              <div className="py-1.5">
                <div className="mb-1 text-[12px] text-muted-foreground">Stop price</div>
                <input type="number" step="any" value={d.c?.p ?? ""} onChange={(e) => { const p = parseFloat(e.target.value); if (Number.isFinite(p)) onChange({ c: { t: d.a.t, p } }); }} aria-label="Stop price" style={{ ...input, width: 110 }} />
              </div>
            ) : null}
          </>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-white/[0.08] px-4 py-3">
        <button type="button" className="btn-ghost" onClick={() => onCancel(orig)}>Cancel</button>
        <button type="button" className="btn-ghost" style={{ background: "#2962ff", color: "#fff", borderColor: "#2962ff" }} onClick={onClose}>Ok</button>
      </div>
    </div>
  );
}
