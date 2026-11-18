import { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, ChevronDown, FlaskConical, Pencil, Play, Plus, Settings, Trash2, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { computeStats } from "@/lib/backtest/engine";
import type { SessionRec } from "@/lib/backtest/sessions";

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
      <Card className="dashboard-widget flex flex-col items-center px-6 py-14 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]"><FlaskConical className="h-6 w-6" /></div>
        <h2 className="text-lg font-semibold tracking-tight">Create your first backtest</h2>
        <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-muted-foreground">Pick an instrument and a period, then replay it candle by candle. Your sessions are saved automatically, so you can leave and continue any time.</p>
        <button type="button" onClick={onNew} className="btn-primary mt-6"><Plus className="h-4 w-4" /> New session</button>
      </Card>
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

  return (
    <div className="bt-hub">
      <div className="mb-3 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">Select session</div>
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <div ref={boxRef} className="relative min-w-[260px] max-w-[440px] flex-1">
          <button type="button" aria-haspopup="listbox" aria-expanded={listOpen} aria-label="Select session" onClick={() => setListOpen((o) => !o)}
            className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-left transition-colors hover:bg-white/[0.06]">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14.5px] font-semibold">{cur.name}</span>
              <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">{symbolsLabel}</span>
              <span className="mt-0.5 block text-[12px] text-muted-foreground">Balance {money(st.balance)} · {dShort(cur.startT)} – {dShort(cur.dataTo)}</span>
            </span>
            <ChevronDown className={cn("h-5 w-5 shrink-0 transition-transform", listOpen && "rotate-180")} />
          </button>
          {listOpen && (
            <div role="listbox" className="absolute left-0 right-0 top-full z-30 mt-2 max-h-[340px] overflow-y-auto rounded-2xl border border-white/10 bg-[#101012] p-1.5 shadow-2xl">
              {sorted.map((r) => (
                <button key={r.id} type="button" role="option" aria-selected={r.id === cur.id} onClick={() => { setSel(r.id); setListOpen(false); setConfirmDel(false); }}
                  className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/[0.07]", r.id === cur.id && "bg-white/[0.07]")}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{r.name}</span>
                    <span className="block truncate text-[11.5px] text-muted-foreground">{r.symbols.map((s) => nameOf(r, s)).join(", ")} · {dShort(r.startT)}</span>
                  </span>
                  <span className={cn("metric-num text-[12.5px] font-semibold tabular-nums", r.state.balance - r.startBalance >= 0 ? "text-primary" : "text-destructive")}>{money(r.state.balance - r.startBalance, true)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onNew} className="btn-primary" aria-label="New session"><Plus className="h-4 w-4" /> New session</button>
          <button type="button" onClick={() => setAnalytics((a) => !a)} aria-pressed={analytics} aria-label="Analytics"
            className={cn("btn-ghost inline-flex items-center gap-1.5", analytics && "!bg-white/[0.12]")}><BarChart3 className="h-4 w-4" /> Analytics</button>
          <button type="button" onClick={() => setEditing(true)} className="btn-ghost !px-3" aria-label="Session settings" title="Rename / strategy"><Settings className="h-4 w-4" /></button>
          {confirmDel ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] py-1 pl-3 pr-1 text-[12.5px]">
              Delete forever?
              <button type="button" className="rounded-full bg-[color:var(--theme-neg-accent)] px-3 py-1.5 text-[12px] font-semibold text-black" aria-label="Confirm delete" onClick={() => { onDelete(cur.id); setConfirmDel(false); }}>Delete</button>
              <button type="button" className="rounded-full px-2.5 py-1.5 text-[12px] text-muted-foreground hover:text-foreground" onClick={() => setConfirmDel(false)}>Cancel</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDel(true)} className="btn-ghost inline-flex items-center gap-1.5" aria-label="Delete session"><Trash2 className="h-4 w-4" /> Delete</button>
          )}
        </div>
      </div>

      {/* ------------------------------------------------------- session card */}
      <Card className="dashboard-widget relative overflow-hidden p-0">
        <div aria-hidden className="pointer-events-none absolute inset-0 opacity-60" style={{ background: "radial-gradient(900px 260px at 100% 0%, color-mix(in oklab, var(--theme-metric-accent) 14%, transparent), transparent 70%)" }} />
        <div className="relative p-6 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="min-w-0">
              <h2 className="truncate text-[28px] font-semibold leading-tight tracking-tight">{cur.name}</h2>
              <p className="mt-1.5 text-[13px] text-muted-foreground">{cur.strategy ? cur.strategy : "No strategy"} · {symbolsLabel}</p>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <span className="text-[13.5px] font-semibold">{dShort(cur.startT)} – {dShort(cur.dataTo)}</span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.07] px-3 py-1 text-[12px] font-semibold">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: done ? "var(--theme-metric-accent)" : "#4d8dff" }} />
                  {done ? "Finished" : `${remaining} day${remaining === 1 ? "" : "s"} remaining`}
                </span>
                {st.position && <span className="rounded-full border border-white/10 px-3 py-1 text-[12px] text-muted-foreground">Open position · {st.position.side} {st.position.size}</span>}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[12px] text-muted-foreground">Account balance</div>
              <div className="text-[34px] font-semibold leading-tight tracking-tight tabular-nums">{money(st.balance)}</div>
              <div className={cn("metric-num mt-0.5 text-[13px] font-medium tabular-nums", net >= 0 ? "text-primary" : "text-destructive")}>{money(net, true)} <span className="text-muted-foreground">· {((net / cur.startBalance) * 100).toFixed(2)}%</span></div>
            </div>
          </div>

          <div className="mt-6 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <div className="h-full rounded-full" style={{ width: `${progress * 100}%`, background: "var(--theme-metric-accent)" }} />
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <button type="button" onClick={() => onOpen(cur.id)} className="btn-primary inline-flex items-center gap-2" aria-label="Go to chart">
              {st.closed.length || cur.cursorT > cur.startT ? "Continue" : "Go to chart"} <Play className="h-4 w-4" />
            </button>
            <div className="flex flex-wrap gap-x-7 gap-y-2 text-[12px] text-muted-foreground">
              <Mini label="Trades" v={String(stats.trades)} />
              <Mini label="Win rate" v={stats.trades ? `${stats.winRate.toFixed(0)}%` : "—"} />
              <Mini label="Profit factor" v={stats.profitFactor != null ? stats.profitFactor.toFixed(2) : "—"} />
              <Mini label="Avg R" v={stats.avgR != null ? `${stats.avgR.toFixed(2)}R` : "—"} />
            </div>
          </div>
        </div>
      </Card>

      {analytics && <Analytics rec={cur} />}

      {editing && <EditModal rec={cur} onClose={() => setEditing(false)} onSave={(p) => { onEdit(cur.id, p); setEditing(false); }} />}
    </div>
  );
}

function Mini({ label, v }: { label: string; v: string }) {
  return (
    <span className="flex flex-col">
      <span className="text-[10.5px] uppercase tracking-[0.12em]">{label}</span>
      <span className="mt-0.5 text-[15px] font-semibold tabular-nums text-foreground">{v}</span>
    </span>
  );
}

function Analytics({ rec }: { rec: SessionRec }) {
  const closed = rec.state.closed;
  const stats = computeStats(closed, rec.startBalance);
  const pts = useMemo(() => {
    const out = [rec.startBalance];
    for (const t of closed) out.push(out[out.length - 1] + t.net);
    return out;
  }, [closed, rec.startBalance]);
  const W = 720, H = 200, P = 10;
  const lo = Math.min(...pts), hi = Math.max(...pts);
  const span = hi - lo || 1;
  const x = (i: number) => P + (pts.length <= 1 ? 0 : (i / (pts.length - 1)) * (W - 2 * P));
  const y = (v: number) => H - P - ((v - lo) / span) * (H - 2 * P);
  const line = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const up = pts[pts.length - 1] >= rec.startBalance;
  const col = up ? "var(--theme-metric-accent)" : "var(--theme-neg-accent)";
  return (
    <Card className="dashboard-widget mt-4 p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between">
        <div className="text-[14px] font-semibold">Analytics</div>
        <div className="text-[12px] text-muted-foreground">{closed.length} fill{closed.length === 1 ? "" : "s"} · {stats.trades} trade{stats.trades === 1 ? "" : "s"}</div>
      </div>
      {closed.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-muted-foreground">No closed trades yet. Open the chart and take a few.</p>
      ) : (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Equity curve" preserveAspectRatio="none" style={{ height: 200 }}>
            <defs>
              <linearGradient id="eqfill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={col} stopOpacity="0.28" />
                <stop offset="100%" stopColor={col} stopOpacity="0" />
              </linearGradient>
            </defs>
            <line x1={P} x2={W - P} y1={y(rec.startBalance)} y2={y(rec.startBalance)} stroke="rgba(255,255,255,.18)" strokeDasharray="4 5" />
            <path d={`${line} L${x(pts.length - 1)},${H - P} L${x(0)},${H - P} Z`} fill="url(#eqfill)" />
            <path d={line} fill="none" stroke={col} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
            <Mini label="Net P&L" v={money(stats.net, true)} />
            <Mini label="Win rate" v={`${stats.winRate.toFixed(0)}%`} />
            <Mini label="Profit factor" v={stats.profitFactor != null ? stats.profitFactor.toFixed(2) : "—"} />
            <Mini label="Avg R" v={stats.avgR != null ? `${stats.avgR.toFixed(2)}R` : "—"} />
            <Mini label="Max drawdown" v={money(stats.maxDrawdown)} />
            <Mini label="Best trade" v={money(stats.best, true)} />
            <Mini label="Worst trade" v={money(stats.worst, true)} />
            <Mini label="Wins / losses" v={`${stats.wins} / ${stats.losses}`} />
          </div>
          <div className="mt-6 max-h-[320px] overflow-y-auto rounded-xl border border-white/[0.07]">
            <table className="w-full text-[12.5px]">
              <thead className="sticky top-0 bg-[#101012] text-left text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
                <tr><th className="px-3 py-2">#</th><th className="px-3 py-2">Side</th><th className="px-3 py-2">Size</th><th className="px-3 py-2">Entry → Exit</th><th className="px-3 py-2">Closed</th><th className="px-3 py-2 text-right">Net</th></tr>
              </thead>
              <tbody>
                {[...closed].reverse().map((t, i) => (
                  <tr key={t.id} className="border-t border-white/[0.05]">
                    <td className="px-3 py-2 text-muted-foreground">{closed.length - i}</td>
                    <td className="px-3 py-2">{t.side === "long" ? "Long" : "Short"}{t.partial ? " · partial" : ""}</td>
                    <td className="px-3 py-2 metric-num">{t.size}</td>
                    <td className="px-3 py-2 metric-num">{t.entry.toFixed(rec.decimals)} → {t.exit.toFixed(rec.decimals)}</td>
                    <td className="px-3 py-2 text-muted-foreground">{new Date(t.closedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })} · {t.reason}</td>
                    <td className={cn("px-3 py-2 text-right metric-num font-semibold", t.net >= 0 ? "text-primary" : "text-destructive")}>{money(t.net, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}

function EditModal({ rec, onClose, onSave }: { rec: SessionRec; onClose: () => void; onSave: (p: { name: string; strategy: string }) => void }) {
  const [name, setName] = useState(rec.name);
  const [strategy, setStrategy] = useState(rec.strategy);
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-4" onPointerDown={onClose}>
      <form role="dialog" aria-label="Session settings" onPointerDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onSave({ name: name.trim() || rec.name, strategy: strategy.trim() }); }}
        className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101012] p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2 text-[15px] font-semibold"><Pencil className="h-4 w-4" /> Session settings</div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-white/[0.07] hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <label className="mb-1.5 block text-[11px] uppercase tracking-[0.12em] text-muted-foreground" htmlFor="ses-name">Name</label>
        <input id="ses-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="ctl mb-4 w-full" />
        <label className="mb-1.5 block text-[11px] uppercase tracking-[0.12em] text-muted-foreground" htmlFor="ses-strat">Strategy (optional)</label>
        <input id="ses-strat" value={strategy} onChange={(e) => setStrategy(e.target.value)} maxLength={80} placeholder="e.g. NY open reversal" className="ctl w-full" />
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary">Save</button>
        </div>
      </form>
    </div>
  );
}
