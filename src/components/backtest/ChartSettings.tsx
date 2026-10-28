import { useMemo } from "react";
import { X } from "lucide-react";
import { DEFAULT_CHART_STYLE, type ChartStyle } from "./ReplayChart";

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

type ColorKey = "bg" | "grid" | "crosshair" | "upBody" | "downBody" | "upWick" | "downWick" | "upBorder" | "downBorder";

export function ChartSettings({ value, onChange, onClose }: { value: ChartStyle; onChange: (v: ChartStyle) => void; onClose: () => void }) {
  const defaults = useMemo(() => {
    const cs = getComputedStyle(document.documentElement);
    const up = toHex(cs.getPropertyValue("--theme-metric-accent").trim(), "#9be3b4");
    const down = toHex(cs.getPropertyValue("--theme-neg-accent").trim(), "#ee8b8b");
    return { bg: "#08080a", grid: "#1a1a1c", crosshair: "#5a5a5c", upBody: up, downBody: down, upWick: up, downWick: down, upBorder: up, downBorder: down } as Record<ColorKey, string>;
  }, []);
  const set = (patch: Partial<ChartStyle>) => onChange({ ...value, ...patch });

  const Color = ({ k, label }: { k: ColorKey; label: string }) => (
    <div className="flex items-center gap-3 py-1.5">
      <span className="flex-1 text-[13px]">{label}</span>
      {value[k] && (
        <button type="button" onClick={() => set({ [k]: "" } as Partial<ChartStyle>)} className="text-[11px] text-muted-foreground underline-offset-2 hover:underline">Auto</button>
      )}
      <input
        type="color"
        aria-label={label}
        value={toHex(value[k], defaults[k])}
        onChange={(e) => set({ [k]: e.target.value } as Partial<ChartStyle>)}
        style={{ width: 34, height: 26, padding: 0, border: "1px solid rgba(255,255,255,.2)", borderRadius: 7, background: "transparent", cursor: "pointer" }}
      />
    </div>
  );
  const Toggle = ({ on, label, onTap }: { on: boolean; label: string; onTap: () => void }) => (
    <div className="flex items-center gap-3 py-1.5">
      <span className="flex-1 text-[13px]">{label}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onTap}
        style={{ position: "relative", width: 40, height: 22, borderRadius: 999, border: "1px solid rgba(255,255,255,.25)", background: on ? "rgba(255,255,255,.3)" : "rgba(255,255,255,.06)", transition: "background .15s", flexShrink: 0 }}>
        <span style={{ position: "absolute", top: 2, left: on ? 20 : 2, width: 16, height: 16, borderRadius: 999, background: "#fff", transition: "left .15s" }} />
      </button>
    </div>
  );
  const H = ({ children }: { children: React.ReactNode }) => <div className="mb-1 mt-4 text-[11px] uppercase tracking-[0.14em] text-muted-foreground first:mt-0">{children}</div>;

  return (
    <div role="dialog" aria-label="Edit chart" className="flex flex-col rounded-2xl border border-white/12 shadow-2xl" style={{ position: "fixed", right: 16, bottom: 16, top: 64, zIndex: 60, width: 320, maxWidth: "calc(100vw - 2rem)", background: "rgba(11,11,13,.97)", backdropFilter: "blur(18px)" }}>
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
        <div className="text-[14px] font-semibold">Edit chart</div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-muted-foreground hover:bg-white/[0.08] hover:text-foreground"><X className="h-4 w-4" /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-3">
        <H>Canvas</H>
        <Color k="bg" label="Background" />
        <Toggle on={value.gridOn} label="Grid lines" onTap={() => set({ gridOn: !value.gridOn })} />
        {value.gridOn && <Color k="grid" label="Grid colour" />}
        <Color k="crosshair" label="Crosshair colour" />
        <div className="flex items-center gap-3 py-1.5">
          <span className="flex-1 text-[13px]">Crosshair style</span>
          <select value={value.crossStyle} onChange={(e) => set({ crossStyle: e.target.value as ChartStyle["crossStyle"] })} aria-label="Crosshair style" className="ctl" style={{ width: 110, height: 30, fontSize: 12 }}>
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
        <Toggle on={value.borders} label="Show borders" onTap={() => set({ borders: !value.borders })} />
      </div>
      <div className="border-t border-white/[0.08] px-4 py-3">
        <button type="button" onClick={() => onChange(DEFAULT_CHART_STYLE)} className="btn-ghost w-full">Reset to defaults</button>
      </div>
    </div>
  );
}
