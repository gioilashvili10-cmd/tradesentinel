import { useEffect, useState } from "react";
import { Lock, ShieldCheck, Loader2, CreditCard, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useSubscription } from "@/hooks/useSubscription";
import { openBillingPortal } from "@/lib/billing-portal.functions";
import { getPaddleEnvironment } from "@/lib/paddle";
import { PricingModal } from "@/components/PricingModal";
import { toast } from "sonner";

/**
 * Global lock overlay shown when a user's paid subscription has lapsed.
 * Dismissable so users can still browse their historical data, but returns
 * every time they try to hit a premium action (via the exported hook).
 */
export function ExpiredLockDialog() {
  const sub = useSubscription();
  const [open, setOpen] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (sub.loading) return;
    // Auto-show once per session when expired or past due
    if ((sub.isExpired || sub.isPastDue) && !sub.isPro) {
      const seen = sessionStorage.getItem("ts-expired-seen");
      if (!seen) {
        setOpen(true);
        sessionStorage.setItem("ts-expired-seen", "1");
      }
    }
  }, [sub.loading, sub.isExpired, sub.isPastDue, sub.isPro]);

  const isPastDue = sub.isPastDue;
  const title = isPastDue ? "Payment Failed" : "Subscription Expired";
  const body = isPastDue
    ? "We couldn't process your last payment. Update your billing method to keep your Pro access active — your historical trades are safe."
    : "Your Pro subscription has ended. Your logged trades and analytics history are all safe — renew to unlock daily journaling, AI insights, and advanced metrics.";

  const handleManage = async () => {
    setBusy(true);
    try {
      const { url } = await openBillingPortal({ data: { environment: getPaddleEnvironment() } });
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err: any) {
      toast.error(err?.message || "Could not open billing portal");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md overflow-hidden border-white/10 bg-zinc-950/85 p-0 backdrop-blur-2xl">
          <div className="relative">
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(ellipse at top, rgba(16,185,129,0.18), transparent 60%)",
              }}
            />
            <div className="relative p-6 sm:p-7">
              <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/10 shadow-[0_0_28px_-4px_rgba(16,185,129,0.6)]">
                <Lock className="h-5 w-5 text-emerald-300" />
              </div>
              <DialogTitle className="text-xl font-bold tracking-tight text-foreground">
                {title}
              </DialogTitle>
              <DialogDescription className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {body}
              </DialogDescription>

              <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] p-3 text-xs text-emerald-100/90">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                <span>
                  All your existing trades, accounts, and stats remain intact. Renewing instantly
                  restores full access.
                </span>
              </div>

              <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                <Button
                  onClick={() => {
                    setOpen(false);
                    setPricingOpen(true);
                  }}
                  className="flex-1 bg-emerald-500 text-emerald-950 hover:bg-emerald-400 shadow-[0_0_22px_-4px_rgba(16,185,129,0.7)]"
                >
                  <Sparkles className="mr-1 h-4 w-4" /> Renew Pro
                </Button>
                <Button
                  onClick={handleManage}
                  disabled={busy}
                  variant="outline"
                  className="flex-1 border-white/15 bg-white/5 hover:bg-white/10"
                >
                  {busy ? (
                    <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                  ) : (
                    <CreditCard className="mr-1 h-4 w-4" />
                  )}
                  Manage Billing
                </Button>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="mt-3 w-full text-center text-[11px] uppercase tracking-widest text-muted-foreground/70 hover:text-foreground"
              >
                View my historical data
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <PricingModal open={pricingOpen} onOpenChange={setPricingOpen} />
    </>
  );
}

/** Reopen the lock/pricing flow from anywhere via a custom event. */
export function triggerRenewFlow() {
  window.dispatchEvent(new CustomEvent("ts:open-renew"));
}
