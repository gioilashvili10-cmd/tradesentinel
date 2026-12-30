import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, Loader2, RefreshCw } from "lucide-react";
import { mount } from "@creem_io/embed";
import { Button } from "@/components/ui/button";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import { createCheckout } from "@/utils/checkout.functions";
import { getAffiliate } from "@/lib/affiliate";
import { PRICES, YEARLY_PER_MONTH, YEARLY_SAVING_PCT, CARD_TRIAL_DAYS, money } from "@/lib/billing";
import { getSession } from "@/lib/auth";
import { toast } from "@/lib/island-toast";

export const Route = createFileRoute("/checkout/$cycle")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex" },
      { title: "Secure Checkout — Realm Pro" },
      { name: "description", content: "Complete your Realm Pro subscription securely with supported payment methods." },
      { property: "og:title", content: "Secure Checkout — Realm Pro" },
      { property: "og:description", content: "Complete your Realm Pro subscription securely with supported payment methods." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CheckoutPage,
});

/** Creem's payment form, inside the page. The plan is switched on by the signed webhook, never by what this frame says. */
function CreemForm({ url }: { url: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    setShown(false);
    // after a payment the form itself sends the page on to /thank-you
    // the same light or dark as the page around it (the class is set by the appearance settings)
    const theme = document.documentElement.classList.contains("light-canvas") ? "light" : "dark";
    const form = mount({ checkoutUrl: url, container: box.current, theme, onReady: () => setShown(true) });
    // if "ready" never arrives, whatever the form shows must not stay hidden behind the spinner
    const t = window.setTimeout(() => setShown(true), 8_000);
    return () => { window.clearTimeout(t); form.destroy(); };
  }, [url]);
  return (
    <div className="relative h-[54rem]">
      <div ref={box} className="h-full" />
      {!shown && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <div className="text-[0.8125rem]">Loading the payment form…</div>
        </div>
      )}
    </div>
  );
}

