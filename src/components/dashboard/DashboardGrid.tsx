import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, GripVertical, Maximize2, Minimize2, Plus, RotateCcw, X } from "lucide-react";

export type WidgetSize = "half" | "full";

export interface WidgetMeta {
  id: string;
  title: string;
  /** Width the widget starts with. */
  size: WidgetSize;
  /** Widgets that only make sense at full width can't be resized. */
  locked?: boolean;
  hint?: string;
}

interface Layout {
  order: string[];
  hidden: string[];
  size: Record<string, WidgetSize>;
}

const KEY = "ts:dash-layout-v1";

function defaults(metas: WidgetMeta[]): Layout {
  return {
    order: metas.map((m) => m.id),
    hidden: [],
    size: Object.fromEntries(metas.map((m) => [m.id, m.size])),
  };
}

/** Merge what was saved with the current widget list (new widgets appear, removed ones vanish). */
function reconcile(saved: Partial<Layout> | null, metas: WidgetMeta[]): Layout {
  const base = defaults(metas);
  if (!saved) return base;
  const ids = new Set(metas.map((m) => m.id));
  const order = [
    ...(Array.isArray(saved.order) ? saved.order.filter((id) => ids.has(id)) : []),
  ];
  for (const m of metas) if (!order.includes(m.id)) order.push(m.id);
  const hidden = Array.isArray(saved.hidden) ? saved.hidden.filter((id) => ids.has(id)) : [];
  const size = { ...base.size };
  if (saved.size && typeof saved.size === "object") {
    for (const m of metas) {
      const s = (saved.size as Record<string, unknown>)[m.id];
      if (!m.locked && (s === "half" || s === "full")) size[m.id] = s;
    }
  }
  return { order, hidden, size };
}

function load(metas: WidgetMeta[]): Layout {
  try {
    const raw = localStorage.getItem(KEY);
    return reconcile(raw ? (JSON.parse(raw) as Partial<Layout>) : null, metas);
  } catch {
    return defaults(metas);
  }
}

/**
 * Dashboard widget grid. Two columns on large screens (widgets are half or full width), one on small ones.
 * In edit mode widgets can be dragged / nudged, resized, hidden, and hidden ones can be added back.
 */
export function DashboardGrid({
  metas,
  nodes,
  editing,
  onDone,
}: {
  metas: WidgetMeta[];
  nodes: Record<string, ReactNode>;
  editing: boolean;
  onDone: () => void;
}) {
  const [layout, setLayout] = useState<Layout>(() => defaults(metas));
  const [ready, setReady] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const metaById = useMemo(() => new Map(metas.map((m) => [m.id, m])), [metas]);

  useEffect(() => {
    setLayout(load(metas));
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(layout));
    } catch {
      /* storage unavailable — layout just won't persist */
    }
  }, [layout, ready]);

  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDone();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, onDone]);

  const visible = layout.order.filter((id) => !layout.hidden.includes(id));
  const hiddenIds = layout.order.filter((id) => layout.hidden.includes(id));

  const moveTo = useCallback((id: string, targetId: string) => {
    setLayout((l) => {
      if (id === targetId) return l;
      const order = l.order.filter((x) => x !== id);
      const at = order.indexOf(targetId);
      const from = l.order.indexOf(id);
      const to = l.order.indexOf(targetId);
      order.splice(from < to ? at + 1 : at, 0, id);
      return { ...l, order };
    });
  }, []);

  const nudge = useCallback((id: string, dir: -1 | 1) => {
    setLayout((l) => {
      const vis = l.order.filter((x) => !l.hidden.includes(x));
      const i = vis.indexOf(id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= vis.length) return l;
      const order = [...l.order];
      const a = order.indexOf(vis[i]);
      const b = order.indexOf(vis[j]);
      [order[a], order[b]] = [order[b], order[a]];
      return { ...l, order };
    });
  }, []);

  const toggleSize = (id: string) =>
    setLayout((l) => ({ ...l, size: { ...l.size, [id]: l.size[id] === "half" ? "full" : "half" } }));
  const hide = (id: string) => setLayout((l) => ({ ...l, hidden: [...l.hidden, id] }));
  const show = (id: string) =>
    setLayout((l) => ({
      ...l,
      hidden: l.hidden.filter((x) => x !== id),
      // a re-added widget goes to the top of the list so it's easy to find
      order: [id, ...l.order.filter((x) => x !== id)],
    }));
  const reset = () => setLayout(defaults(metas));

  const gridRef = useRef<HTMLDivElement>(null);

  return (
    <div className={`dl ${editing ? "is-editing" : ""}`}>
      {editing && (
        <div className="dl-bar" role="region" aria-label="Customize dashboard">
          <div className="dl-bar-top">
            <div className="dl-bar-text">
              <strong>Customize dashboard</strong>
              <span>Drag widgets to reorder, resize or hide them. Changes save automatically.</span>
            </div>
            <div className="dl-bar-actions">
              <button type="button" className="dl-btn" onClick={reset}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
              <button type="button" className="dl-btn is-primary" onClick={onDone}>
                <Check className="h-3.5 w-3.5" /> Done
              </button>
            </div>
          </div>
          {hiddenIds.length > 0 && (
            <div className="dl-tray">
              <span className="dl-tray-label">Add widget</span>
              {hiddenIds.map((id) => (
                <button key={id} type="button" className="dl-chip" onClick={() => show(id)}>
                  <Plus className="h-3 w-3" /> {metaById.get(id)?.title}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div ref={gridRef} className="dl-grid">
        {visible.map((id, i) => {
          const meta = metaById.get(id);
          if (!meta) return null;
          const size = meta.locked ? meta.size : layout.size[id] ?? meta.size;
          return (
            <div
              key={id}
              className={`dl-w ${dragId === id ? "is-dragging" : ""} ${overId === id && dragId && dragId !== id ? "is-over" : ""}`}
              data-size={size}
              draggable={editing}
              onDragStart={(e) => {
                if (!editing) return;
                setDragId(id);
                e.dataTransfer.effectAllowed = "move";
                try {
                  e.dataTransfer.setData("text/plain", id);
                } catch {
                  /* some browsers throw */
                }
              }}
              onDragOver={(e) => {
                if (!editing || !dragId) return;
                e.preventDefault();
                if (overId !== id) setOverId(id);
              }}
              onDrop={(e) => {
                if (!editing || !dragId) return;
                e.preventDefault();
                moveTo(dragId, id);
                setDragId(null);
                setOverId(null);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverId(null);
              }}
            >
              <div className="dl-body">{nodes[id]}</div>
              {editing && (
                <>
                  <div className="dl-ctl">
                    <span className="dl-grip" aria-hidden title="Drag to move">
                      <GripVertical className="h-4 w-4" />
                    </span>
                    <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => nudge(id, -1)}>
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" aria-label="Move down" disabled={i === visible.length - 1} onClick={() => nudge(id, 1)}>
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    {!meta.locked && (
                      <button
                        type="button"
                        className="dl-size"
                        aria-label={size === "half" ? "Make full width" : "Make half width"}
                        title={size === "half" ? "Make full width" : "Make half width"}
                        onClick={() => toggleSize(id)}
                      >
                        {size === "half" ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
                      </button>
                    )}
                    <button type="button" className="dl-x" aria-label={`Hide ${meta.title}`} onClick={() => hide(id)}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {visible.length === 0 && (
        <div className="dl-empty">
          <p>Your dashboard is empty.</p>
          <p>Use “Customize” to add widgets back.</p>
        </div>
      )}
    </div>
  );
}
