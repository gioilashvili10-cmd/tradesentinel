import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2, ShieldCheck } from "lucide-react";
import { initializePaddle, getPaddlePriceId } from "@/lib/paddle";
import { getSession } from "@/lib/auth";
import { toast } from "sonner";

export const Route = createFileRoute("/checkout/$cycle")({
  component: CheckoutPage,
});

function CheckoutPage() {
  const { cycle } = Route.useParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string>("");
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const session = getSession();
    if (!session) {
      toast.error("Please sign in first.");
      navigate({ to: "/auth" });
      return;
    }

    const priceKey = cycle === "yearly" ? "pro_yearly" : "pro_monthly";

    (async () => {
      try {
        await initializePaddle();
        const paddlePriceId = await getPaddlePriceId(priceKey);
        window.Paddle.Checkout.open({
          items: [{ priceId: paddlePriceId, quantity: 1 }],
          customer: { email: session.email },
          customData: { userId: session.userId },
          settings: {
            displayMode: "inline",
            theme: "dark",
            frameTarget: "paddle-checkout-frame",
            frameStyle:
              "width: 100%; min-width: 320px; min-height: 720px; background-color: transparent; border: none;",
            frameInitialHeight: 720,
            successUrl: `${window.location.origin}/dashboard?checkout=success`,
            allowLogout: false,
          },
          eventCallback: (ev: any) => {
            if (ev?.name === "checkout.loaded") setStatus("ready");
          },
        });
        // Fallback in case eventCallback doesn't fire
        setTimeout(() => setStatus((s) => (s === "loading" ? "ready" : s)), 2500);
      } catch (e: any) {
        console.error("Paddle checkout error:", e);
        setError(e?.message || "Could not load checkout.");
        setStatus("error");
      }
    })();
  }, [cycle, navigate]);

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
            Secured by Paddle · <ShieldCheck className="ml-1 inline h-3.5 w-3.5 text-emerald-400" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Start your <span className="text-emerald-400">7-day free trial</span>
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            {cycle === "yearly" ? "Pro Yearly · $90/year after trial" : "Pro Monthly · $10/month after trial"}
            . Cancel anytime.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-zinc-950/60 p-3 sm:p-5 shadow-[0_0_60px_-20px_rgba(16,185,129,0.4)]">
          {status === "loading" && (
            <div className="flex min-h-[480px] flex-col items-center justify-center gap-3 text-zinc-400">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
              <div className="text-sm">Loading secure checkout…</div>
            </div>
          )}
          {status === "error" && (
            <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 text-center">
              <div className="text-sm text-red-400">{error}</div>
              <button
                onClick={() => window.location.reload()}
                className="rounded-lg bg-white/10 px-4 py-2 text-sm hover:bg-white/15"
              >
                Try again
              </button>
            </div>
          )}
          <div
            className="paddle-checkout-frame"
            style={{ display: status === "error" ? "none" : "block" }}
          />
        </div>

        <p className="mt-6 text-center text-xs text-zinc-500">
          You won't be charged today. We'll email you 3 days before your trial ends.
        </p>
      </main>
    </div>
  );
}
