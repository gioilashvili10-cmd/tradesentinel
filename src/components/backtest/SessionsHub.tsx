import { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, ChevronDown, FlaskConical, Pencil, Play, Plus, Settings, Trash2, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { computeStats } from "@/lib/backtest/engine";
import type { SessionRec } from "@/lib/backtest/sessions";
import { SessionAnalytics } from "@/components/backtest/SessionAnalytics";

const DAY = 86_400_000;
const money = (n: number, signed = false) =>
  `${n < 0 ? "-" : signed && n > 0 ? "+" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dShort = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

interface Props {
  recs: SessionRec[];
  nameOf: (rec: SessionRec, symbol: string) => string;
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string, patch: { name: string; strategy: string }) => void;
  /** Session to preselect (e.g. the one just left). */
  focusId?: string | null;
}

/** Equity curve of the closed trades, as an SVG path scaled to a 0..W × 0..H box (y grows downward). */
function equityPath(closed: SessionRec["state"]["closed"], start: number, W: number, H: number) {
  const pts = [...closed].sort((a, b) => a.closedAt - b.closedAt);
  const ys = [start];
  for (const t of pts) ys.push(ys[ys.length - 1] + t.net);
  const lo = Math.min(...ys, start);
  const hi = Math.max(...ys, start);
  const span = Math.max(1e-6, hi - lo);
  const pad = 10;
  const X = (i: number) => (ys.length === 1 ? 0 : (i / (ys.length - 1)) * W);
  const Y = (v: number) => pad + (1 - (v - lo) / span) * (H - pad * 2);
  const line = ys.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${W} ${H} L0 ${H} Z`;
  return { line, area, base: Y(start), endY: Y(ys[ys.length - 1]), n: pts.length };
}

