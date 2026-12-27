import { useState } from "react";
import { Grid2x2Plus, X } from "lucide-react";
import { BG_KINDS, TOOL_META, defaultLevels, hasLevels, levelColor, levelsOf, type DPoint, type Drawing } from "@/lib/backtest/drawings";
import { TemplateMenu } from "./TemplateMenu";
import { ColorPicker, joinColor, splitColor } from "./ColorPicker";

const NO_WIDTH = ["text", "arrowup", "arrowdown", "long", "short", "flag", "note", "pricelabel"];
const NO_DASH = ["text", "arrowup", "arrowdown", "brush", "highlighter", "avwap", "flag", "note", "pricelabel"];
const HAS_FILL = ["rect", "ellipse", "circle", "triangle", "channel", "pricerange", "daterange", "datepricerange", "rotrect", "arc", "projection", "gannbox", "pitchfork", "schiff", "modschiff", "xabcd", "fib"];

const pad = (n: number) => String(n).padStart(2, "0");
const toLocal = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromLocal = (v: string) => { const t = new Date(v).getTime(); return Number.isFinite(t) ? t : null; };

const CSS = `
.ds-wrap{position:fixed;inset:0;z-index:200;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45);backdrop-filter:blur(0.1875rem);font-family:-apple-system,BlinkMacSystemFont,"Trebuchet MS",Roboto,Ubuntu,sans-serif;color:#ececee}
.ds{width:25rem;max-width:calc(100vw - 2rem);max-height:calc(100vh - 4rem);display:flex;flex-direction:column;background:linear-gradient(180deg,#17171b,#101013);border:1px solid rgba(255,255,255,.1);border-radius:1rem;box-shadow:0 1.875rem 5rem rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.05)}
.ds-h{display:flex;align-items:center;justify-content:space-between;padding:1rem 1.125rem 0.375rem}
.ds-t{font-size:0.9375rem;font-weight:600;letter-spacing:.01em}
.ds-x{width:1.75rem;height:1.75rem;border-radius:0.5rem;display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,.55);background:transparent;border:0;cursor:pointer}
.ds-x:hover{background:rgba(255,255,255,.08);color:#fff}
.ds-tabs{display:flex;gap:0.25rem;padding:0.5rem 0.875rem 0;border-bottom:1px solid rgba(255,255,255,.07)}
.ds-tab{padding:0.5rem 0.75rem;font-size:0.8125rem;color:rgba(255,255,255,.55);background:none;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;cursor:pointer}
.ds-tab:hover{color:#fff}
.ds-tab[aria-selected=true]{color:#fff;border-bottom-color:#4f8dff}
.ds-b{flex:1;min-height:0;overflow-y:auto;padding:0.375rem 1.125rem 0.875rem}
.ds-sec{margin:1rem 0 0.25rem;font-size:0.65625rem;letter-spacing:.16em;text-transform:uppercase;color:rgba(255,255,255,.42)}
.ds-r{display:flex;align-items:center;gap:0.75rem;min-height:2.5rem;border-bottom:1px solid rgba(255,255,255,.05)}
.ds-r:last-child{border-bottom:0}
.ds-l{flex:1;font-size:0.8125rem;color:rgba(255,255,255,.88)}
.ds-in{height:1.875rem;border-radius:0.5625rem;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:inherit;padding:0 0.625rem;font-size:0.78125rem;font-family:inherit;outline:none;transition:border-color .12s,background .12s}
.ds-in:hover{background:rgba(255,255,255,.07)}
.ds-in:focus{border-color:#4f8dff;background:rgba(79,141,255,.08)}
select.ds-in{appearance:none;padding-right:1.625rem;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' fill='none' stroke='%23999' stroke-width='1.6'%3E%3Cpath d='M1 1l4 4 4-4'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 0.5625rem center}
.ds-sw{display:flex;align-items:center;gap:0.375rem;flex-wrap:wrap;justify-content:flex-end;flex-wrap:nowrap}
.ds-c{width:1rem;height:1rem;border-radius:62.4375rem;border:1px solid rgba(255,255,255,.2);padding:0;cursor:pointer;transition:transform .1s}
.ds-c:hover{transform:scale(1.15)}
.ds-c[aria-pressed=true]{box-shadow:0 0 0 2px #101013,0 0 0 0.21875rem #fff}
.ds-sw2{position:relative;width:2.375rem;height:1.375rem;border-radius:62.4375rem;border:0;background:rgba(255,255,255,.14);cursor:pointer;flex-shrink:0;transition:background .15s}
.ds-sw2::after{content:"";position:absolute;top:0.1875rem;left:0.1875rem;width:1rem;height:1rem;border-radius:62.4375rem;background:#fff;transition:transform .15s}
.ds-sw2[aria-checked=true]{background:#4f8dff}.ds-sw2[aria-checked=true]::after{transform:translateX(1rem)}
.ds-lv{display:flex;align-items:center;gap:0.5rem;padding:0.3125rem 0}
.ds-btn{height:1.875rem;padding:0 0.75rem;border-radius:0.5625rem;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#ececee;font-size:0.78125rem;cursor:pointer;font-family:inherit}
.ds-btn:hover{background:rgba(255,255,255,.1)}
.ds-pri{background:#4f8dff;border-color:#4f8dff;color:#fff;font-weight:600}.ds-pri:hover{background:#6a9fff}
.ds-ghost{border:0;background:none;color:rgba(255,255,255,.5);font-size:0.71875rem;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.ds-ghost:hover{color:#fff}
.ds-f{display:flex;justify-content:flex-end;gap:0.5rem;padding:0.75rem 1.125rem;border-top:1px solid rgba(255,255,255,.07)}
.ds-sub{font-size:0.71875rem;color:rgba(255,255,255,.45);margin:0.625rem 0 0.375rem}
.ds input[type=range]{accent-color:#4f8dff;width:8.75rem}
`;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="ds-r">
      <span className="ds-l">{label}</span>
      {children}
    </div>
  );
}
function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="ds-sw2" onClick={() => onChange(!on)} />;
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
    if (d.c && d.kind !== "long" && d.kind !== "short") pts.push({ label: "Point 3", key: "c", p: d.c });
  }
  const setPoint = (key: string, p: DPoint) => {
    if (key.startsWith("m") && d.m) {
      const m = d.m.slice();
      m[Number(key.slice(1))] = p;
      onChange({ m, a: m[0], b: m[1] });
    } else onChange({ [key]: p } as Partial<Drawing>);
  };

  return (
    <div className="ds-wrap" onPointerDown={() => onCancel(orig)}>
      <style>{CSS}</style>
      <div className="ds" role="dialog" aria-label={`${name} settings`} onPointerDown={(e) => e.stopPropagation()}>
        <div className="ds-h">
          <div className="ds-t">{name}</div>
          <button type="button" aria-label="Close" className="ds-x" onClick={() => onCancel(orig)}><X size={16} /></button>
        </div>
        <div className="ds-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "style"} className="ds-tab" onClick={() => setTab("style")}>Style</button>
          <button type="button" role="tab" aria-selected={tab === "coords"} className="ds-tab" onClick={() => setTab("coords")}>Coordinates</button>
        </div>
        <div className="ds-b">
          {tab === "style" ? (
            <>
              {!["long", "short"].includes(d.kind) && (
                <Row label={BG_KINDS.includes(d.kind) ? "Line colour" : "Colour"}>
                  {isFib && d.color && <button type="button" className="ds-ghost" title="One colour per level again" onClick={() => onChange({ color: undefined })}>Auto</button>}
                  <ColorPicker label="Line colour" value={col} onChange={(c) => onChange({ color: c })} />
                </Row>
              )}
              {!NO_WIDTH.includes(d.kind) && (
                <Row label="Line width">
                  <select className="ds-in" value={d.w || 1.4} onChange={(e) => onChange({ w: Number(e.target.value) })} aria-label="Line width" style={{ width: 100 }}>
                    {[[1.4, "1 px"], [2, "2 px"], [3, "3 px"], [4, "4 px"], [6, "6 px"]].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                </Row>
              )}
              {!NO_DASH.includes(d.kind) && (
                <Row label="Line style">
                  <select className="ds-in" value={d.dash ? "dash" : "solid"} onChange={(e) => onChange({ dash: e.target.value === "dash" })} aria-label="Line style" style={{ width: 100 }}>
                    <option value="solid">Solid</option>
                    <option value="dash">Dashed</option>
                  </select>
                </Row>
              )}
              {BG_KINDS.includes(d.kind) && (
                <Row label="Fill colour">
                  <ColorPicker label="Fill colour" value={d.bg || ""} fallback={joinColor(splitColor(col || "#808080").hex, d.fill ?? 0.1)} onChange={(c) => onChange({ bg: c })} />
                </Row>
              )}
              {HAS_FILL.includes(d.kind) && !BG_KINDS.includes(d.kind) && (
                <Row label={`Fill opacity · ${Math.round((d.fill ?? 0.1) * 100)}%`}>
                  <input type="range" min={0} max={50} value={Math.round((d.fill ?? 0.1) * 100)} onChange={(e) => onChange({ fill: Number(e.target.value) / 100 })} aria-label="Fill opacity" />
                </Row>
              )}
              {(d.kind === "text" || d.kind === "note") && (
                <Row label="Text">
                  <input className="ds-in" value={d.text ?? ""} maxLength={80} onChange={(e) => onChange({ text: e.target.value })} aria-label="Text" style={{ width: 200 }} />
                </Row>
              )}
              {isFib && (
                <>
                  <div className="ds-sec">Levels</div>
                  {levels.map((l, i) => (
                    <div key={i} className="ds-lv">
                      <Switch on={l.on} onChange={(v) => setLevel(i, { on: v })} label={`Level ${l.v}`} />
                      <input type="number" step="0.001" className="ds-in" value={l.v} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) setLevel(i, { v }); }} aria-label="Level value" style={{ width: 92 }} />
                      <ColorPicker label={`Level ${l.v} colour`} value={levelColor(d, l, col)} onChange={(c) => setLevel(i, { c })} />
                      {l.c && <button type="button" className="ds-ghost" onClick={() => setLevel(i, { c: undefined })}>Auto</button>}
                      <span style={{ flex: 1 }} />
                      <button type="button" aria-label="Remove level" className="ds-x" style={{ width: 24, height: 24 }} onClick={() => onChange({ levels: levels.filter((_, k) => k !== i) })}><X size={13} /></button>
                    </div>
                  ))}
                  <div style={{ display: "flex", gap: 8, paddingTop: 8 }}>
                    <button type="button" className="ds-btn" onClick={() => onChange({ levels: [...levels, { v: 1.5, on: true }] })}>+ Add level</button>
                    <button type="button" className="ds-btn" onClick={() => onChange({ levels: defaultLevels(d.kind) })}>Reset levels</button>
                  </div>
                  <div className="ds-sec">Options</div>
                  <Row label="Labels">
                    <select className="ds-in" value={d.lab ?? "both"} onChange={(e) => onChange({ lab: e.target.value as Drawing["lab"] })} aria-label="Labels" style={{ width: 130 }}>
                      <option value="both">Level + price</option>
                      <option value="level">Level</option>
                      <option value="price">Price</option>
                      <option value="off">Hidden</option>
                    </select>
                  </Row>
                  {d.kind !== "fibchannel" && (
                    <Row label="Extend lines across chart"><Switch on={!!d.ext} onChange={(v) => onChange({ ext: v })} label="Extend lines" /></Row>
                  )}
                  {d.kind === "fib" && <Row label="Reverse"><Switch on={!!d.rev} onChange={(v) => onChange({ rev: v })} label="Reverse" /></Row>}
                </>
              )}
            </>
          ) : (
            <>
              {pts.map((pt) => (
                <div key={pt.key}>
                  <div className="ds-sub">{pt.label}</div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input type="number" step="any" className="ds-in" value={pt.p.p} onChange={(e) => { const p = parseFloat(e.target.value); if (Number.isFinite(p)) setPoint(pt.key, { ...pt.p, p }); }} aria-label={`${pt.label} price`} style={{ width: 120 }} />
                    <input type="datetime-local" className="ds-in" value={toLocal(pt.p.t)} onChange={(e) => { const t = fromLocal(e.target.value); if (t != null) setPoint(pt.key, { ...pt.p, t }); }} aria-label={`${pt.label} time`} style={{ flex: 1, minWidth: 0 }} />
                  </div>
                </div>
              ))}
              {(d.kind === "long" || d.kind === "short") && (
                <div>
                  <div className="ds-sub">Stop price</div>
                  <input type="number" step="any" className="ds-in" value={d.c?.p ?? ""} onChange={(e) => { const p = parseFloat(e.target.value); if (Number.isFinite(p)) onChange({ c: { t: d.a.t, p } }); }} aria-label="Stop price" style={{ width: 120 }} />
                </div>
              )}
            </>
          )}
        </div>
        <div className="ds-f">
          <TemplateMenu d={d} onApply={onChange} className="ds-btn" style={{ marginRight: "auto", display: "inline-flex", alignItems: "center", gap: 7 }}>
            <Grid2x2Plus size={15} /> Template
          </TemplateMenu>
          <button type="button" className="ds-btn" onClick={() => onCancel(orig)}>Cancel</button>
          <button type="button" className="ds-btn ds-pri" onClick={onClose}>Ok</button>
        </div>
      </div>
    </div>
  );
}
