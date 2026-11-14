import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import { useSubscription } from "@/hooks/useSubscription";
import { getSession } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { getPaddleEnvironment } from "@/lib/paddle";
import { simulateProUpgrade } from "@/lib/simulate-pro.functions";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const FEATURES = [
  "Replay backtesting on real market data",
  "Discipline checklist & streaks",
  "Session breakdown on your dashboard",
  "Appearance studio: colours, fonts, saved looks",
  "Priority support",
];

type Cycle = "monthly" | "yearly";

// Calm, premium motion: one soft rise-and-fade for the card, the content follows in a quiet stagger, the plan switch glides.
// NOTE: the dialog is centred by the CSS `translate` property (Tailwind v4). These keyframes must only animate an offset via `transform`;
// re-applying -50% here stacks on top of it and throws the card to the top-left.
const PM_CSS = `
.pm-card[data-state=open]{animation:pm-card .42s cubic-bezier(.2,.7,.2,1) both!important}
.pm-card[data-state=closed]{animation:pm-card-out .18s ease-in both!important}
@keyframes pm-card{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes pm-card-out{to{opacity:0;transform:translateY(6px)}}
.pm-in{opacity:0;animation:pm-rise .5s cubic-bezier(.2,.7,.2,1) var(--d,0ms) forwards}
@keyframes pm-rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.pm-swap{animation:pm-swap .28s ease-out both}
@keyframes pm-swap{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.pm-seg{position:relative;display:grid;grid-template-columns:1fr 1fr;width:100%;max-width:260px;padding:3px;border-radius:999px;border:1px solid rgba(255,255,255,.09);background:rgba(255,255,255,.03)}
.pm-thumb{position:absolute;top:3px;bottom:3px;left:3px;width:calc(50% - 3px);border-radius:999px;background:#fff;transition:transform .38s cubic-bezier(.4,0,.2,1)}
.pm-tab{position:relative;z-index:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:8px 10px;font-size:12.5px;font-weight:500;color:rgba(255,255,255,.55);transition:color .25s}
.pm-tab:hover{color:#fff}
.pm-tab[data-on]{color:#0a0a0c}
.pm-save{font-size:10px;font-weight:600;color:rgba(255,255,255,.7);transition:color .25s}
.pm-tab[data-on] .pm-save{color:#0b7a4b}
@media (prefers-reduced-motion:reduce){.pm-card,.pm-in,.pm-swap{animation:none!important;opacity:1!important}.pm-thumb{transition:none}}
`;

