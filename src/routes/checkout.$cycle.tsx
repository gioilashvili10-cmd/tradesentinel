import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Loader2, RefreshCw, ShieldCheck, Sparkles, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { initializePaddle, getPaddleEnvironment } from "@/lib/paddle";
import { preparePaddleCheckout } from "@/utils/checkout.functions";
import { getSession } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { refreshSubscriptionState } from "@/hooks/useSubscription";
import { toast } from "sonner";

export const Route = createFileRoute("/checkout/$cycle")({
  head: () => ({
    meta: [
      { title: "Secure Checkout — Trade Sentinel Pro" },
      { name: "description", content: "Complete your Trade Sentinel Pro subscription securely with supported payment methods." },
      { property: "og:title", content: "Secure Checkout — Trade Sentinel Pro" },
      { property: "og:description", content: "Complete your Trade Sentinel Pro subscription securely with supported payment methods." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CheckoutPage,
});

const LOVABLE_PREVIEW_ORIGIN = "https://id-preview--aa63eac5-16a7-47f3-8757-20e1b9be1377.lovable.app";

function CheckoutPage() {
  const { cycle } = Route.useParams();
  const navigate = useNavigate();
  const frameTargetClass = "paddle-checkout-frame";
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "success">("loading");
  const [error, setError] = useState<string>("");
  const [errorKind, setErrorKind] = useState<"live-not-approved" | "load" | "generic">("generic");
  const [startsWithTrial, setStartsWithTrial] = useState(true);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">(
    cycle === "yearly" ? "yearly" : "monthly",
  );
  const paymentEnvironment = getPaddleEnvironment();
  const isLiveCheckout = paymentEnvironment === "live";
  const openedRef = useRef(false);
  const completedRef = useRef(false);

  const getCheckoutSettings = () => ({
    displayMode: "inline",
    frameTarget: frameTargetClass,
    frameInitialHeight: 620,
    frameStyle: "width: 100%; min-width: 312px; min-height: 620px; background-color: transparent; border: none; display: block;",
    theme: "dark",
    variant: "one-page",
    successUrl: `${window.location.origin}/dashboard?checkout=success`,
    allowLogout: false,
  });

  const handleCheckoutEvent = (ev: any) => {
    if (ev?.name === "checkout.loaded") {
      setStatus("ready");
    }
    if (ev?.name === "checkout.completed") {
      void finishCheckout();
    }
    if (ev?.name === "checkout.error") {
      const liveNotApproved = isLiveCheckout;
      setError(
        liveNotApproved
          ? "Live checkout is paused while Paddle reviews tradesentinel.co. Your account is verified, but the domain review is still pending."
          : "Checkout failed to load. Please try again.",
      );
      setErrorKind(liveNotApproved ? "live-not-approved" : "load");
      setStatus("error");
    }
  };

  /** Payment succeeded: wait for the webhook row, refresh global state, leave. */
  const finishCheckout = async () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setStatus("success");
    toast.success("Payment confirmed — activating Pro…");

    const session = getSession();
    for (let i = 0; i < 20; i++) {
      refreshSubscriptionState();
      if (session) {
        const { data } = await supabase
          .from("subscriptions")
          .select("status")
          .eq("user_id", session.userId)
          .eq("environment", paymentEnvironment)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (data?.status) break;
      }
      await new Promise((r) => setTimeout(r, 1000));
    }

    refreshSubscriptionState();
    navigate({ to: "/dashboard", replace: true });
  };

  const openCheckout = async () => {
    if (openedRef.current) return;
    const priceKey = cycle === "yearly" ? "pro_yearly" : "pro_monthly";

    const session = getSession();
    if (!session) {
      try { sessionStorage.setItem("ts:postAuthCheckout", priceKey); } catch {}
      toast.error("Please sign in first.");
      navigate({ to: "/auth" });
      return;
    }

    setStatus("loading");
    setError("");

    try {
      const checkout = await preparePaddleCheckout({
        data: { cycle: cycle === "yearly" ? "yearly" : "monthly", environment: paymentEnvironment },
      });
      if (checkout.alreadyActive) {
        toast.info("Your Pro access is already active.");
        navigate({ to: "/settings", search: { tab: "billing" } as never });
        return;
      }
      setStartsWithTrial(checkout.startsWithTrial);
      setBillingCycle(checkout.billingCycle);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const frameTarget = document.getElementById("paddle-checkout-frame");
      if (!frameTarget) {
        throw new Error("Checkout frame is not ready. Please try again.");
      }
      frameTarget.replaceChildren();
      const checkoutSettings = getCheckoutSettings();
      await initializePaddle(handleCheckoutEvent, checkoutSettings);
      openedRef.current = true;
      window.Paddle.Checkout.open({
        items: [{ priceId: checkout.paddlePriceId, quantity: 1 }],
        customer: { email: session.email },
        customData: {
          userId: session.userId,
          priceKey: checkout.priceKey,
          trialEligible: checkout.startsWithTrial ? "true" : "false",
        },
        settings: checkoutSettings,
      });

        let checks = 0;
        const waitForInlineFrame = () => {
          const target = document.getElementById("paddle-checkout-frame");
          const iframe = target?.querySelector("iframe");
          if (iframe) {
            iframe.style.display = "block";
            iframe.style.visibility = "visible";
            iframe.style.opacity = "1";
            iframe.style.minHeight = "620px";
            iframe.style.width = "100%";
            setStatus("ready");
            return;
          }
          checks += 1;
          if (checks >= 40) {
            const liveNotApproved = isLiveCheckout;
            setError(
              liveNotApproved
                ? "Live checkout is paused while Paddle reviews tradesentinel.co. Your account is verified, but the domain review is still pending."
                : "Checkout could not load. Tap Try again, or open this page in Safari/Chrome with content blockers off.",
            );
            setErrorKind(liveNotApproved ? "live-not-approved" : "load");
            setStatus("error");
            openedRef.current = false;
            return;
          }
          window.setTimeout(waitForInlineFrame, 250);
        };
      waitForInlineFrame();
    } catch (e: any) {
      console.error("Paddle checkout error:", e);
      openedRef.current = false;
      const liveNotApproved = isLiveCheckout;
      setError(
        liveNotApproved
          ? "Live checkout is paused while Paddle reviews tradesentinel.co. Your account is verified, but the domain review is still pending."
          : e?.message || "Could not load checkout. Please check your connection and try again.",
      );
      setErrorKind(liveNotApproved ? "live-not-approved" : "generic");
      setStatus("error");
    }
  };

  useEffect(() => {
    openCheckout();
    return () => {
      openedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycle]);

  const priceLabel = startsWithTrial
    ? billingCycle === "yearly"
      ? "Pro Yearly · $90/year after trial"
      : "Pro Monthly · $10/month after trial"
    : billingCycle === "yearly"
      ? "Pro Yearly · $90/year billed today"
      : "Pro Monthly · $10/month billed today";

  const retry = () => {
    openedRef.current = false;
    setError("");
    setErrorKind("generic");
    openCheckout();
  };

  const tryTestCheckout = () => {
    const testUrl = `${LOVABLE_PREVIEW_ORIGIN}/checkout/${cycle}`;
    window.open(testUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="min-h-screen bg-black text-white">
      <header className="sticky top-0 z-10 border-b border-white/5 bg-black/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 sm:px-6">
          <Link
            to="/log"
            className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-muted-foreground hover:bg-white/5 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <div className="flex items-center gap-2">
            {isLiveCheckout ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium tracking-wide text-foreground/80">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-amber-400" />
                </span>
                Live
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-[11px] font-medium tracking-wide text-primary">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
                </span>
                Test
              </span>
            )}
            <span className="hidden text-xs text-muted-foreground sm:inline">
              Secure checkout · <ShieldCheck className="ml-1 inline h-3.5 w-3.5 text-primary" />
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="text-center">
          <div className="mx-auto mb-5 inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 shadow-[0_0_40px_-10px_rgba(var(--theme-ui-rgb),0.6)]">
            <Sparkles className="h-6 w-6 text-primary" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {startsWithTrial ? (
              <>Start your <span className="text-primary">7-day free trial</span></>
            ) : (
              <>Activate <span className="text-primary">Pro</span></>
            )}
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">{priceLabel}. Cancel anytime.</p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-muted-foreground">
              <span className="text-base">🍎</span> Apple Pay
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-muted-foreground">
              <span className="text-base">🔵</span> Google Pay
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-muted-foreground">
              <span className="text-base">💳</span> Card
            </span>
          </div>

          <p className="mt-2 text-xs text-muted-foreground">
            Apple Pay, Google Pay, and PayPal will appear automatically in the checkout if your device supports them.
          </p>
        </div>

        <div className="mt-8 rounded-2xl border border-white/10 bg-background/60 p-3 shadow-[0_0_60px_-20px_rgba(var(--theme-ui-rgb),0.4)] sm:p-5">
          <div className="relative min-h-[620px] overflow-hidden rounded-xl bg-black/60">
            {status === "loading" && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-xl bg-background/80 text-center text-muted-foreground backdrop-blur-sm">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <div className="text-sm">Loading secure checkout…</div>
              </div>
            )}

            {status === "success" && (
              <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 rounded-xl bg-background/95 text-center backdrop-blur-sm">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/40 bg-primary/10 text-primary shadow-[0_0_40px_-8px_rgba(var(--theme-ui-rgb),0.6)]">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <div className="text-base font-semibold text-white">Payment confirmed</div>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" /> Activating your Pro access…
                </div>
              </div>
            )}



            {status === "error" && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 rounded-xl bg-background/95 px-4 py-8 text-center backdrop-blur-sm">
                <div
                  className={`mx-auto flex h-12 w-12 items-center justify-center rounded-xl border ${
                    errorKind === "live-not-approved"
                      ? "border-amber-400/25 bg-amber-500/10 text-amber-300"
                      : "border-destructive/25 bg-destructive/10 text-destructive"
                  }`}
                >
                  <AlertTriangle className="h-5 w-5" />
                </div>

                <div className="max-w-sm space-y-1">
                  <div
                    className={`text-sm font-semibold ${
                      errorKind === "live-not-approved" ? "text-amber-200" : "text-destructive"
                    }`}
                  >
                    {errorKind === "live-not-approved" ? "Live checkout is paused" : "Checkout failed"}
                  </div>
                  <div className="text-sm text-muted-foreground">{error}</div>
                  {errorKind === "live-not-approved" ? (
                    <div className="text-xs text-muted-foreground/80">
                      Check your email for Paddle’s feedback, fix the issue, then resubmit your domain in the Payments tab.
                    </div>
                  ) : null}
                </div>

                <div className="flex w-full max-w-sm flex-col gap-2 sm:flex-row sm:justify-center">
                  <Button onClick={retry} className="px-5 font-semibold">
                    <RefreshCw className="mr-1.5 h-4 w-4" />
                    Try again
                  </Button>
                  {errorKind === "live-not-approved" ? (
                    <>
                      <Button
                        variant="outline"
                        onClick={tryTestCheckout}
                        className="border-white/10 bg-white/5 px-5 font-semibold text-foreground hover:bg-white/10"
                      >
                        <ExternalLink className="mr-1.5 h-4 w-4" />
                        Try test checkout
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => navigate({ to: "/settings", search: { tab: "billing" } as never })}
                        className="border-white/10 bg-white/5 px-5 font-semibold text-foreground hover:bg-white/10"
                      >
                        Back to billing
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            )}

            <div
              id="paddle-checkout-frame"
              className={`${frameTargetClass} min-h-[620px] w-full`}
              aria-label="Secure payment checkout"
            />
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          {startsWithTrial
            ? "You won't be charged today. We'll email you 3 days before your trial ends."
            : "Your previous trial has already been used, so this checkout starts paid Pro immediately."}
        </p>
      </main>
    </div>
  );
}
