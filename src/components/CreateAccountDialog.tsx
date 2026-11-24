import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Glyph, glyphId, ACCOUNT_GLYPHS } from "@/components/Glyph";
import { FirmMark } from "@/components/FirmMark";
import { type Account, loadAccounts, saveAccounts, setActiveAccountId } from "@/lib/accounts";
import { DD_LABEL, FIRMS, fmtSize, rulesFor, type AccountRules, type Firm, type FirmSize } from "@/lib/prop-firms";
import { ArrowLeft, ArrowRight, Check, Flag, Landmark, Layers, Sparkles } from "lucide-react";

type Kind = "prop" | "live" | "demo";
type Step = "kind" | "firm" | "setup";
const money = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const PERSONAL_SIZES = [1_000, 5_000, 10_000, 25_000, 50_000, 100_000];

const KINDS: { id: Kind; title: string; sub: string; icon: React.ReactNode }[] = [
  { id: "prop", title: "Prop firm", sub: "Pick your firm and size. Target, max loss and daily loss are filled in and tracked.", icon: <Flag className="h-[18px] w-[18px]" /> },
  { id: "live", title: "Personal", sub: "Your own money at a broker.", icon: <Landmark className="h-[18px] w-[18px]" /> },
  { id: "demo", title: "Demo", sub: "Paper trading or practice.", icon: <Layers className="h-[18px] w-[18px]" /> },
];

