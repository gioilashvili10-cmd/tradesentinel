import { useState } from "react";
import { Check, Loader2, Sparkles, Crown, Zap } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { usePaddleCheckout } from "@/hooks/usePaddleCheckout";
import { useSubscription } from "@/hooks/useSubscription";
import { getSession } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const FEATURES = [
  "Unlimited trades & accounts",
  "Advanced analytics & AI insights",
  "Calendar heatmap & session breakdown",
  "Premium share cards for Discord / X",
  "Priority support",
  "Everything in Free, forever",
];

type Cycle = "monthly" | "yearly";

export function PricingModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [cycle, setCycle] = useState<Cycle>("yearly");
  const { openCheckout, loading } = usePaddleCheckout();
  const sub = useSubscription();
  const session = getSession();

  const handleCheckout = async () => {
    const user = session;
    if (!user) {
      toast.error("Please sign in to start your trial.");
      return;
    }
    try {
      await openCheckout({
        priceId: cycle === "monthly" ? "pro_monthly" : "pro_yearly",
        customerEmail: user.email ?? undefined,
        customData: { userId: user.id },
      });
    } catch (e) {
      console.error(e);
      toast.error("Could not open checkout. Please try again.");
    }
  };

  if (sub.isPro) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="glass-card max-w-md border-emerald-500/30">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-2xl">
              <Crown className="h-6 w-6 text-emerald-400" />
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-card max-w-2xl overflow-hidden border-emerald-500/20 p-0">
        <div className="relative bg-gradient-to-b from-emerald-500/10 via-transparent to-transparent p-6 sm:p-8">
          <DialogHeader className="text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/10 shadow-[0_0_40px_rgba(16,185,129,0.35)]">
              <Sparkles className="h-6 w-6 text-emerald-300" />
            </div>
            <DialogTitle className="text-3xl font-bold tracking-tight">
              Unlock Trade Sentinel <span className="text-emerald-400">Pro</span>
            </DialogTitle>
            <DialogDescription className="text-base">
              7 Days Free Trial — Cancel Anytime.
            </DialogDescription>
          </DialogHeader>

          {/* Cycle toggle */}
          <div className="mx-auto mt-6 inline-flex w-full max-w-xs items-center rounded-full border border-white/10 bg-black/40 p-1">
            <button
              onClick={() => setCycle("monthly")}
              className={cn(
                "flex-1 rounded-full px-4 py-1.5 text-sm font-semibold transition",
                cycle === "monthly" ? "bg-white/10 text-white" : "text-muted-foreground",
              )}
            >
              Monthly
            </button>
            <button
              onClick={() => setCycle("yearly")}
              className={cn(
                "flex-1 rounded-full px-4 py-1.5 text-sm font-semibold transition",
                cycle === "yearly"
                  ? "bg-emerald-500/20 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.35)]"
                  : "text-muted-foreground",
              )}
            >
              Yearly
              <span className="ml-1.5 rounded-full bg-emerald-500/30 px-1.5 py-0.5 text-[10px] text-emerald-100">
                -25%
              </span>
            </button>
          </div>

          {/* Price */}
          <div className="mt-8 flex items-end justify-center gap-3">
            {cycle === "yearly" && (
              <span className="metric-num pb-2 text-xl text-muted-foreground line-through decoration-red-500/60">
                $120
              </span>
            )}
            <span className="metric-num text-6xl font-extrabold tracking-tight text-white">
              ${cycle === "monthly" ? "10" : "90"}
            </span>
            <span className="pb-2 text-sm text-muted-foreground">
              /{cycle === "monthly" ? "month" : "year"}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-center gap-2">
            {cycle === "yearly" && (
              <Badge className="border-emerald-400/40 bg-emerald-500/15 text-emerald-200">
                <Zap className="mr-1 h-3 w-3" /> Save 25% · $30 off
              </Badge>
            )}
            <Badge variant="outline" className="border-emerald-500/30 text-emerald-200">
              7-day free trial
            </Badge>
          </div>

          {/* Features */}
          <ul className="mx-auto mt-8 grid max-w-md gap-2.5 text-sm">
            {FEATURES.map((f) => (
              <li key={f} className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 flex-none text-emerald-400" />
                <span>{f}</span>
              </li>
            ))}
          </ul>

          <Button
            onClick={handleCheckout}
            disabled={loading}
            className="mt-8 h-12 w-full bg-emerald-500 text-base font-semibold text-black hover:bg-emerald-400 shadow-[0_0_30px_rgba(16,185,129,0.45)]"
          >
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <>Start 7-Day Free Trial</>
            )}
          </Button>
          <p className="mt-3 text-center text-xs text-muted-foreground">
            No charge until day 7. Cancel anytime in your account settings.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
