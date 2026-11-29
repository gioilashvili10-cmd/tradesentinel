import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { LogoMark } from "@/components/LogoMark";
import { ArrowRight, Check, Plus } from "lucide-react";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FREE_ACCOUNT_LIMIT, PRICES, YEARLY_PER_MONTH, YEARLY_SAVING_PCT, CARD_TRIAL_DAYS, money } from "@/lib/billing";
import { getSession } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { TangentField } from "@/components/landing/TangentField";
import { AsciiGaze } from "@/components/landing/AsciiGaze";
import { Glyph, VelocityDiagram } from "@/components/landing/Glyphs";
import { Tour } from "@/components/landing/Tour";
import { useScrollReveal, prefersReducedMotion } from "@/components/landing/hooks";
import { Kinetic } from "@/components/landing/motion/Kinetic";
import { ScrollRail } from "@/components/landing/motion/ScrollRail";
import { Marquee } from "@/components/landing/motion/Marquee";
import { Manifesto } from "@/components/landing/motion/Manifesto";
import { ScrollStory } from "@/components/landing/motion/ScrollStory";
import { FeatureTrack } from "@/components/landing/motion/FeatureTrack";
import { startSmoothScroll, scrollToId } from "@/components/landing/motion/smooth";
import { useLandingMotion } from "@/components/landing/motion/landing-motion";

/** Temporary: the hero headline, line and button are hidden so the Electric Gaze artwork stands alone. Set to true to bring them back. */
const HERO_TEXT = false;

const FAQ: { q: string; a: string }[] = [
            {
              q: "How much does Essence cost?",
              a: `Essence is free to start. The journal (unlimited trades and up to ${FREE_ACCOUNT_LIMIT} accounts), analytics, calendar, reviews and share cards need no card. Pro adds unlimited accounts, replay backtesting, the discipline checklist, the session breakdown and the appearance studio. Pro is ${money(PRICES.monthly)}/month or ${money(PRICES.yearly)}/year, and you can cancel any time. New accounts can try the monthly plan free for ${CARD_TRIAL_DAYS} days (a card is required, and nothing is charged until the trial ends). The final price, including any taxes for your region, is shown in the checkout before you confirm.`,
            },
            {
              q: "Which markets and instruments does it support?",
              a: "You can log trades across futures, forex, stocks, options, and crypto. Every trade supports custom position sizing, R:R tracking, tags, sessions, screenshots, and notes.",
            },
            {
              q: "Can I cancel my subscription anytime?",
              a: "Yes. You can cancel your Pro subscription at any time from Settings → Billing. You keep Pro access until the end of your current billing period, and all your logged trades stay safe in your account.",
            },
            {
              q: "What happens to my data if I cancel or downgrade?",
              a: "Your trades, accounts, screenshots, and settings are always preserved — they're tied to your account, not your subscription. When you resubscribe, everything appears exactly as you left it.",
            },
            {
              q: "Is my trading data private and secure?",
              a: "Yes. Your data is stored on encrypted infrastructure, isolated per user with row-level security, and never shared, resold, or used to train models. Only you can access your trades.",
            },
            {
              q: "How does billing work?",
              a: "Payments are processed securely by our payment partner, Whop. You'll receive a receipt by email, and the final price, including any applicable taxes, is shown before you confirm.",
            },
            {
              q: "Do you offer refunds?",
              a: "Yes — see our Refund Policy linked in the footer. If something goes wrong or the product isn't the right fit, contact support and we'll make it right.",
            },
            {
              q: "Is Essence financial advice?",
              a: "No. Essence is an analytical journaling and educational tool. We don't provide financial advice, investment advice, trading signals, or broker services. All trading decisions are yours.",
            },
];

