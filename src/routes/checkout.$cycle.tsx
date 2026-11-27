import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { usePostHog } from "@posthog/react";
import { AlertTriangle, ArrowLeft, Check, Loader2, RefreshCw, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import { initializePaddle, getPaddleEnvironment } from "@/lib/paddle";
import { preparePaddleCheckout } from "@/utils/checkout.functions";
import { getSession } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { refreshSubscriptionState } from "@/hooks/useSubscription";
import { toast } from "sonner";

export const Route = createFileRoute("/checkout/$cycle")({
  head: () => ({
    meta: [
      { title: "Secure Checkout — Velocity Pro" },
      { name: "description", content: "Complete your Velocity Pro subscription securely with supported payment methods." },
      { property: "og:title", content: "Secure Checkout — Velocity Pro" },
      { property: "og:description", content: "Complete your Velocity Pro subscription securely with supported payment methods." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CheckoutPage,
});

const LOVABLE_PREVIEW_ORIGIN = "https://id-preview--aa63eac5-16a7-47f3-8757-20e1b9be1377.lovable.app";

function CheckoutPage() {
  const posthog = usePostHog();
  const { cycle } = Route.useParams();
  const navigate = useNavigate();
  const frameTargetClass = "paddle-checkout-frame";
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "success">("loading");
  const [error, setError] = useState<string>("");
  const [errorKind, setErrorKind] = useState<"live-not-approved" | "load" | "generic">("generic");
  const [startsWithTrial, setStartsWithTrial] = useState(false);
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
    successUrl: `${window.location.origin}/thank-you`,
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
    posthog.capture("checkout_completed", { billing_cycle: billingCycle });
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
    navigate({ to: "/thank-you", replace: true });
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
      posthog.capture("checkout_started", {
        billing_cycle: checkout.billingCycle,
        starts_with_trial: checkout.startsWithTrial,
      });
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

  const price = billingCycle === "yearly" ? 90 : 10;
  const per = billingCycle === "yearly" ? "year" : "month";
  const otherCycle = billingCycle === "yearly" ? "monthly" : "yearly";
  const steps = startsWithTrial
    ? [
        { k: "Today", t: "Free trial starts", d: "Full Pro access. $0.00 charged." },
        { k: "Day 4", t: "Reminder email", d: "We write to you 3 days before the trial ends." },
        { k: "Day 7", t: `$${price} / ${per}`, d: "First charge. Cancel any time before it." },
      ]
    : [{ k: "Today", t: `$${price} / ${per}`, d: "Billed now. Cancel any time in settings." }];
  const INCLUDED = ["Unlimited trades & accounts", "Reviews, analytics & session breakdown", "Premium share cards", "Priority support"];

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
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 h-[420px] opacity-70" style={{ background: "radial-gradient(60% 100% at 50% 0%, rgba(var(--theme-ui-rgb), calc(0.14 * var(--glow))), transparent 70%)" }} />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link to="/log" className="inline-flex items-center gap-2 text-[13px] text-muted-foreground transition-colors hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
        <div className="flex items-center gap-4 text-[12px] text-muted-foreground">
          <span className="hidden items-center gap-1.5 sm:inline-flex"><VerifiedSeal size={15} className="text-white" /> Secure checkout</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-[10.5px] font-medium uppercase tracking-[0.16em]">
            <span className={`h-1.5 w-1.5 rounded-full ${isLiveCheckout ? "bg-emerald-400" : "bg-amber-400"}`} />
            {isLiveCheckout ? "Live" : "Test"}
          </span>
        </div>
      </header>

      <main className="relative z-10 mx-auto grid max-w-6xl gap-10 px-5 pb-20 pt-4 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16 lg:pt-10">
        {/* Plan summary */}
        <section className="lg:sticky lg:top-10 lg:self-start">
          <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.24em] text-primary">
            Velocity Pro <VerifiedSeal size={16} className="text-primary" />
          </div>
          <h1 className="mt-4 text-[2rem] font-semibold leading-[1.1] tracking-tight sm:text-[2.6rem]">
            {startsWithTrial ? <>Start your 7-day <span className="text-primary">free trial</span></> : <>Activate <span className="text-primary">Pro</span></>}
          </h1>

          <div className="mt-8 flex items-baseline gap-2">
            <span className="metric-num tabular-nums leading-none" style={{ fontSize: "3.6rem", fontWeight: 200, letterSpacing: "-0.04em" }}>${price}</span>
            <span className="text-[14px] text-muted-foreground">/ {per}</span>
            {billingCycle === "yearly" && <span className="ml-2 rounded-full border border-primary/30 px-2 py-0.5 text-[10.5px] font-medium uppercase tracking-[0.14em] text-primary">Save 25%</span>}
          </div>
          {/* a full page load keeps Paddle's frame clean */}
          <a href={`/checkout/${otherCycle}`} className="mt-2 inline-block text-[12.5px] text-muted-foreground underline decoration-white/20 underline-offset-4 transition-colors hover:text-white">
            {otherCycle === "yearly" ? "Switch to yearly · $90 / year" : "Switch to monthly · $10 / month"}
          </a>

          <ol className="mt-9 space-y-0">
            {steps.map((st, i) => (
              <li key={st.k} className="relative flex gap-4 pb-6 last:pb-0">
                {i < steps.length - 1 && <span aria-hidden className="absolute left-[4.5px] top-4 h-full w-px bg-white/10" />}
                <span aria-hidden className={`relative mt-[7px] h-[10px] w-[10px] shrink-0 rounded-full border ${i === 0 ? "border-primary bg-primary" : "border-white/25 bg-black"}`} />
                <div>
                  <div className="flex items-baseline gap-3">
                    <span className="text-[10.5px] font-medium uppercase tracking-[0.18em] text-muted-foreground">{st.k}</span>
                    <span className="text-[14px] font-medium">{st.t}</span>
                  </div>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{st.d}</p>
                </div>
              </li>
            ))}
          </ol>

          <ul className="mt-9 space-y-2.5 border-t border-white/[0.07] pt-7">
            {INCLUDED.map((f) => (
              <li key={f} className="flex items-center gap-3 text-[13px] text-foreground/85">
                <Check className="h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={2.5} /> {f}
              </li>
            ))}
          </ul>
        </section>

        {/* Payment */}
        <section>
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.015] shadow-[0_30px_80px_-40px_rgba(0,0,0,0.9)]">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5 sm:px-6">
              <span className="text-[13px] font-medium">Payment details</span>
              <span className="text-[11.5px] text-muted-foreground">Card · Apple Pay · Google Pay · PayPal</span>
            </div>
            <div className="relative min-h-[620px] bg-black/40 p-2 sm:p-3">
              {status === "loading" && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/80 text-center text-muted-foreground backdrop-blur-sm">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  <div className="text-[13px]">Preparing secure checkout…</div>
                </div>
              )}

              {status === "success" && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/95 text-center backdrop-blur-sm">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full border border-primary/40 text-primary">
                    <Check className="h-5 w-5" strokeWidth={2.5} />
                  </div>
                  <div className="text-[15px] font-medium">Payment confirmed</div>
                  <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" /> Activating your Pro access…
                  </div>
                </div>
              )}

              {status === "error" && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-5 bg-black/95 px-5 py-8 text-center backdrop-blur-sm">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-full border ${
                      errorKind === "live-not-approved" ? "border-amber-400/30 text-amber-300" : "border-destructive/30 text-destructive"
                    }`}
                  >
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div className="max-w-sm space-y-1.5">
                    <div className={`text-[14px] font-medium ${errorKind === "live-not-approved" ? "text-amber-200" : "text-destructive"}`}>
                      {errorKind === "live-not-approved" ? "Live checkout is paused" : "Checkout failed"}
                    </div>
                    <div className="text-[13px] leading-relaxed text-muted-foreground">{error}</div>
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
                        <Button variant="outline" onClick={tryTestCheckout} className="border-white/10 bg-white/5 px-5 font-semibold text-foreground hover:bg-white/10">
                          <ExternalLink className="mr-1.5 h-4 w-4" />
                          Try test checkout
                        </Button>
                        <Button variant="outline" onClick={() => navigate({ to: "/settings", search: { tab: "billing" } as never })} className="border-white/10 bg-white/5 px-5 font-semibold text-foreground hover:bg-white/10">
                          Back to billing
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>
              )}

              <div id="paddle-checkout-frame" className={`${frameTargetClass} min-h-[620px] w-full`} aria-label="Secure payment checkout" />
            </div>
          </div>

          <p className="mt-5 flex items-center justify-center gap-2 text-center text-[12px] text-muted-foreground">
            <VerifiedSeal size={15} className="text-primary" />
            {startsWithTrial
              ? "You won't be charged today. Cancel any time before day 7."
              : "Billed today. Cancel any time in Settings, 30-day money-back guarantee."}
          </p>

          {/* trust */}
          <div className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-3">
            {[
              { t: "30-day money-back", d: "Not happy? Full refund within 30 days of purchase." },
              { t: "Paid through Paddle", d: "Our Merchant of Record: they handle payment, taxes and receipts." },
              { t: "Card never touches us", d: "Details go straight to Paddle's encrypted form. We never see or store them." },
            ].map((x) => (
              <div key={x.t} className="bg-black px-4 py-4">
                <div className="flex items-center gap-2 text-[12.5px] font-medium">
                  <VerifiedSeal size={18} className="text-primary" />
                  {x.t}
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{x.d}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-center text-[11.5px] leading-relaxed text-muted-foreground">
            Run by Sentinel Ltd. ·{" "}
            <Link to="/terms" className="underline decoration-white/20 underline-offset-4 hover:text-white">Terms</Link> ·{" "}
            <Link to="/privacy" className="underline decoration-white/20 underline-offset-4 hover:text-white">Privacy</Link> ·{" "}
            <Link to="/refunds" className="underline decoration-white/20 underline-offset-4 hover:text-white">Refund policy</Link>
          </p>
        </section>
      </main>
    </div>
  );
}
