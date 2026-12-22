import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { syncedSet } from "@/lib/storage";
import { X } from "lucide-react";
import { createPortal } from "react-dom";
import { DEFAULT_CHART_STYLE, type ChartStyle } from "./ReplayChart";
import type { ChartTemplate } from "@/lib/backtest/chartTemplates";

/** Any CSS colour -> #rrggbb (colour inputs only accept hex). */
function toHex(css: string, fallback: string) {
  try {
    const c = document.createElement("canvas").getContext("2d")!;
    c.fillStyle = "#000";
    c.fillStyle = css || fallback;
    const v = c.fillStyle as string;
    if (v.startsWith("#")) return v.length === 7 ? v : fallback;
    const m = v.match(/\d+(\.\d+)?/g);
    if (m && m.length >= 3) return "#" + m.slice(0, 3).map((x) => Math.round(Number(x)).toString(16).padStart(2, "0")).join("");
  } catch {
    /* ignore */
  }
  return fallback;
}

type ColorKey = "execBuy" | "execSell" | "execLabel" | "textColor" | "bg" | "grid" | "crosshair" | "upBody" | "downBody" | "upWick" | "downWick" | "upBorder" | "downBorder";


const SettingsCtx = createContext<{ value: ChartStyle; set: (patch: Partial<ChartStyle>) => void; defaults: Record<ColorKey, string> }>(null as never);

const GRAYS = ["#ffffff", "#dbdbdb", "#b2b5be", "#9598a1", "#787b86", "#5d606b", "#434651", "#2a2e39", "#131722", "#000000"];
const HUES = ["#f23645", "#ff9800", "#ffeb3b", "#4caf50", "#089981", "#00bcd4", "#2962ff", "#673ab7", "#9c27b0", "#e91e63"];
function mixHex(h: string, to: number, t: number) {
  const n = parseInt(h.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (to - v) * t));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}
