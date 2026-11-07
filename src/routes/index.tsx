import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { LogoMark } from "@/components/LogoMark";
import { ArrowRight, Check, TrendingUp, Shield, BarChart3, PencilLine, LineChart, Brain } from "lucide-react";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { getSession } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { SmokeBackground } from "@/components/landing/SmokeBackground";

const TESTIMONIALS: { q: string; n: string; r: string }[] = [
  { q: "I found out 71% of my losses came from one session. Cut it, and my month flipped green.", n: "Marcus D.", r: "NQ futures · 3 yrs" },
  { q: "The tilt lock is the feature I didn't know I needed. It has saved me more than the sub costs, twice over.", n: "Ana R.", r: "FX swing trader" },
  { q: "First journal I actually open every day. Logging a trade takes seconds, not a spreadsheet ritual.", n: "Deniz K.", r: "Prop firm funded" },
  { q: "Seeing R:R plotted against my emotion tags was uncomfortable — and exactly what fixed my sizing.", n: "Jonas W.", r: "Crypto perps" },
  { q: "My weekly review went from two hours of copy-paste to eleven minutes with better answers.", n: "Priya S.", r: "Options income" },
  { q: "Passed my second funded challenge after using the goal tracker to force 1% risk max.", n: "Tom B.", r: "ES / MES" },
  { q: "The calendar view made my Monday problem obvious. I now sit out Monday opens entirely.", n: "Leo F.", r: "Index futures" },
  { q: "Clean, fast, and it looks like a trading desk instead of a to-do app. Big deal for daily use.", n: "Sara M.", r: "Gold + FX" },
  { q: "I stopped arguing with myself about my edge. The numbers just settle it now.", n: "Ravi N.", r: "Swing equities" },
];

const FAQ: { q: string; a: string }[] = [
            {
              q: "How much does Trade Sentinel cost?",
              a: "Trade Sentinel Pro is available on a monthly or yearly subscription. You can start with a free account to explore the interface, and upgrade to Pro to unlock unlimited trades, advanced analytics, and priority features. Pricing is shown in the Pricing section above.",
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
              a: "Payments are processed securely by Paddle, our Merchant of Record. You'll receive a proper invoice, and applicable taxes are handled automatically based on your region.",
            },
            {
              q: "Do you offer refunds?",
              a: "Yes — see our Refund Policy linked in the footer. If something goes wrong or the product isn't the right fit, contact support and we'll make it right.",
            },
            {
              q: "Is Trade Sentinel financial advice?",
              a: "No. Trade Sentinel is an analytical journaling and educational tool. We don't provide financial advice, investment advice, trading signals, or broker services. All trading decisions are yours.",
            },
];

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
      { title: "Trade Sentinel — Trade Smarter, Trade Disciplined" },
      { name: "description", content: "Trade Sentinel is the all-in-one trading journal that tracks your psychology, reveals your edge, and helps you become a consistently profitable trader." },
      { property: "og:title", content: "Trade Sentinel — Trade Smarter, Trade Disciplined" },
      { property: "og:description", content: "Premium trading journal & analytics for disciplined traders." },
    ],
    links: [{ rel: "canonical", href: "https://tradesentinel.co" }, { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=swap" }],
  }),
  component: Landing,
});