export function SessionsHub({ recs, nameOf, onNew, onOpen, onDelete, onEdit, focusId }: Props) {
  const sorted = useMemo(() => [...recs].sort((a, b) => b.updatedAt - a.updatedAt), [recs]);
  const [sel, setSel] = useState<string | null>(focusId ?? sorted[0]?.id ?? null);
  const [listOpen, setListOpen] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const cur = sorted.find((r) => r.id === sel) ?? sorted[0] ?? null;

  useEffect(() => {
    if (sel && !sorted.some((r) => r.id === sel)) setSel(sorted[0]?.id ?? null);
  }, [sorted, sel]);
  useEffect(() => {
    if (!listOpen) return;
    const h = (e: PointerEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setListOpen(false); };
    window.addEventListener("pointerdown", h);
    return () => window.removeEventListener("pointerdown", h);
  }, [listOpen]);

  if (!cur) {
    return (
      <div className="bt-hub">
        <Card className="dashboard-widget bth-empty">
          <div className="bth-empty-ico"><FlaskConical className="h-6 w-6" /></div>
          <h2 className="bth-empty-h">Create your first backtest</h2>
          <p className="bth-empty-p">Pick an instrument and a period, then replay it candle by candle. Your sessions are saved automatically, so you can leave and continue any time.</p>
          <ul className="bth-empty-list">
            <li>Candle by candle</li>
            <li>Prop firm rules</li>
            <li>Saved automatically</li>
          </ul>
          <button type="button" onClick={onNew} className="bth-cta btn-3d btn-3d-ring"><Plus className="h-4 w-4" /> New session</button>
        </Card>
        <HubStyles />
      </div>
    );
  }

  const st = cur.state;
  const stats = computeStats(st.closed, cur.startBalance);
  const net = st.balance - cur.startBalance;
  const total = Math.max(1, cur.dataTo - cur.startT);
  const progress = Math.min(1, Math.max(0, (cur.cursorT - cur.startT) / total));
  const remaining = Math.max(0, Math.ceil((cur.dataTo - cur.cursorT) / DAY));
  const done = cur.cursorT >= cur.dataTo - 60_000;
  const symbolsLabel = cur.symbols.map((s) => nameOf(cur, s)).join(", ");
  const eq = equityPath(st.closed, cur.startBalance, 800, 132);
  const up = net >= 0;
  const tone = up ? "var(--theme-metric-accent)" : "var(--theme-neg-accent)";
  const started = st.closed.length > 0 || cur.cursorT > cur.startT;

  return (
    <div className="bt-hub">
      {/* ------------------------------------------------------- toolbar */}
      <div className="bth-bar">
        <div ref={boxRef} className="bth-pick">
          <button type="button" aria-haspopup="listbox" aria-expanded={listOpen} aria-label="Select session" onClick={() => setListOpen((o) => !o)} className="bth-pickbtn">
            <span className="bth-pickmeta">
              <span className="bth-eyebrow">Session {sorted.length > 1 ? `· ${sorted.findIndex((r) => r.id === cur.id) + 1} of ${sorted.length}` : ""}</span>
              <span className="bth-pickname">{cur.name}</span>
            </span>
            <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", listOpen && "rotate-180")} />
          </button>
          {listOpen && (
            <div role="listbox" className="bth-menu">
              {sorted.map((r) => {
                const rn = r.state.balance - r.startBalance;
                const pr = Math.min(1, Math.max(0, (r.cursorT - r.startT) / Math.max(1, r.dataTo - r.startT)));
                return (
                  <button key={r.id} type="button" role="option" aria-selected={r.id === cur.id} onClick={() => { setSel(r.id); setListOpen(false); setConfirmDel(false); }} className="bth-opt">
                    <span className="min-w-0 flex-1">
                      <span className="bth-opt-name">{r.name}</span>
                      <span className="bth-opt-sub">{r.symbols.map((s) => nameOf(r, s)).join(", ")} · {dShort(r.startT)}</span>
                      <span className="bth-opt-bar" aria-hidden><i style={{ width: `${pr * 100}%` }} /></span>
                    </span>
                    <span className="bth-opt-pl" style={{ color: rn >= 0 ? "var(--theme-metric-accent)" : "var(--theme-neg-accent)" }}>{money(rn, true)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="bth-actions">
          <button type="button" onClick={() => setAnalytics((a) => !a)} aria-pressed={analytics} aria-label="Analytics" className="bth-ghost"><BarChart3 className="h-4 w-4" /><span className="bth-hide-sm">Analytics</span></button>
          <button type="button" onClick={() => setEditing(true)} className="bth-ghost bth-ico" aria-label="Session settings" title="Rename / strategy"><Settings className="h-4 w-4" /></button>
          {confirmDel ? (
            <span className="bth-confirm">
              Delete forever?
              <button type="button" className="bth-confirm-yes" aria-label="Confirm delete" onClick={() => { onDelete(cur.id); setConfirmDel(false); }}>Delete</button>
              <button type="button" className="bth-confirm-no" onClick={() => setConfirmDel(false)}>Cancel</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDel(true)} className="bth-ghost bth-ico bth-danger" aria-label="Delete session" title="Delete session"><Trash2 className="h-4 w-4" /></button>
          )}
          <button type="button" onClick={onNew} className="bth-ghost bth-new" aria-label="New session"><Plus className="h-4 w-4" /><span>New session</span></button>
        </div>
      </div>

      {/* ------------------------------------------------------- session card */}
      <Card className="dashboard-widget bth-card">
        <div aria-hidden className="bth-glow" style={{ background: `radial-gradient(640px 220px at 100% 0%, color-mix(in oklab, ${tone} 13%, transparent), transparent 72%)` }} />
        <div className="bth-top">
          <div className="min-w-0">
            <h2 className="bth-name">{cur.name}</h2>
            <p className="bth-sub">{cur.strategy ? cur.strategy : "No strategy"}<i aria-hidden>·</i>{symbolsLabel}</p>
            <div className="bth-tags">
              <span className="bth-tag"><span className="bth-dot" style={{ background: done ? "var(--theme-metric-accent)" : "#4d8dff" }} />{done ? "Finished" : `${remaining} day${remaining === 1 ? "" : "s"} remaining`}</span>
              {st.position && <span className="bth-tag bth-tag-line">Open position · {st.position.side} {st.position.size}</span>}
            </div>
          </div>
          <div className="bth-bal">
            <div className="bth-eyebrow">Account balance</div>
            <div className="bth-balnum">{money(st.balance)}</div>
            <div className="bth-pl" style={{ color: tone }}>
              <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden style={{ transform: up ? undefined : "rotate(180deg)" }}><path d="M5 1.5 9 8.5H1Z" fill="currentColor" /></svg>
              <span className="bth-pln">{money(net, true)}</span>
              <span className="bth-pct">{up ? "+" : ""}{((net / cur.startBalance) * 100).toFixed(2)}%</span>
            </div>
          </div>
        </div>

        {/* equity curve */}
        <div className="bth-eq" role="img" aria-label={eq.n ? `Equity curve across ${eq.n} closed trades` : "No closed trades yet"}>
          {eq.n >= 2 ? (
            <>
              <svg viewBox="0 0 800 132" preserveAspectRatio="none" className="bth-eq-svg">
                <defs>
                  <linearGradient id="bth-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" style={{ stopColor: tone }} stopOpacity="0.26" />
                    <stop offset="1" style={{ stopColor: tone }} stopOpacity="0" />
                  </linearGradient>
                </defs>
                <line x1="0" x2="800" y1={eq.base} y2={eq.base} className="bth-eq-base" vectorEffect="non-scaling-stroke" />
                <path d={eq.area} fill="url(#bth-fill)" />
                <path d={eq.line} fill="none" style={{ stroke: tone }} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </svg>
              <span className="bth-eq-end" style={{ top: `${(eq.endY / 132) * 100}%`, background: tone, boxShadow: `0 0 0 4px color-mix(in oklab, ${tone} 22%, transparent)` }} />
              <span className="bth-eq-cap">Equity · {eq.n} closed trades</span>
            </>
          ) : (
            <div className="bth-eq-empty">{eq.n === 1 ? "The equity curve draws from your second trade." : "The equity curve appears once you close trades."}</div>
          )}
        </div>

        {/* replay progress */}
        <div className="bth-prog">
          <div className="bth-prog-row">
            <span>{dShort(cur.startT)}</span>
            <span className="bth-prog-pct">{Math.round(progress * 100)}% replayed</span>
            <span>{dShort(cur.dataTo)}</span>
          </div>
          <div className="bth-track" role="progressbar" aria-label="Replay progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <div className="bth-fill" style={{ width: `${progress * 100}%` }}>
              <span aria-hidden className="bth-knob" />
            </div>
          </div>
        </div>

        {/* stats + CTA */}
        <div className="bth-foot">
          <div className="bth-stats">
            <Mini label="Trades" v={String(stats.trades)} />
            <Mini label="Win rate" v={stats.trades ? `${stats.winRate.toFixed(0)}%` : "—"} />
            <Mini label="Profit factor" v={stats.profitFactor != null ? stats.profitFactor.toFixed(2) : "—"} />
            <Mini label="Avg R" v={stats.avgR != null ? `${stats.avgR.toFixed(2)}R` : "—"} />
          </div>
          <button type="button" onClick={() => onOpen(cur.id)} className="bth-cta btn-3d btn-3d-ring" aria-label="Go to chart">
            {started ? "Continue" : "Go to chart"} <Play className="h-4 w-4" />
          </button>
        </div>
      </Card>

      {analytics && <SessionAnalytics rec={cur} nameOf={nameOf} />}

      {editing && <EditModal rec={cur} onClose={() => setEditing(false)} onSave={(p) => { onEdit(cur.id, p); setEditing(false); }} />}
      <HubStyles />
    </div>
  );
}

function Mini({ label, v }: { label: string; v: string }) {
  return (
    <span className="bth-stat">
      <span className="bth-stat-l">{label}</span>
      <span className="bth-stat-v">{v}</span>
    </span>
  );
}

function EditModal({ rec, onClose, onSave }: { rec: SessionRec; onClose: () => void; onSave: (p: { name: string; strategy: string }) => void }) {
  const [name, setName] = useState(rec.name);
  const [strategy, setStrategy] = useState(rec.strategy);
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-4" onPointerDown={onClose}>
      <form role="dialog" aria-label="Session settings" onPointerDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onSave({ name: name.trim() || rec.name, strategy: strategy.trim() }); }}
        className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#101012] p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2 text-[0.9375rem] font-semibold"><Pencil className="h-4 w-4" /> Session settings</div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-white/[0.07] hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <label className="mb-1.5 block text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground" htmlFor="ses-name">Name</label>
        <input id="ses-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="ctl mb-4 w-full" />
        <label className="mb-1.5 block text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground" htmlFor="ses-strat">Strategy (optional)</label>
        <input id="ses-strat" value={strategy} onChange={(e) => setStrategy(e.target.value)} maxLength={80} placeholder="e.g. NY open reversal" className="ctl w-full" />
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary btn-3d">Save</button>
        </div>
      </form>
    </div>
  );
}

/** Everything is built from theme variables (foreground tints + metric / negative accents), so saved Appearance settings apply. */
function HubStyles() {
  return (
    <style>{`
      .bt-hub{--h-line:color-mix(in oklab,var(--foreground) 9%,transparent);--h-soft:color-mix(in oklab,var(--foreground) 4%,transparent);--h-hover:color-mix(in oklab,var(--foreground) 8%,transparent);--h-mute:color-mix(in oklab,var(--foreground) 56%,transparent)}
      .bth-eyebrow{display:block;font-size:0.65625rem;font-weight:500;letter-spacing:.16em;text-transform:uppercase;color:var(--h-mute)}

      /* toolbar */
      .bth-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.75rem;margin-bottom:1rem}
      .bth-pick{position:relative;min-width:15rem;max-width:26.25rem;flex:1 1 17.5rem}
      .bth-pickbtn{display:flex;width:100%;align-items:center;gap:0.875rem;padding:0.6875rem 1rem;border:1px solid var(--h-line);border-radius:1rem;background:var(--h-soft);text-align:left;transition:background .15s,border-color .15s}
      .bth-pickbtn:hover{background:var(--h-hover)}
      .bth-pickbtn[aria-expanded=true]{border-color:var(--h-mute)}
      .bth-pickmeta{display:block;min-width:0;flex:1}
      .bth-pickname{display:block;margin-top:0.1875rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.9375rem;font-weight:600;letter-spacing:-.01em}
      .bth-menu{position:absolute;left:0;right:0;top:calc(100% + 0.5rem);z-index:30;max-height:21.25rem;overflow-y:auto;padding:0.375rem;border:1px solid var(--h-line);border-radius:1.125rem;background:color-mix(in oklab,var(--card) 96%,#000);box-shadow:0 1.5rem 3.75rem -0.75rem rgba(0,0,0,.7)}
      .bth-opt{display:flex;width:100%;align-items:center;gap:0.875rem;padding:0.625rem 0.75rem;border-radius:0.75rem;text-align:left;transition:background .12s}
      .bth-opt:hover,.bth-opt[aria-selected=true]{background:var(--h-hover)}
      .bth-opt-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.84375rem;font-weight:600}
      .bth-opt-sub{display:block;margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.71875rem;color:var(--h-mute)}
      .bth-opt-bar{display:block;height:2px;margin-top:0.5rem;border-radius:2px;background:var(--h-line);overflow:hidden}
      .bth-opt-bar i{display:block;height:100%;background:var(--h-mute)}
      .bth-opt-pl{font-size:0.78125rem;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
      .bth-actions{display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem}
      .bth-ghost{display:inline-flex;align-items:center;justify-content:center;gap:0.4375rem;height:2.375rem;padding:0 0.9375rem;border:1px solid var(--h-line);border-radius:62.4375rem;background:transparent;font-size:0.78125rem;font-weight:500;color:var(--foreground);transition:background .15s,border-color .15s,color .15s}
      .bth-ghost:hover{background:var(--h-hover)}
      .bth-ghost[aria-pressed=true]{background:var(--h-hover);border-color:var(--h-mute)}
      .bth-ico{width:2.375rem;padding:0;color:var(--h-mute)}
      .bth-ico:hover{color:var(--foreground)}
      .bth-danger:hover{color:var(--theme-neg-accent);border-color:color-mix(in oklab,var(--theme-neg-accent) 45%,transparent)}
      .bth-new{border-color:var(--h-mute)}
      .bth-confirm{display:inline-flex;align-items:center;gap:0.375rem;height:2.375rem;padding:0 0.25rem 0 0.875rem;border:1px solid var(--h-line);border-radius:62.4375rem;font-size:0.78125rem}
      .bth-confirm-yes{height:1.875rem;padding:0 0.8125rem;border-radius:62.4375rem;background:var(--theme-neg-accent);color:#0b0b0d;font-size:0.75rem;font-weight:700}
      .bth-confirm-no{height:1.875rem;padding:0 0.6875rem;border-radius:62.4375rem;font-size:0.75rem;color:var(--h-mute)}
      .bth-confirm-no:hover{color:var(--foreground)}

      /* card */
      .bth-card{position:relative;overflow:hidden;padding:0 !important;border-radius:1.5rem}
      .bth-glow{position:absolute;inset:0;pointer-events:none}
      .bth-top{position:relative;display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:1.25rem;padding:1.875rem 2rem 0}
      .bth-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:1.875rem;font-weight:600;line-height:1.1;letter-spacing:-.03em}
      .bth-sub{margin-top:0.5rem;font-size:0.8125rem;color:var(--h-mute)}
      .bth-sub i{margin:0 0.5rem;font-style:normal;opacity:.5}
      .bth-tags{display:flex;flex-wrap:wrap;align-items:center;gap:0.5rem;margin-top:1.125rem}
      .bth-tag{display:inline-flex;align-items:center;gap:0.5rem;height:1.75rem;padding:0 0.8125rem;border-radius:62.4375rem;background:var(--h-hover);font-size:0.75rem;font-weight:600}
      .bth-tag-line{background:transparent;border:1px solid var(--h-line);font-weight:500;color:var(--h-mute)}
      .bth-dot{width:0.375rem;height:0.375rem;border-radius:6.1875rem}
      .bth-bal{text-align:right}
      .bth-balnum{margin-top:0.375rem;font-size:2.375rem;font-weight:600;line-height:1;letter-spacing:-.035em;font-variant-numeric:tabular-nums}
      .bth-pl{display:inline-flex;align-items:center;gap:0.4375rem;margin-top:0.625rem;font-size:0.84375rem;font-weight:600;font-variant-numeric:tabular-nums}
      .bth-pln{font-weight:700;letter-spacing:-.01em}
      .bth-pct{padding:2px 0.5rem;border-radius:62.4375rem;background:color-mix(in oklab,currentColor 13%,transparent);font-size:0.71875rem;font-weight:600}

      /* equity */
      .bth-eq{position:relative;height:8.25rem;margin:1.625rem 0.375rem 0 0}
      .bth-eq-svg{position:absolute;inset:0;width:100%;height:100%;display:block}
      .bth-eq-base{stroke:var(--h-mute);stroke-opacity:.45;stroke-width:1;stroke-dasharray:3 5}
      .bth-eq-end{position:absolute;right:0;width:0.5625rem;height:0.5625rem;margin:-0.28125rem -0.28125rem 0 0;border-radius:6.1875rem}
      .bth-eq-cap{position:absolute;left:2rem;top:0;font-size:0.65625rem;font-weight:500;letter-spacing:.16em;text-transform:uppercase;color:var(--h-mute)}
      .bth-eq-empty{display:flex;height:100%;align-items:center;justify-content:center;margin:0 2rem;border-top:1px dashed var(--h-line);border-bottom:1px dashed var(--h-line);font-size:0.78125rem;color:var(--h-mute)}

      /* progress */
      .bth-prog{position:relative;padding:1.375rem 2rem 0}
      .bth-prog-row{display:flex;justify-content:space-between;margin-bottom:0.625rem;font-size:0.71875rem;color:var(--h-mute);font-variant-numeric:tabular-nums}
      .bth-prog-pct{font-weight:600;color:var(--foreground)}
      .bth-track{position:relative;height:0.375rem;border-radius:6.1875rem;background:var(--h-line)}
      .bth-fill{position:relative;height:100%;border-radius:6.1875rem;background:repeating-linear-gradient(-45deg,var(--foreground) 0 2px,color-mix(in oklab,var(--foreground) 16%,transparent) 2px 0.3125rem)}
      .bth-knob{position:absolute;right:-1px;top:50%;width:0.75rem;height:0.75rem;border-radius:6.1875rem;transform:translateY(-50%);background:var(--foreground);box-shadow:0 0 0 0.25rem color-mix(in oklab,var(--foreground) 16%,transparent)}

      /* footer */
      .bth-foot{position:relative;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1.25rem;margin-top:1.75rem;padding:1.25rem 2rem;border-top:1px solid var(--h-line);background:var(--h-soft)}
      .bth-stats{display:grid;grid-template-columns:repeat(4,auto);gap:0}
      .bth-stat{display:flex;flex-direction:column;gap:0.3125rem;padding:0 1.75rem;border-left:1px solid var(--h-line)}
      .bth-stat:first-child{padding-left:0;border-left:0}
      .bth-stat-l{font-size:0.65625rem;letter-spacing:.14em;text-transform:uppercase;color:var(--h-mute)}
      .bth-stat-v{font-size:1.1875rem;font-weight:600;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
      .bth-cta{display:inline-flex;align-items:center;justify-content:center;gap:0.5625rem;height:2.75rem;padding:0 1.625rem;border-radius:62.4375rem;font-size:0.84375rem;font-weight:600}
      .bth-cta:active{transform:scale(.98)}
      .bth-ghost:focus-visible,.bth-pickbtn:focus-visible{outline:2px solid var(--h-mute);outline-offset:2px}

      /* empty */
      .bth-empty{position:relative;display:flex;flex-direction:column;align-items:center;overflow:hidden;padding:4rem 1.75rem 3.5rem !important;border-radius:1.5rem;text-align:center;
        background-image:radial-gradient(color-mix(in oklab,var(--foreground) 9%,transparent) 1px,transparent 1.2px);background-size:1.375rem 1.375rem;background-position:center top}
      .bth-empty::after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse 60% 70% at 50% 45%,transparent 20%,var(--card) 100%)}
      .bth-empty>*{position:relative;z-index:1}
      .bth-empty-ico{display:flex;width:3.625rem;height:3.625rem;align-items:center;justify-content:center;margin-bottom:1.25rem;border:1px solid var(--h-line);border-radius:1.125rem;background:var(--h-soft)}
      .bth-empty-h{font-size:1.375rem;font-weight:600;letter-spacing:-.025em}
      .bth-empty-p{max-width:23.75rem;margin-top:0.625rem;font-size:0.84375rem;line-height:1.65;color:var(--h-mute)}
      .bth-empty-list{display:flex;flex-wrap:wrap;justify-content:center;gap:0.5rem;margin:1.375rem 0 1.75rem;padding:0;list-style:none}
      .bth-empty-list li{padding:0.375rem 0.8125rem;border:1px solid var(--h-line);border-radius:62.4375rem;font-size:0.75rem;color:var(--h-mute)}

      @media (max-width:720px){
        .bth-hide-sm{display:none}
        .bth-actions{width:100%}
        .bth-new{margin-left:auto}
        .bth-top{padding:1.5rem 1.25rem 0}
        .bth-bal{text-align:left;width:100%}
        .bth-name{font-size:1.5625rem}
        .bth-balnum{font-size:2.125rem}
        .bth-eq-cap{left:1.25rem}
        .bth-eq-empty{margin:0 1.25rem}
        .bth-prog{padding:1.25rem 1.25rem 0}
        .bth-foot{padding:1.125rem 1.25rem;gap:1.125rem}
        .bth-stats{width:100%;grid-template-columns:repeat(2,minmax(0,1fr));row-gap:1rem}
        .bth-stat{padding:0 0 0 1rem}
        .bth-stat:nth-child(odd){padding-left:0;border-left:0}
        .bth-cta{width:100%}
      }
    `}</style>
  );
}
