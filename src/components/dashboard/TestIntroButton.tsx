import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import { Play } from "lucide-react";
import { useIsAdmin } from "@/hooks/use-is-admin";

const KEY = "ts-test-tools";

/**
 * Goes through what a brand-new account sees (the questions, then the opening film) without saving anything.
 * For the owner: shown to admins, or on a browser that has opened the dashboard with `?test=1`.
 */
export function TestIntroButton() {
  const { isAdmin } = useIsAdmin();
  const [mounted, setMounted] = useState(false);
  const [asked, setAsked] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      if (new URLSearchParams(window.location.search).get("test") === "1") localStorage.setItem(KEY, "1");
      setAsked(localStorage.getItem(KEY) === "1");
    } catch { /* storage blocked: admins still see it */ }
  }, []);

  if (!mounted || (!isAdmin && !asked)) return null;
  // on the body, so a page transition's transform cannot move it
  return createPortal(
    <Link
      to="/onboarding"
      search={{ test: true }}
      className="fixed bottom-4 left-4 z-20 inline-flex h-10 items-center gap-2 rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground shadow-lg transition-transform hover:scale-105 active:scale-95 max-sm:bottom-24"
    >
      <Play className="h-3.5 w-3.5" aria-hidden /> Test
    </Link>,
    document.body,
  );
}
