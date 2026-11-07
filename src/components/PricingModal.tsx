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
  "Unlimited trades & accounts",
  "Advanced analytics, daily & weekly reviews",
  "Calendar heatmap & session breakdown",
  "Premium share cards for Discord / X",
  "Priority support",
];

type Cycle = "monthly" | "yearly";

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
  const trialEligible = !sub.hasUsedTrial;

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
  const cycle: Cycle = trialEligible ? pickedCycle : "monthly";
  const yearly = cycle === "yearly";
  const price = yearly ? 90 : 10;
  const cta = loading ? null : trialEligible ? "Start 7-day free trial" : yearly ? "Subscribe · $90 / year" : "Subscribe · $10 / month";

  return (
    <Dialog open={open} onOpenChange={forced ? () => {} : onOpenChange}>
      <DialogContent
        {...forcedProps}
        className="mx-auto max-h-[92vh] w-full max-w-[460px] overflow-y-auto overscroll-contain rounded-3xl border border-white/10 bg-[#0b0b0d] p-0 shadow-[0_40px_120px_-30px_rgba(0,0,0,0.95)]"
      >
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, rgba(var(--theme-ui-rgb), 0.7), transparent)" }} />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40 opacity-70" style={{ background: "radial-gradient(70% 100% at 50% 0%, rgba(var(--theme-ui-rgb), calc(0.12 * var(--glow))), transparent 75%)" }} />

        <div className="relative px-7 pb-7 pt-9 sm:px-9">
          <DialogHeader className="items-center space-y-0 text-center">
            <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.26em] text-primary">
              Trade Sentinel Pro <VerifiedSeal size={16} className="text-primary" />
            </div>
            <DialogTitle className="mt-3 text-[1.7rem] font-semibold leading-tight tracking-tight">
              {forced ? "Choose your plan" : "Unlock everything"}
            </DialogTitle>
            <DialogDescription className="mt-2 max-w-[320px] text-[13px] leading-relaxed">
              {forced
                ? trialEligible
                  ? "A Pro plan is required to open your journal. Start with 7 days free."
                  : "A Pro plan is required to open your journal. Your trial was already used, so billing starts today."
                : trialEligible
                  ? "7 days free. Cancel any time."
                  : "Your trial was already used. Subscribe to continue with Pro."}
            </DialogDescription>
          </DialogHeader>

          {/* billing period */}
          {trialEligible && <div role="tablist" aria-label="Billing period" className="mx-auto mt-7 grid w-full max-w-[280px] grid-cols-2 rounded-full border border-white/10 bg-white/[0.03] p-1 text-[12.5px] font-medium">
            {(["monthly", "yearly"] as const).map((c) => (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={cycle === c}
                onClick={() => setCycle(c)}
                className={cn(
                  "relative rounded-full px-3 py-2 transition-colors",
                  cycle === c ? "bg-white text-black" : "text-muted-foreground hover:text-white",
                )}
              >
                {c === "monthly" ? "Monthly" : "Yearly"}
                {c === "yearly" && <span className={cn("ml-1.5 text-[10px] font-semibold", cycle === c ? "text-emerald-700" : "text-primary")}>−25%</span>}
              </button>
            ))}
          </div>}

          {/* price */}
          <div className={cn("text-center", trialEligible ? "mt-8" : "mt-7")}>
            <div className="flex items-baseline justify-center gap-2">
              {yearly && <span className="metric-num text-[15px] text-muted-foreground line-through decoration-white/30">$120</span>}
              <span className="metric-num tabular-nums leading-none" style={{ fontSize: "4.2rem", fontWeight: 200, letterSpacing: "-0.045em" }}>${price}</span>
              <span className="text-[14px] text-muted-foreground">/ {yearly ? "year" : "month"}</span>
            </div>
            <div className="mt-2 text-[12.5px] text-muted-foreground">
              {yearly ? "That's $7.50 a month, billed once a year" : "Billed monthly"}
              {trialEligible ? " · after your free week" : ""}
            </div>
          </div>

          <ul className="mx-auto mt-7 max-w-[340px] space-y-3 border-t border-white/[0.07] pt-7">
            {FEATURES.map((f) => (
              <li key={f} className="flex items-center gap-3 text-[13.5px] text-foreground/90">
                <Check className="h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={2.5} />
                {f}
              </li>
            ))}
          </ul>

          <Button
            onClick={() => handleCheckout(cycle)}
            disabled={loading}
            className="mt-8 h-12 w-full rounded-full bg-white text-[14px] font-semibold text-black transition-transform hover:bg-white/90 active:scale-[0.99]"
          >
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : cta}
          </Button>

          <p className="mt-4 text-center text-[11.5px] leading-relaxed text-muted-foreground">
            {trialEligible ? "No charge until day 7" : "Billed immediately"} · 30-day money-back guarantee
            <br />
            <span className="mt-1.5 inline-flex items-center gap-1.5">
              <VerifiedSeal size={14} className="text-primary" /> Secure payment by Paddle · your card details never touch our servers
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
