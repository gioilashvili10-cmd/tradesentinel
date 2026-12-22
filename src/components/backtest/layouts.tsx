export type LayoutId = string;

/** A cell: [col, row, colSpan, rowSpan] on the layout's track grid. */
export type Cell = [number, number, number, number];

export interface LayoutDef {
  id: LayoutId;
  count: number;
  /** default track sizes (relative) */
  colsF: number[];
  rowsF: number[];
  cells: Cell[];
}

const eq = (n: number) => Array.from({ length: n }, () => 1);
const L = (id: string, colsF: number[], rowsF: number[], cells: Cell[]): LayoutDef => ({ id, count: cells.length, colsF, rowsF, cells });
const cols = (n: number): Cell[] => Array.from({ length: n }, (_, i) => [i, 0, 1, 1] as Cell);
const rows = (n: number): Cell[] => Array.from({ length: n }, (_, i) => [0, i, 1, 1] as Cell);

export const LAYOUTS: LayoutDef[] = [
  L("1", [1], [1], [[0, 0, 1, 1]]),
  // 2
  L("2c", eq(2), [1], cols(2)),
  L("2r", [1], eq(2), rows(2)),
  // 3
  L("3c", eq(3), [1], cols(3)),
  L("3r", [1], eq(3), rows(3)),
  L("3a", [2, 1], eq(2), [[0, 0, 1, 2], [1, 0, 1, 1], [1, 1, 1, 1]]),
  L("3b", [1, 2], eq(2), [[0, 0, 1, 1], [0, 1, 1, 1], [1, 0, 1, 2]]),
  L("3d", eq(2), [2, 1], [[0, 0, 2, 1], [0, 1, 1, 1], [1, 1, 1, 1]]),
  L("3e", eq(2), [1, 2], [[0, 0, 1, 1], [1, 0, 1, 1], [0, 1, 2, 1]]),
  // 4
  L("4", eq(2), eq(2), [[0, 0, 1, 1], [1, 0, 1, 1], [0, 1, 1, 1], [1, 1, 1, 1]]),
  L("4r", [1], eq(4), rows(4)),
  L("4c", eq(4), [1], cols(4)),
  L("4a", [2, 1], eq(3), [[0, 0, 1, 3], [1, 0, 1, 1], [1, 1, 1, 1], [1, 2, 1, 1]]),
  L("4b", [1, 2], eq(3), [[0, 0, 1, 1], [0, 1, 1, 1], [0, 2, 1, 1], [1, 0, 1, 3]]),
  L("4d", eq(3), [2, 1], [[0, 0, 3, 1], [0, 1, 1, 1], [1, 1, 1, 1], [2, 1, 1, 1]]),
  L("4e", eq(3), [1, 2], [[0, 0, 1, 1], [1, 0, 1, 1], [2, 0, 1, 1], [0, 1, 3, 1]]),
  L("4f", eq(3), eq(2), [[0, 0, 1, 2], [1, 0, 1, 1], [1, 1, 1, 1], [2, 0, 1, 2]]),
  L("4g", eq(3), eq(2), [[0, 0, 2, 1], [2, 0, 1, 1], [0, 1, 1, 1], [1, 1, 2, 1]]),
  L("4h", eq(2), [1, 1, 1], [[0, 0, 2, 1], [0, 1, 1, 2], [1, 1, 1, 1], [1, 2, 1, 1]]),
  // 5
  L("5r", [1], eq(5), rows(5)),
  L("5c", eq(5), [1], cols(5)),
  L("5a", eq(6), eq(2), [[0, 0, 3, 1], [3, 0, 3, 1], [0, 1, 2, 1], [2, 1, 2, 1], [4, 1, 2, 1]]),
  L("5b", eq(6), eq(2), [[0, 0, 2, 1], [2, 0, 2, 1], [4, 0, 2, 1], [0, 1, 3, 1], [3, 1, 3, 1]]),
  L("5d", [2, 1], eq(4), [[0, 0, 1, 4], [1, 0, 1, 1], [1, 1, 1, 1], [1, 2, 1, 1], [1, 3, 1, 1]]),
  L("5e", [1, 2], eq(4), [[0, 0, 1, 1], [0, 1, 1, 1], [0, 2, 1, 1], [0, 3, 1, 1], [1, 0, 1, 4]]),
  L("5f", eq(4), [2, 1], [[0, 0, 4, 1], [0, 1, 1, 1], [1, 1, 1, 1], [2, 1, 1, 1], [3, 1, 1, 1]]),
  L("5g", eq(4), [1, 2], [[0, 0, 1, 1], [1, 0, 1, 1], [2, 0, 1, 1], [3, 0, 1, 1], [0, 1, 4, 1]]),
  L("5h", [2, 1, 1], eq(2), [[0, 0, 1, 2], [1, 0, 1, 1], [2, 0, 1, 1], [1, 1, 1, 1], [2, 1, 1, 1]]),
  L("5i", [1, 1, 2], eq(2), [[0, 0, 1, 1], [1, 0, 1, 1], [0, 1, 1, 1], [1, 1, 1, 1], [2, 0, 1, 2]]),
];

