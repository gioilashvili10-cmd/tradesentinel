import { useEffect, useState } from "react";
import { Lock, ShieldCheck, Loader2, CreditCard, Sparkles } from "lucide-react";
import { useRouterState } from "@tanstack/react-router";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useSubscription } from "@/hooks/useSubscription";
import { openBillingPortal } from "@/lib/billing-portal.functions";
import { getBillingEnvironment } from "@/lib/billing";
import { PricingModal } from "@/components/PricingModal";
import { RenewalBanner } from "@/components/RenewalBanner";
import { WelcomeTrialDialog, TrialEndedDialog } from "@/components/TrialDialogs";
import { toast } from "sonner";
import { nsGet, nsSet } from "@/lib/storage";
import { kvPulledFor } from "@/lib/kvSync";
import { getSession } from "@/lib/auth";
import { isWelcomePending } from "@/lib/welcome";
import { X } from "lucide-react";

/**
 * Global subscription lifecycle UI:
 *  - Top banner for upcoming renewals / trial ends
 *  - Auto-triggered lock dialog when subscription is expired or past due
 *  - Shared PricingModal + billing portal launchers
 *
 * Any component can request the renew flow via
 *   window.dispatchEvent(new CustomEvent("ts:open-renew"))
 */
export function SubscriptionGate() {
  const sub = useSubscription();
  const [pricingOpen, setPricingOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // Don't block the checkout flow itself, or the auth/reset routes — otherwise
  // the paywall covers the very page the user needs to complete payment on.
  const isCheckoutFlow =
    pathname.startsWith("/checkout") ||
    pathname.startsWith("/thank-you") || // the webhook can land a few seconds after payment: never cover the success page with the paywall
    pathname.startsWith("/auth") ||
    pathname.startsWith("/reset-password");

  // No card wall: every account opens straight into the app on the free plan. The pricing dialog only opens
  // when the user asks for it (Upgrade button) or hits a free-plan limit.
  const forcedPaywall = false;

  // End of the card-less welcome trial: ask once whether to continue with Pro or stay on the free plan.
  // Wait until this account's synced settings have arrived, so a dialog already dismissed on another device never flashes here.
  const uid = getSession()?.userId ?? null;
  const [kvReady, setKvReady] = useState(false);
  const trialEndMs = sub.welcomeTrialEnd ? new Date(sub.welcomeTrialEnd as string | number | Date).getTime() : null;
  useEffect(() => {
    setKvReady(false);
    if (!uid) return;
    // a trial that began minutes ago cannot have been dismissed on another device: no need to wait for the sync
    const fresh = trialEndMs !== null && trialEndMs - Date.now() > 7 * 86_400_000 - 15 * 60_000;
    let n = 0;
    const tick = () => {
      if (fresh || kvPulledFor() === uid || ++n > 10) { setKvReady(true); clearInterval(id); }
    };
    const id = setInterval(tick, 250);
    tick();
    return () => clearInterval(id);
  }, [uid, trialEndMs]);

  const [choiceSeen, setChoiceSeen] = useState(true);
  const [bannerOff, setBannerOff] = useState(false);
  useEffect(() => {
    if (!kvReady || sub.loading || !sub.welcomeTrialEnded) return;
    let seen = true;
    try { seen = nsGet("ts-trial-choice-v1") === "1"; } catch { /* private mode: show once per visit */ seen = false; }
    setChoiceSeen(seen);
  }, [kvReady, sub.loading, sub.welcomeTrialEnded, sub.welcomeTrialEnd]);

  // First visit during the card-less trial: tell the person it started (once per account).
  const [welcomeSeen, setWelcomeSeen] = useState(true);
  // The first-run welcome screen covers the trial message for brand-new sign-ups; re-read the flag when it closes.
  const [welcomeTick, setWelcomeTick] = useState(0);
  useEffect(() => {
    const onDone = () => setWelcomeTick((t) => t + 1);
    window.addEventListener("ts:welcome-done", onDone);
    return () => window.removeEventListener("ts:welcome-done", onDone);
  }, []);
  useEffect(() => {
    if (!kvReady || sub.loading || !sub.isWelcomeTrial) return;
    let seen = true;
    try { seen = nsGet("ts-welcome-trial-seen-v1") === "1"; } catch { seen = false; }
    setWelcomeSeen(seen);
  }, [kvReady, sub.loading, sub.isWelcomeTrial, sub.welcomeTrialEnd, welcomeTick]);
  const closeWelcome = () => {
    try { nsSet("ts-welcome-trial-seen-v1", "1"); } catch { /* ignore */ }
    setWelcomeSeen(true);
  };
  const showChoice = !sub.loading && sub.welcomeTrialEnded && !choiceSeen && !isCheckoutFlow && !pricingOpen;
  const showWelcome = !sub.loading && sub.isWelcomeTrial && !welcomeSeen && !isCheckoutFlow && !pricingOpen && !isWelcomePending(getSession());
  const closeChoice = (goPro: boolean) => {
    try { nsSet("ts-trial-choice-v1", "1"); } catch { /* ignore */ }
    setChoiceSeen(true);
    if (goPro) setPricingOpen(true);
  };

  // Access confirmed (e.g. right after a successful checkout) — drop any
  // manually opened pricing dialog so nothing lingers over the dashboard.
  useEffect(() => {
    if (sub.hasAccess) setPricingOpen(false);
  }, [sub.hasAccess]);

  // Listen for external renew triggers (used by other components)
  useEffect(() => {
    const openRenew = () => setPricingOpen(true);
    window.addEventListener("ts:open-renew", openRenew);
    return () => window.removeEventListener("ts:open-renew", openRenew);
  }, []);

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

  // Silence unused warnings while keeping imports (billing manage available via portal on expired UI)
  void handleManage;
  void busy;
  void Lock;
  void ShieldCheck;
  void Loader2;
  void CreditCard;
  void Sparkles;

  return (
    <>
      {!forcedPaywall && <RenewalBanner onRenew={() => setPricingOpen(true)} />}

      {sub.isWelcomeTrial && !bannerOff && !isCheckoutFlow && (sub.welcomeDaysLeft ?? 7) <= 3 && (
        <div className="relative flex flex-wrap items-center gap-3 border-b border-primary/25 bg-primary/[0.06] px-4 py-2.5 text-xs backdrop-blur-md sm:text-sm">
          <Sparkles className="h-4 w-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            Your free Pro trial ends in {sub.welcomeDaysLeft} day{sub.welcomeDaysLeft === 1 ? "" : "s"}. No card was needed, and nothing is charged.
          </span>
          <button onClick={() => setPricingOpen(true)} className="inline-flex items-center rounded-md bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary">
            See plans
          </button>
          <button onClick={() => setBannerOff(true)} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <WelcomeTrialDialog open={showWelcome} onClose={closeWelcome} endDate={sub.welcomeTrialEnd ? String(sub.welcomeTrialEnd) : null} onPlans={() => { closeWelcome(); setPricingOpen(true); }} />
      <TrialEndedDialog open={showChoice} onContinue={() => closeChoice(true)} onStayFree={() => closeChoice(false)} />

      {/* Forced paywall: blocks entire app for non-admin free/expired users */}
      <PricingModal
        open={forcedPaywall || pricingOpen}
        onOpenChange={setPricingOpen}
        forced={forcedPaywall}
      />
    </>
  );
}

/** Any component can call this to reopen the renew/pricing flow. */
export function triggerRenewFlow() {
  window.dispatchEvent(new CustomEvent("ts:open-renew"));
}
