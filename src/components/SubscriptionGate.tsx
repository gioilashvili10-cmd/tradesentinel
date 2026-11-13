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
import { nsGet, nsSet } from "@/lib/storage";
import { kvPulledFor } from "@/lib/kvSync";
import { getSession } from "@/lib/auth";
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
  useEffect(() => {
    setKvReady(false);
    if (!uid) return;
    let n = 0;
    const tick = () => {
      if (kvPulledFor() === uid || ++n > 32) { setKvReady(true); clearInterval(id); }
    };
    const id = setInterval(tick, 250);
    tick();
    return () => clearInterval(id);
  }, [uid]);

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
  useEffect(() => {
    if (!kvReady || sub.loading || !sub.isWelcomeTrial) return;
    let seen = true;
    try { seen = nsGet("ts-welcome-trial-seen-v1") === "1"; } catch { seen = false; }
    setWelcomeSeen(seen);
  }, [kvReady, sub.loading, sub.isWelcomeTrial, sub.welcomeTrialEnd]);
  const closeWelcome = () => {
    try { nsSet("ts-welcome-trial-seen-v1", "1"); } catch { /* ignore */ }
    setWelcomeSeen(true);
  };
  const showChoice = !sub.loading && sub.welcomeTrialEnded && !choiceSeen && !isCheckoutFlow && !pricingOpen;
  const showWelcome = !sub.loading && sub.isWelcomeTrial && !welcomeSeen && !isCheckoutFlow && !pricingOpen;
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

      <Dialog open={showWelcome} onOpenChange={(o) => { if (!o) closeWelcome(); }}>
        <DialogContent className="max-w-[440px] rounded-[28px] border border-white/[0.08] bg-[#0a0a0c] p-8 text-center shadow-[0_50px_140px_-40px_rgba(0,0,0,0.98)] sm:p-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-white/[0.04]">
            <Sparkles className="h-5 w-5 text-white/85" />
          </div>
          <div className="mt-5 text-[10.5px] font-medium uppercase tracking-[0.3em] text-white/60">Welcome to Trade Sentinel</div>
          <DialogTitle className="mt-3 text-[1.6rem] font-semibold leading-tight tracking-[-0.02em]">Your 7-day Pro trial has started</DialogTitle>
          <DialogDescription className="mx-auto mt-3 max-w-[340px] text-[13px] leading-relaxed text-white/55">
            No card needed and nothing is charged. Until{" "}
            <span className="text-white/85">{sub.welcomeTrialEnd ? new Date(sub.welcomeTrialEnd).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "day 7"}</span>{" "}
            everything is unlocked: replay backtesting, the discipline checklist, session breakdown and the appearance studio. After that you choose: continue with Pro or stay free. Your journal stays either way.
          </DialogDescription>
          <Button onClick={closeWelcome} className="mt-8 h-12 w-full rounded-full bg-white text-[14px] font-semibold text-black hover:bg-white/90">
            Start exploring
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={showChoice} onOpenChange={(o) => { if (!o) closeChoice(false); }}>
        <DialogContent className="max-w-[440px] rounded-[28px] border border-white/[0.08] bg-[#0a0a0c] p-8 text-center shadow-[0_50px_140px_-40px_rgba(0,0,0,0.98)] sm:p-10">
          <div className="text-[10.5px] font-medium uppercase tracking-[0.3em] text-white/60">Trade Sentinel Pro</div>
          <DialogTitle className="mt-3 text-[1.6rem] font-semibold leading-tight tracking-[-0.02em]">Your 7-day Pro trial has ended</DialogTitle>
          <DialogDescription className="mx-auto mt-3 max-w-[330px] text-[13px] leading-relaxed text-white/55">
            Keep Pro for backtesting, the discipline checklist, session breakdown and the appearance studio, or stay on the free plan. Your journal and all your data stay either way.
          </DialogDescription>
          <Button onClick={() => closeChoice(true)} className="mt-8 h-12 w-full rounded-full bg-white text-[14px] font-semibold text-black hover:bg-white/90">
            Continue with Pro
          </Button>
          <button type="button" onClick={() => closeChoice(false)} className="mt-3 h-11 w-full rounded-full border border-white/10 text-[13.5px] text-white/75 transition-colors hover:bg-white/[0.05] hover:text-white">
            Stay on Free
          </button>
        </DialogContent>
      </Dialog>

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
