import { syncedSet } from "@/lib/storage";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronRight, FilePlus2, Folder, FolderOpen, FileText, Image as ImageIcon, Pin, PinOff, Search, Trash2, X } from "lucide-react";
import { ReviewGraph } from "@/components/reviews/ReviewGraph";
import {
  STATUS_META,
  createAnalysis,
  deleteAnalysis,
  fetchShotImage,
  nextAnalysisName,
  setActiveAnalysis,
  type Analysis,
} from "@/lib/analyses";
import { loadReviews, onReviewsChange, fromKey, isBlank, type PeriodReview } from "@/lib/reviews";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/lib/island-toast";
import { useSubscription } from "@/hooks/useSubscription";

type View = "graph" | "list" | "timeline";
type Sort = "date" | "name" | "status";
type Group = "date" | "status";

const PIN_KEY = "ts-analyses-pins-v1";
const NAMES_KEY = "ts-folder-names-v1";
const WIDTH_KEY = "ts-library-width-v1";
const LIB_MIN = 220, LIB_MAX = 560, LIB_DEFAULT = 320;
const VIEW_KEY = "ts-analyses-view-v1";
const TINT = "rgba(var(--tint-rgb),";

const dayText = (k: string) => fromKey(k).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const monthText = (k: string) => fromKey(k).toLocaleDateString(undefined, { month: "long", year: "numeric" });

function useThumb(a: Analysis): string | undefined {
  const first = a.shots[0];
  const [img, setImg] = useState<string | undefined>(first?.image);
  useEffect(() => {
    let alive = true;
    setImg(first?.image);
    if (first && !first.image) {
      void fetchShotImage(a.id, first.id).then((r) => {
        if (alive && r) setImg(r);
      });
    }
    return () => {
      alive = false;
    };
  }, [a.id, first?.id, first?.image]); // eslint-disable-line react-hooks/exhaustive-deps
  return img;
}

function Thumb({ a }: { a: Analysis }) {
  const img = useThumb(a);
  if (!a.shots.length) return <div className="h-11 w-[4.25rem] shrink-0 rounded-md border border-dashed border-[rgba(var(--tint-rgb),0.16)]" />;
  return img ? (
    <img src={img} alt="" loading="lazy" className="h-11 w-[4.25rem] shrink-0 rounded-md object-cover ring-1 ring-[rgba(var(--tint-rgb),0.1)]" />
  ) : (
    <div className="h-11 w-[4.25rem] shrink-0 animate-pulse rounded-md bg-[rgba(var(--tint-rgb),0.07)]" />
  );
}

function Status({ a }: { a: Analysis }) {
  const m = STATUS_META[a.status];
  return (
    <span className="inline-flex items-center gap-1.5 text-[0.75rem] text-foreground/80">
      <i className="h-1.5 w-1.5 rounded-full" style={{ background: m.color }} />
      {m.label}
    </span>
  );
}