export const layoutOf = (id: LayoutId) => LAYOUTS.find((l) => l.id === id) ?? LAYOUTS[0];

/** Divider segments for a layout: where a track boundary is not crossed by a spanning cell. */
export function dividerSegments(l: LayoutDef, axis: "c" | "r"): { i: number; from: number; to: number }[] {
  const nTracks = axis === "c" ? l.colsF.length : l.rowsF.length;
  const nCross = axis === "c" ? l.rowsF.length : l.colsF.length;
  const out: { i: number; from: number; to: number }[] = [];
  for (let i = 0; i < nTracks - 1; i++) {
    let start = -1;
    for (let k = 0; k <= nCross; k++) {
      const crossed = k < nCross && l.cells.some(([c, r, cs, rs]) => {
        const a = axis === "c" ? c : r, as = axis === "c" ? cs : rs, b = axis === "c" ? r : c, bs = axis === "c" ? rs : cs;
        return a <= i && a + as > i + 1 && b <= k && b + bs > k;
      });
      if (k < nCross && !crossed) { if (start < 0) start = k; }
      else if (start >= 0) { out.push({ i, from: start, to: k }); start = -1; }
    }
  }
  return out;
}

export function LayoutIcon({ id, size = 24 }: { id: LayoutId; size?: number }) {
  const l = layoutOf(id);
  const tc = l.colsF.reduce((a, b) => a + b, 0), tr = l.rowsF.reduce((a, b) => a + b, 0);
  const pre = (a: number[], n: number) => a.slice(0, n).reduce((x, y) => x + y, 0);
  return (
    <svg width={size} height={(size * 14) / 20} viewBox="0 0 20 14" fill="none" aria-hidden="true">
      {l.cells.map(([c, r, cs, rs], i) => {
        const x = 1 + (pre(l.colsF, c) / tc) * 18, w = (l.colsF.slice(c, c + cs).reduce((a, b) => a + b, 0) / tc) * 18;
        const y = 1 + (pre(l.rowsF, r) / tr) * 12, h = (l.rowsF.slice(r, r + rs).reduce((a, b) => a + b, 0) / tr) * 12;
        return <rect key={i} x={x + 0.6} y={y + 0.6} width={Math.max(1, w - 1.2)} height={Math.max(1, h - 1.2)} rx="1" stroke="currentColor" strokeWidth="1.1" />;
      })}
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
      <span className="text-[0.8125rem]">{label}</span>
      <button type="button" role="switch" aria-checked={sync[k]} aria-label={`Sync ${label}`} onClick={() => onSync({ ...sync, [k]: !sync[k] })}
        style={{ position: "relative", width: 40, height: 22, borderRadius: 999, border: "1px solid rgba(255,255,255,.25)", background: sync[k] ? "rgba(255,255,255,.3)" : "rgba(255,255,255,.06)", transition: "background .15s" }}>
        <span style={{ position: "absolute", top: 2, left: sync[k] ? 20 : 2, width: 16, height: 16, borderRadius: 999, background: "#fff", transition: "left .15s" }} />
      </button>
    </div>
  );
  return (
    <div style={{ width: "min(26.875rem, 92vw)" }}>
      <div className="p-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <div key={n} className="flex items-center gap-2 border-b border-white/[0.06] py-1.5 last:border-b-0">
            <span className="w-4 shrink-0 text-center text-[0.75rem] text-muted-foreground">{n}</span>
            <div className="flex flex-wrap gap-1">
              {LAYOUTS.filter((l) => l.count === n).map((l) => (
                <button key={l.id} type="button" aria-label={`${l.count} chart layout ${l.id}`} aria-pressed={layout === l.id} onClick={() => onLayout(l.id)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg transition-colors"
                  style={{ background: layout === l.id ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.04)", color: layout === l.id ? "#fff" : "rgba(255,255,255,.6)" }}>
                  <LayoutIcon id={l.id} size={22} />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 border-t border-white/[0.08] px-2 pt-3">
        <div className="mb-1 text-[0.6875rem] uppercase tracking-[0.14em] text-muted-foreground">Sync charts</div>
        <Toggle k="symbol" label="Symbol" />
        <Toggle k="interval" label="Interval" />
        <Toggle k="crosshair" label="Crosshair" />
      </div>
    </div>
  );
}
