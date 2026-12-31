import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Glyph, glyphId, ACCOUNT_GLYPHS } from "@/components/Glyph";
import { FirmMark } from "@/components/FirmMark";
import { type Account, loadAccounts, saveAccounts, setActiveAccountId } from "@/lib/accounts";
import { DD_LABEL, FIRMS, MARKET_SHORT, firmDll, fmtSize, marketsOf, rulesFor, withMarket, type AccountRules, type Firm, type FirmSize, type Market } from "@/lib/prop-firms";
import { ArrowLeft, ArrowRight, Check, Flag, Landmark, Sparkles } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useSubscription } from "@/hooks/useSubscription";
import { FREE_ACCOUNT_LIMIT } from "@/lib/billing";

type Kind = "prop" | "live" | "demo";
type Step = "kind" | "firm" | "setup";
const money = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const PERSONAL_SIZES = [1_000, 5_000, 10_000, 25_000, 50_000, 100_000];

const KINDS: { id: Kind; title: string; sub: string; icon: React.ReactNode }[] = [
  { id: "prop", title: "Prop firm", sub: "Pick your firm and size. Target, max loss and daily loss are filled in and tracked.", icon: <Flag className="h-[1.125rem] w-[1.125rem]" /> },
  { id: "live", title: "Personal", sub: "Your own money at a broker.", icon: <Landmark className="h-[1.125rem] w-[1.125rem]" /> },
];

