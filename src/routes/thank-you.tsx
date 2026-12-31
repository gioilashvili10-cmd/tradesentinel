import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useEffect } from "react";
import { ArrowRight, Check } from "lucide-react";
import { refreshSubscriptionState } from "@/hooks/useSubscription";

export const Route = createFileRoute("/thank-you")({
  head: () => ({
    meta: [
      { name: "robots", content: "noindex" },
      { title: "Welcome to Realm" },
      { name: "description", content: "Your Realm account is ready. Start tracking your trades with institutional-grade analytics." },
      { property: "og:title", content: "Welcome to Realm" },
      { property: "og:description", content: "Your Realm account is ready. Start tracking your trades with institutional-grade analytics." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://tradesentinel.co/thank-you" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://tradesentinel.co/thank-you" }],
  }),
  component: ThankYouPage,
});

function ThankYouPage() {
  // The payment confirmation reaches us a moment after the redirect: re-read the plan a few times so Realm+ shows up on its own.
  useEffect(() => {
    refreshSubscriptionState();
    const timers = [1500, 4000, 9000, 20000].map((ms) => window.setTimeout(refreshSubscriptionState, ms));
    return () => timers.forEach(window.clearTimeout);
  }, []);

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-black px-5 py-10 text-white">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[32.5rem]" style={{ background: "radial-gradient(55% 100% at 50% 0%, rgba(var(--theme-ui-rgb), calc(0.16 * var(--glow))), transparent 70%)" }} />

      <main className="relative z-10 w-full max-w-md text-center">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-primary/30">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Check className="h-7 w-7" strokeWidth={2.2} />
          </div>
        </div>

        <div className="mt-8 text-[0.6875rem] font-medium uppercase tracking-[0.26em] text-primary">Welcome to Realm+</div>
        <h1 className="mt-3 text-[2.1rem] font-semibold leading-tight tracking-tight sm:text-[2.6rem]">You're all set.</h1>
        <p className="mx-auto mt-4 max-w-sm text-[0.875rem] leading-relaxed text-muted-foreground">
          Your account is active. Log your trades, review your week and build your edge with the numbers behind it.
        </p>

        <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button asChild className="h-12 rounded-full bg-white px-8 text-[0.875rem] font-semibold text-black hover:bg-white/90">
            <Link to="/dashboard">
              Go to dashboard
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
          <Button asChild variant="ghost" className="h-12 rounded-full px-6 text-[0.875rem] text-muted-foreground hover:bg-white/5 hover:text-white">
            <Link to="/">Back to home</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