export function CreateAccountDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [step, setStep] = useState<Step>("kind");
  const [kind, setKind] = useState<Kind>("prop");
  const [firm, setFirm] = useState<Firm | null>(null);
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
  const [dllAmt, setDllAmt] = useState("");

  useEffect(() => {
    if (!open) return;
    setStep("kind"); setKind("prop"); setFirm(null); setCustom(false); setStage("Evaluation"); setSize(null);
    setName(""); setNameTouched(false); setBalance("10000"); setIcon("wallet"); setCTarget(""); setCMll(""); setCDll(""); setDllOn(false); setDllAmt("");
  }, [open]);

  // Picking a size sets the daily-loss switch from the firm preset (the user can still turn it on or off).
  useEffect(() => {
    if (kind === "prop" && firm && size) { setDllOn(!!size.dll); setDllAmt(String(size.dll ?? Math.round(size.mll / 2))); }
  }, [kind, firm, size]);

  // Suggested name follows the choices until the user types their own.
  const suggested = useMemo(() => {
    if (kind === "prop" && firm && size) return `${firm.name.split(" ")[0]} ${fmtSize(size.size)}${stage === "Funded" ? " Funded" : ""}`;
    if (kind === "prop" && custom) return "Prop account";
    return kind === "demo" ? "Demo account" : "Main account";
  }, [kind, firm, size, stage, custom]);
  useEffect(() => { if (!nameTouched) setName(suggested); }, [suggested, nameTouched]);

  const rules: AccountRules | undefined =
    kind === "prop" && firm && size
      ? { ...rulesFor(firm, size, stage), dll: dllOn ? Number(dllAmt) || undefined : undefined }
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
    if (!canCreate) return;
    const a: Account = {
      id: crypto.randomUUID(),
      name: name.trim(),
      balance: startBalance,
      type: kind === "prop" ? stage : kind === "live" ? "Live" : "Demo",
      icon: kind === "prop" ? "briefcase" : icon,
      createdAt: new Date().toISOString(),
      ...(kind === "prop" ? { firm: firm?.id, stage, rules } : {}),
    };
    const list = loadAccounts();
    list.push(a);
    saveAccounts(list);
    setActiveAccountId(a.id);
    onOpenChange(false);
  }

  const heading = step === "kind" ? "New account" : step === "firm" ? "Choose your firm" : kind === "prop" ? "Size & rules" : "Account details";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-primary/20 bg-background sm:max-w-[560px]">
        <DialogHeader>
          <div className="flex items-center gap-2">
            {step !== "kind" && (
              <button type="button" onClick={back} aria-label="Back" className="-ml-1 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground">
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <DialogTitle>{heading}</DialogTitle>
          </div>
          <DialogDescription className="sr-only">Create a trading account</DialogDescription>
          <div className="mt-2 flex gap-1.5" aria-hidden>
            {(kind === "prop" ? ["kind", "firm", "setup"] : ["kind", "setup"]).map((s, i, arr) => {
              const at = arr.indexOf(step);
              return <i key={s} className="h-[2px] flex-1 rounded-full transition-colors duration-300" style={{ background: i <= at ? "rgb(var(--theme-ui-rgb))" : "rgba(255,255,255,0.1)" }} />;
            })}
          </div>
        </DialogHeader>

        {step === "kind" && (
          <div className="space-y-2.5">
            {KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => { setKind(k.id); setStep(k.id === "prop" ? "firm" : "setup"); }}
                className="group flex w-full items-center gap-3.5 rounded-xl border border-border/60 bg-foreground/[0.03] p-3.5 text-left transition-all hover:border-primary/40 hover:bg-primary/[0.05]"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-border/60 bg-background/60 text-primary">{k.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">{k.title}</span>
                  <span className="block text-xs leading-snug text-muted-foreground">{k.sub}</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </button>
            ))}
          </div>
        )}

        {step === "firm" && (
          <div className="space-y-3">
            {(["Futures", "Forex / CFD"] as const).map((m) => (
              <div key={m}>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{m}</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {FIRMS.filter((f) => f.market === m).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => { setFirm(f); setCustom(false); setSize(null); setStage("Evaluation"); setStep("setup"); }}
                      className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-foreground/[0.03] p-2.5 text-left transition-all hover:border-primary/40 hover:bg-primary/[0.05]"
                    >
                      <FirmMark id={f.id} size={34} />
                      <span className="min-w-0 text-[13px] font-medium leading-tight text-foreground">{f.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => { setFirm(null); setCustom(true); setSize(null); setStep("setup"); }}
              className="flex w-full items-center gap-2.5 rounded-xl border border-dashed border-border/70 p-2.5 text-left text-[13px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              <span className="grid h-[34px] w-[34px] place-items-center rounded-lg border border-border/60"><Sparkles className="h-4 w-4" /></span>
              Another firm — enter the rules yourself
            </button>
          </div>
        )}

        {step === "setup" && (
          <div className="space-y-5">
            {kind === "prop" && firm && (
              <>
                <div className="flex items-center gap-3">
                  <FirmMark id={firm.id} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-foreground">{firm.name}</div>
                    <div className="text-[11px] text-muted-foreground">{firm.market} · {DD_LABEL[firm.dd]} max loss</div>
                  </div>
                  <div className="inline-flex rounded-lg border border-border/60 bg-foreground/[0.03] p-0.5 text-xs font-medium">
                    {firm.stages.map((s) => (
                      <button key={s} type="button" onClick={() => setStage(s)} className={`rounded-md px-3 py-1.5 transition-colors ${stage === s ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}>{s}</button>
                    ))}
                  </div>
                </div>

                <div>
                  <Label className="mb-2 block text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Account size</Label>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {firm.sizes.map((s) => {
                      const on = size?.size === s.size;
                      return (
                        <button
                          key={s.size}
                          type="button"
                          onClick={() => setSize(s)}
                          className={`relative rounded-xl border px-2 py-3 text-center transition-all ${on ? "border-primary bg-primary/[0.09] shadow-[0_0_18px_rgba(var(--theme-ui-rgb),calc(0.22*var(--glow)))]" : "border-border/60 bg-foreground/[0.03] hover:border-primary/40"}`}
                        >
                          <span className="metric-num block text-[17px] font-semibold text-foreground">{fmtSize(s.size)}</span>
                          <span className="block text-[10px] text-muted-foreground">{money(s.size)}</span>
                          {on && <Check className="absolute right-1.5 top-1.5 h-3 w-3 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {size && rules && (
                  <div className="overflow-hidden rounded-xl border border-border/60 bg-border/40">
                    <div className="grid grid-cols-2 gap-px">
                      {[
                        ["Profit target", stage === "Evaluation" ? money(rules.target ?? 0) : "—"],
                        ["Max loss (MLL)", money(rules.mll ?? 0)],
                      ].map(([k, v]) => (
                        <div key={k} className="bg-background px-3 py-2.5">
                          <div className="text-[9px] uppercase tracking-[0.16em] text-muted-foreground">{k}</div>
                          <div className="metric-num mt-0.5 text-sm font-semibold text-foreground">{v}</div>
                        </div>
                      ))}
                    </div>
                    <div className="mt-px flex items-center gap-3 bg-background px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-[9px] uppercase tracking-[0.16em] text-muted-foreground">Daily loss limit (DLL)</div>
                        <div className="text-[11px] text-muted-foreground">{size.dll ? "Part of this firm's rules." : "This firm has none — switch on to track your own."}</div>
                      </div>
                      {dllOn && (
                        <div className="relative w-[112px] shrink-0">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
                          <Input type="number" inputMode="decimal" value={dllAmt} onChange={(e) => setDllAmt(e.target.value)} className="h-9 pl-6" aria-label="Daily loss limit" />
                        </div>
                      )}
                      <Switch checked={dllOn} onCheckedChange={setDllOn} aria-label="Track a daily loss limit" />
                    </div>
                  </div>
                )}
                {firm.note && <p className="-mt-2 text-[11px] text-muted-foreground">{firm.note} Confirm against your firm's current rules — you can edit these numbers later.</p>}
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
                  <Label className="mb-2 block text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Starting balance</Label>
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
                  <Label className="mb-2 block text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Icon</Label>
                  <div className="flex flex-wrap gap-2">
                    {ACCOUNT_GLYPHS.map((e) => (
                      <button key={e} type="button" onClick={() => setIcon(e)} aria-label={e} className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-all ${glyphId(icon) === e ? "border-primary bg-primary/15" : "border-border/60 bg-background/40 hover:border-white/30"}`}>
                        <Glyph value={e} className="h-[19px] w-[19px]" />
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
