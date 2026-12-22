import { useState, type ReactNode } from "react";
import { Check, Sparkles } from "lucide-react";
import { FirmMark } from "@/components/FirmMark";
import { DD_LABEL, FIRMS, MARKET_SHORT, firmById, firmDll, fmtSize, marketsOf, rulesFor, withMarket, type Firm, type FirmSize, type Market } from "@/lib/prop-firms";
import type { PropRules } from "@/lib/backtest/prop";
import { NwSwitch } from "./SetupUI";

type Stage = "Evaluation" | "Funded";
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const on = "border-primary bg-primary/[0.09] shadow-[0_0_1.125rem_rgba(var(--theme-ui-rgb),calc(0.22*var(--glow)))]";
const off = "border-border/60 bg-foreground/[0.03] hover:border-border";
const cap = "mb-2 block text-[0.625rem] font-medium uppercase tracking-[0.18em] text-muted-foreground";

/**
 * The same firm / size / stage picker as "New account": pick a firm (with its logo) and a size and the target,
 * max loss, loss type and daily limit fill themselves in. `children` are the editable numbers underneath.
 */
export function FirmRulesPicker({ rules, setRules, balance, setBalance, children }: {
  rules: PropRules;
  setRules: (f: (r: PropRules) => PropRules) => void;
  balance: number;
  setBalance: (n: number) => void;
  children: ReactNode;
}) {
  const initFirm = rules.preset.startsWith("firm:") ? firmById(rules.preset.slice(5)) ?? null : null;
  const [firm, setFirm] = useState<Firm | null>(initFirm);
  const [market, setMarket] = useState<Market>(initFirm?.market ?? "Futures");
  const [stage, setStage] = useState<Stage>(initFirm && rules.target === 0 ? "Funded" : "Evaluation");
  const [sizeVal, setSizeVal] = useState<number | null>(initFirm && withMarket(initFirm, initFirm.market).sizes.some((s) => s.size === balance) ? balance : null);
  const [dllOn, setDllOn] = useState(rules.dll > 0);

  const view = firm ? withMarket(firm, market) : null;
  const size: FirmSize | null = view && sizeVal != null ? view.sizes.find((s) => s.size === sizeVal) ?? null : null;
  const firmLimit = size ? firmDll(size, stage) : undefined;
  const dllAmount = size ? firmLimit ?? Math.round(size.mll / 2) : 0;

  const apply = (f: Firm, m: Market, st: Stage, sz: FirmSize, dllChoice?: boolean) => {
    const v = withMarket(f, m);
    const lim = firmDll(sz, st);
    const dllOnNow = dllChoice ?? (lim != null && !v.dllOptional);
    const r = rulesFor(v, sz, st);
    setDllOn(dllOnNow);
    setBalance(sz.size);
    setRules((cur) => ({
      ...cur, enabled: true, preset: `firm:${f.id}`,
      target: r.target ?? 0, maxLoss: sz.mll, trail: v.dd, lock: v.locks,
      dll: dllOnNow ? lim ?? Math.round(sz.mll / 2) : 0, dllAction: "lock",
    }));
  };
  const pickFirm = (f: Firm) => { setFirm(f); setMarket(f.market); setStage("Evaluation"); setSizeVal(null); setRules((r) => ({ ...r, preset: `firm:${f.id}` })); };
  const pickCustom = () => { setFirm(null); setSizeVal(null); setRules((r) => ({ ...r, preset: "custom" })); };

  const groups = [
    { label: "Futures", list: FIRMS.filter((f) => !f.alt && f.market === "Futures") },
    { label: "Forex / CFD", list: FIRMS.filter((f) => !f.alt && f.market === "Forex / CFD") },
    { label: "Futures & CFD", list: FIRMS.filter((f) => !!f.alt) },
  ].filter((g) => g.list.length > 0);

  return (
    <div className="space-y-5">
      <div className="space-y-4">
        {groups.map((g) => (
          <div key={g.label}>
            <div className="mb-2 flex items-center gap-3 text-[0.625rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              {g.label}
              <i className="h-px flex-1 bg-border/50" />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {g.list.map((f) => (
                <button key={f.id} type="button" aria-pressed={firm?.id === f.id} onClick={() => pickFirm(f)}
                  className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-all ${firm?.id === f.id ? on : off}`}>
                  <FirmMark id={f.id} size={30} />
                  <span className="min-w-0 truncate text-[0.78125rem] font-medium tracking-tight text-foreground">{f.name}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        <button type="button" aria-pressed={!firm} onClick={pickCustom}
          className={`flex w-full items-center gap-3 rounded-xl border border-dashed px-2.5 py-2 text-left text-[0.78125rem] transition-all ${!firm ? "border-primary/60 bg-primary/[0.06] text-foreground" : "border-border/70 text-muted-foreground hover:border-primary/45 hover:text-foreground"}`}>
          <span className="grid h-[1.875rem] w-[1.875rem] place-items-center rounded-lg border border-border/70"><Sparkles className="h-3.5 w-3.5" /></span>
          Another firm — enter the rules yourself
        </button>
      </div>

      {firm && view && (
        <div className="space-y-4 border-t border-border/40 pt-4">
          <div className="flex items-center gap-3">
            <FirmMark id={firm.id} size={40} />
            <div className="min-w-0 flex-1">
              <div className="text-[0.875rem] font-semibold tracking-tight text-foreground">{firm.name}</div>
              <div className="text-[0.6875rem] text-muted-foreground">{view.market} · {DD_LABEL[view.dd]} max loss</div>
            </div>
            <div className="inline-flex rounded-full border border-border/70 bg-foreground/[0.03] p-0.5 text-xs font-medium">
              {firm.stages.map((s) => (
                <button key={s} type="button" onClick={() => { setStage(s); if (size) apply(firm, market, s, size); }}
                  className={`rounded-full px-3 py-1.5 transition-colors ${stage === s ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}>{s}</button>
              ))}
            </div>
          </div>

          {firm.alt && (
            <div>
              <span className={cap}>Account type</span>
              <div className="grid grid-cols-2 gap-2">
                {marketsOf(firm).map((m) => (
                  <button key={m} type="button" aria-pressed={market === m} onClick={() => { setMarket(m); setSizeVal(null); }}
                    className={`relative rounded-xl border px-3 py-2.5 text-left transition-all ${market === m ? on : off}`}>
                    <span className="block text-[0.8125rem] font-semibold tracking-tight text-foreground">{MARKET_SHORT[m]}</span>
                    <span className="block text-[0.65625rem] text-muted-foreground">{m === "Futures" ? "CME futures" : "Forex, indices, metals"}</span>
                    {market === m && <Check className="absolute right-2 top-2 h-3 w-3 text-primary" />}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <span className={cap}>Account size</span>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {view.sizes.map((s) => (
                <button key={s.size} type="button" aria-pressed={sizeVal === s.size} onClick={() => { setSizeVal(s.size); apply(firm, market, stage, s); }}
                  className={`relative rounded-xl border px-2 py-3 text-center transition-all ${sizeVal === s.size ? on : off}`}>
                  <span className="metric-num block text-[1rem] font-semibold text-foreground">{fmtSize(s.size)}</span>
                  <span className="block text-[0.625rem] text-muted-foreground">{money(s.size)}</span>
                  {sizeVal === s.size && <Check className="absolute right-1.5 top-1.5 h-3 w-3 text-primary" />}
                </button>
              ))}
            </div>
          </div>

          {size && (
            <div className="overflow-hidden rounded-xl border border-border/60 bg-border/40">
              <div className="grid grid-cols-2 gap-px">
                {[["Profit target", stage === "Evaluation" ? money(size.target) : "—"], ["Max loss (MLL)", money(size.mll)]].map(([k, v]) => (
                  <div key={k} className="bg-background px-3 py-2.5">
                    <div className="text-[0.5625rem] uppercase tracking-[0.16em] text-muted-foreground">{k}</div>
                    <div className="metric-num mt-0.5 text-sm font-semibold text-foreground">{v}</div>
                  </div>
                ))}
              </div>
              <div className="mt-px flex items-center gap-3 bg-background px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-[0.5625rem] uppercase tracking-[0.16em] text-muted-foreground">Daily loss limit (DLL)</div>
                  <div className="metric-num mt-0.5 text-sm font-semibold text-foreground">{dllOn ? money(dllAmount) : "Off"}</div>
                  <div className="text-[0.6875rem] leading-snug text-muted-foreground">
                    {firmLimit == null
                      ? `This firm has none. Switch on to track your own (${money(dllAmount)}, half the max loss).`
                      : view.dllOptional ? "Optional with this firm. Switch on if yours has it." : "Part of this firm's rules."}
                  </div>
                </div>
                <NwSwitch label="Track a daily loss limit" on={dllOn} onClick={() => apply(firm, market, stage, size, !dllOn)} />
              </div>
            </div>
          )}
          {view.note && <p className="text-[0.6875rem] text-muted-foreground">{view.note} Confirm against your firm's current rules.</p>}
        </div>
      )}

      <details key={firm?.id ?? "custom"} className="nw-more" open={!firm}>
        <summary>{firm ? "Edit the numbers" : "Your numbers"}</summary>
        {children}
      </details>
    </div>
  );
}
