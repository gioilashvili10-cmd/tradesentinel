import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { OnboardingFlow } from "@/components/onboarding/OnboardingFlow";
import { getSession, onAuthChange, type Session } from "@/lib/auth";
import { isOnboardingPending } from "@/lib/onboardingProfile";

export const Route = createFileRoute("/onboarding")({
  validateSearch: (search: Record<string, unknown>): { restart?: boolean; test?: boolean } =>
    search.test ? { test: true } : search.restart ? { restart: true } : {},
  head: () => ({ meta: [{ title: "Set up — Realm" }, { name: "robots", content: "noindex" }] }),
  component: OnboardingPage,
});

function OnboardingPage() {
  const { restart, test } = Route.useSearch();
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    setSession(getSession());
    return onAuthChange(() => setSession(getSession()));
  }, []);

  const leave = useCallback(() => { void navigate({ to: "/dashboard", replace: true }); }, [navigate]);

  // Decided once per visit: finishing the flow flips the "onboarded" flag, which must not pull the last screen away.
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    if (!session || allowed !== null) return;
    const ok = !!restart || !!test || isOnboardingPending(session);
    setAllowed(ok);
    if (!ok) leave();
  }, [session, allowed, restart, test, leave]);

  if (!session || !allowed) return <div className="ob" />;
  return <OnboardingFlow key={session.userId} session={session} restart={!!restart} test={!!test} onLeave={leave} />;
}