function Switch({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div role="group" aria-label="View" className="inline-flex rounded-md border border-[rgba(var(--tint-rgb),0.1)] p-0.5">
      {(["graph", "list", "timeline"] as const).map((v) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={view === v}
          className={`rounded px-3 py-1 text-[0.78125rem] capitalize transition-colors ${view === v ? "bg-[rgba(var(--tint-rgb),0.12)] text-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          {v}
        </button>
      ))}
    </div>
  );
}

function Section({ label, count, children, open, onToggle, onRename }: { label: string; count: number; children: ReactNode; open: boolean; onToggle: () => void; onRename?: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(label);
  const commit = () => {
    setEditing(false);
    if (val.trim() !== label) onRename?.(val.trim());
  };
  return (
    <div>
      <button
        onClick={onToggle}
        onDoubleClick={onRename ? () => { setVal(label); setEditing(true); } : undefined}
        aria-expanded={open}
        title={onRename ? "Double-click to rename" : undefined}
        className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-[rgba(var(--tint-rgb),0.05)]"
      >
        <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 ${open ? "rotate-90" : ""}`} />
        {onRename && (open
          ? <FolderOpen className="h-4 w-4 shrink-0 text-foreground/70" fill="rgba(var(--tint-rgb),0.12)" strokeWidth={1.5} />
          : <Folder className="h-4 w-4 shrink-0 text-foreground/55" fill="rgba(var(--tint-rgb),0.08)" strokeWidth={1.5} />)}
        {editing ? (
          <input
            autoFocus
            value={val}
            maxLength={40}
            onChange={(e) => setVal(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={commit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") commit();
              else if (e.key === "Escape") setEditing(false);
            }}
            aria-label="Folder name"
            className="jd-label min-w-0 flex-1 rounded-sm border border-[rgba(var(--tint-rgb),0.3)] bg-transparent px-1 py-0 outline-none"
          />
        ) : (
          <span className="jd-label flex-1 truncate">{label}</span>
        )}
        <span className="metric-num text-[0.6875rem] text-muted-foreground">{count}</span>
      </button>
      {open && <div className="mb-2 ml-3 border-l border-[rgba(var(--tint-rgb),0.07)] pl-1.5">{children}</div>}
    </div>
  );
}

/** Prediction accuracy over time: the running success rate after each decided analysis (partial counts as half), with every call marked underneath. */
function AccuracyLine({ analyses }: { analyses: Analysis[] }) {
  const sub = useSubscription();
  const [hi, setHi] = useState<number | null>(null);
  const pts = useMemo(() => {
    const decided = analyses
      .filter((a) => a.status === "correct" || a.status === "incorrect" || a.status === "partial")
      .sort((a, b) => (a.day === b.day ? (a.createdAt < b.createdAt ? -1 : 1) : a.day < b.day ? -1 : 1));
    let score = 0;
    return decided.map((a, i) => {
      score += a.status === "correct" ? 1 : a.status === "partial" ? 0.5 : 0;
      return { pct: (score / (i + 1)) * 100, day: a.day, name: a.name, status: a.status };
    });
  }, [analyses]);
  if (!sub.hasProFeatures) return null;
  const W = 300, TOP = 8, PLOT = 92, STRIP = 22, H = TOP + PLOT + 6 + STRIP, PL = 2, PR = 26;
  const n = pts.length;
  const x = (i: number) => PL + (n <= 1 ? 0 : (i / (n - 1)) * (W - PL - PR));
  const y = (v: number) => TOP + (1 - v / 100) * PLOT;
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.pct).toFixed(1)}`).join("");
  const last = pts[n - 1];
  const cur = hi != null ? pts[hi] : last;
  const colour = (st: string) => (st === "correct" ? "var(--theme-metric-accent)" : st === "incorrect" ? "var(--theme-neg-accent)" : "#fbbf24");
  const mid = TOP + PLOT + 6 + STRIP / 2;
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const f = (px - PL) / (W - PL - PR);
    setHi(Math.min(n - 1, Math.max(0, Math.round(f * (n - 1)))));
  };
  return (
    <section className="mt-8" aria-label="Prediction accuracy">
      <div className="flex items-end justify-between">
        <div>
          <div className="jd-label">Prediction accuracy</div>
          <div className="mt-1 text-[0.71875rem] text-muted-foreground">{n >= 2 ? (hi != null ? `${cur.name} · ${dayText(cur.day).replace(/, \d{4}$/, "")}` : `${n} decided calls`) : "Running success rate"}</div>
        </div>
        {cur && n >= 2 && (
          <div className="metric-num text-[2.5rem] font-light leading-none tracking-[-0.04em]">
            {Math.round(cur.pct)}<span className="ml-0.5 text-[0.9375rem] opacity-55">%</span>
          </div>
        )}
      </div>
      <div className="mt-4">
        {n < 2 ? (
          <p className="rounded-xl border border-dashed border-[rgba(var(--tint-rgb),0.14)] px-4 py-7 text-center text-[0.78125rem] text-muted-foreground">Mark at least two analyses as correct, partial or incorrect to see your accuracy over time.</p>
        ) : (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full touch-none select-none overflow-visible"
            onPointerMove={onMove}
            onPointerLeave={() => setHi(null)}
            role="img"
            aria-label={`Accuracy over ${n} decided analyses, now ${Math.round(last.pct)} percent`}
          >
            {/* scale */}
            {[100, 50, 0].map((g) => (
              <g key={g}>
                <line x1={PL} x2={W - PR + 6} y1={y(g)} y2={y(g)} strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray={g === 50 ? "1 5" : undefined} strokeLinecap="round" style={{ stroke: `rgba(var(--tint-rgb), ${g === 50 ? 0.2 : 0.08})` }} />
                <text x={W} y={y(g) + 3} textAnchor="end" fontSize={8} style={{ fill: "rgba(var(--tint-rgb),0.4)", fontFamily: '"JetBrains Mono", ui-monospace, monospace' }}>{g}</text>
              </g>
            ))}
            {/* the line draws itself once */}
            <path d={line} fill="none" pathLength={1} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="acc-draw" style={{ stroke: "rgb(var(--theme-text-rgb))" }} />
            {/* every call, as the dial ticks do: up for right, down for wrong, a dot for half */}
            {pts.map((p, i) => (
              p.status === "partial"
                ? <circle key={i} cx={x(i)} cy={mid} r={1.5} style={{ fill: colour(p.status), opacity: hi == null || hi === i ? 1 : 0.35 }} />
                : <line key={i} x1={x(i)} x2={x(i)} y1={mid} y2={mid + (p.status === "correct" ? -8 : 8)} strokeWidth={2} strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{ stroke: colour(p.status), opacity: hi == null || hi === i ? 1 : 0.3 }} />
            ))}
            <line x1={PL} x2={W - PR + 6} y1={mid} y2={mid} strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ stroke: "rgba(var(--tint-rgb),0.1)" }} />
            {/* readout */}
            {hi != null && (
              <line x1={x(hi)} x2={x(hi)} y1={TOP} y2={TOP + PLOT} strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="2 3" style={{ stroke: "rgba(var(--tint-rgb),0.4)" }} />
            )}
            <circle cx={x(hi ?? n - 1)} cy={y(cur.pct)} r={hi != null ? 3.2 : 2.6} style={{ fill: "rgb(var(--bg-rgb))", stroke: "rgb(var(--theme-text-rgb))", strokeWidth: 1.4 }} />
          </svg>
        )}
      </div>
    </section>
  );
}

/** Monday-first week around today, with what was written or analysed on each day, and the latest files below. */
function WeekPanel({ analyses, reviews, onOpen }: { analyses: Analysis[]; reviews: PeriodReview[]; onOpen: (id: string) => void }) {
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = new Date();
  const mon = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i));
  const written = new Set(reviews.filter((r) => r.type === "daily" && !isBlank(r)).map((r) => r.start));
  const perDay = new Map<string, number>();
  for (const a of analyses) perDay.set(a.day, (perDay.get(a.day) ?? 0) + 1);
  const weekKeys = new Set(days.map(key));
  const nA = analyses.filter((a) => weekKeys.has(a.day)).length;
  const nR = days.filter((d) => written.has(key(d))).length;
  const recent = [...analyses].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 6);
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return (
    <aside className="hidden min-h-0 overflow-y-auto overscroll-contain pl-1 xl:block" aria-label="This week">
      <div className="flex items-baseline justify-between">
        <h3 className="text-[0.9375rem] font-semibold tracking-tight">This week</h3>
        <span className="text-[0.71875rem] text-muted-foreground">{fmt(days[0])} – {fmt(days[6])}</span>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1.5">
        {days.map((d) => {
          const k = key(d);
          const isToday = k === key(today);
          const n = perDay.get(k) ?? 0;
          return (
            <div key={k} className={`flex flex-col items-center rounded-lg border py-2 ${isToday ? "border-[rgba(var(--tint-rgb),0.45)] bg-[rgba(var(--tint-rgb),0.06)]" : "border-[rgba(var(--tint-rgb),0.08)]"}`}>
              <span className="text-[0.625rem] text-muted-foreground">{d.toLocaleDateString(undefined, { weekday: "short" })}</span>
              <span className="metric-num mt-0.5 text-[0.9375rem] font-semibold">{d.getDate()}</span>
              <span className="mt-1.5 flex h-1.5 gap-0.5" aria-hidden>
                                {n > 0 && <i className="h-1.5 w-1.5 rounded-sm bg-foreground/40" />}
              </span>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[0.78125rem] text-muted-foreground">{nA} {nA === 1 ? "analysis" : "analyses"} this week</p>

      <div className="mt-7 flex items-baseline justify-between">
        <h3 className="text-[0.9375rem] font-semibold tracking-tight">Recent</h3>
      </div>
      <ul className="mt-2 divide-y divide-[rgba(var(--tint-rgb),0.06)] rounded-xl border border-[rgba(var(--tint-rgb),0.08)]">
        {recent.length === 0 && <li className="px-3.5 py-3 text-[0.78125rem] text-muted-foreground">Nothing yet. Create your first analysis from the library.</li>}
        {recent.map((a) => (
          <li key={a.id}>
            <button onClick={() => onOpen(a.id)} className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-[rgba(var(--tint-rgb),0.05)]">
              <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.8125rem]">{a.name}</span>
                <span className="block text-[0.6875rem] text-muted-foreground">{dayText(a.day)}</span>
              </span>
              <span className="metric-num text-[0.71875rem] text-muted-foreground">{a.shots.length}</span>
            </button>
          </li>
        ))}
      </ul>
      <AccuracyLine analyses={analyses} />
    </aside>
  );
}

export function AnalysesWorkspace({ analyses, onOpen, note }: { analyses: Analysis[]; onOpen: (id: string) => void; note?: ReactNode }) {
  const [view, setViewState] = useState<View>(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY);
      return v === "list" || v === "timeline" ? v : "graph";
    } catch { return "graph"; }
  });
  const setView = (v: View) => {
    setViewState(v);
    try { syncedSet(VIEW_KEY, v); } catch { /* ignore */ }
  };

  const [reviews, setReviews] = useState<PeriodReview[]>([]);
  useEffect(() => {
    const s = () => setReviews(loadReviews());
    s();
    return onReviewsChange(s);
  }, []);

  const [pins, setPins] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(PIN_KEY) || "[]"); } catch { return []; }
  });
  const togglePin = (id: string) =>
    setPins((p) => {
      const next = p.includes(id) ? p.filter((x) => x !== id) : [...p, id];
      try { syncedSet(PIN_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });

  const [names, setNames] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem(NAMES_KEY) || "{}"); } catch { return {}; }
  });
  const renameFolder = (key: string, v: string) =>
    setNames((m) => {
      const next = { ...m };
      if (v) next[key] = v;
      else delete next[key];
      try { syncedSet(NAMES_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });

  // The library's width: drag the divider, double-click it to reset. Remembered on this device.
  const [libW, setLibW] = useState<number>(() => {
    try { const v = Number(localStorage.getItem(WIDTH_KEY)); return v >= LIB_MIN && v <= LIB_MAX ? v : LIB_DEFAULT; } catch { return LIB_DEFAULT; }
  });
  const saveW = (w: number) => { try { localStorage.setItem(WIDTH_KEY, String(Math.round(w))); } catch { /* ignore */ } };
  // The workspace takes exactly the room left under it: measured, not guessed, so no gap stays at the bottom.
  const wsRef = useRef<HTMLDivElement | null>(null);
  const [wsH, setWsH] = useState<number | null>(null);
  useEffect(() => {
    const measure = () => {
      const el = wsRef.current;
      if (!el) return;
      if (window.innerWidth < 1024) { setWsH(null); return; }
      const top = el.getBoundingClientRect().top;
      setWsH(Math.max(420, Math.floor(window.innerHeight - top - 10)));
    };
    measure();
    const t1 = window.setTimeout(measure, 150);
    const t2 = window.setTimeout(measure, 700);
    window.addEventListener("resize", measure);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); window.removeEventListener("resize", measure); };
  }, []);
  const [resizing, setResizing] = useState(false);
  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX, w0 = libW;
    let last = w0;
    setResizing(true);
    const move = (ev: PointerEvent) => { last = Math.min(LIB_MAX, Math.max(LIB_MIN, w0 + ev.clientX - x0)); setLibW(last); };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      setResizing(false);
      saveW(last);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("date");
  const [group, setGroup] = useState<Group>("date");
  const [shut, setShut] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ id: string | null; n: number }>({ id: null, n: 0 });
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState<Analysis | null>(null);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () => analyses.filter((a) => !q || `${a.name} ${a.notes} ${a.result} ${a.bias ?? ""} ${STATUS_META[a.status].label}`.toLowerCase().includes(q)),
    [analyses, q],
  );
  const sorted = useMemo(() => {
    const l = [...filtered];
    if (sort === "name") l.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === "status") l.sort((a, b) => a.status.localeCompare(b.status) || (a.day < b.day ? 1 : -1));
    else l.sort((a, b) => (a.day === b.day ? (a.updatedAt < b.updatedAt ? 1 : -1) : a.day < b.day ? 1 : -1));
    return l;
  }, [filtered, sort]);
  const pinned = useMemo(() => sorted.filter((a) => pins.includes(a.id)), [sorted, pins]);
  const recent = useMemo(() => (q || analyses.length < 6 ? [] : [...analyses].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 4)), [analyses, q]);
  const groups = useMemo(() => {
    const m = new Map<string, Analysis[]>();
    for (const a of sorted) {
      const k = group === "status" ? STATUS_META[a.status].label : monthText(a.day);
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    return [...m.entries()];
  }, [sorted, group]);

  const create = async () => {
    const a = await createAnalysis({ name: name.trim() || nextAnalysisName() });
    setActiveAnalysis(a.id);
    setNaming(false);
    setName("");
    onOpen(a.id);
  };
  const remove = async () => {
    if (!confirm) return;
    const a = confirm;
    setConfirm(null);
    try {
      await deleteAnalysis(a.id);
      setSelected((s) => (s && (s === `a:${a.id}` || s.startsWith(`s:${a.id}:`)) ? null : s));
      toast.success(`Deleted “${a.name}”.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete the analysis.");
    }
  };

  const pick = (nodeId: string, analysisId: string) => {
    if (view === "graph") {
      setSelected(nodeId);
      setFocus((f) => ({ id: nodeId, n: f.n + 1 }));
    } else onOpen(analysisId);
  };

  const row = (a: Analysis) => {
    const nid = `a:${a.id}`;
    const on = selected === nid;
    const open = expanded.has(a.id);
    const pinnedNow = pins.includes(a.id);
    return (
      <li key={a.id}>
        <div className={`group flex items-center rounded-md transition-colors ${on ? "bg-[rgba(var(--tint-rgb),0.1)]" : "hover:bg-[rgba(var(--tint-rgb),0.05)]"}`}>
          <button
            onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; })}
            disabled={a.shots.length === 0}
            aria-label={open ? "Hide screenshots" : "Show screenshots"}
            className="grid h-7 w-5 shrink-0 place-items-center text-muted-foreground disabled:opacity-0"
          >
            <ChevronRight className={`h-3 w-3 transition-transform duration-200 ${open ? "rotate-90" : ""}`} />
          </button>
          <button onClick={() => pick(nid, a.id)} aria-current={on ? "true" : undefined} title={a.name} className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pr-1 text-left">
            <FileText className={`h-3.5 w-3.5 shrink-0 ${on ? "text-foreground" : "text-muted-foreground"}`} strokeWidth={1.6} />
            <span className={`min-w-0 flex-1 truncate text-[0.78125rem] ${on ? "text-foreground" : "text-foreground/80"}`}>{a.name}</span>
            <span className="metric-num shrink-0 text-[0.6875rem] text-muted-foreground group-hover:hidden">{a.shots.length || ""}</span>
          </button>
          <span className="mr-1 hidden shrink-0 items-center group-focus-within:flex group-hover:flex">
            <button onClick={() => togglePin(a.id)} title={pinnedNow ? "Unpin" : "Pin"} aria-label={pinnedNow ? "Unpin" : "Pin"} className="grid h-6 w-6 place-items-center rounded text-muted-foreground transition-colors hover:text-foreground">
              {pinnedNow ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
            </button>
            <button onClick={() => onOpen(a.id)} title="Open" aria-label="Open analysis" className="grid h-6 w-6 place-items-center rounded text-muted-foreground transition-colors hover:text-foreground">
              <ArrowUpRight className="h-3 w-3" />
            </button>
            <button onClick={() => setConfirm(a)} title="Delete" aria-label="Delete analysis" className="grid h-6 w-6 place-items-center rounded text-muted-foreground transition-colors hover:text-[var(--theme-neg-accent)]">
              <Trash2 className="h-3 w-3" />
            </button>
          </span>
        </div>
        {open && (
          <ul className="ml-5 border-l border-[rgba(var(--tint-rgb),0.07)] pl-1.5">
            {a.shots.map((s, i) => {
              const sid = `s:${a.id}:${s.id}`;
              const sOn = selected === sid;
              return (
                <li key={s.id}>
                  <button onClick={() => pick(sid, a.id)} title={s.caption || `Screenshot ${i + 1}`} className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[0.75rem] transition-colors ${sOn ? "bg-[rgba(var(--tint-rgb),0.1)] text-foreground" : "text-muted-foreground hover:bg-[rgba(var(--tint-rgb),0.05)] hover:text-foreground"}`}>
                    <ImageIcon className="h-3 w-3 shrink-0" strokeWidth={1.6} />
                    <span className="min-w-0 truncate">{s.caption || `Screenshot ${i + 1}`}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </li>
    );
  };

  const toggleShut = (k: string) => setShut((s) => ({ ...s, [k]: !s[k] }));

  const explorer = (
    <aside className="min-w-0 pr-1 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain" aria-label="Library">
      <div className="mb-3 flex items-center justify-between px-1.5">
        <span className="jd-label">Library</span>
        <button onClick={() => setNaming(true)} title="New analysis" aria-label="New analysis" className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-[rgba(var(--tint-rgb),0.07)] hover:text-foreground">
          <FilePlus2 className="h-3.5 w-3.5" />
        </button>
      </div>
      {naming && (
        <div className="mb-3 flex items-center gap-1 px-1">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void create();
              if (e.key === "Escape") setNaming(false);
            }}
            placeholder={nextAnalysisName()}
            aria-label="Analysis name"
            className="h-8 min-w-0 flex-1 rounded-md border border-[rgba(var(--tint-rgb),0.2)] bg-transparent px-2.5 text-[0.78125rem] outline-none focus:border-[rgba(var(--tint-rgb),0.45)]"
          />
          <button onClick={() => void create()} className="h-8 rounded-md border border-[rgba(var(--tint-rgb),0.2)] px-2.5 text-[0.78125rem] hover:bg-[rgba(var(--tint-rgb),0.07)]">Create</button>
          <button onClick={() => setNaming(false)} aria-label="Cancel" className="grid h-8 w-7 place-items-center text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      <div className="relative mb-2 px-1">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search files…"
          aria-label="Search files"
          className="h-8 w-full rounded-md border border-[rgba(var(--tint-rgb),0.1)] bg-transparent pl-8 pr-2 text-[0.78125rem] outline-none transition-colors placeholder:text-muted-foreground focus:border-[rgba(var(--tint-rgb),0.35)]"
        />
      </div>
      <div className="mb-3 flex items-center gap-1 px-1 text-[0.71875rem] text-muted-foreground">
        <select value={group} onChange={(e) => setGroup(e.target.value as Group)} aria-label="Group by" className="h-7 flex-1 rounded-md border border-[rgba(var(--tint-rgb),0.1)] bg-transparent px-1.5 outline-none hover:text-foreground">
          <option value="date">By month</option>
          <option value="status">By status</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by" className="h-7 flex-1 rounded-md border border-[rgba(var(--tint-rgb),0.1)] bg-transparent px-1.5 outline-none hover:text-foreground">
          <option value="date">Newest</option>
          <option value="name">Name</option>
          <option value="status">Status</option>
        </select>
      </div>

      {analyses.length === 0 ? (
        <p className="px-2 text-[0.78125rem] leading-relaxed text-muted-foreground">No files yet. Create an analysis, then add screenshots to it here or from the Whiteboard.</p>
      ) : filtered.length === 0 ? (
        <p className="px-2 text-[0.78125rem] text-muted-foreground">Nothing matches “{query}”.</p>
      ) : (
        <div className="space-y-0.5">
          {pinned.length > 0 && (
            <Section label="Pinned" count={pinned.length} open={!shut["Pinned"]} onToggle={() => toggleShut("Pinned")}>
              <ul>{pinned.map(row)}</ul>
            </Section>
          )}
          {recent.length > 0 && (
            <Section label="Recent" count={recent.length} open={!shut["Recent"]} onToggle={() => toggleShut("Recent")}>
              <ul>{recent.map(row)}</ul>
            </Section>
          )}
          {groups.map(([label, items]) => (
            <Section key={label} label={names[label] ?? label} count={items.length} open={!shut[label]} onToggle={() => toggleShut(label)} onRename={(v) => renameFolder(label, v)}>
              <ul>{items.map(row)}</ul>
            </Section>
          ))}
        </div>
      )}
    </aside>
  );

  /* ---------- list + timeline ---------- */
  const fileRow = (a: Analysis) => (
    <li key={a.id}>
      <button onClick={() => onOpen(a.id)} className="group grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-3 border-b border-[rgba(var(--tint-rgb),0.06)] px-3 py-3 text-left transition-colors hover:bg-[rgba(var(--tint-rgb),0.04)] md:grid-cols-[auto_minmax(0,1fr)_7.5rem_5.625rem_3.75rem]">
        <Thumb a={a} />
        <span className="min-w-0">
          <span className="block truncate text-[0.875rem] font-medium tracking-tight" title={a.name}>{a.name}</span>
          <span className="block text-[0.71875rem] text-muted-foreground md:hidden">{dayText(a.day)} · {a.shots.length} shots</span>
        </span>
        <span className="hidden md:block"><Status a={a} /></span>
        <span className="hidden text-[0.75rem] text-muted-foreground md:block">{a.bias ?? "—"}</span>
        <span className="metric-num hidden text-right text-[0.75rem] text-muted-foreground md:block">{a.shots.length}</span>
      </button>
    </li>
  );

  const listView = (
    <div className="min-w-0">
      {sorted.length === 0 ? (
        <p className="py-14 text-center text-[0.8125rem] text-muted-foreground">{analyses.length === 0 ? "No analyses yet." : "Nothing matches the search."}</p>
      ) : (
        <>
          <div className="hidden grid-cols-[auto_minmax(0,1fr)_7.5rem_5.625rem_3.75rem] gap-3 border-b border-[rgba(var(--tint-rgb),0.08)] px-3 pb-2 md:grid">
            <span className="w-[4.25rem]" />
            <span className="jd-label">Name</span>
            <span className="jd-label">Status</span>
            <span className="jd-label">Bias</span>
            <span className="jd-label text-right">Shots</span>
          </div>
          <ul>{sorted.map(fileRow)}</ul>
        </>
      )}
    </div>
  );

  const timelineView = useMemo(() => {
    const days = new Map<string, Analysis[]>();
    for (const a of sorted) days.set(a.day, [...(days.get(a.day) ?? []), a]);
    const keys = [...days.keys()].sort().reverse();
    const written = new Set(reviews.filter((r) => r.type === "daily" && !isBlank(r)).map((r) => r.start));
    return (
      <div className="min-w-0">
        {keys.length === 0 ? (
          <p className="py-14 text-center text-[0.8125rem] text-muted-foreground">{analyses.length === 0 ? "No analyses yet." : "Nothing matches the search."}</p>
        ) : (
          <ol className="relative ml-1.5 border-l border-[rgba(var(--tint-rgb),0.1)] pl-6">
            {keys.map((k) => (
              <li key={k} className="relative pb-7">
                <span className="absolute -left-[1.8125rem] top-1.5 h-2 w-2 rounded-full" style={{ background: written.has(k) ? "var(--theme-metric-accent)" : `${TINT}0.3)` }} />
                <div className="mb-1 flex items-baseline gap-3">
                  <span className="text-[0.875rem] font-medium">{dayText(k)}</span>
                  {written.has(k) && <span className="jd-label !text-[0.59375rem]">Review written</span>}
                </div>
                <ul>{days.get(k)!.map(fileRow)}</ul>
              </li>
            ))}
          </ol>
        )}
      </div>
    );
  }, [sorted, reviews, analyses.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={wsRef} style={{ ["--lib-w" as string]: `${libW}px`, ...(wsH ? { ["--ws-h" as string]: `${wsH}px` } : {}) }} className={`jd-neutral relative grid gap-5 lg:h-[var(--ws-h,calc(100dvh-9.25rem))] lg:min-h-[26.25rem] lg:grid-rows-1 ${view !== "graph" || !selected ? "lg:grid-cols-[var(--lib-w)_minmax(0,1fr)] xl:grid-cols-[var(--lib-w)_minmax(0,1fr)_18.75rem]" : "lg:grid-cols-[var(--lib-w)_minmax(0,1fr)]"}`}>
      {explorer}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize library"
        aria-valuemin={LIB_MIN}
        aria-valuemax={LIB_MAX}
        aria-valuenow={libW}
        tabIndex={0}
        onPointerDown={startResize}
        onDoubleClick={() => { setLibW(LIB_DEFAULT); saveW(LIB_DEFAULT); }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          const w = Math.min(LIB_MAX, Math.max(LIB_MIN, libW + (e.key === "ArrowRight" ? 24 : -24)));
          setLibW(w);
          saveW(w);
        }}
        style={{ left: "calc(var(--lib-w) + 0.625rem)" }}
        className="group absolute bottom-0 top-0 z-20 hidden w-3 -translate-x-1/2 cursor-col-resize touch-none outline-none lg:block"
      >
        <i className={`absolute inset-y-2 left-1/2 w-px -translate-x-1/2 rounded-full transition-[background,width] duration-200 ${resizing ? "w-[2px] bg-foreground/70" : "bg-[rgba(var(--tint-rgb),0.12)] group-hover:w-[2px] group-hover:bg-foreground/45 group-focus-visible:bg-foreground/60"}`} />
        <i className={`absolute left-1/2 top-1/2 h-9 w-[0.3125rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/50 transition-opacity duration-200 ${resizing ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"}`} />
      </div>
      <div className={`min-w-0 ${view === "graph" ? "lg:h-full lg:min-h-0" : "space-y-3 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain"}`}>
        {view === "graph" ? (
          <>
          <ReviewGraph
            reviews={reviews}
            kinds={["analysis", "shot"]}
            lead={<Switch view={view} onChange={setView} />}
            selected={selected}
            onSelect={setSelected}
            focusId={focus.id}
            focusNonce={focus.n}
            onOpenReview={() => { /* reviews open from the Journal tab */ }}
            onOpenAnalysis={onOpen}
            emptyTitle="No connections yet"
            emptyText="Your trading knowledge will begin to take shape as you add analyses and screenshots. Create your first one from the library."
            fill
          />
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(var(--tint-rgb),0.08)] pb-3">
              <Switch view={view} onChange={setView} />
              <span className="metric-num text-[0.71875rem] text-muted-foreground">{sorted.length} {sorted.length === 1 ? "file" : "files"}</span>
            </div>
            {view === "list" ? listView : timelineView}
          </>
        )}
        {note}
      </div>
      {(view !== "graph" || !selected) && <WeekPanel analyses={analyses} reviews={reviews} onOpen={onOpen} />}

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this analysis?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-semibold text-foreground">{confirm?.name}</span> and its {confirm?.shots.length ?? 0} screenshot{confirm?.shots.length === 1 ? "" : "s"} will be removed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void remove()} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