function CheckoutPage() {
  const { cycle } = Route.useParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string>("");
  const [payUrl, setPayUrl] = useState<string | null>(null);
  const [startsWithTrial, setStartsWithTrial] = useState(false);
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">(
    cycle === "yearly" ? "yearly" : "monthly",
  );
  const startedRef = useRef("");

  /** Asks the server to prepare the payment page (it attaches the account and the trial terms), then waits for the click. */
  const prepare = async () => {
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
      const checkout = await Promise.race([
        createCheckout({ data: { cycle: cycle === "yearly" ? "yearly" : "monthly", affiliate: getAffiliate() } }),
        new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("Checkout took too long. Please try again.")), 30_000)),
      ]);
      if (startedRef.current !== cycle) return;
      if (checkout.alreadyActive) {
        toast.info("Your Pro access is already active.");
        navigate({ to: "/settings", search: { tab: "billing" } as never });
        return;
      }
      setStartsWithTrial(checkout.startsWithTrial);
      setBillingCycle(checkout.billingCycle);
      setPayUrl(checkout.url);
      setStatus("ready");
    } catch (e: any) {
      console.error("Checkout error:", e);
      if (startedRef.current !== cycle) return;
      setError(e?.message || "Could not prepare checkout. Please check your connection and try again.");
      setStatus("error");
    }
  };

  useEffect(() => {
    if (startedRef.current === cycle) return;
    startedRef.current = cycle;
    void prepare();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycle]);

  const retry = () => {
    void prepare();
  };

  const price = money(billingCycle === "yearly" ? PRICES.yearly : PRICES.monthly);
  const per = billingCycle === "yearly" ? "year" : "month";
  const otherCycle = billingCycle === "yearly" ? "monthly" : "yearly";
  const steps = startsWithTrial
    ? [
        { k: "Today", t: "Free trial starts", d: "Full Pro access. $0.00 charged." },
        { k: `Day ${CARD_TRIAL_DAYS}`, t: `${price} / ${per}`, d: "First charge. Cancel any time before it." },
      ]
    : [{ k: "Today", t: `${price} / ${per}`, d: "Billed now. Cancel any time in settings." }];
  const INCLUDED = ["Unlimited trades & accounts", "Reviews, analytics & session breakdown", "Premium share cards", "Priority support"];

  return (
    <div className="min-h-screen bg-black text-white">
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 h-[26.25rem] opacity-70" style={{ background: "radial-gradient(60% 100% at 50% 0%, rgba(var(--theme-ui-rgb), calc(0.14 * var(--glow))), transparent 70%)" }} />

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link to="/log" className="inline-flex items-center gap-2 text-[0.8125rem] text-muted-foreground transition-colors hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
        <div className="flex items-center gap-4 text-[0.75rem] text-muted-foreground">
          <span className="hidden items-center gap-1.5 sm:inline-flex"><VerifiedSeal size={15} className="text-white" /> Secure checkout</span>
        </div>
      </header>

      <main className="relative z-10 mx-auto grid max-w-6xl gap-10 px-5 pb-20 pt-4 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16 lg:pt-10">
        {/* Plan summary */}
        <section className="lg:sticky lg:top-10 lg:self-start">
          <div className="flex items-center gap-2 text-[0.6875rem] font-medium uppercase tracking-[0.24em] text-primary">
            Realm Pro <VerifiedSeal size={16} className="text-primary" />
          </div>
          <h1 className="mt-4 text-[2rem] font-semibold leading-[1.1] tracking-tight sm:text-[2.6rem]">
            {startsWithTrial ? <>Start your 7-day <span className="text-primary">free trial</span></> : <>Activate <span className="text-primary">Pro</span></>}
          </h1>

          <div className="mt-8 flex items-baseline gap-2">
            <span className="metric-num tabular-nums leading-none" style={{ fontSize: "3.6rem", fontWeight: 200, letterSpacing: "-0.04em" }}>{price}</span>
            <span className="text-[0.875rem] text-muted-foreground">/ {per}</span>
            {billingCycle === "yearly" && <span className="ml-2 rounded-full border border-primary/30 px-2 py-0.5 text-[0.65625rem] font-medium uppercase tracking-[0.14em] text-primary">Save {YEARLY_SAVING_PCT}%</span>}
          </div>
                    <Link to="/checkout/$cycle" params={{ cycle: otherCycle }} className="mt-2 inline-block text-[0.78125rem] text-muted-foreground underline decoration-white/20 underline-offset-4 transition-colors hover:text-white">
            {otherCycle === "yearly" ? `Switch to yearly · ${money(PRICES.yearly)} / year (${money(YEARLY_PER_MONTH)} / month)` : `Switch to monthly · ${money(PRICES.monthly)} / month`}
          </Link>

          <ol className="mt-9 space-y-0">
            {steps.map((st, i) => (
              <li key={st.k} className="relative flex gap-4 pb-6 last:pb-0">
                {i < steps.length - 1 && <span aria-hidden className="absolute left-[0.28125rem] top-4 h-full w-px bg-white/10" />}
                <span aria-hidden className={`relative mt-[0.4375rem] h-[0.625rem] w-[0.625rem] shrink-0 rounded-full border ${i === 0 ? "border-primary bg-primary" : "border-white/25 bg-black"}`} />
                <div>
                  <div className="flex items-baseline gap-3">
                    <span className="text-[0.65625rem] font-medium uppercase tracking-[0.18em] text-muted-foreground">{st.k}</span>
                    <span className="text-[0.875rem] font-medium">{st.t}</span>
                  </div>
                  <p className="mt-0.5 text-[0.78125rem] leading-relaxed text-muted-foreground">{st.d}</p>
                </div>
              </li>
            ))}
          </ol>

          <ul className="mt-9 space-y-2.5 border-t border-white/[0.07] pt-7">
            {INCLUDED.map((f) => (
              <li key={f} className="flex items-center gap-3 text-[0.8125rem] text-foreground/85">
                <Check className="h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={2.5} /> {f}
              </li>
            ))}
          </ul>
        </section>

        {/* Payment */}
        <section>
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.015] shadow-[0_1.875rem_5rem_-2.5rem_rgba(0,0,0,0.9)]">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5 sm:px-6">
              <span className="text-[0.8125rem] font-medium">Payment</span>
              <span className="text-[0.71875rem] text-muted-foreground">Card · Google Pay</span>
            </div>
            {status === "ready" && payUrl ? (
              <CreemForm url={payUrl} />
            ) : (
            <div className="flex min-h-[20rem] flex-col items-center justify-center gap-5 bg-black/40 px-6 py-12 text-center">
              {status === "loading" && (
                <div className="flex flex-col items-center gap-3 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  <div className="text-[0.8125rem]">Preparing secure checkout…</div>
                </div>
              )}

              {status === "error" && (
                <>
                  <div className="flex h-11 w-11 items-center justify-center rounded-full border border-destructive/30 text-destructive">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div className="max-w-sm space-y-1.5">
                    <div className="text-[0.875rem] font-medium text-destructive">Checkout failed</div>
                    <div className="text-[0.8125rem] leading-relaxed text-muted-foreground">{error}</div>
                  </div>
                  <Button onClick={retry} className="px-5 font-semibold">
                    <RefreshCw className="mr-1.5 h-4 w-4" />
                    Try again
                  </Button>
                </>
              )}
            </div>
            )}
          </div>

          {/* Apple Pay only works on Creem's own page, and it is the way through if the form cannot load here */}
          {status === "ready" && payUrl && (
            <p className="mt-3 text-center text-[0.71875rem] text-muted-foreground">
              Want Apple Pay, or the form does not load?{" "}
              <a href={payUrl} className="underline decoration-white/20 underline-offset-4 hover:text-white">Pay on Creem's page</a>
            </p>
          )}

          <p className="mt-5 flex items-center justify-center gap-2 text-center text-[0.75rem] text-muted-foreground">
            <VerifiedSeal size={15} className="text-primary" />
            {startsWithTrial
              ? `A card is required, but you won't be charged today. Cancel any time before day ${CARD_TRIAL_DAYS}.`
              : "Billed today. Cancel any time in Settings, 14-day money-back guarantee."}
          </p>

          {/* trust */}
          <div className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-3">
            {[
              { t: "14-day money-back", d: "Not happy? Full refund within 14 days of purchase." },
              { t: "Secure payment", d: "Payments are handled by our payment partner. Your card details never touch our servers." },
              { t: "Cancel any time", d: "Manage or cancel your plan in Settings, whenever you like." },
                        ].map((x) => (
              <div key={x.t} className="bg-black px-4 py-4">
                <div className="flex items-center gap-2 text-[0.78125rem] font-medium">
                  <VerifiedSeal size={18} className="text-primary" />
                  {x.t}
                </div>
                <p className="mt-1 text-[0.71875rem] leading-relaxed text-muted-foreground">{x.d}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-center text-[0.71875rem] leading-relaxed text-muted-foreground">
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
