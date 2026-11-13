import { useEffect, useState } from "react";
import { Lock, ShieldCheck, Loader2, CreditCard, Sparkles } from "lucide-react";
import { useRouterState } from "@tanstack/react-router";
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
import { RenewalBanner } from "@/components/RenewalBanner";
import { toast } from "sonner";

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
  void isCheckoutFlow;
  const forcedPaywall = false;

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
      const { url } = await openBillingPortal({ data: { environment: getPaddleEnvironment() } });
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
