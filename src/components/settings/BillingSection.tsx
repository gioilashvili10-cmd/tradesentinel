import { useState } from "react";
import {
  CreditCard,
  Crown,
  Loader2,
  Sparkles,
  Calendar,
  ShieldCheck,
  AlertTriangle,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useSubscription } from "@/hooks/useSubscription";
import { openBillingPortal } from "@/lib/billing-portal.functions";
import { cancelSubscription } from "@/lib/cancel-subscription.functions";
import { getBillingEnvironment } from "@/lib/billing";
import { triggerRenewFlow } from "@/components/SubscriptionGate";
import { toast } from "@/lib/island-toast";
import { cn } from "@/lib/utils";


function planLabel(priceId?: string | null) {
  if (priceId === "pro_yearly" || priceId === "pro_yearly_no_trial") return "Realm+ — Yearly";
  if (priceId === "pro_monthly" || priceId === "pro_monthly_no_trial") return "Realm+ — Monthly";
  return null;
}

function statusMeta(sub: ReturnType<typeof useSubscription>) {
  if (sub.isLifetime)
    return { label: "Lifetime", tone: "emerald" as const, icon: Crown };
  if (sub.isWelcomeTrial) return { label: `Free trial · ${sub.welcomeDaysLeft ?? 0} day${sub.welcomeDaysLeft === 1 ? "" : "s"} left`, tone: "emerald" as const, icon: Sparkles };
  if (sub.isTrialing) return { label: "Trialing", tone: "emerald" as const, icon: Sparkles };
  if (sub.isPastDue) return { label: "Past Due", tone: "amber" as const, icon: AlertTriangle };
  if (sub.isExpired) return { label: "Expired", tone: "red" as const, icon: AlertTriangle };
  if (sub.isPro) return { label: "Active", tone: "emerald" as const, icon: ShieldCheck };
  return { label: "Free", tone: "zinc" as const, icon: ShieldCheck };
}

const toneClasses: Record<string, string> = {
  emerald: "border-primary/40 bg-primary/10 text-primary",
  amber: "border-amber-400/40 bg-amber-500/10 text-amber-200",
  red: "border-red-400/40 bg-red-500/10 text-red-200",
  zinc: "border-white/15 bg-white/[0.04] text-muted-foreground",
};

function formatDate(iso?: string | null) {
  if (!iso) return "—";
  try {
    const date = new Date(iso);
    if (!Number.isFinite(date.getTime())) return "—";
    return date.toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "—";
  }
}