export function CreateAccountDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const navigate = useNavigate();
  const sub = useSubscription();
  // The free plan keeps up to FREE_ACCOUNT_LIMIT active accounts (archived ones don't count); the database enforces it too.
  const atLimit = open && !sub.loading && !sub.hasProFeatures && loadAccounts().filter((a) => !a.archived).length >= FREE_ACCOUNT_LIMIT;
  const [step, setStep] = useState<Step>("kind");
  const [kind, setKind] = useState<Kind>("prop");
  const [firm, setFirm] = useState<Firm | null>(null);
  // Some firms run a futures arm and a CFD arm: the person picks which one this account is in.
  const [market, setMarket] = useState<Market>("Futures");
  const [custom, setCustom] = useState(false);
  const [stage, setStage] = useState<"Evaluation" | "Funded">("Evaluation");
  const [size, setSize] = useState<FirmSize | null>(null);
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [balance, setBalance] = useState("10000");
  const [icon, setIcon] = useState("wallet");
  const [cTarget, setCTarget] = useState("");
  const [cMll, setCMll] = useState("");
  const [cDll, setCDll] = useState("");
  const [dllOn, setDllOn] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep("kind"); setKind("prop"); setFirm(null); setMarket("Futures"); setCustom(false); setStage("Evaluation"); setSize(null);
    setName(""); setNameTouched(false); setBalance("10000"); setIcon("wallet"); setCTarget(""); setCMll(""); setCDll(""); setDllOn(false);
  }, [open]);

  // The firm as it applies in the chosen market (its sizes, drawdown type and note).
  const view = useMemo(() => (firm ? withMarket(firm, market) : null), [firm, market]);

  // The firm's own daily limit for this size and stage; when the firm has none, tracking your own uses half the max loss.
  const firmLimit = size ? firmDll(size, stage) : undefined;
  const dllAmount = size ? firmLimit ?? Math.round(size.mll / 2) : 0;
  // Picking a size (or stage) sets the switch: on when the firm's limit is a rule, off when it has none or it is optional.
  useEffect(() => {
    if (kind === "prop" && firm && size) setDllOn(firmDll(size, stage) != null && !view?.dllOptional);
  }, [kind, firm, size, stage, view]);

  // Suggested name follows the choices until the user types their own.
  const suggested = useMemo(() => {
    if (kind === "prop" && firm && size) return `${firm.name.split(" ")[0]}${marketsOf(firm).length > 1 ? ` ${MARKET_SHORT[market]}` : ""} ${fmtSize(size.size)}${stage === "Funded" ? " Funded" : ""}`;
    if (kind === "prop" && custom) return "Prop account";
    return kind === "demo" ? "Demo account" : "Main account";
  }, [kind, firm, size, stage, custom, market]);
  useEffect(() => { if (!nameTouched) setName(suggested); }, [suggested, nameTouched]);

  const rules: AccountRules | undefined =
    kind === "prop" && view && size
      ? { ...rulesFor(view, size, stage), dll: dllOn ? dllAmount : undefined }
      : kind === "prop" && custom
        ? { target: Number(cTarget) || 0, mll: Number(cMll) || 0, dll: Number(cDll) || undefined, dd: "eod" }
        : undefined;
  const startBalance = kind === "prop" && firm && size ? size.size : Number(balance) || 0;
  const canCreate = !!name.trim() && startBalance > 0 && (kind !== "prop" || custom || (!!firm && !!size));

  function next() {
    if (step === "kind") setStep(kind === "prop" ? "firm" : "setup");
  }
  function back() {
    if (step === "setup") setStep(kind === "prop" ? "firm" : "kind");
    else if (step === "firm") setStep("kind");
  }

  function create() {
    if (!canCreate || atLimit) return;
    const a: Account = {
      id: crypto.randomUUID(),
      name: name.trim(),
      balance: startBalance,
      type: kind === "prop" ? stage : kind === "live" ? "Live" : "Demo",
      icon: kind === "prop" ? "briefcase" : icon,
      createdAt: new Date().toISOString(),
      ...(kind === "prop" ? { firm: firm?.id, ...(firm && marketsOf(firm).length > 1 ? { market } : {}), stage, rules } : {}),
    };
    const list = loadAccounts();
    list.push(a);
    saveAccounts(list);
    setActiveAccountId(a.id);
    onOpenChange(false);
  }

  const steps: Step[] = kind === "prop" ? ["kind", "firm", "setup"] : ["kind", "setup"];
  const stepNo = steps.indexOf(step) + 1;
  const heading = step === "kind" ? "New account" : step === "firm" ? "Choose your firm" : kind === "prop" ? "Size & rules" : "Account details";

  if (atLimit) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="border-border/70 bg-background bg-[radial-gradient(110%_60%_at_50%_-18%,rgba(var(--theme-ui-rgb),0.09),transparent_62%)] sm:max-w-[27.5rem] sm:p-8">
          <DialogHeader className="space-y-0 text-left">
            <span className="text-[0.625rem] font-medium uppercase tracking-[0.24em] text-muted-foreground">Free plan</span>
            <DialogTitle className="mt-3 text-[1.75rem] font-normal leading-[1.05] tracking-[-0.02em]" style={{ fontFamily: '"Instrument Serif", ui-serif, Georgia, serif' }}>
              You have {FREE_ACCOUNT_LIMIT} accounts
            </DialogTitle>
            <DialogDescription className="mt-3 text-[0.84375rem] leading-relaxed text-muted-foreground">
              The free plan includes up to {FREE_ACCOUNT_LIMIT} active accounts. Archive one you no longer trade (it keeps its trades), or move to Realm+ for unlimited accounts.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row-reverse">
            <Button
              className="flex-1 font-semibold"
              onClick={() => { onOpenChange(false); navigate({ to: "/checkout/$cycle", params: { cycle: "monthly" } }); }}
            >
              See Realm+
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
            <Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)}>Not now</Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border/70 bg-background bg-[radial-gradient(110%_60%_at_50%_-18%,rgba(var(--theme-ui-rgb),0.09),transparent_62%)] sm:max-w-[36.25rem] sm:p-7">
        <DialogHeader className="space-y-0 text-left">
          <div className="flex items-center gap-2.5">
            {step !== "kind" && (
              <button type="button" onClick={back} aria-label="Back" className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border/70 text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
            )}
            <span className="text-[0.625rem] font-medium uppercase tracking-[0.24em] text-muted-foreground">
              Step {stepNo} of {steps.length}
            </span>
          </div>
          <DialogTitle className="mt-3 text-[1.75rem] font-normal leading-none tracking-[-0.02em]" style={{ fontFamily: '"Instrument Serif", ui-serif, Georgia, serif' }}>{heading}</DialogTitle>
          <DialogDescription className="sr-only">Create a trading account</DialogDescription>
          <div className="mt-5 flex gap-1.5" aria-hidden>
            {steps.map((s, i) => (
              <i
                key={s}
                className="h-[2px] flex-1 rounded-full transition-all duration-500"
                style={{ background: i < stepNo ? "rgb(var(--theme-ui-rgb))" : "rgba(255,255,255,0.1)", boxShadow: i === stepNo - 1 ? "0 0 10px rgba(var(--theme-ui-rgb),0.7)" : "none" }}
              />
            ))}
          </div>
        </DialogHeader>

        {step === "kind" && (
          <div className="mt-6 space-y-3">
            {KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => { setKind(k.id); setStep(k.id === "prop" ? "firm" : "setup"); }}
                className="group relative flex w-full items-center gap-4 overflow-hidden rounded-2xl border border-border/60 bg-gradient-to-b from-foreground/[0.05] to-foreground/[0.015] p-4 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-all duration-300 hover:-translate-y-px hover:border-primary/45"
              >
                <span aria-hidden className="absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ pointerEvents: "none", background: "radial-gradient(90% 140% at 0% 0%, rgba(var(--theme-ui-rgb),0.10), transparent 60%)" }} />
                <span aria-hidden className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-border/70 bg-background/80 text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]">{k.icon}</span>
                <span className="relative min-w-0 flex-1">
                  <span className="block text-[0.9375rem] font-semibold tracking-tight text-foreground">{k.title}</span>
                  <span className="mt-0.5 block text-[0.78125rem] leading-snug text-muted-foreground">{k.sub}</span>
                </span>
                <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border/70 text-muted-foreground transition-all duration-300 group-hover:translate-x-0.5 group-hover:border-primary/50 group-hover:text-primary">
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            ))}
          </div>
        )}

        {step === "firm" && (
          <div className="mt-6 space-y-5">
            {([
              { label: "Futures", list: FIRMS.filter((f) => !f.alt && f.market === "Futures") },
              { label: "Forex / CFD", list: FIRMS.filter((f) => !f.alt && f.market === "Forex / CFD") },
              { label: "Futures & CFD", list: FIRMS.filter((f) => !!f.alt) },
            ]).filter((g) => g.list.length > 0).map((g) => (
              <div key={g.label}>
                <div className="mb-2.5 flex items-center gap-3 text-[0.625rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  {g.label}
                  <i className="h-px flex-1 bg-border/50" />
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {g.list.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => { setFirm(f); setMarket(f.market); setCustom(false); setSize(null); setStage("Evaluation"); setStep("setup"); }}
                      className="group relative flex min-h-[6.5rem] flex-col items-start justify-between gap-3 overflow-hidden rounded-2xl border border-border/60 bg-gradient-to-b from-foreground/[0.05] to-foreground/[0.015] p-3.5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-all duration-300 hover:-translate-y-px"
                    >
                      <span
                        aria-hidden
                        className="absolute inset-0 rounded-2xl opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                        style={{ pointerEvents: "none", background: `radial-gradient(120% 100% at 0% 0%, ${f.accent}2e, transparent 62%)`, boxShadow: `inset 0 0 0 1px ${f.accent}70` }}
                      />
                      <FirmMark id={f.id} size={42} />
                      <span className="relative text-[0.8125rem] font-medium leading-tight tracking-tight text-foreground">{f.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => { setFirm(null); setCustom(true); setSize(null); setStep("setup"); }}
              className="group flex w-full items-center gap-3 rounded-2xl border border-dashed border-border/70 p-3 text-left text-[0.8125rem] text-muted-foreground transition-all duration-300 hover:border-primary/45 hover:text-foreground"
            >
              <span className="grid h-[2.125rem] w-[2.125rem] place-items-center rounded-xl border border-border/70 transition-colors group-hover:border-primary/50 group-hover:text-primary"><Sparkles className="h-4 w-4" /></span>
              Another firm — enter the rules yourself
            </button>
          </div>
        )}

        {step === "setup" && (
          <div className="mt-6 space-y-6">
            {kind === "prop" && firm && view && (
              <>
                <div className="flex items-center gap-3">
                  <FirmMark id={firm.id} size={46} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[0.9375rem] font-semibold tracking-tight text-foreground">{firm.name}</div>
                    <div className="text-[0.6875rem] text-muted-foreground">{view.market} · {DD_LABEL[view.dd]} max loss</div>
                  </div>
                  <div className="inline-flex rounded-full border border-border/70 bg-foreground/[0.03] p-0.5 text-xs font-medium">
                    {firm.stages.map((s) => (
                      <button key={s} type="button" onClick={() => setStage(s)} className={`rounded-full px-3.5 py-1.5 transition-colors ${stage === s ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}>{s}</button>
                    ))}
                  </div>
                </div>

                {firm.alt && (
                  <div>
                    <Label className="mb-2 block text-[0.625rem] uppercase tracking-[0.18em] text-muted-foreground">Account type</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {marketsOf(firm).map((m) => {
                        const on = market === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => { setMarket(m); setSize(null); }}
                            aria-pressed={on}
                            className={`relative rounded-2xl border px-3 py-3 text-left transition-all ${on ? "border-primary bg-primary/[0.09] shadow-[0_0_1.125rem_rgba(var(--theme-ui-rgb),calc(0.22*var(--glow)))]" : "border-border/60 bg-foreground/[0.03] hover:border-primary/40"}`}
                          >
                            <span className="block text-[0.875rem] font-semibold tracking-tight text-foreground">{MARKET_SHORT[m]}</span>
                            <span className="block text-[0.65625rem] text-muted-foreground">{m === "Futures" ? "CME futures" : "Forex, indices, metals"}</span>
                            {on && <Check className="absolute right-2 top-2 h-3 w-3 text-primary" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <Label className="mb-2 block text-[0.625rem] uppercase tracking-[0.18em] text-muted-foreground">Account size</Label>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {view.sizes.map((s) => {
                      const on = size?.size === s.size;
                      return (
                        <button
                          key={s.size}
                          type="button"
                          onClick={() => setSize(s)}
                          className={`relative rounded-2xl border px-2 py-3.5 text-center transition-all ${on ? "border-primary bg-primary/[0.09] shadow-[0_0_1.125rem_rgba(var(--theme-ui-rgb),calc(0.22*var(--glow)))]" : "border-border/60 bg-foreground/[0.03] hover:border-primary/40"}`}
                        >
                          <span className="metric-num block text-[1.0625rem] font-semibold text-foreground">{fmtSize(s.size)}</span>
                          <span className="block text-[0.625rem] text-muted-foreground">{money(s.size)}</span>
                          {on && <Check className="absolute right-1.5 top-1.5 h-3 w-3 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {size && rules && (
                  <div className="overflow-hidden rounded-2xl border border-border/60 bg-border/40">
                    <div className="grid grid-cols-2 gap-px">
                      {[
                        ["Profit target", stage === "Evaluation" ? money(rules.target ?? 0) : "—"],
                        ["Max loss (MLL)", money(rules.mll ?? 0)],
                      ].map(([k, v]) => (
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
                            ? stage === "Evaluation" && size.dllFunded
                              ? `None in the evaluation. Switch on to track your own (${money(dllAmount)}, half the max loss).`
                              : `This firm has none. Switch on to track your own (${money(dllAmount)}, half the max loss).`
                            : view?.dllOptional
                              ? "Optional with this firm. Switch on if yours has it."
                              : "Part of this firm's rules."}
                        </div>
                      </div>
                      <Switch checked={dllOn} onCheckedChange={setDllOn} aria-label="Track a daily loss limit" />
                    </div>
                  </div>
                )}
                {view.note && <p className="-mt-2 text-[0.6875rem] text-muted-foreground">{view.note} Confirm against your firm's current rules — you can edit these numbers later.</p>}
              </>
            )}

            {kind === "prop" && custom && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Account size ($)</Label>
                  <Input type="number" inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1.5"><Label>Profit target</Label><Input type="number" inputMode="decimal" value={cTarget} onChange={(e) => setCTarget(e.target.value)} placeholder="3000" /></div>
                  <div className="space-y-1.5"><Label>Max loss</Label><Input type="number" inputMode="decimal" value={cMll} onChange={(e) => setCMll(e.target.value)} placeholder="2000" /></div>
                  <div className="space-y-1.5"><Label>Daily loss</Label><Input type="number" inputMode="decimal" value={cDll} onChange={(e) => setCDll(e.target.value)} placeholder="optional" /></div>
                </div>
              </div>
            )}

            {kind !== "prop" && (
              <>
                <div>
                  <Label className="mb-2 block text-[0.625rem] uppercase tracking-[0.18em] text-muted-foreground">Starting balance</Label>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {PERSONAL_SIZES.map((n) => {
                      const on = Number(balance) === n;
                      return (
                        <button key={n} type="button" onClick={() => setBalance(String(n))} className={`rounded-lg border py-2 text-xs font-semibold transition-all ${on ? "border-primary bg-primary/[0.09] text-primary" : "border-border/60 bg-foreground/[0.03] text-foreground/80 hover:border-primary/40"}`}>
                          {fmtSize(n)}
                        </button>
                      );
                    })}
                  </div>
                  <Input className="mt-2" type="number" inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} placeholder="Custom amount" />
                </div>
                <div>
                  <Label className="mb-2 block text-[0.625rem] uppercase tracking-[0.18em] text-muted-foreground">Icon</Label>
                  <div className="flex flex-wrap gap-2">
                    {ACCOUNT_GLYPHS.map((e) => (
                      <button key={e} type="button" onClick={() => setIcon(e)} aria-label={e} className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-all ${glyphId(icon) === e ? "border-primary bg-primary/15" : "border-border/60 bg-background/40 hover:border-white/30"}`}>
                        <Glyph value={e} className="h-[1.1875rem] w-[1.1875rem]" />
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <Label>Account name</Label>
              <Input value={name} onChange={(e) => { setName(e.target.value); setNameTouched(true); }} />
            </div>
            <Button onClick={create} disabled={!canCreate} className="ap-solid w-full bg-foreground font-semibold hover:bg-foreground/90 disabled:opacity-40">Create account</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
