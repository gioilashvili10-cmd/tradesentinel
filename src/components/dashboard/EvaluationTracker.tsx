import { useEffect, useId, useMemo, useState } from "react";
import { FirmMark } from "@/components/FirmMark";
import { firmById, DD_LABEL } from "@/lib/prop-firms";
import { getActiveAccountId, isAllAccounts, loadAccounts, onAccountsChange, type Account } from "@/lib/accounts";
import { computeRuleState, hasRules, type RuleState, type RuleStatus } from "@/lib/account-rules";
import type { Trade } from "@/lib/trades";
import { toast } from "@/lib/island-toast";

const usd = (n: number, sign = false) => `${sign && n > 0 ? "+" : n < 0 ? "−" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;

const STATUS: Record<RuleStatus, { label: string; cls: string }> = {
  idle: { label: "No trades yet", cls: "border-border/60 text-muted-foreground" },
  ok: { label: "On track", cls: "border-primary/40 bg-primary/10 text-primary" },
  warn: { label: "Watch the floor", cls: "border-amber-400/40 bg-amber-400/10 text-amber-300" },
  danger: { label: "Close to the limit", cls: "border-destructive/50 bg-destructive/10 text-destructive" },
  breached: { label: "Limit breached", cls: "border-destructive/60 bg-destructive/15 text-destructive" },
  passed: { label: "Target reached", cls: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300" },
};

/**
 * Evaluation tracker: the active account's rules made visible — equity curve against the max-loss floor (MLL,
 * trailing or static), the profit target, today's daily loss (DLL). Shown only for an account that has rules.
 */
export function EvaluationTracker({ trades }: { trades: Trade[] }) {
  const [account, setAccount] = useState<Account | null>(null);
  useEffect(() => {
    const sync = () => {
      const id = getActiveAccountId();
      setAccount(!id || isAllAccounts(id) ? null : (loadAccounts().find((a) => a.id === id) ?? null));
    };
    sync();
    return onAccountsChange(sync);
  }, []);

  if (!account) return null;
  return <EvaluationPanel account={account} trades={trades} />;
}

export function EvaluationPanel({ account, trades }: { account: Account; trades: Trade[] }) {
  const state = useMemo(() => (hasRules(account) ? computeRuleState(account, trades) : null), [account, trades]);
  // The top bar celebrates when the target is reached: once each time the app is opened, and any time the "Target reached" badge is clicked
  const passed = state?.status === "passed";
  const celebrate = () => {
    if (!state) return;
    toast.celebrate(`${account.stage ?? "Account"} passed`, {
      description: `${account.name} reached its profit target.`,
      stats: [
        { label: "Profit", value: usd(state.profit, true), tone: "pos" },
        { label: "Target", value: usd(state.target) },
        { label: "Equity", value: usd(state.equity) },
      ],
      progress: { label: "Profit target", value: 1 },
    });
  };
  useEffect(() => {
    if (!passed) return;
    const key = `essence:passed:${account.id}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* private mode: celebrate anyway */
    }
    celebrate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passed, account.id]);
  if (!state) return null;
  const firm = firmById(account.firm);
  const st = STATUS[state.status];

  return (
    <section className="dashboard-widget rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        {firm ? <FirmMark id={firm.id} size={34} /> : null}
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">{account.stage ?? "Account"} tracker</h2>
          <p className="truncate text-[0.6875rem] text-muted-foreground">
            {account.name}{state.mll ? ` · ${DD_LABEL[account.rules?.dd ?? "eod"]} max loss` : ""}
          </p>
        </div>
        {passed ? (
          <button type="button" onClick={celebrate} title="Replay the celebration" className={`rounded-full border px-2.5 py-1 text-[0.625rem] font-semibold uppercase tracking-wider transition-opacity hover:opacity-80 ${st.cls}`}>{st.label}</button>
        ) : (
          <span className={`rounded-full border px-2.5 py-1 text-[0.625rem] font-semibold uppercase tracking-wider ${st.cls}`}>{st.label}</span>
        )}
      </div>

      <div
        className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border/60 bg-border/40 lg:[grid-template-columns:repeat(var(--n),minmax(0,1fr))] [&>*:last-child:nth-child(odd)]:col-span-2 lg:[&>*:last-child:nth-child(odd)]:col-span-1"
        style={{ ["--n" as string]: 1 + (state.mll > 0 ? 1 : 0) + (state.dll > 0 ? 1 : 0) + (state.target > 0 ? 1 : 0) }}
      >
        <Cell k="Equity" v={usd(state.equity)} sub={`${usd(state.profit, true)} from start`} tone={state.profit >= 0 ? "pos" : "neg"} />
        {state.mll > 0 && (
          <Cell
            k="MLL buffer"
            v={usd(Math.max(0, state.buffer))}
            sub={state.buffer < 0 ? `breached by ${usd(-state.buffer)}` : `floor ${usd(state.floor)}`}
            tone={state.status === "danger" || state.status === "breached" ? "neg" : state.status === "warn" ? "warn" : undefined}
            bar={state.mll ? Math.max(0, Math.min(1, state.buffer / state.mll)) : undefined}
          />
        )}
        {state.dll > 0 && (
          <Cell
            k="DLL today"
            v={`${usd(Math.max(0, state.dll + Math.min(0, state.todayPnL)))} left`}
            sub={`${usd(state.todayPnL, true)} today · limit ${usd(state.dll)}`}
            tone={state.dllUsed > 0.75 ? "neg" : state.dllUsed > 0.5 ? "warn" : undefined}
            bar={1 - state.dllUsed}
          />
        )}
        {state.target > 0 && <Cell k="Profit target" v={`${Math.round(state.progress * 100)}%`} sub={`${usd(Math.max(0, state.target - state.profit))} to go`} bar={state.progress} tone={state.status === "passed" ? "pos" : undefined} />}
      </div>

      <RuleChart state={state} />
    </section>
  );
}