const TINTS = [0.85, 0.7, 0.55, 0.4, 0.25].map((t) => HUES.map((h) => mixHex(h, 255, t))).concat([0.25, 0.5].map((t) => HUES.map((h) => mixHex(h, 0, t))));
const CUSTOM_KEY = "ts.customColors";
function loadCustom(): string[] {
  try { const v = JSON.parse(localStorage.getItem(CUSTOM_KEY) || "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 10) : []; } catch { return []; }
}
function saveCustom(list: string[]) { try { syncedSet(CUSTOM_KEY, JSON.stringify(list)); } catch { /* ignore */ } }

function Swatch({ c, cur, onPick }: { c: string; cur: string; onPick: (c: string) => void }) {
  const on = cur.toLowerCase() === c.toLowerCase();
  return (
    <button type="button" aria-label={c} onClick={() => onPick(c)}
      style={{ width: 20, height: 20, borderRadius: 4, background: c, border: on ? "2px solid #fff" : "1px solid rgba(255,255,255,.12)", padding: 0, cursor: "pointer", boxShadow: on ? "0 0 0 1px #2962ff" : undefined }} />
  );
}

function Color({ k, label }: { k: ColorKey; label: string }) {
  const { value, set, defaults } = useContext(SettingsCtx);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [custom, setCustom] = useState<string[]>([]);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const pending = useRef<string | null>(null);
  const cur = toHex(value[k], defaults[k]);

  const commit = () => {
    const c = pending.current;
    pending.current = null;
    if (!c) return;
    setCustom((prev) => { const n = [c, ...prev.filter((x) => x.toLowerCase() !== c.toLowerCase())].slice(0, 10); saveCustom(n); return n; });
  };
  const close = () => { commit(); setOpen(false); };

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      if (pop.current?.contains(t) || btn.current?.contains(t)) return;
      close();
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  });

  const toggle = () => {
    if (open) return close();
    const r = btn.current!.getBoundingClientRect();
    const W = 250, H = 330;
    setPos({ x: Math.max(8, Math.min(window.innerWidth - W - 8, r.right - W)), y: r.bottom + 6 + H > window.innerHeight ? Math.max(8, r.top - H - 6) : r.bottom + 6 });
    setCustom(loadCustom());
    setOpen(true);
  };
  const pick = (c: string) => set({ [k]: c } as Partial<ChartStyle>);

  return (
    <div className="flex items-center gap-3 py-1.5">
      <span className="flex-1 text-[0.8125rem]">{label}</span>
      {value[k] && (
        <button type="button" onClick={() => set({ [k]: "" } as Partial<ChartStyle>)} className="text-[0.6875rem] text-muted-foreground underline-offset-2 hover:underline">Auto</button>
      )}
      <button ref={btn} type="button" aria-label={label} onClick={toggle}
        style={{ width: 34, height: 26, padding: 0, border: open ? "2px solid #2962ff" : "1px solid rgba(255,255,255,.2)", borderRadius: 7, background: cur, cursor: "pointer" }} />
      {open && createPortal(
        <div ref={pop} role="dialog" aria-label={label + " colours"}
          style={{ position: "fixed", left: pos.x, top: pos.y, width: 250, zIndex: 1000, background: "#1c1c1f", border: "1px solid rgba(255,255,255,.12)", borderRadius: 10, padding: 12, boxShadow: "0 0.75rem 2.25rem rgba(0,0,0,.6)" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(10, 1.25rem)", gap: 4 }}>
            {GRAYS.map((c) => <Swatch key={c} c={c} cur={cur} onPick={pick} />)}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(10, 1.25rem)", gap: 4, marginTop: 8 }}>
            {HUES.map((c) => <Swatch key={c} c={c} cur={cur} onPick={pick} />)}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(10, 1.25rem)", gap: 4, marginTop: 8 }}>
            {TINTS.flat().map((c, i) => <Swatch key={i} c={c} cur={cur} onPick={pick} />)}
          </div>
          <div style={{ height: 1, background: "rgba(255,255,255,.1)", margin: "0.625rem 0" }} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(10, 1.25rem)", gap: 4 }}>
            {custom.map((c) => <Swatch key={c} c={c} cur={cur} onPick={pick} />)}
            <label title="Add custom colour" aria-label="Add custom colour"
              style={{ position: "relative", width: 20, height: 20, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontSize: "1.125rem", lineHeight: 1, color: "rgba(255,255,255,.7)" }}>
              +
              <input type="color" value={cur}
                onChange={(e) => { pending.current = e.target.value; pick(e.target.value); }}
                onBlur={commit}
                style={{ position: "absolute", inset: 0, opacity: 0, width: "100%", height: "100%", cursor: "pointer" }} />
            </label>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

const Toggle = ({ on, label, onTap }: { on: boolean; label: string; onTap: () => void }) => (
  <div className="flex items-center gap-3 py-1.5">
    <span className="flex-1 text-[0.8125rem]">{label}</span>
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onTap}
      style={{ position: "relative", width: 40, height: 22, borderRadius: 999, border: "1px solid rgba(255,255,255,.25)", background: on ? "rgba(255,255,255,.3)" : "rgba(255,255,255,.06)", transition: "background .15s", flexShrink: 0 }}>
      <span style={{ position: "absolute", top: 2, left: on ? 20 : 2, width: 16, height: 16, borderRadius: 999, background: "#fff", transition: "left .15s" }} />
    </button>
  </div>
);
const Sel = ({ label, v, opts, on }: { label: string; v: string; opts: [string, string][]; on: (x: string) => void }) => (
  <div className="flex items-center gap-3 py-1.5">
    <span className="flex-1 text-[0.8125rem]">{label}</span>
    <select value={v} onChange={(e) => on(e.target.value)} aria-label={label} className="ctl" style={{ width: 120, height: 30, fontSize: "0.75rem" }}>
      {opts.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
    </select>
  </div>
);
const H = ({ children }: { children: React.ReactNode }) => <div className="mb-1 mt-4 text-[0.6875rem] uppercase tracking-[0.14em] text-muted-foreground first:mt-0">{children}</div>;

export function ChartSettings({ value, onChange, onClose, templates = [], onSaveTemplate, onApplyTemplate, onDeleteTemplate }: {
  value: ChartStyle; onChange: (v: ChartStyle) => void; onClose: () => void;
  templates?: ChartTemplate[]; onSaveTemplate?: () => void; onApplyTemplate?: (t: ChartTemplate) => void; onDeleteTemplate?: (id: string) => void;
}) {
  const [tplOpen, setTplOpen] = useState(false);
  const defaults = useMemo(() => {
    const cs = getComputedStyle(document.documentElement);
    const up = toHex(cs.getPropertyValue("--theme-metric-accent").trim(), "#9be3b4");
    const down = toHex(cs.getPropertyValue("--theme-neg-accent").trim(), "#ee8b8b");
    return { execBuy: "#2962ff", execSell: "#f23645", execLabel: "#5b5fe0", textColor: "#9a9a9c", bg: "#08080a", grid: "#1a1a1c", crosshair: "#5a5a5c", upBody: up, downBody: down, upWick: up, downWick: down, upBorder: up, downBorder: down } as Record<ColorKey, string>;
  }, []);
  const set = (patch: Partial<ChartStyle>) => onChange({ ...value, ...patch });


  return (
    <SettingsCtx.Provider value={{ value, set, defaults }}>
    <div role="dialog" aria-label="Edit chart" className="flex flex-col rounded-2xl border border-white/12 shadow-2xl" style={{ position: "fixed", right: 16, bottom: 16, top: 64, zIndex: 60, width: 320, maxWidth: "calc(100vw - 2rem)", background: "rgba(11,11,13,.97)", backdropFilter: "blur(1.125rem)" }}>
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
        <div className="text-[0.875rem] font-semibold">Edit chart</div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-muted-foreground hover:bg-white/[0.08] hover:text-foreground"><X className="h-4 w-4" /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-3">
        <H>Candles</H>
        <Toggle on={value.prevClose} label="Colour bars by previous close" onTap={() => set({ prevClose: !value.prevClose })} />
        <Toggle on={value.bodyOn} label="Body" onTap={() => set({ bodyOn: !value.bodyOn })} />
        <Toggle on={value.borders} label="Borders" onTap={() => set({ borders: !value.borders })} />
        <Toggle on={value.wickOn} label="Wick" onTap={() => set({ wickOn: !value.wickOn })} />
        <H>Canvas</H>
        <Color k="bg" label="Background" />
        <Toggle on={value.gridOn} label="Horizontal grid lines" onTap={() => set({ gridOn: !value.gridOn })} />
        <Toggle on={value.vGridOn} label="Vertical grid lines" onTap={() => set({ vGridOn: !value.vGridOn })} />
        {(value.gridOn || value.vGridOn) && <Color k="grid" label="Grid colour" />}
        <Sel label="Watermark" v={value.watermark} opts={[["none", "None"], ["symbol", "Symbol"], ["replay", "Replay mode"]]} on={(x) => set({ watermark: x as ChartStyle["watermark"] })} />
        <H>Scales</H>
        <Color k="textColor" label="Scale numbers & text colour" />
        <Sel label="Text size" v={String(value.textSize)} opts={[["10", "10"], ["11", "11"], ["12", "12"], ["13", "13"], ["14", "14"]]} on={(x) => set({ textSize: Number(x) })} />
        <H>Crosshair</H>
        <Color k="crosshair" label="Crosshair colour" />
        <div className="flex items-center gap-3 py-1.5">
          <span className="flex-1 text-[0.8125rem]">Crosshair style</span>
          <select value={value.crossStyle} onChange={(e) => set({ crossStyle: e.target.value as ChartStyle["crossStyle"] })} aria-label="Crosshair style" className="ctl" style={{ width: 110, height: 30, fontSize: "0.75rem" }}>
            <option value="dashed">Dashed</option>
            <option value="dotted">Dotted</option>
            <option value="solid">Solid</option>
          </select>
        </div>
        <Toggle on={value.priceLine} label="Last price line" onTap={() => set({ priceLine: !value.priceLine })} />
        <H>Candles — up</H>
        <Color k="upBody" label="Body" />
        <Color k="upWick" label="Wick" />
        <Color k="upBorder" label="Border" />
        <H>Candles — down</H>
        <Color k="downBody" label="Body" />
        <Color k="downWick" label="Wick" />
        <Color k="downBorder" label="Border" />
        <H>Trading</H>
        <Sel label="P&L display" v={value.pnlUnit} opts={[["money", "Money"], ["points", "Points"], ["percent", "% of balance"]]} on={(x) => set({ pnlUnit: x as ChartStyle["pnlUnit"] })} />
        <Toggle on={value.execMarks} label="Execution marks" onTap={() => set({ execMarks: !value.execMarks })} />
        {value.execMarks && (
          <>
            <Sel label="Mark shape" v={value.execShape} opts={[["topstep", "TopStep arrow"], ["tradingview", "TradingView arrow"], ["triangle", "Triangle"], ["arrow", "Arrow"], ["circle", "Circle"], ["diamond", "Diamond"], ["flag", "Flag"]]} on={(x) => set({ execShape: x as ChartStyle["execShape"] })} />
            <Sel label="Mark size" v={String(value.execSize)} opts={[["8", "Small"], ["12", "Medium"], ["16", "Large"], ["22", "Extra large"]]} on={(x) => set({ execSize: Number(x) })} />
            <Color k="execBuy" label="Buy colour" />
            <Color k="execSell" label="Sell colour" />
            <Toggle on={value.execOutline} label="Outline" onTap={() => set({ execOutline: !value.execOutline })} />
            <Toggle on={value.execLabels} label="Execution labels" onTap={() => set({ execLabels: !value.execLabels })} />
            {value.execLabels && <Color k="execLabel" label="Label text colour" />}
            {value.execLabels && <Sel label="Label text" v={value.execText} opts={[["topstep", "+ 2 @ 25,839.50"], ["full", "Side, size, price"], ["side", "Side + size"], ["price", "Price only"]]} on={(x) => set({ execText: x as ChartStyle["execText"] })} />}
          </>
        )}
        <Toggle on={value.reverseBtn} label="Reverse position button" onTap={() => set({ reverseBtn: !value.reverseBtn })} />
        <Toggle on={value.extendLines} label="Extend price lines across chart" onTap={() => set({ extendLines: !value.extendLines })} />
        <Sel label="Order / position tag" v={value.align} opts={[["left", "Left"], ["center", "Center"], ["right", "Right"]]} on={(x) => set({ align: x as ChartStyle["align"] })} />
      </div>
      <div className="border-t border-white/[0.08] px-4 py-3" style={{ display: "grid", gap: 8, position: "relative" }}>
        {onSaveTemplate && (
          <>
            {tplOpen && (
              <div role="menu" aria-label="Chart templates" className="rounded-xl border border-white/10" style={{ position: "absolute", left: 12, right: 12, bottom: "calc(100% - 0.5rem)", maxHeight: 240, overflowY: "auto", background: "rgba(20,20,23,.98)", boxShadow: "0 1.125rem 3.125rem rgba(0,0,0,.6)", padding: "0.375rem 0", zIndex: 5 }}>
                <button type="button" role="menuitem" className="w-full px-4 py-2 text-left text-[0.8125rem] hover:bg-white/[0.07]" onClick={() => { onSaveTemplate(); setTplOpen(false); }}>Save as…</button>
                {templates.length > 0 && <div style={{ height: 1, margin: "0.375rem 0", background: "rgba(255,255,255,.1)" }} />}
                {templates.map((t) => (
                  <div key={t.id} className="flex items-center hover:bg-white/[0.07]">
                    <button type="button" role="menuitem" className="min-w-0 flex-1 truncate px-4 py-2 text-left text-[0.8125rem]" onClick={() => { onApplyTemplate?.(t); setTplOpen(false); }}>{t.name}</button>
                    <button type="button" aria-label={`Delete template ${t.name}`} title="Delete template" className="px-3 text-[1rem] text-white/45 hover:text-white" onClick={() => { if (window.confirm(`Delete template “${t.name}”?`)) onDeleteTemplate?.(t.id); }}>×</button>
                  </div>
                ))}
              </div>
            )}
            <button type="button" aria-haspopup="menu" aria-expanded={tplOpen} onClick={() => setTplOpen((v) => !v)} className="btn-ghost w-full">Template ▾</button>
          </>
        )}
        <button type="button" onClick={() => onChange(DEFAULT_CHART_STYLE)} className="btn-ghost w-full">Reset to defaults</button>
      </div>
    </div>
    </SettingsCtx.Provider>
  );
}
