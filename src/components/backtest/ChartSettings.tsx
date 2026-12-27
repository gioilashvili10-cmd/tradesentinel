import { createContext, useContext, useMemo, useState } from "react";
import { X } from "lucide-react";
import { ColorPicker, joinColor, splitColor } from "./ColorPicker";
import { DEFAULT_CHART_STYLE, type ChartStyle } from "./ReplayChart";
import type { ChartTemplate } from "@/lib/backtest/chartTemplates";

/** Any CSS colour -> #rrggbb (colour inputs only accept hex). */
function toHex(css: string, fallback: string) {
  try {
    const c = document.createElement("canvas").getContext("2d")!;
    c.fillStyle = "#000";
    c.fillStyle = css || fallback;
    const v = c.fillStyle as string;
    const { hex, a } = splitColor(v);
    return joinColor(hex, a);
  } catch {
    /* ignore */
  }
  return fallback;
}

type ColorKey = "execBuy" | "execSell" | "execLabel" | "textColor" | "bg" | "grid" | "crosshair" | "upBody" | "downBody" | "upWick" | "downWick" | "upBorder" | "downBorder";


const SettingsCtx = createContext<{ value: ChartStyle; set: (patch: Partial<ChartStyle>) => void; defaults: Record<ColorKey, string> }>(null as never);

function Color({ k, label }: { k: ColorKey; label: string }) {
  const { value, set, defaults } = useContext(SettingsCtx);
  return (
    <div className="flex items-center gap-3 py-1.5">
      <span className="flex-1 text-[0.8125rem]">{label}</span>
      {value[k] && (
        <button type="button" onClick={() => set({ [k]: "" } as Partial<ChartStyle>)} className="text-[0.6875rem] text-muted-foreground underline-offset-2 hover:underline">Auto</button>
      )}
      <ColorPicker label={label} value={toHex(value[k], defaults[k])} onChange={(c) => set({ [k]: c } as Partial<ChartStyle>)} />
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

export function ChartSettings({ value, onChange, onClose, auto, templates = [], onSaveTemplate, onApplyTemplate, onDeleteTemplate }: {
  value: ChartStyle; onChange: (v: ChartStyle) => void; onClose: () => void;
  /** what "automatic" colours look like on this page, when not the replay's dark ones */
  auto?: Partial<Record<ColorKey, string>>;
  templates?: ChartTemplate[]; onSaveTemplate?: () => void; onApplyTemplate?: (t: ChartTemplate) => void; onDeleteTemplate?: (id: string) => void;
}) {
  const [tplOpen, setTplOpen] = useState(false);
  const defaults = useMemo(() => {
    const cs = getComputedStyle(document.documentElement);
    const up = toHex(cs.getPropertyValue("--theme-metric-accent").trim(), "#9be3b4");
    const down = toHex(cs.getPropertyValue("--theme-neg-accent").trim(), "#ee8b8b");
    return { execBuy: "#2962ff", execSell: "#f23645", execLabel: "#5b5fe0", textColor: "#9a9a9c", bg: "#08080a", grid: "#1a1a1c", crosshair: "#5a5a5c", upBody: up, downBody: down, upWick: up, downWick: down, upBorder: up, downBorder: down, ...auto } as Record<ColorKey, string>;
  }, [auto]);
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
