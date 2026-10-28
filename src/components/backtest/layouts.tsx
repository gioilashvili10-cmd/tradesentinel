export type LayoutId = "1" | "2c" | "2r" | "3a" | "3c" | "3r" | "4";

interface LayoutDef {
  id: LayoutId;
  count: number;
  cols: string;
  rows: string;
  /** Optional per-cell placement (CSS grid-row / grid-column) for uneven layouts. */
  cells?: { row?: string; col?: string }[];
  /** Icon rectangles in a 20x14 box: [x, y, w, h]. */
  icon: [number, number, number, number][];
}

export const LAYOUTS: LayoutDef[] = [
  { id: "1", count: 1, cols: "1fr", rows: "1fr", icon: [[1, 1, 18, 12]] },
  { id: "2c", count: 2, cols: "1fr 1fr", rows: "1fr", icon: [[1, 1, 8.5, 12], [10.5, 1, 8.5, 12]] },
  { id: "2r", count: 2, cols: "1fr", rows: "1fr 1fr", icon: [[1, 1, 18, 5.5], [1, 7.5, 18, 5.5]] },
  { id: "3a", count: 3, cols: "2fr 1fr", rows: "1fr 1fr", cells: [{ row: "1 / span 2" }, {}, {}], icon: [[1, 1, 11.5, 12], [13.5, 1, 5.5, 5.5], [13.5, 7.5, 5.5, 5.5]] },
  { id: "3c", count: 3, cols: "1fr 1fr 1fr", rows: "1fr", icon: [[1, 1, 5.3, 12], [7.35, 1, 5.3, 12], [13.7, 1, 5.3, 12]] },
  { id: "3r", count: 3, cols: "1fr", rows: "1fr 1fr 1fr", icon: [[1, 1, 18, 3.4], [1, 5.3, 18, 3.4], [1, 9.6, 18, 3.4]] },
  { id: "4", count: 4, cols: "1fr 1fr", rows: "1fr 1fr", icon: [[1, 1, 8.5, 5.5], [10.5, 1, 8.5, 5.5], [1, 7.5, 8.5, 5.5], [10.5, 7.5, 8.5, 5.5]] },
];

export const layoutOf = (id: LayoutId) => LAYOUTS.find((l) => l.id === id) ?? LAYOUTS[0];

export function LayoutIcon({ id, size = 24 }: { id: LayoutId; size?: number }) {
  const l = layoutOf(id);
  return (
    <svg width={size} height={(size * 14) / 20} viewBox="0 0 20 14" fill="none" aria-hidden="true">
      {l.icon.map(([x, y, w, h], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} rx="1.2" stroke="currentColor" strokeWidth="1.2" />
      ))}
    </svg>
  );
}

export interface SyncState {
  symbol: boolean;
  interval: boolean;
  crosshair: boolean;
}

export function LayoutMenu({
  layout, onLayout, sync, onSync,
}: {
  layout: LayoutId;
  onLayout: (l: LayoutId) => void;
  sync: SyncState;
  onSync: (s: SyncState) => void;
}) {
  const Toggle = ({ k, label }: { k: keyof SyncState; label: string }) => (
    <div className="flex items-center justify-between py-2">
      <span className="text-[13px]">{label}</span>
      <button type="button" role="switch" aria-checked={sync[k]} aria-label={`Sync ${label}`} onClick={() => onSync({ ...sync, [k]: !sync[k] })}
        style={{ position: "relative", width: 40, height: 22, borderRadius: 999, border: "1px solid rgba(255,255,255,.25)", background: sync[k] ? "rgba(255,255,255,.3)" : "rgba(255,255,255,.06)", transition: "background .15s" }}>
        <span style={{ position: "absolute", top: 2, left: sync[k] ? 20 : 2, width: 16, height: 16, borderRadius: 999, background: "#fff", transition: "left .15s" }} />
      </button>
    </div>
  );
  return (
    <div style={{ width: 280 }}>
      <div className="grid grid-cols-4 gap-1.5 p-1">
        {LAYOUTS.map((l) => (
          <button key={l.id} type="button" aria-label={`${l.count} chart layout ${l.id}`} aria-pressed={layout === l.id} onClick={() => onLayout(l.id)}
            className="flex h-11 items-center justify-center rounded-lg transition-colors"
            style={{ background: layout === l.id ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.04)", color: layout === l.id ? "#fff" : "rgba(255,255,255,.6)" }}>
            <LayoutIcon id={l.id} />
          </button>
        ))}
      </div>
      <div className="mt-2 border-t border-white/[0.08] px-2 pt-3">
        <div className="mb-1 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Sync charts</div>
        <Toggle k="symbol" label="Symbol" />
        <Toggle k="interval" label="Interval" />
        <Toggle k="crosshair" label="Crosshair" />
      </div>
    </div>
  );
}
