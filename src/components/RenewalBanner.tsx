import { useState } from "react";
import { AlertTriangle, CreditCard, Loader2, X } from "lucide-react";
import { useSubscription } from "@/hooks/useSubscription";
import { openBillingPortal } from "@/lib/billing-portal.functions";
import { getBillingEnvironment } from "@/lib/billing";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/island-toast";

export function RenewalBanner({ onRenew }: { onRenew?: () => void }) {
  const sub = useSubscription();
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);

  if (sub.loading || sub.isLifetime || dismissed) return null;

  // Only warn active users when renewal is within 3 days
  const showWarning = sub.isPro && sub.daysRemaining !== null && sub.daysRemaining <= 3;
  const showPastDue = sub.isPastDue;
  const showExpired = sub.isExpired && !sub.isPastDue;

  if (!showWarning && !showPastDue && !showExpired) return null;

  const handleManage = async () => {
    setBusy(true);
    try {
      const { url } = await openBillingPortal({ data: { environment: getBillingEnvironment() } });
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err: any) {
      toast.error(err?.message || "Could not open billing portal");
    } finally {
      setBusy(false);
    }
  };

  const isUrgent = showPastDue || showExpired;
  const days = sub.daysRemaining ?? 0;

  const message = showPastDue
    ? "Your last payment failed. Update your billing to keep Realm+ access."
    : showExpired
      ? "Your Realm+ subscription has expired. Renew now to unlock premium features."
      : sub.isTrialing
        ? `Your free trial ends in ${days} day${days === 1 ? "" : "s"}. You'll be charged automatically unless canceled.`
        : sub.cancelAtPeriodEnd
          ? `Your Realm+ subscription ends in ${days} day${days === 1 ? "" : "s"}. Reactivate to keep access.`
          : `Your Realm+ subscription renews in ${days} day${days === 1 ? "" : "s"}. Manage billing anytime.`;

  return (
    <div
      className={cn(
        "relative flex flex-wrap items-center gap-3 border-b px-4 py-2.5 text-xs sm:text-sm backdrop-blur-md",
        isUrgent
          ? "border-red-500/30 bg-red-500/10 text-red-100"
          : "border-primary/25 bg-primary/[0.06] text-foreground",
      )}
    >
      <AlertTriangle
        className={cn("h-4 w-4 shrink-0", isUrgent ? "text-red-300" : "text-primary")}
      />
      <span className="min-w-0 flex-1 truncate">{message}</span>
      <div className="flex shrink-0 items-center gap-2">
        {showExpired || showPastDue ? (
          <button
            onClick={onRenew}
            className="btn-3d inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold"
          >
            Renew Realm+
          </button>
        ) : null}
        <button
          onClick={handleManage}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-foreground/90 hover:bg-white/10 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <CreditCard className="h-3 w-3" />}
          Manage billing
        </button>
        {!isUrgent && (
          <button
            onClick={() => setDismissed(true)}
            className="rounded-md p-1 text-foreground/60 hover:bg-white/5 hover:text-foreground"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
