import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check, CreditCard, Loader2, Sparkles, Crown, Zap } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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

type PlanProps = {
  cycle: Cycle;
  featured?: boolean;
  loading: boolean;
  trialEligible: boolean;
  onCheckout: (c: Cycle) => void;
};

function PlanCard({ cycle, featured, loading, trialEligible, onCheckout }: PlanProps) {
  const isYearly = cycle === "yearly";
  const price = isYearly ? "90" : "10";
  const period = isYearly ? "year" : "month";

  return (
    <div
      className={cn(
        "relative flex flex-col rounded-2xl border p-5 sm:p-6 transition",
        featured
          ? "border-primary/50 bg-gradient-to-b from-primary/10 to-transparent shadow-[0_0_40px_-10px_rgba(var(--theme-ui-rgb),calc(0.55*var(--glow)))]"
          : "border-white/10 bg-white/[0.02]",
      )}
    >
      {featured && (
        <Badge className="absolute -top-3 left-1/2 -translate-x-1/2 border-primary/50 bg-primary/20 text-foreground">
          <Zap className="mr-1 h-3 w-3" /> Save 25%
        </Badge>
      )}

      <div className="mb-4 flex items-center justify-between">
        <div>
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            {isYearly ? "Yearly" : "Monthly"}
          </div>
          <div className="mt-1 text-lg font-semibold text-white">Pro Plan</div>
        </div>
        {featured && <Crown className="h-5 w-5 text-primary" />}
      </div>

      <div className="flex items-end gap-2">
        {isYearly && (
          <span className="metric-num pb-1.5 text-base text-muted-foreground line-through decoration-red-500/60">
            $120
          </span>
        )}
        <span className="metric-num text-5xl font-extrabold tracking-tight text-white">
          ${price}
        </span>
        <span className="pb-2 text-sm text-muted-foreground">/{period}</span>
      </div>

      <div className="mt-2">
        <Badge variant="outline" className="border-primary/30 text-primary">
          {trialEligible ? "7 Days Free Trial · Cancel Anytime" : "Paid Today · Cancel Anytime"}
        </Badge>
      </div>

      <ul className="mt-5 space-y-2 text-sm">
        {FEATURES.map((f) => (
          <li key={f} className="flex items-start gap-2">
            <Check className="mt-0.5 h-4 w-4 flex-none text-primary" />
            <span className="text-foreground">{f}</span>
          </li>
        ))}
      </ul>

      <Button
        onClick={() => onCheckout(cycle)}
        disabled={loading}
        className={cn(
          "mt-6 h-11 w-full font-semibold",
          featured
            ? "bg-primary text-black hover:bg-primary shadow-[0_0_30px_rgba(var(--theme-ui-rgb),calc(0.45*var(--glow)))]"
            : "bg-white/10 text-white hover:bg-white/15",
        )}
      >
        {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : trialEligible ? "Start 7-Day Free Trial" : "Subscribe to Pro"}
      </Button>
    </div>
  );
}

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
        <DialogContent className="max-w-md border-primary/30 bg-background/90 backdrop-blur-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-2xl">
              <Crown className="h-6 w-6 text-primary" />
              You're on Pro
            </DialogTitle>
            <DialogDescription>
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

  return (
    <Dialog open={open} onOpenChange={forced ? () => {} : onOpenChange}>
      <DialogContent
        {...forcedProps}
        className="max-w-2xl w-full mx-auto max-h-[90vh] overflow-y-auto overscroll-contain border border-border bg-background/80 p-6 rounded-2xl backdrop-blur-xl sm:p-8"
      >
        <DialogHeader className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/40 bg-primary/10 shadow-[0_0_40px_rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))]">
            <Sparkles className="h-6 w-6 text-primary" />
          </div>
          <DialogTitle className="text-3xl font-bold tracking-tight">
            {forced ? (
              <>Choose Your <span className="text-primary">Plan</span></>
            ) : (
              <>Unlock Trade Sentinel <span className="text-primary">Pro</span></>
            )}
          </DialogTitle>
          <DialogDescription className="text-base">
            {forced
              ? trialEligible
                ? "A Pro plan is required to access your journal. Start with a 7-day free trial — cancel anytime."
                : "A Pro plan is required to access your journal. Your trial has already been used, so checkout starts paid Pro immediately."
              : trialEligible
                ? "7 Days Free Trial — Cancel Anytime."
                : "Your previous trial has already been used. Subscribe to continue with Pro."}
          </DialogDescription>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-muted-foreground">
              Apple Pay
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-muted-foreground">
              Google Pay
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-muted-foreground">
              <CreditCard className="h-3.5 w-3.5" /> Card
            </span>
          </div>
        </DialogHeader>

        <div className={cn("mt-6 grid gap-4", trialEligible ? "sm:grid-cols-2" : "mx-auto max-w-sm")}>
          <PlanCard cycle="monthly" loading={loading} trialEligible={trialEligible} onCheckout={handleCheckout} />
          {trialEligible && (
            <PlanCard cycle="yearly" featured loading={loading} trialEligible={trialEligible} onCheckout={handleCheckout} />
          )}
        </div>

        <p className="mt-4 text-center text-xs text-muted-foreground">
          {trialEligible
            ? "No charge until day 7. Cancel anytime in your account settings."
            : "Trial access is one-time only. Returning subscriptions are billed immediately."}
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
          <div className="mt-3 text-center text-[11px] uppercase tracking-widest text-muted-foreground/60">
            Signed in as guest?{" "}
            <button
              type="button"
              onClick={async () => {
                await supabase.auth.signOut();
                window.location.href = "/auth";
              }}
              className="text-primary hover:text-primary underline decoration-dotted"
            >
              Sign out
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
