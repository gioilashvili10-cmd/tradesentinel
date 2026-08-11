import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Activity, ArrowRight, CheckCircle2 } from "lucide-react";
import { fetchJournalingPreference } from "@/lib/onboarding";

export const Route = createFileRoute("/thank-you")({
  head: () => ({
    meta: [
      { title: "Welcome to Trade Sentinel" },
      { name: "description", content: "Your Trade Sentinel account is ready. Start tracking your trades with institutional-grade analytics." },
      { property: "og:title", content: "Welcome to Trade Sentinel" },
      { property: "og:description", content: "Your Trade Sentinel account is ready. Start tracking your trades with institutional-grade analytics." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://tradesentinel.co/thank-you" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: "https://tradesentinel.co/thank-you" }],
  }),
  component: ThankYouPage,
});

function ThankYouPage() {
  const glowRef = useRef<HTMLDivElement>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetchJournalingPreference().then((pref) => {
      if (alive) setNeedsOnboarding(!pref);
    });
    return () => {
      alive = false;
    };
  }, []);

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const el = glowRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mouse-x", `${e.clientX - rect.left}px`);
    el.style.setProperty("--mouse-y", `${e.clientY - rect.top}px`);
  }

  return (
    <div
      ref={glowRef}
      onMouseMove={handleMouseMove}
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10"
    >
      {/* Cyberpunk grid */}
      <div className="auth-grid-bg" />
      {/* Mouse-tracking neon glow */}
      <div className="auth-mouse-glow" />
      {/* Ambient neon aura */}
      <div
        className="auth-aura pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(var(--theme-ui-rgb),0.28), rgba(var(--theme-ui-rgb),0.05) 55%, transparent 72%)" }}
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{ background: "radial-gradient(ellipse 800px 500px at 50% 100%, rgba(var(--theme-ui-rgb),0.08), transparent 70%)" }}
      />

      <Card className="auth-card animate-auth-in relative z-10 w-full max-w-md rounded-2xl p-8 text-center">
        <div className="mb-6 flex flex-col items-center gap-3">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-primary/40 bg-primary/10 text-primary"
            style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),0.4)" }}
          >
            <Activity className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight text-foreground">Trade Sentinel</div>
            <div
              className="text-[10px] font-bold uppercase tracking-widest text-primary"
              style={{ textShadow: "0 0 10px rgba(var(--theme-ui-rgb),0.5)" }}
            >
              ✦ Premium Trading Journal
            </div>
          </div>
        </div>

        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary shadow-[0_0_40px_-10px_rgba(var(--theme-ui-rgb),0.6)]">
          <CheckCircle2 className="h-8 w-8" />
        </div>

        <h1 className="mb-3 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Thank you for joining <span className="text-primary">Trade Sentinel</span>
        </h1>

        <p className="mb-6 text-sm text-muted-foreground">
          Your account is ready. Start logging your trades and building your edge with institutional-grade analytics.
        </p>

        <div className="flex flex-col gap-3">
          <Button
            asChild
            className="auth-cta w-full gap-2"
          >
            <Link to={needsOnboarding ? "/onboarding" : "/dashboard"}>
              {needsOnboarding ? "Continue setup" : "Go to Dashboard"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>

          <Button
            variant="outline"
            asChild
            className="w-full border-border/60 bg-background/40 hover:border-primary/40 hover:bg-primary/5"
          >
            <Link to="/">Back to Home</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}