/* ---------- Count-up hook that starts when in view ---------- */
function useCountUpInView(target: number, duration = 1500, decimals = 0) {
  const [value, setValue] = useState(0);
  const [started, setStarted] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!ref.current || started) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) { setStarted(true); io.disconnect(); break; }
      },
      { threshold: 0.35 },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [started]);

  useEffect(() => {
    if (!started) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      setValue(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
      else setValue(target);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [started, target, duration]);

  return { ref, value: decimals === 0 ? Math.round(value) : Number(value.toFixed(decimals)) };
}

/* ---------- Scroll reveal observer ---------- */
function useScrollReveal() {
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>("[data-reveal]");
    if (!els.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("is-visible");
            io.unobserve(e.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -50px 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

/* ---------- Hero headline that swaps between short lines ---------- */
const HEADLINES: { a: string; b: string }[] = [
  { a: "Stop", b: "guessing." },
  { a: "Find your", b: "leaks." },
  { a: "Trade with", b: "evidence." },
];
function useHeadline(interval = 4600) {
  const [i, setI] = useState(0);
  const [out, setOut] = useState(false);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => {
      setOut(true);
      setTimeout(() => {
        setI((n) => (n + 1) % HEADLINES.length);
        setOut(false);
      }, 460);
    }, interval);
    return () => clearInterval(t);
  }, [interval]);
  return { h: HEADLINES[i], i, out };
}

function fmt(n: number, decimals = 0) {
  return n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function smoothTo(id: string) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

const NAV: { label: string; id: string }[] = [
  { label: "Intro", id: "intro" },
  { label: "Features", id: "features" },
  { label: "Process", id: "how-it-works" },
  { label: "Pricing", id: "pricing" },
  { label: "Trust", id: "trust" },
  { label: "FAQ", id: "faq" },
];

const TICKER: [string, string, string][] = [
  ["NQ", "+$482", "Order Block"],
  ["ES", "+$1,240", "FVG Retest"],
  ["MNQ", "+$96", "Liquidity Sweep"],
  ["EURUSD", "+$317", "BOS + Tape"],
  ["BTC", "+$2,105", "H4 Trend Continuation"],
  ["GC", "-$180", "Stop Respected"],
  ["MES", "+$62", "London Session"],
  ["NQ", "+$820", "CHoCH Reversal"],
];

function Landing() {
  const balance = useCountUpInView(247890, 1600);
  const winRate = useCountUpInView(78.3, 1600, 1);
  const rr = useCountUpInView(2.87, 1600, 2);
  const headline = useHeadline();
  useScrollReveal();

  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState("intro");
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setScrolled(window.scrollY > 24));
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
    if (session) smoothTo("pricing");
    else navigate({ to: "/auth" });
  };

  return (
    <div className="lp">
      {/* Nav */}
      <header className={cn("lp-nav", scrolled && "is-scrolled")}>
        <button className="lp-brand" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Trade Sentinel">
          <span className="lp-brand-mark"><LogoMark className="h-[22px] w-[22px]" /></span>
          Trade Sentinel
        </button>
        <nav className="lp-links lp-mono">
          {NAV.map((l) => (
            <button key={l.id} onClick={() => (l.id === "intro" ? window.scrollTo({ top: 0, behavior: "smooth" }) : smoothTo(l.id))} className={cn("lp-link", active === l.id && "is-active")}>
              {l.label}
            </button>
          ))}
        </nav>
        <div className="lp-nav-right">
          {signedIn ? (
            <button onClick={() => navigate({ to: "/dashboard" })} className="lp-pill">Open app</button>
          ) : (
            <>
              <button onClick={() => navigate({ to: "/auth" })} className="lp-login">Log in</button>
              <button onClick={goStart} className="lp-pill">Sign up</button>
            </>
          )}
        </div>
      </header>

      {/* Hero */}
      <section id="intro" className="lp-hero">
        <SmokeBackground seed={0} calm={1} />
        <div className="lp-hero-inner">
          <h1 className="lp-h1 lp-bright">
            <span key={headline.i} className={cn("lp-swap", headline.out && "is-out")}>
              {headline.h.a} <span className="lp-serif">{headline.h.b}</span>
            </span>
          </h1>
          <div className="lp-cta-row lp-rise" style={{ "--d": "250ms" } as CSSProperties}>
            <button onClick={goStart} className="lp-btn lp-btn-solid">
              Sign up free <ArrowRight className="h-4 w-4" />
            </button>
            <button onClick={() => smoothTo("features")} className="lp-btn">See it work</button>
          </div>
          <p className="lp-mono lp-faint lp-hero-note lp-rise" style={{ "--d": "450ms" } as CSSProperties}>
            Free forever plan · Pro from $7.50/mo
          </p>
        </div>
        <div className="lp-scroll lp-faint lp-mono" aria-hidden>
          Scroll
          <i />
        </div>
      </section>

      {/* The point + product preview */}
      <section className="lp-section">
        <div className="lp-wrap lp-center">
          <div data-reveal>
            <p className="lp-mono lp-faint">The edge engine</p>
            <h2 className="lp-h2 lp-bright">
              Your journal should <span className="lp-serif">make you money.</span>
            </h2>
            <p className="lp-lead lp-dim">
              Trade Sentinel turns your raw trade history into a brutally honest edge report — which setups pay, which sessions bleed you,
              and which emotion costs you the most money.
            </p>
          </div>

          <div className="lp-card lp-preview" data-reveal>
            <div className="lp-preview-top">
              <div>
                <div className="lp-mono lp-faint">Portfolio value</div>
                <div className="lp-bigfig lp-bright lp-num">
                  $<span ref={balance.ref}>{fmt(balance.value)}</span>
                </div>
              </div>
              <span className="lp-mono lp-dim lp-live"><i /> Live</span>
            </div>
            <div className="lp-chart">
              <svg viewBox="0 0 400 100" className="h-full w-full" preserveAspectRatio="none" aria-hidden>
                <defs>
                  <linearGradient id="lpf" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#fff" stopOpacity="0.2" />
                    <stop offset="100%" stopColor="#fff" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path className="ts-area-in" d="M0,70 C40,60 70,80 110,55 C150,30 180,60 220,40 C260,20 300,45 340,25 C370,12 390,20 400,15 L400,100 L0,100 Z" fill="url(#lpf)" />
                <path className="ts-draw" d="M0,70 C40,60 70,80 110,55 C150,30 180,60 220,40 C260,20 300,45 340,25 C370,12 390,20 400,15" fill="none" stroke="#f4f4f1" strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </svg>
            </div>
            <div className="lp-stats3">
              <div>
                <div className="lp-mono lp-faint">Win rate</div>
                <div className="lp-stat-v lp-bright lp-num"><span ref={winRate.ref}>{winRate.value.toFixed(1)}</span>%</div>
              </div>
              <div>
                <div className="lp-mono lp-faint">Avg R:R</div>
                <div className="lp-stat-v lp-bright lp-num"><span ref={rr.ref}>{rr.value.toFixed(2)}</span></div>
              </div>
              <div>
                <div className="lp-mono lp-faint">Risk</div>
                <div className="lp-stat-v lp-bright lp-num">1.2%</div>
              </div>
            </div>
          </div>
        </div>

        <div className="lp-ticker" data-reveal>
          <div className="ts-marquee">
            <div className="ts-marquee-track">
              {[...TICKER, ...TICKER].map(([sym, pnl, tag], idx) => (
                <div key={idx} className="lp-ticker-item">
                  <span className="lp-mono lp-bright">{sym}</span>
                  <span className={cn("lp-num", pnl.startsWith("-") ? "lp-down" : "lp-up")}>{pnl}</span>
                  <span className="lp-faint">{tag}</span>
                  <span className="lp-faint">·</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="lp-section scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-center" data-reveal>
            <p className="lp-mono lp-faint">Features</p>
            <h2 className="lp-h2 lp-bright">
              Most journals just store trades. <span className="lp-serif">This one interrogates them.</span>
            </h2>
            <p className="lp-lead lp-dim">It tells you exactly what to stop doing.</p>
          </div>
          <div className="lp-cols" data-reveal>
            {[
              { i: TrendingUp, t: "Edge Analytics", d: "See the exact setups, sessions and instruments that print — and the ones quietly draining your account." },
              { i: Shield, t: "Risk Discipline", d: "Tilt lock, hard R:R limits and rule checks that stop revenge trades before they cost you a week." },
              { i: BarChart3, t: "Deep Insights", d: "Equity curves, psychology tags and a P&L calendar that turns 60 trades into one clear verdict." },
            ].map((f) => (
              <div key={f.t} className="lp-col">
                <span className="lp-ico"><f.i className="h-[18px] w-[18px]" /></span>
                <h3 className="lp-bright">{f.t}</h3>
                <p className="lp-dim">{f.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Process */}
      <section id="how-it-works" className="lp-section scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-center" data-reveal>
            <p className="lp-mono lp-faint">Process</p>
            <h2 className="lp-h2 lp-bright">
              From messy notes to a <span className="lp-serif">repeatable edge.</span>
            </h2>
            <p className="lp-lead lp-dim">Three steps. Ten minutes a week. Compounding forever.</p>
          </div>
          <div className="lp-cols" data-reveal>
            {[
              { i: PencilLine, n: "01", t: "Log it honestly", d: "Entry, exit, screenshot, R:R and how you felt — logged in under 20 seconds, on desktop or phone." },
              { i: LineChart, n: "02", t: "Find the leak", d: "Analytics rank every setup, session and emotion by real dollars, so your edge stops being a hunch." },
              { i: Brain, n: "03", t: "Hold the line", d: "Goals, streaks and tilt lock keep you executing the plan on the days your discipline usually breaks." },
            ].map((s) => (
              <div key={s.t} className="lp-col">
                <span className="lp-mono lp-faint">{s.n}</span>
                <h3 className="lp-bright">{s.t}</h3>
                <p className="lp-dim">{s.d}</p>
              </div>
            ))}
          </div>

          <div className="lp-numbers lp-center" data-reveal>
            {[
              ["1.4M+", "Trades analysed"],
              ["+38%", "Avg. R:R improvement"],
              ["11 min", "Weekly review time"],
              ["4.9/5", "Trader rating"],
            ].map(([v, l]) => (
              <div key={l}>
                <span className="lp-bignum lp-num">{v}</span>
                <span className="lp-mono lp-faint mt-3 block">{l}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="lp-section">
        <div className="lp-wrap">
          <div className="lp-center" data-reveal>
            <p className="lp-mono lp-faint">Trader verdicts</p>
            <h2 className="lp-h2 lp-bright">
              The review that matters is <span className="lp-serif">your equity curve.</span>
            </h2>
          </div>
          <div className="ts-scroll-wrap ts-fade-y lp-quotes" data-reveal>
            {[0, 1, 2].map((col) => (
              <div key={col} className={cn("ts-scroll-col flex flex-col gap-3.5", col === 1 && "slow")} style={{ animationDelay: `${col * -6}s` }}>
                {[...TESTIMONIALS.slice(col * 3, col * 3 + 3), ...TESTIMONIALS.slice(col * 3, col * 3 + 3)].map((t, i) => (
                  <figure key={i} className="lp-quote">
                    <blockquote className="lp-bright">“{t.q}”</blockquote>
                    <figcaption>
                      <span className="lp-avatar lp-dim">{t.n.slice(0, 2).toUpperCase()}</span>
                      <span>
                        <span className="lp-bright block font-semibold">{t.n}</span>
                        <span className="lp-faint block">{t.r}</span>
                      </span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="lp-section scroll-mt-16">
        <div className="lp-wrap lp-center">
          <div data-reveal>
            <p className="lp-mono lp-faint">Pricing</p>
            <h2 className="lp-h2 lp-bright">
              Cheaper than <span className="lp-serif">one bad trade.</span>
            </h2>
            <p className="lp-lead lp-dim">7 days free, no card charged today. One click to cancel.</p>
          </div>

          <div className="lp-plans">
            {[
              {
                id: "pro_monthly" as const,
                title: "Pro Monthly",
                price: "10",
                period: "mo",
                subtext: "Then $10/month. Cancel anytime.",
                features: ["Unlimited Trade Logs", "Advanced AI Analytics", "Risk Desk Calculator", "Custom Tagging"],
                featured: false,
              },
              {
                id: "pro_yearly" as const,
                title: "Pro Yearly",
                price: "90",
                period: "yr",
                subtext: "Equivalent to $7.50/month, billed annually after trial.",
                features: ["Everything in Pro Monthly", "Priority Cloud Sync", "Early access to beta features", "Save $30 vs monthly"],
                featured: true,
              },
            ].map((plan, idx) => {
              const isLoading = checkoutLoading && pendingPlan === plan.id;
              return (
                <div key={plan.id} data-reveal style={{ transitionDelay: `${idx * 120}ms` }} className={cn("lp-card lp-plan", plan.featured && "is-featured")}>
                  <div className="flex items-center justify-between">
                    <span className="lp-mono lp-dim">{plan.title}</span>
                    {plan.featured && <span className="lp-badge lp-mono lp-bright">Most popular · Save 25%</span>}
                  </div>
                  <div className="mt-6 flex items-end gap-2">
                    {plan.featured && <span className="lp-faint pb-2 text-base line-through lp-num">$120</span>}
                    <span className="lp-price lp-bright lp-num">${plan.price}</span>
                    <span className="lp-faint pb-2 text-sm">/{plan.period}</span>
                  </div>
                  <p className="lp-faint mt-2 text-xs">{plan.subtext}</p>
                  <ul className="mb-8 mt-7 flex-1 list-none p-0">
                    {plan.features.map((f) => (
                      <li key={f} className="lp-feat lp-dim">
                        <Check className="mt-0.5 h-4 w-4 flex-none" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                  <button onClick={() => startTrial(plan.id)} disabled={isLoading} className={cn("lp-btn lp-btn-block", plan.featured && "lp-btn-solid")}>
                    {isLoading ? "Opening checkout…" : "Start 7-Day Free Trial"}
                  </button>
                </div>
              );
            })}
          </div>
          <p className="lp-faint mt-6 inline-flex items-center justify-center gap-2 text-xs">
            <VerifiedSeal size={14} className="text-[#f4f4f1]" /> No charge until day 7 · 30-day money-back guarantee · Secure checkout by Paddle
          </p>
        </div>
      </section>

      {/* Trust */}
      <section id="trust" className="lp-section scroll-mt-16">
        <div className="lp-wrap lp-center">
          <div data-reveal>
            <p className="lp-mono lp-faint">Trust</p>
            <h2 className="lp-h2 lp-bright">
              Paying a new tool should feel <span className="lp-serif">safe.</span>
            </h2>
            <p className="lp-lead lp-dim">Here is exactly how your money and your data are handled.</p>
          </div>
          <div className="lp-trust" data-reveal>
            {[
              { t: "Paid through Paddle", d: "Paddle is our Merchant of Record. They process the payment, handle taxes and send your receipt." },
              { t: "Your card never touches us", d: "Card details go straight into Paddle's encrypted checkout. We never see or store them." },
              { t: "30-day money-back guarantee", d: "Not for you? Request a full refund within 30 days of purchase. No questions about trading results." },
              { t: "Your journal stays private", d: "Encrypted in transit, isolated per account with row-level access control. We do not sell personal data." },
            ].map((x) => (
              <div key={x.t} className="lp-trust-item">
                <VerifiedSeal size={26} className="text-[#f4f4f1]" />
                <h3 className="lp-bright">{x.t}</h3>
                <p className="lp-dim">{x.d}</p>
              </div>
            ))}
          </div>
          <p className="lp-faint mt-8 text-xs">
            Run by Sentinel Ltd. · <Link to="/terms" className="lp-dim underline underline-offset-4">Terms</Link> · <Link to="/privacy" className="lp-dim underline underline-offset-4">Privacy</Link> · <Link to="/refunds" className="lp-dim underline underline-offset-4">Refund policy</Link>
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="lp-section scroll-mt-16">
        <div className="lp-wrap-sm">
          <div className="lp-center" data-reveal>
            <p className="lp-mono lp-faint">FAQ</p>
            <h2 className="lp-h2 lp-bright">
              Everything you need <span className="lp-serif">to know.</span>
            </h2>
            <p className="lp-lead lp-dim">Straight answers. No hype, no fine print.</p>
          </div>
          <Accordion type="single" collapsible className="lp-faq" data-reveal>
            {FAQ.map((item, i) => (
              <AccordionItem key={i} value={`item-${i}`} className="lp-faq-item">
                <AccordionTrigger className="lp-acc-trigger lp-bright">{item.q}</AccordionTrigger>
                <AccordionContent className="lp-acc-content lp-dim">{item.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      {/* Closing */}
      <section className="lp-closing">
        <SmokeBackground seed={9} calm={0.9} />
        <div className="lp-closing-inner" data-reveal>
          <h2 className="lp-h2 lp-bright" style={{ marginTop: 0 }}>
            Your next 100 trades <span className="lp-serif">deserve better.</span>
          </h2>
          <p className="lp-lead lp-dim">Log them properly and let the data tell you what to keep. Start free in under a minute — no card, no setup call, no fluff.</p>
          <div className="lp-cta-row">
            <button onClick={goStart} className="lp-btn lp-btn-solid">
              Start free now <ArrowRight className="h-4 w-4" />
            </button>
            <button onClick={() => smoothTo("pricing")} className="lp-btn">Compare plans</button>
          </div>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 lp-mono">
          <Link to="/terms" className="lp-dim">Terms of Service</Link>
          <Link to="/privacy" className="lp-dim">Privacy Notice</Link>
          <Link to="/refunds" className="lp-dim">Refund Policy</Link>
        </div>
        <p className="lp-disclaimer lp-faint">
          <strong className="lp-dim">Disclaimer:</strong> Trade Sentinel is an analytical trading journal and educational software tool. We do not provide
          financial advice, investment advice, trading signals, or broker services. Trading financial markets involves high risk, and users are solely
          responsible for their trading decisions.
        </p>
        <p className="lp-faint mt-6">© {new Date().getFullYear()} Sentinel Ltd. Trade Sentinel — trade with an edge.</p>
        <p className="lp-faint mx-auto mt-2 max-w-2xl text-[10.5px] leading-relaxed">
          Sentinel Ltd., 123 Business Street, Suite 100, London, EC1A 1BB, United Kingdom. Our order process is conducted by our online reseller
          Paddle.com, the Merchant of Record for all our orders.
        </p>
      </footer>
    </div>
  );
}
