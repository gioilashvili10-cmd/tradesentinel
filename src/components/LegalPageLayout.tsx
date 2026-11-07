import { Link } from "@tanstack/react-router";
import { ReactNode } from "react";
import { SUPPORT_EMAIL } from "@/lib/legal";
import { Scale, Shield, RefreshCcw, ArrowLeft, Sparkles } from "lucide-react";

interface LegalPageLayoutProps {
  title: string;
  subtitle: string;
  icon: "terms" | "privacy" | "refunds";
  lastUpdated?: string;
  children: ReactNode;
}

const iconMap = {
  terms: Scale,
  privacy: Shield,
  refunds: RefreshCcw,
};

export function LegalPageLayout({ title, subtitle, icon, lastUpdated = "July 19, 2026", children }: LegalPageLayoutProps) {
  const Icon = iconMap[icon];

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-background text-foreground">
      {/* Ambient background aura */}
      <div
        className="pointer-events-none fixed inset-0 -z-10 opacity-40"
        style={{
          background:
            "radial-gradient(circle at 20% 20%, rgba(var(--theme-ui-rgb), 0.15) 0%, transparent 45%), radial-gradient(circle at 80% 80%, rgba(var(--theme-ui-rgb), 0.12) 0%, transparent 45%), radial-gradient(circle at 50% 50%, rgba(0,0,0,0.6) 0%, transparent 70%)",
        }}
      />
      {/* Subtle grid */}
      <div
        className="pointer-events-none fixed inset-0 -z-10 opacity-[0.04]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(var(--theme-ui-rgb), 0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(var(--theme-ui-rgb), 0.5) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      {/* Top nav bar */}
      <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/60 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <Link
            to="/"
            className="group flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
            Back to Trade Sentinel
          </Link>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold tracking-tight">Trade Sentinel</span>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-3xl px-6 py-16 md:py-24">
        {/* Hero card */}
        <div
          className="relative mb-12 overflow-hidden rounded-2xl border border-primary/20 bg-card/50 p-8 shadow-2xl backdrop-blur-xl md:p-12"
          style={{ boxShadow: "0 0 60px rgba(var(--theme-ui-rgb),calc(0.12*var(--glow))), inset 0 1px 0 rgba(255,255,255,0.06)" }}
        >
          <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-primary/10 blur-3xl" />
          <div className="absolute -bottom-8 -left-8 h-32 w-32 rounded-full bg-primary/10 blur-3xl" />

          <div className="relative flex flex-col items-start gap-5">
            <div
              className="flex h-14 w-14 items-center justify-center rounded-xl border border-primary/30 bg-primary/10"
              style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))" }}
            >
              <Icon className="h-7 w-7 text-primary" />
            </div>
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-foreground md:text-5xl">
                {title}
              </h1>
              <p className="mt-3 max-w-xl text-base text-muted-foreground md:text-lg">
                {subtitle}
              </p>
            </div>
            <div className="mt-2 inline-flex items-center gap-2 rounded-full border border-border/60 bg-background/80 px-4 py-1.5 text-xs font-medium text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              Last updated: {lastUpdated}
            </div>
          </div>
        </div>

        {/* Content */}
        <article
          className="prose prose-invert max-w-none space-y-8 text-foreground/80 leading-relaxed"
          style={{ "--tw-prose-headings": "var(--foreground)" } as React.CSSProperties}
        >
          {children}
        </article>

        {/* Bottom CTA */}
        <div className="mt-16 flex flex-col items-center gap-4 rounded-2xl border border-border/40 bg-card/40 p-8 text-center backdrop-blur-sm">
          <p className="text-sm text-muted-foreground">
            {SUPPORT_EMAIL ? "Questions about these policies?" : "Questions about these policies? Write to the address in the Contact section above."}
          </p>
          {SUPPORT_EMAIL ? (
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="inline-flex items-center justify-center rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary/90"
              style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))" }}
            >
              {SUPPORT_EMAIL}
            </a>
          ) : (
            <Link
              to="/"
              className="inline-flex items-center justify-center rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary/90"
              style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))" }}
            >
              Back to Trade Sentinel
            </Link>
          )}
        </div>

        {/* Footer mini */}
        <footer className="mt-12 flex flex-wrap items-center justify-center gap-6 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} Sentinel Ltd.</span>
          <Link to="/terms" className="hover:text-primary">Terms</Link>
          <Link to="/privacy" className="hover:text-primary">Privacy</Link>
          <Link to="/refunds" className="hover:text-primary">Refunds</Link>
        </footer>
      </main>
    </div>
  );
}