export function PricingModal({
  open,
  onOpenChange,
  forced = false,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** When true, dialog cannot be dismissed (no close button, escape/outside-click disabled). */
  forced?: boolean;
}) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [pickedCycle, setCycle] = useState<Cycle>("yearly");
  const sub = useSubscription();
  const session = getSession();
  const isSandbox = getPaddleEnvironment() === "sandbox";
  // The card-less 7-day welcome trial replaced the card trial, so a paid plan always starts billing right away.
  const trialEligible = false;

  // Never leave the spinner running: reset it whenever the dialog closes, and
  // the moment access is confirmed (webhook landed) close the dialog outright.
  useEffect(() => {
    if (!open) setLoading(false);
  }, [open]);

  useEffect(() => {
    if (sub.hasAccess) {
      setLoading(false);
      onOpenChange(false);
    }
  }, [sub.hasAccess, onOpenChange]);

  const handleCheckout = async (cycle: Cycle) => {
    if (!session) {
      toast.error(trialEligible ? "Please sign in to start your trial." : "Please sign in to subscribe.");
      return;
    }
    setLoading(true);
    if (!forced) onOpenChange(false);
    navigate({ to: "/checkout/$cycle", params: { cycle } });
  };

  const handleSimulate = async () => {
    setSimulating(true);
    try {
      await simulateProUpgrade();
      toast.success("Pro unlocked (test mode). Reloading…");
      setTimeout(() => window.location.reload(), 600);
    } catch (e: any) {
      toast.error(e?.message || "Simulation failed");
      setSimulating(false);
    }
  };

  if (sub.isPro && !forced) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-sm border-white/10 bg-background/95 p-8 text-center backdrop-blur-xl">
          <DialogHeader className="items-center text-center">
            <div className="text-[11px] font-medium uppercase tracking-[0.24em] text-primary">Pro</div>
            <DialogTitle className="mt-2 text-2xl font-semibold tracking-tight">You're on Pro</DialogTitle>
            <DialogDescription className="mt-1">
              {sub.isLifetime
                ? "Lifetime access — all premium features unlocked forever."
                : "Your Pro subscription is active. Thanks for supporting Trade Sentinel."}
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    );
  }

  const forcedProps = forced
    ? {
        onEscapeKeyDown: (e: Event) => e.preventDefault(),
        onPointerDownOutside: (e: Event) => e.preventDefault(),
        onInteractOutside: (e: Event) => e.preventDefault(),
        hideClose: true as const,
      }
    : {};

  // The server puts returning users (trial already used) on monthly Pro only, so never offer them yearly.
  const cycle: Cycle = pickedCycle;
  const yearly = cycle === "yearly";
  const price = yearly ? 90 : 10;
  const cta = loading ? null : trialEligible ? "Start 7-day free trial" : yearly ? "Subscribe · $90 / year" : "Subscribe · $10 / month";

  return (
    <Dialog open={open} onOpenChange={forced ? () => {} : onOpenChange}>
      <DialogContent
        {...forcedProps}
        className="pm-card mx-auto max-h-[92vh] w-full max-w-[440px] overflow-y-auto overscroll-contain rounded-[28px] border border-white/[0.08] bg-[#0a0a0c] p-0 shadow-[0_50px_140px_-40px_rgba(0,0,0,0.98)] data-[state=closed]:animate-none data-[state=open]:animate-none"
      >
        <style>{PM_CSS}</style>
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.35), transparent)" }} />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-44" style={{ background: "radial-gradient(60% 100% at 50% 0%, rgba(255,255,255,0.07), transparent 78%)" }} />

        <div className="relative px-7 pb-7 pt-10 sm:px-10">
          <DialogHeader className="items-center space-y-0 text-center">
            <div className="pm-in flex items-center gap-2 text-[10.5px] font-medium uppercase tracking-[0.3em] text-white/60" style={{ ["--d" as string]: "60ms" }}>
              Trade Sentinel Pro <VerifiedSeal size={14} className="text-white/80" />
            </div>
            <DialogTitle className="pm-in mt-4 text-[1.75rem] font-semibold leading-tight tracking-[-0.02em]" style={{ ["--d" as string]: "110ms" }}>
              {forced ? "Choose your plan" : "Unlock everything"}
            </DialogTitle>
            <DialogDescription className="pm-in mt-2.5 max-w-[320px] text-[13px] leading-relaxed text-white/55" style={{ ["--d" as string]: "160ms" }}>
              {forced
                ? trialEligible
                  ? "A Pro plan is required to open your journal. Start with 7 days free."
                  : "A Pro plan is required to open your journal. Your trial was already used, so billing starts today."
                : trialEligible
                  ? "7 days free. Cancel any time."
                  : sub.welcomeTrialEnded
                  ? "Your free trial ended. Continue with Pro, or stay on the free plan."
                  : "Everything unlocked. Cancel any time."}
            </DialogDescription>
          </DialogHeader>

          {/* billing period */}
            <div role="tablist" aria-label="Billing period" className="pm-in pm-seg mx-auto mt-8" style={{ ["--d" as string]: "210ms" }}>
              <span aria-hidden className="pm-thumb" style={{ transform: yearly ? "translateX(100%)" : "translateX(0)" }} />
              {(["monthly", "yearly"] as const).map((c) => (
                <button key={c} type="button" role="tab" aria-selected={cycle === c} onClick={() => setCycle(c)} className="pm-tab" data-on={cycle === c ? "1" : undefined}>
                  {c === "monthly" ? "Monthly" : "Yearly"}
                  {c === "yearly" && <span className="pm-save">−25%</span>}
                </button>
              ))}
            </div>

          {/* price */}
          <div className={cn("pm-in text-center", trialEligible ? "mt-9" : "mt-8")} style={{ ["--d" as string]: "260ms" }}>
            <div key={cycle} className="pm-swap flex items-baseline justify-center gap-2">
              {yearly && <span className="metric-num text-[15px] text-white/35 line-through decoration-white/25">$120</span>}
              <span className="metric-num tabular-nums leading-none" style={{ fontSize: "4.4rem", fontWeight: 200, letterSpacing: "-0.05em" }}>${price}</span>
              <span className="text-[14px] text-white/45">/ {yearly ? "year" : "month"}</span>
            </div>
            <div className="mt-2.5 text-[12.5px] text-white/45">
              {yearly ? "That's $7.50 a month, billed once a year" : "Billed monthly"}
              {trialEligible ? " · after your free week" : ""}
            </div>
          </div>

          <ul className="mx-auto mt-8 max-w-[340px] space-y-3 border-t border-white/[0.07] pt-8">
            {FEATURES.map((f, i) => (
              <li key={f} className="pm-in flex items-center gap-3 text-[13.5px] text-white/85" style={{ ["--d" as string]: `${320 + i * 45}ms` }}>
                <Check className="h-3.5 w-3.5 shrink-0 text-white/60" strokeWidth={2.25} />
                {f}
              </li>
            ))}
          </ul>

          <Button
            onClick={() => handleCheckout(cycle)}
            disabled={loading}
            className="pm-in mt-9 h-12 w-full rounded-full bg-white text-[14px] font-semibold text-black transition-[background-color,transform] duration-200 hover:bg-white/90 active:scale-[0.985]"
            style={{ ["--d" as string]: "560ms" }}
          >
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : cta}
          </Button>

          <p className="pm-in mt-5 text-center text-[11.5px] leading-relaxed text-white/40" style={{ ["--d" as string]: "620ms" }}>
            {trialEligible ? "No charge until day 7" : "Billed immediately"} · 30-day money-back guarantee
            <br />
            <span className="mt-1.5 inline-flex items-center gap-1.5">
              <VerifiedSeal size={13} className="text-white/60" /> Secure payment by Paddle · your card details never touch our servers
            </span>
          </p>

          {isSandbox && (
            <div className="mt-3 text-center">
              <button
                type="button"
                onClick={handleSimulate}
                disabled={simulating}
                className="text-xs text-muted-foreground underline decoration-dotted underline-offset-4 hover:text-primary disabled:opacity-50"
              >
                {simulating ? "Unlocking…" : "Simulate Success (Test Mode)"}
              </button>
            </div>
          )}

          {forced && (
            <div className="mt-4 text-center text-[11px] uppercase tracking-[0.2em] text-muted-foreground/60">
              Not your account?{" "}
              <button
                type="button"
                onClick={async () => {
                  await supabase.auth.signOut();
                  window.location.href = "/auth";
                }}
                className="text-primary underline decoration-dotted underline-offset-4 hover:text-primary"
              >
                Sign out
              </button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
