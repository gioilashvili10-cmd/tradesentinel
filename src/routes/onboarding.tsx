import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Activity, ArrowRight, CloudUpload, Loader2, PenLine } from "lucide-react";
import { armLogTradeCoach, saveJournalingPreference, type JournalingPreference } from "@/lib/onboarding";

export const Route = createFileRoute("/onboarding")({
  head: () => ({
    meta: [
      { title: "Set Up Your Journal — Trade Sentinel" },
      { name: "description", content: "Choose how you want to track trades: deep manual journaling or bulk broker CSV imports." },
      { property: "og:title", content: "Set Up Your Journal — Trade Sentinel" },
      { property: "og:description", content: "Choose how you want to track trades: deep manual journaling or bulk broker CSV imports." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OnboardingPage,
});

const OPTIONS: {
  key: JournalingPreference;
  title: string;
  icon: typeof PenLine;
  tag: string;
  desc: string;
  bullets: string[];
}[] = [
  {
    key: "manual",
    title: "Manual Journaling",
    icon: PenLine,
    tag: "Deep reflection",
    desc: "I want to log every detail, upload chart screenshots, and reflect deeply on each trade.",
    bullets: ["Rich trade forms", "Chart screenshots", "Psychology tags"],
  },
  {
    key: "import",
    title: "Broker Sync & CSV Import",
    icon: CloudUpload,
    tag: "Data first",
    desc: "I want to bulk upload CSV files from Tradovate/MT5 and focus on data analytics.",
    bullets: ["Drag & drop CSV", "Auto column mapping", "Instant analytics"],
  },
];

function OnboardingPage() {
  const navigate = useNavigate();
  const glowRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<JournalingPreference | null>(null);
  const [busy, setBusy] = useState(false);

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const el = glowRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mouse-x", `${e.clientX - rect.left}px`);
    el.style.setProperty("--mouse-y", `${e.clientY - rect.top}px`);
  }

  async function choose(pref: JournalingPreference) {
    if (busy) return;
    setSelected(pref);
    setBusy(true);
    await saveJournalingPreference(pref);
    if (pref === "manual") {
      armLogTradeCoach();
      navigate({ to: "/dashboard", replace: true });
    } else {
      navigate({ to: "/import", replace: true });
    }
  }

  return (
    <div
      ref={glowRef}
      onMouseMove={handleMouseMove}
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10"
    >
      <div className="auth-grid-bg" />
      <div className="auth-mouse-glow" />
      <div
        className="auth-aura pointer-events-none absolute left-1/2 top-1/3 h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(var(--theme-ui-rgb),0.24), rgba(var(--theme-ui-rgb),0.05) 55%, transparent 72%)" }}
      />

      <div className="animate-auth-in relative z-10 w-full max-w-4xl">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-primary/40 bg-primary/10 text-primary"
            style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),0.4)" }}
          >
            <Activity className="h-6 w-6" />
          </div>
          <div
            className="text-[10px] font-bold uppercase tracking-[0.3em] text-primary"
            style={{ textShadow: "0 0 10px rgba(var(--theme-ui-rgb),0.5)" }}
          >
            Step 1 of 1 · Personalize
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
            How do you prefer to track your trades<span className="text-primary">?</span>
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            Pick the workflow that fits you. You can switch anytime — this just decides where we drop you first.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {OPTIONS.map((opt, i) => {
            const Icon = opt.icon;
            const active = selected === opt.key;
            return (
              <Card
                key={opt.key}
                role="button"
                tabIndex={0}
                aria-pressed={active}
                onClick={() => void choose(opt.key)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    void choose(opt.key);
                  }
                }}
                className={`group rise-in relative cursor-pointer overflow-hidden rounded-2xl border p-6 text-left transition-all duration-300 hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                  active
                    ? "border-primary/70 bg-primary/[0.06] shadow-[0_0_50px_-12px_rgba(var(--theme-ui-rgb),0.65)]"
                    : "border-border/60 bg-card/70 hover:border-primary/50 hover:shadow-[0_0_44px_-16px_rgba(var(--theme-ui-rgb),0.55)]"
                }`}
                style={{ animationDelay: `${i * 80}ms` }}
              >
                <div
                  className="pointer-events-none absolute inset-x-0 -top-24 h-40 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                  style={{ background: "radial-gradient(ellipse at center, rgba(var(--theme-ui-rgb),0.16), transparent 70%)" }}
                />
                <div className="relative flex items-start justify-between gap-3">
                  <div
                    className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary transition-transform duration-300 group-hover:scale-110"
                    style={{ boxShadow: "0 0 26px -8px rgba(var(--theme-ui-rgb),0.7)" }}
                  >
                    <Icon className="h-6 w-6" />
                  </div>
                  <span className="rounded-full border border-border/60 bg-background/50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                    {opt.tag}
                  </span>
                </div>

                <h2 className="relative mt-5 text-lg font-bold tracking-tight text-foreground sm:text-xl">
                  {opt.title}
                </h2>
                <p className="relative mt-2 text-sm leading-relaxed text-muted-foreground">{opt.desc}</p>

                <ul className="relative mt-4 flex flex-wrap gap-2">
                  {opt.bullets.map((b) => (
                    <li
                      key={b}
                      className="rounded-md border border-border/50 bg-background/40 px-2 py-1 text-[11px] font-medium text-foreground/70"
                    >
                      {b}
                    </li>
                  ))}
                </ul>

                <div className="relative mt-6 flex items-center gap-2 text-sm font-semibold text-primary">
                  {busy && active ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Setting up…
                    </>
                  ) : (
                    <>
                      Choose this
                      <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                    </>
                  )}
                </div>
              </Card>
            );
          })}
        </div>

        <div className="mt-6 text-center">
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => navigate({ to: "/dashboard", replace: true })}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Skip for now
          </Button>
        </div>
      </div>
    </div>
  );
}