/** A price that glides from its old value to the new one (a plain rAF tween; no animation library needed). */
function useCountTo(target: number, ms = 650) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (prefersReducedMotion()) { from.current = target; setV(target); return; }
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      const cur = a + (target - a) * (1 - Math.pow(1 - p, 4));
      from.current = cur; setV(cur);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://tradesentinel.co" },
      { property: "og:image", content: "https://tradesentinel.co/og-image.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://tradesentinel.co/og-image.png" },
      { title: "Essence — Trading Journal & Replay Backtester" },
      { name: "description", content: "Essence is a trading journal with a replay backtester. Log trades, track your psychology, find your edge in real R and review your results to trade with discipline. Free to start." },
      { property: "og:title", content: "Essence — Trading Journal & Replay Backtester" },
      { property: "og:description", content: "A trading journal with a replay backtester for disciplined traders. Free to start." },
      { property: "og:site_name", content: "Essence" },
      { name: "twitter:title", content: "Essence — Trading Journal & Replay Backtester" },
      { name: "twitter:description", content: "A trading journal with a replay backtester for disciplined traders. Free to start." },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "Organization", "@id": "https://tradesentinel.co/#org", name: "Essence", url: "https://tradesentinel.co/", logo: "https://tradesentinel.co/icon-512.png" },
            {
              "@type": "SoftwareApplication",
              name: "Essence",
              url: "https://tradesentinel.co/",
              applicationCategory: "FinanceApplication",
              operatingSystem: "Web",
              description: "A trading journal with a replay backtester, analytics and discipline tools for traders.",
              offers: [
                { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD" },
                { "@type": "Offer", name: "Pro Monthly", price: String(PRICES.monthly), priceCurrency: "USD" },
                { "@type": "Offer", name: "Pro Yearly", price: String(PRICES.yearly), priceCurrency: "USD" },
              ],
            },
            {
              "@type": "FAQPage",
              mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
            },
          ],
        }),
      },
    ],
    links: [{ rel: "canonical", href: "https://tradesentinel.co" }, { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=swap" }],
  }),
  component: Landing,
});

/** Smooth-scroll to a section (Lenis when it is running, the browser otherwise), leaving room for the fixed nav. */
function smoothTo(id: string) {
  scrollToId(id, -64);
}

const NAV: { label: string; id: string }[] = [
  { label: "Product", id: "product" },
  { label: "Pricing", id: "pricing" },
  { label: "FAQ", id: "faq" },
];

const INDEX: { n: string; t: string; d: string; g: string; pro?: boolean }[] = [
  { n: "01", t: "Dashboard", d: "Equity, win rate, average R.", g: "gauge" },
  { n: "02", t: "Trade log", d: "Screenshots, tags, emotions.", g: "ledger" },
  { n: "03", t: "Calendar", d: "Daily P&L. A card to share.", g: "matrix" },
  { n: "04", t: "Analytics", d: "Setups ranked in real R.", g: "bars" },
  { n: "05", t: "Replay backtester", d: "Practise on real candles.", g: "candles", pro: true },
  { n: "06", t: "Discipline", d: "A checklist and a streak.", g: "tally", pro: true },
  { n: "07", t: "Reviews", d: "Results into decisions.", g: "bend" },
  { n: "08", t: "Appearance studio", d: "Your colours. Your dashboard.", g: "hatch", pro: true },
];
const ALSO = "Multiple accounts · Share cards · News · Whiteboard · Desktop app · Cloud sync";