function Cell({ k, v, sub, tone, bar }: { k: string; v: string; sub: string; tone?: "pos" | "neg" | "warn"; bar?: number }) {
  const color = tone === "neg" ? "text-destructive" : tone === "warn" ? "text-amber-300" : tone === "pos" ? "text-primary" : "text-foreground";
  return (
    <div className="bg-background px-3.5 py-3">
      <div className="text-[0.5625rem] uppercase tracking-[0.16em] text-muted-foreground">{k}</div>
      <div className={`metric-num mt-0.5 text-lg font-semibold ${color}`}>{v}</div>
      <div className="truncate text-[0.625rem] text-muted-foreground">{sub}</div>
      {bar !== undefined && (
        <div className="mt-2 h-[0.1875rem] overflow-hidden rounded-full bg-foreground/10">
          <div className={`h-full rounded-full transition-[width] duration-700 ${tone === "neg" ? "bg-destructive" : tone === "warn" ? "bg-amber-300" : "bg-primary"}`} style={{ width: `${Math.max(2, bar * 100)}%` }} />
        </div>
      )}
    </div>
  );
}

const W = 800, H = 250, PL = 8, PR = 118, PT = 16, PB = 22;

function RuleChart({ state }: { state: RuleState }) {
  const uid = useId().replace(/:/g, "");
  const pts = state.points;
  const n = Math.max(pts.length - 1, 1);

  const { y, x, lo, hi } = useMemo(() => {
    const vals: number[] = [state.start];
    pts.forEach((p) => { vals.push(p.equity); if (isFinite(p.floor)) vals.push(p.floor); });
    if (state.targetLevel) vals.push(state.targetLevel);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = (hi - lo || 1) * 0.1;
    lo -= pad; hi += pad;
    return {
      lo, hi,
      x: (i: number) => PL + (i / n) * (W - PL - PR),
      y: (v: number) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB),
    };
  }, [pts, state.start, state.targetLevel, n]);

  const floorOn = state.mll > 0;
  const line = pts.length > 1 ? pts.map((p, i) => `${i ? "L" : "M"}${x(p.i).toFixed(1)} ${y(p.equity).toFixed(1)}`).join("") : `M${x(0)} ${y(state.start)}H${x(n)}`;
  const area = pts.length > 1 ? `${line}L${x(n).toFixed(1)} ${H - PB}L${x(0).toFixed(1)} ${H - PB}Z` : "";
  // The floor moves in steps (it only changes when a trade closes): hold each value until the next point.
  const floorLine = floorOn
    ? pts.map((p, i) => `${i ? `H${x(p.i).toFixed(1)}V` : "M"}${i ? "" : x(p.i).toFixed(1) + " "}${y(p.floor).toFixed(1)}`).join("") + `H${x(n).toFixed(1)}`
    : "";
  const floorZone = floorOn ? `${floorLine}V${H - PB}H${x(0).toFixed(1)}Z` : "";
  const last = pts[pts.length - 1];
  // Right-hand labels: sorted by height and pushed apart so they never sit on top of each other.
  const labels = (() => {
    const L: { y: number; text: string; cls: string }[] = [];
    if (state.targetLevel > 0) L.push({ y: y(state.targetLevel), text: `TGT ${usd(state.targetLevel)}`, cls: "fill-emerald-300" });
    L.push({ y: y(state.start), text: `START ${usd(state.start)}`, cls: "fill-muted-foreground" });
    if (floorOn) L.push({ y: y(state.floor), text: `MLL ${usd(state.floor)}`, cls: "fill-destructive" });
    if (last) L.push({ y: y(last.equity), text: usd(last.equity), cls: "fill-primary" });
    L.sort((p, q) => p.y - q.y);
    for (let i = 1; i < L.length; i++) if (L[i].y - L[i - 1].y < 13) L[i].y = L[i - 1].y + 13;
    return L;
  })();

  return (
    <div className="mt-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full overflow-visible" role="img" aria-label="Equity curve against the max loss floor">
        <defs>
          <linearGradient id={`${uid}a`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="rgb(var(--theme-ui-rgb))" stopOpacity="0.22" />
            <stop offset="1" stopColor="rgb(var(--theme-ui-rgb))" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${uid}d`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f87171" stopOpacity="0.16" />
            <stop offset="1" stopColor="#f87171" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {floorOn && <path d={floorZone} fill={`url(#${uid}d)`} />}
        <line x1={x(0)} x2={x(n)} y1={y(state.start)} y2={y(state.start)} stroke="currentColor" strokeOpacity="0.25" strokeDasharray="1 5" className="text-foreground" />
        {state.targetLevel > 0 && <line x1={x(0)} x2={x(n)} y1={y(state.targetLevel)} y2={y(state.targetLevel)} stroke="#34d399" strokeOpacity="0.7" strokeDasharray="5 5" />}
        {floorOn && <path d={floorLine} fill="none" stroke="#f87171" strokeOpacity="0.85" strokeWidth="1.2" strokeDasharray="5 4" />}
        {area && <path d={area} fill={`url(#${uid}a)`} />}
        <path d={line} fill="none" stroke="rgb(var(--theme-ui-rgb))" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
        {last && <circle cx={x(last.i)} cy={y(last.equity)} r="3.6" fill="rgb(var(--theme-ui-rgb))" />}
        {last && <circle cx={x(last.i)} cy={y(last.equity)} r="8" fill="none" stroke="rgb(var(--theme-ui-rgb))" strokeOpacity="0.35" />}
        {state.breachedAt !== undefined && pts[state.breachedAt] && (
          <g>
            <line x1={x(state.breachedAt)} x2={x(state.breachedAt)} y1={PT} y2={H - PB} stroke="#f87171" strokeOpacity="0.5" strokeDasharray="2 3" />
            <text x={x(state.breachedAt) - 6} y={PT + 10} textAnchor="end" fontSize="10" fill="#f87171" fontFamily="ui-monospace, monospace">breach</text>
          </g>
        )}

        {labels.map((l) => (
          <text key={l.text} x={W - PR + 8} y={l.y + 3.5} className={l.cls} fontSize="10" fontFamily="ui-monospace, monospace">{l.text}</text>
        ))}

        <text x={x(0)} y={H - 6} fontSize="10" className="fill-muted-foreground" fontFamily="ui-monospace, monospace">{pts[0]?.label}</text>
        {pts.length > 1 && <text x={x(n)} y={H - 6} textAnchor="end" fontSize="10" className="fill-muted-foreground" fontFamily="ui-monospace, monospace">{last?.label}</text>}
      </svg>
      {pts.length < 2 && <p className="-mt-1 text-center text-[0.6875rem] text-muted-foreground">Log your first trade on this account — the curve and the floor start moving from here.</p>}
    </div>
  );
}