export function BillingSection() {
  const sub = useSubscription();
  const [busy, setBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const handleManage = async () => {
    // Pre-open a blank tab synchronously to avoid popup blockers after await.
    // (not "noopener": that makes window.open return nothing, which left an empty tab behind)
    const win = window.open("about:blank", "_blank");
    if (win) win.opener = null;
    setBusy(true);
    try {
      const { url } = await openBillingPortal({
        data: { environment: getBillingEnvironment() },
      });
      if (win) {
        win.location.href = url;
      } else {
        window.location.href = url;
      }
    } catch (err: any) {
      if (win) win.close();
      toast.error(err?.message || "Could not open billing portal");
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setCancelBusy(true);
    try {
      const res = await cancelSubscription({
        data: { environment: getBillingEnvironment() },
      });
      if (res.alreadyCanceled) {
        toast.info("Subscription is already canceled.");
      } else {
        toast.success("Subscription canceled. You keep access until the period ends.");
      }
      setConfirmCancel(false);
      sub.refresh();
    } catch (err: any) {
      toast.error(err?.message || "Could not cancel subscription");
    } finally {
      setCancelBusy(false);
    }
  };


  const plan = planLabel(sub.priceId);
  const displayPlan =
    sub.isLifetime
      ? "Realm+ — Lifetime"
      : plan || (sub.isPro || sub.isWelcomeTrial ? "Realm+" : "Free");
  const meta = statusMeta(sub);
  const Icon = meta.icon;

  const nextLabel = sub.isWelcomeTrial
    ? "Free trial ends"
    : sub.cancelAtPeriodEnd
    ? "Access ends"
    : sub.isTrialing
      ? "Trial ends & first charge"
      : "Next billing date";
  const canStartCheckout = !sub.hasAccess && !sub.isLifetime;
  const checkoutLabel = sub.isWelcomeTrial ? "Continue with Realm+" : sub.welcomeTrialEnded ? "Continue with Realm+" : "Upgrade to Realm+";

  return (
    <section className="rounded-2xl border border-border/60 bg-card/60 p-6 shadow-[0_0_0_1px_rgba(255,255,255,0.02)] backdrop-blur">
      <div className="mb-5 flex items-center gap-2">
        <CreditCard className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
          Billing & Subscription
        </h2>
      </div>

      {sub.loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading subscription…
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-4 rounded-xl border border-white/10 bg-white/[0.02] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-xs uppercase tracking-widest text-muted-foreground">
                Current plan
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-lg font-semibold text-foreground">{displayPlan}</span>
                <Badge
                  variant="outline"
                  className={cn("gap-1 border", toneClasses[meta.tone])}
                >
                  <Icon className="h-3 w-3" />
                  {meta.label}
                </Badge>
              </div>
            </div>

            {!sub.isLifetime && (
              <div className="sm:text-right">
                <div className="text-xs uppercase tracking-widest text-muted-foreground">
                  {nextLabel}
                </div>
                <div className="mt-1 flex items-center gap-1.5 sm:justify-end">
                  <Calendar className="h-4 w-4 text-primary" />
                  <span className="metric-num text-base font-bold text-foreground">
                    {formatDate(sub.isWelcomeTrial ? sub.welcomeTrialEnd : sub.currentPeriodEnd)}
                  </span>
                </div>
                {sub.daysRemaining != null && sub.isPro && (
                  <div className="mt-0.5 text-[0.6875rem] text-muted-foreground">
                    {sub.daysRemaining} day{sub.daysRemaining === 1 ? "" : "s"} remaining
                  </div>
                )}
              </div>
            )}
          </div>

          {sub.isWelcomeTrial && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/[0.06] p-3 text-xs text-foreground/90">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                You're on your free Realm+ trial. No card is on file and nothing will be charged.
                After <strong>{formatDate(sub.welcomeTrialEnd)}</strong> you can continue with Realm+ or stay on the free plan. Your Realm stays either way.
              </span>
            </div>
          )}

          {sub.welcomeTrialEnded && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                Your free trial ended. You're on the free plan. Backtesting, the discipline page, session breakdown and the appearance studio need Realm+.
              </span>
            </div>
          )}

          {sub.isTrialing && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/[0.06] p-3 text-xs text-foreground/90">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                You're on a free trial. Your card will be automatically charged on{" "}
                <strong>{formatDate(sub.currentPeriodEnd)}</strong> unless you cancel before
                then via Manage Billing.
              </span>
            </div>
          )}

          {sub.isPastDue && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/[0.08] p-3 text-xs text-amber-100/90">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span>
                We couldn't process your last payment. Update your billing method to keep Realm+
                access.
              </span>
            </div>
          )}

          {sub.cancelAtPeriodEnd && sub.isPro && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                Your subscription is set to cancel on{" "}
                <strong>{formatDate(sub.currentPeriodEnd)}</strong>. You keep full Realm+ access
                until then.
              </span>
            </div>
          )}

          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            {sub.paddleSubscriptionId && sub.hasAccess ? (
              <Button
                onClick={handleManage}
                disabled={busy}
                className="gap-2 bg-primary text-primary-foreground hover:bg-primary shadow-[0_0_1.375rem_-0.25rem_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CreditCard className="h-4 w-4" />
                )}
                Manage Subscription
              </Button>
            ) : (
              canStartCheckout && (
                <Button
                  onClick={() => triggerRenewFlow()}
                  className="gap-2 bg-primary text-primary-foreground hover:bg-primary shadow-[0_0_1.375rem_-0.25rem_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]"
                >
                  <Sparkles className="h-4 w-4" />
                  {checkoutLabel}
                </Button>
              )
            )}
            {sub.paddleSubscriptionId && (
              <Button
                onClick={handleManage}
                disabled={busy}
                variant="outline"
                className="gap-2 border-white/15 bg-white/5 hover:bg-white/10"
              >
                View invoices
              </Button>
            )}
            {sub.paddleSubscriptionId && !sub.cancelAtPeriodEnd && sub.status !== "canceled" && (
              <Button
                onClick={() => setConfirmCancel(true)}
                disabled={cancelBusy}
                variant="outline"
                className="gap-2 border-red-500/30 bg-red-500/5 text-red-200 hover:bg-red-500/10 hover:text-red-100"
              >
                <XCircle className="h-4 w-4" />
                Cancel Subscription
              </Button>
            )}
          </div>

          <p className="mt-4 text-[0.6875rem] leading-relaxed text-muted-foreground">
            Manage Subscription opens our payment partner's secure customer page in a new tab where you can
            update your payment method or see your receipts. Canceling takes effect at the end of
            your current billing period — you keep access until then and none of your logged
            trades are ever deleted.
          </p>

          <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Cancel your subscription?</AlertDialogTitle>
                <AlertDialogDescription>
                  Your Realm+ access will remain active until{" "}
                  <strong>{formatDate(sub.currentPeriodEnd)}</strong>. After that, premium
                  features will lock. Your trades and accounts are never deleted.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={cancelBusy}>Keep Realm+</AlertDialogCancel>
                <AlertDialogAction
                  onClick={(e) => {
                    e.preventDefault();
                    handleCancel();
                  }}
                  disabled={cancelBusy}
                  className="bg-red-500 text-white hover:bg-red-400"
                >
                  {cancelBusy ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : null}
                  Confirm cancel
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </section>

  );
}