/* ---------- FAQ: hairline accordion ---------- */
function FaqList() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="lp-faq" data-reveal>
      {FAQ.map((item, i) => {
        const on = open === i;
        return (
          <div key={i} className={cn("lp-faq-item", on && "is-open")}>
            <button className="lp-faq-q lp-bright" aria-expanded={on} onClick={() => setOpen(on ? null : i)}>
              <span className="lp-mono lp-faint lp-faq-n">{String(i + 1).padStart(2, "0")}</span>
              <span className="lp-faq-t">{item.q}</span>
              <Plus className="lp-faq-ic" />
            </button>
            <div className="lp-faq-a" aria-hidden={!on}>
              <div><p className="lp-dim">{item.a}</p></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Landing() {
  useScrollReveal();

  const [scrolled, setScrolled] = useState(false);
  const [cycle, setCycle] = useState<"monthly" | "yearly">("monthly");
  const proShown = useCountTo(cycle === "monthly" ? PRICES.monthly : PRICES.yearly);
  const [active, setActive] = useState("");
  const bar = useRef<HTMLElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // `lp-js` marks that scripts are running; `lp-anim` that motion is allowed (the CSS hides letters only then, so nothing stays invisible)
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.classList.add("lp-js");
    if (!prefersReducedMotion()) html.classList.add("lp-anim");
    return () => html.classList.remove("lp-js", "lp-anim");
  }, []);
  // Lenis + ScrollTrigger (one clock), then the page choreography
  useEffect(() => startSmoothScroll(), []);
  useLandingMotion(rootRef);
  // very gentle pointer parallax on the hero artwork
  useEffect(() => {
    const el = heroRef.current;
    if (!el || window.matchMedia?.("(hover: none)").matches || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--px", `${(((e.clientX - r.left) / r.width) - 0.5) * -26}px`);
      el.style.setProperty("--py", `${(((e.clientY - r.top) / r.height) - 0.5) * -26}px`);
    };
    el.addEventListener("pointermove", move);
    return () => el.removeEventListener("pointermove", move);
  }, []);
  // cursor-lit surfaces: feed the pointer position (relative to the hovered card) to the CSS spotlight
  useEffect(() => {
    if (window.matchMedia?.("(hover: none)").matches) return;
    const SEL = ".lp-index-cell, .lp-plan, .lp-trust-row, .lp-def-row";
    const move = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.(SEL) as HTMLElement | null | undefined;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", move, { passive: true });
    return () => document.removeEventListener("pointermove", move);
  }, []);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        setScrolled(window.scrollY > 24);
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (bar.current) bar.current.style.transform = `scaleX(${max > 0 ? Math.min(1, window.scrollY / max) : 0})`;
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    NAV.forEach((n) => {
      const el = document.getElementById(n.id);
      if (el) io.observe(el);
    });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);

  const navigate = useNavigate();
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session)));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => setSignedIn(Boolean(session)));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Returning from "Continue with Google": the OAuth redirect lands here, so forward the signed-in user to the app.
  useEffect(() => {
    let flagged = false;
    try { flagged = sessionStorage.getItem("ts:oauth-return") === "1"; } catch {}
    // also recognise an OAuth callback by its URL, in case the flag was lost
    if (/[#&?](access_token|code)=/.test(window.location.hash + window.location.search)) flagged = true;
    if (!flagged) return;
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      let pending: string | null = null;
      try {
        sessionStorage.removeItem("ts:oauth-return");
        pending = sessionStorage.getItem("ts:postAuthCheckout");
      } catch {}
      if (pending === "pro_monthly" || pending === "pro_yearly") {
        navigate({ to: "/checkout/$cycle", params: { cycle: pending === "pro_yearly" ? "yearly" : "monthly" } });
        window.setTimeout(() => { try { sessionStorage.removeItem("ts:postAuthCheckout"); } catch {} }, 1000);
      } else {
        navigate({ to: "/dashboard" });
      }
    };
    void supabase.auth.getSession().then(({ data }) => { if (data.session) go(); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) go();
    });
    // If we're back here with no session, Google sign-in silently failed: send the user to /auth with the reason.
    const t = window.setTimeout(() => {
      if (done) return;
      let why = "provider returned to the site without signing in";
      try {
        const d = sessionStorage.getItem("ts:oauth-direct-err");
        if (d) why = d;
        sessionStorage.removeItem("ts:oauth-return");
        sessionStorage.removeItem("ts:oauth-direct-err");
        sessionStorage.setItem("ts:oauth-failed", why);
      } catch {}
      navigate({ to: "/auth" });
    }, 4000);
    return () => { sub.subscription.unsubscribe(); window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [pendingPlan, setPendingPlan] = useState<"pro_monthly" | "pro_yearly" | null>(null);
  const checkoutLoading = pendingPlan !== null;

  const startTrial = async (priceId: "pro_monthly" | "pro_yearly") => {
    const session = getSession();
    if (!session) {
      try { sessionStorage.setItem("ts:postAuthCheckout", priceId); } catch {}
      navigate({ to: "/auth" });
      return;
    }
    setPendingPlan(priceId);
    const cycle = priceId === "pro_yearly" ? "yearly" : "monthly";
    navigate({ to: "/checkout/$cycle", params: { cycle } });
  };

  const goStart = () => {
    const session = getSession();
    if (session) navigate({ to: "/dashboard" });
    else navigate({ to: "/auth" });
  };

  return (
    <div className="lp" ref={rootRef}>
      <ScrollRail />
      {/* Nav */}
      <header className={cn("lp-nav", scrolled && "is-scrolled")}>
        <nav className="lp-links lp-mono">
          {NAV.map((l) => (
            <a key={l.id} href={`#${l.id}`} onClick={(e) => { e.preventDefault(); if (l.id === "intro") scrollToId(null); else smoothTo(l.id); }} className={cn("lp-link", active === l.id && "is-active")}>
              <span className="lp-roll"><b><i>{l.label}</i><i aria-hidden>{l.label}</i></b></span>
            </a>
          ))}
        </nav>
        <button className="lp-brand" onClick={() => scrollToId(null)} aria-label="Essence">
          <span className="lp-brand-mark"><LogoMark className="h-[15px] w-[15px]" /></span>
          <span className="lp-wordmark lp-disp">Essence</span>
        </button>
        <div className="lp-nav-right">
          {signedIn ? (
            <button onClick={() => navigate({ to: "/dashboard" })} className="lp-pill lp-mag">Open app <ArrowRight className="h-3.5 w-3.5" /></button>
          ) : (
            <>
              <button onClick={() => navigate({ to: "/auth" })} className="lp-login">Log in</button>
              <button onClick={goStart} className="lp-pill lp-mag btn-3d">Sign up <ArrowRight className="h-3.5 w-3.5" /></button>
            </>
          )}
        </div>
        <i ref={bar} className="lp-progress" aria-hidden />
      </header>

      {/* Hero */}
      <section id="intro" className={`lp-hero${HERO_TEXT ? "" : " lp-hero--notext"}`} ref={heroRef}>
        <div className={`lp-hero-art-wrap lp-hero-art-wrap--gl${HERO_TEXT ? "" : " lp-hero-art-wrap--plain"}`}><AsciiGaze photo="/landing/gaze.webp" plain={!HERO_TEXT} /></div>
        <div className="lp-hero-inner">
          <Kinetic as="h1" className="lp-h1 lp-disp lp-bright" text="Speed is nothing without" em="direction." />
          <p className="lp-sub lp-dim">The trading journal &amp; replay lab that shows whether you are actually improving.</p>
          <div className="lp-cta-row">
            <button onClick={goStart} className="lp-btn lp-btn-solid lp-btn-big lp-mag btn-3d btn-3d-ring">
              <span>{signedIn ? "Open app" : "Sign up"}</span><span className="lp-btn-orb"><ArrowRight className="h-4 w-4" /></span>
            </button>
          </div>
        </div>
        <div className="lp-hero-cue lp-mono lp-faint" aria-hidden><span>Scroll</span><i /></div>
      </section>

      {/* Kinetic type band, then the pinned statement */}
      <Marquee />
      <Manifesto />

      {/* Definition */}
      <section id="essence" className="lp-sec lp-sec-def">
        <div className="lp-wrap lp-def">
          <div data-reveal>
            <div className="lp-mono lp-faint">noun</div>
            <h2 className="lp-disp lp-def-word lp-shimmer">es·sence</h2>
            <p className="lp-def-pron lp-mono lp-faint">/ ˈɛsəns /</p>
            <p className="lp-def-line lp-disp lp-bright">1. The intrinsic nature of something: <em>what remains when the noise is gone.</em></p>
            <VelocityDiagram />
          </div>
          <div className="lp-def-list" data-reveal>
            {[
              ["Signal", "What you earn per unit of risk."],
              ["Direction", "Whether you are improving, not just trading."],
              ["Control", "Whether you followed your own rules."],
            ].map(([t, d], i) => (
              <div key={t} className="lp-def-row">
                <span className="lp-mono lp-faint">0{i + 1}</span>
                <h3 className="lp-disp lp-bright">{t}</h3>
                <p className="lp-dim">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* The pinned story: log → review → replay, driven by scroll */}
      <ScrollStory />

      {/* Product tour */}
      <section id="product" className="lp-sec scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <Kinetic as="h2" className="lp-h2 lp-disp lp-bright" text="Inside the" em="product." />
            <p className="lp-dim">The real app. Sample numbers.</p>
          </div>
          <Tour />
        </div>
      </section>

      {/* Feature index */}
      <section id="features" className="lp-sec scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <Kinetic as="h2" className="lp-h2 lp-disp lp-bright" text="What a serious trader" em="keeps score of." />
          </div>
          <FeatureTrack items={INDEX} also={ALSO} />
          <div className="lp-index lp-index--fallback" data-reveal>
            {INDEX.map((f) => (
              <div key={f.n} className="lp-index-cell">
                <div className="lp-index-top"><span className="lp-mono lp-faint">{f.n}</span>{f.pro && <span className="lp-mono lp-tag">Pro</span>}</div>
                <Glyph name={f.g} />
                <h3 className="lp-disp lp-bright">{f.t}</h3>
                <p className="lp-dim">{f.d}</p>
              </div>
            ))}
          </div>
          <p className="lp-also lp-mono lp-faint lp-also--fallback" data-reveal>Also: {ALSO}</p>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="lp-sec scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <Kinetic as="h2" className="lp-h2 lp-disp lp-bright" text="Cheaper than" em="one bad trade." />
            <p className="lp-dim">Start free, with no card. When you want more, try Pro for 7 days on the monthly plan, then continue or cancel any time.</p>
          </div>

          <div className="lp-switch-wrap" data-reveal>
            <div className="lp-switch" role="tablist" aria-label="Billing period" data-cycle={cycle}>
              <i className="lp-switch-pill" aria-hidden />
              <button type="button" role="tab" aria-selected={cycle === "monthly"} onClick={() => setCycle("monthly")}>Monthly</button>
              <button type="button" role="tab" aria-selected={cycle === "yearly"} onClick={() => setCycle("yearly")}>Yearly <em>Save {YEARLY_SAVING_PCT}%</em></button>
            </div>
          </div>

          <div className="lp-cards" data-reveal>
            <div className="lp-card lp-tilt">
              <div className="lp-card-top"><span className="lp-mono lp-dim">Free</span></div>
              <div className="lp-card-price"><span className="lp-card-amt lp-disp lp-num">$0</span><span className="lp-card-per">/ forever</span></div>
              <p className="lp-card-sub">No card needed. Yours to keep.</p>
              <ul>
                {[`Trading journal, unlimited trades, up to ${FREE_ACCOUNT_LIMIT} accounts`, "Analytics, calendar & trade reviews", "Share cards & cloud sync", "No card, no time limit"].map((f) => (
                  <li key={f}><Check className="h-4 w-4" /><span>{f}</span></li>
                ))}
              </ul>
              <button onClick={goStart} className="lp-btn lp-btn-block lp-mag">{signedIn ? "Open app" : "Start free"}</button>
            </div>

            {(() => {
              const planId = cycle === "monthly" ? ("pro_monthly" as const) : ("pro_yearly" as const);
              const isLoading = checkoutLoading && pendingPlan === planId;
              const whole = Math.floor(proShown + 0.0001);
              const cents = String(Math.min(99, Math.max(0, Math.round((proShown - whole) * 100)))).padStart(2, "0");
              const features = cycle === "monthly"
                ? ["Everything in Free", "Replay backtesting", "Discipline checklist & streaks", "Session breakdown & appearance studio"]
                : ["Everything in Pro Monthly", "Early access to new features", `Save ${money(Math.round((PRICES.monthly * 12 - PRICES.yearly) * 100) / 100)} vs monthly`];
              return (
                <div className="lp-card is-pro lp-tilt">
                  <div className="lp-card-top">
                    <span className="lp-mono">Pro</span>
                    <span className={cn("lp-card-badge lp-mono", cycle === "yearly" && "is-on")}>Best value · Save {YEARLY_SAVING_PCT}%</span>
                  </div>
                  <div className="lp-card-price">
                    <span className="lp-card-amt lp-disp lp-num">${whole}<small>.{cents}</small></span>
                    <span className="lp-card-per">/ {cycle === "monthly" ? "mo" : "yr"}</span>
                    {cycle === "yearly" && <span className="lp-card-strike lp-num">{money(PRICES.monthly * 12)}</span>}
                  </div>
                  <p key={cycle} className="lp-card-sub lp-swap">
                    {cycle === "monthly" ? `${CARD_TRIAL_DAYS}-day free trial for new accounts (card required). Cancel anytime.` : `Equivalent to ${money(YEARLY_PER_MONTH)}/month, billed once a year.`}
                  </p>
                  <ul key={`l-${cycle}`} className="lp-swap">
                    {features.map((f) => (
                      <li key={f}><Check className="h-4 w-4" /><span>{f}</span></li>
                    ))}
                  </ul>
                  <button onClick={() => startTrial(planId)} disabled={isLoading} className="lp-btn lp-btn-block lp-card-cta lp-mag btn-3d btn-3d-ring">
                    {isLoading ? "Opening checkout…" : "Get Pro"}
                  </button>
                </div>
              );
            })()}
          </div>
          <p className="lp-faint lp-guarantee">
            <VerifiedSeal size={14} className="text-white" /> 7-day money-back guarantee · Secure checkout
          </p>
        </div>
      </section>

      {/* Trust */}
      <section id="trust" className="lp-sec scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <Kinetic as="h2" className="lp-h2 lp-disp lp-bright" text="Paying a new tool should feel" em="safe." />
            <p className="lp-dim">Here is exactly how your money and your data are handled.</p>
          </div>
          <div className="lp-trust" data-reveal>
            {[
              { t: "Secure payment partner", d: "Payments are processed by Whop. They handle the transaction and send your receipt." },
              { t: "Your card never touches us", d: "Card details go straight into our payment partner's encrypted checkout. We never see or store them." },
              { t: "7-day money-back guarantee", d: "Not for you? Request a full refund within 7 days of purchase. No questions about trading results." },
              { t: "Your journal stays private", d: "Encrypted in transit, isolated per account with row-level access control. We do not sell personal data." },
            ].map((x, i) => (
              <div key={x.t} className="lp-trust-row">
                <span className="lp-mono lp-faint">{String(i + 1).padStart(2, "0")}</span>
                <h3 className="lp-disp lp-bright">{x.t}</h3>
                <p className="lp-dim">{x.d}</p>
              </div>
            ))}
          </div>
          <p className="lp-faint lp-legal">
            Run by Sentinel Ltd. · <Link to="/terms" className="lp-dim underline underline-offset-4">Terms</Link> · <Link to="/privacy" className="lp-dim underline underline-offset-4">Privacy</Link> · <Link to="/refunds" className="lp-dim underline underline-offset-4">Refund policy</Link>
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="lp-sec scroll-mt-16">
        <div className="lp-wrap lp-faq-wrap">
          <div className="lp-sechead" data-reveal>
            <Kinetic as="h2" className="lp-h2 lp-disp lp-bright" text="Straight" em="answers." />
            <p className="lp-dim">No hype, no fine print.</p>
          </div>
          <FaqList />
        </div>
      </section>

      {/* Closing */}
      <section className="lp-closing">
        <div className="lp-closing-art-wrap"><TangentField className="lp-closing-art" count={180} /></div>
        <div className="lp-closing-inner" data-reveal>
          <Kinetic as="h2" className="lp-disp lp-bright lp-closing-h" text="Your next 100 trades" em="deserve a direction." />
          <p className="lp-dim">Log them properly and let the data tell you what to keep. Start free in under a minute, no card needed.</p>
          <div className="lp-cta-row">
            <button onClick={goStart} className="lp-btn lp-btn-solid lp-btn-big lp-mag btn-3d btn-3d-ring">
              <span>{signedIn ? "Open app" : "Start free"}</span><span className="lp-btn-orb"><ArrowRight className="h-4 w-4" /></span>
            </button>
            <button onClick={() => smoothTo("pricing")} className="lp-btn lp-btn-glass lp-btn-big lp-mag"><span>Compare plans</span></button>
          </div>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-giant lp-disp" aria-hidden>Essence</div>
        <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 lp-mono">
          <Link to="/terms" className="lp-dim">Terms of Service</Link>
          <Link to="/privacy" className="lp-dim">Privacy Notice</Link>
          <Link to="/refunds" className="lp-dim">Refund Policy</Link>
        </div>
        <p className="lp-disclaimer lp-faint">
          <strong className="lp-dim">Disclaimer:</strong> Essence is an analytical trading journal and educational software tool. We do not provide
          financial advice, investment advice, trading signals, or broker services. Trading financial markets involves high risk, and users are solely
          responsible for their trading decisions. Past performance does not guarantee future results. Backtests and replays use historical data
          and simulated execution, which have inherent limitations and do not reflect real market conditions such as slippage, liquidity or fees.
          Figures shown on this page are sample data for illustration, not real results.
        </p>
        <p className="lp-faint mt-6">© {new Date().getFullYear()} Sentinel Ltd. Essence — trade with discipline.</p>
        <p className="lp-faint mx-auto mt-2 max-w-2xl text-[10.5px] leading-relaxed">
          Sentinel Ltd., Aghmasheneblis 44, Kobuleti, Georgia. Payments are processed by Whop.
        </p>
      </footer>
    </div>
  );
}
