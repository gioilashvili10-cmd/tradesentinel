import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Loader2, ShieldCheck, Sparkles } from "lucide-react";
import { initializePaddle, getPaddlePriceId, getPaddleEnvironment } from "@/lib/paddle";
import { getSession } from "@/lib/auth";
import { toast } from "sonner";

export const Route = createFileRoute("/checkout/$cycle")({
  component: CheckoutPage,
});

function CheckoutPage() {
  const { cycle } = Route.useParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState<"idle" | "opening" | "open" | "error">("idle");
  const [error, setError] = useState<string>("");
  const paymentEnvironment = getPaddleEnvironment();
  const isLiveCheckout = paymentEnvironment === "live";
  const openedRef = useRef(false);
  const statusRef = useRef(status);
  const openTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    return () => {
      if (openTimeoutRef.current) clearTimeout(openTimeoutRef.current);
    };
  }, []);

  const clearOpenTimeout = () => {
    if (openTimeoutRef.current) {
      clearTimeout(openTimeoutRef.current);
      openTimeoutRef.current = null;
    }
  };

  const handleCheckoutEvent = (ev: any) => {
    if (ev?.name === "checkout.loaded") {
      clearOpenTimeout();
      setStatus("open");
    }
    if (ev?.name === "checkout.closed") {
      clearOpenTimeout();
      openedRef.current = false;
      setStatus("idle");
    }
    if (ev?.name === "checkout.error") {
      clearOpenTimeout();
      openedRef.current = false;
      setError(
        isLiveCheckout
          ? "Live checkout is waiting for payment approval. Your data is safe — please try again after approval is complete."
          : "Checkout failed to load. Please try again.",
      );
      setStatus("error");
    }
  };

  const openCheckout = async () => {
    if (openedRef.current || statusRef.current === "opening") return;
    openedRef.current = true;
    setStatus("opening");
    setError("");
    clearOpenTimeout();
    openTimeoutRef.current = setTimeout(() => {
      if (statusRef.current !== "opening") return;
      openedRef.current = false;
      setError("Checkout didn't appear. Tap the button below to open it again.");
      setStatus("idle");
    }, 12000);

    const priceKey = cycle === "yearly" ? "pro_yearly" : "pro_monthly";

    const session = getSession();
    if (!session) {
      try { sessionStorage.setItem("ts:postAuthCheckout", priceKey); } catch {}
      toast.error("Please sign in first.");
      navigate({ to: "/auth" });
      return;
    }

    try {
      await initializePaddle(handleCheckoutEvent);
      const paddlePriceId = await getPaddlePriceId(priceKey);
      window.Paddle.Checkout.open({
        items: [{ priceId: paddlePriceId, quantity: 1 }],
        customer: { email: session.email },
        customData: { userId: session.userId },
        settings: {
          displayMode: "overlay",
          theme: "dark",
          variant: "one-page",
          successUrl: `${window.location.origin}/dashboard?checkout=success`,
          allowLogout: false,
        },
      });
    } catch (e: any) {
      console.error("Paddle checkout error:", e);
      clearOpenTimeout();
      openedRef.current = false;
      setError(
        isLiveCheckout
          ? "Live checkout is waiting for payment approval. Your data is safe — please try again after approval is complete."
          : e?.message || "Could not load checkout.",
      );
      setStatus("error");
    }
  };

  const priceLabel =
    cycle === "yearly" ? "Pro Yearly · $90/year after trial" : "Pro Monthly · $10/month after trial";

  return (
    <div className="min-h-screen bg-black text-white">
      <header className="sticky top-0 z-10 border-b border-white/5 bg-black/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 sm:px-6">
          <Link
            to="/log"
            className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-zinc-300 hover:bg-white/5 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <div className="text-xs text-zinc-400">
            Secure checkout · <ShieldCheck className="ml-1 inline h-3.5 w-3.5 text-emerald-400" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-10 sm:px-6 sm:py-16">
        <div className="text-center">
          <div className="mx-auto mb-5 inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 shadow-[0_0_40px_-10px_rgba(16,185,129,0.6)]">
            <Sparkles className="h-6 w-6 text-emerald-400" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Start your <span className="text-emerald-400">7-day free trial</span>
          </h1>
          <p className="mt-3 text-sm text-zinc-400">{priceLabel}. Cancel anytime.</p>
        </div>

        <div className="mt-8 rounded-2xl border border-white/10 bg-zinc-950/60 p-6 shadow-[0_0_60px_-20px_rgba(16,185,129,0.4)]">
          {status === "error" ? (
            <div className="flex flex-col items-center gap-3 text-center">
              {isLiveCheckout ? (
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-500/10 text-amber-300">
                  <AlertTriangle className="h-5 w-5" />
                </div>
              ) : null}
              <div className={isLiveCheckout ? "max-w-sm text-sm text-amber-200" : "text-sm text-red-400"}>
                {error}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  onClick={openCheckout}
                  className="rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-black hover:bg-emerald-400"
                >
                  Try again
                </button>
                {isLiveCheckout ? (
                  <button
                    onClick={() => navigate({ to: "/settings", search: { tab: "billing" } as never })}
                    className="rounded-lg border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-semibold text-zinc-200 hover:bg-white/10"
                  >
                    Back to billing
                  </button>
                ) : null}
              </div>
            </div>
          ) : status === "open" ? (
            <div className="flex flex-col items-center gap-3 text-center text-zinc-300">
              <div className="text-sm">Checkout is open in a secure window.</div>
              <button
                onClick={() => {
                  openedRef.current = false;
                  openCheckout();
                }}
                className="rounded-lg border border-white/10 bg-white/5 px-4 py-2 text-sm hover:bg-white/10"
              >
                Reopen checkout
              </button>
            </div>
          ) : status === "opening" ? (
            <div className="flex flex-col items-center gap-3 text-center text-zinc-400">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
              <div className="text-sm">Opening secure checkout…</div>
              <div className="max-w-xs text-xs text-zinc-500">If your browser blocks the window, the button will reappear automatically.</div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4 text-center text-zinc-400">
              {error && <div className="text-sm text-amber-300">{error}</div>}
              <button
                onClick={openCheckout}
                className="w-full rounded-xl bg-emerald-400 px-5 py-3 text-sm font-extrabold uppercase tracking-wider text-black shadow-[0_0_34px_rgba(52,211,153,0.35)] transition hover:bg-emerald-300"
              >
                Open secure checkout
              </button>
              <div className="max-w-sm text-xs text-zinc-500">Tap once to open the secure payment window. This works reliably on mobile browsers.</div>
            </div>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-zinc-500">
          You won't be charged today. We'll email you 3 days before your trial ends.
        </p>
      </main>
    </div>
  );
}
