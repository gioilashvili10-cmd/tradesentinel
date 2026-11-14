import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { LogoMark } from "@/components/LogoMark";
import { ArrowRight, Check, Plus } from "lucide-react";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { getSession } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { RidgeField } from "@/components/landing/RidgeField";
import { EquityInstrument } from "@/components/landing/EquityInstrument";
import { Chapters } from "@/components/landing/Chapters";
import { prefersReducedMotion, useScrollReveal } from "@/components/landing/hooks";

const FAQ: { q: string; a: string }[] = [
            {
              q: "How much does Velocity cost?",
              a: "Velocity is free to start. The journal (unlimited trades and accounts), analytics, calendar, reviews and share cards need no card, and every new account gets 7 days of full Pro with no card. After that you can stay on the free plan or continue with Pro, which unlocks replay backtesting, the discipline checklist, the session breakdown and the appearance studio. Pro is $10/month or $90/year, billed from the day you choose it, and you can cancel any time. The final price, including any taxes for your region, is shown in the checkout before you confirm.",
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
              q: "Is Velocity financial advice?",
              a: "No. Velocity is an analytical journaling and educational tool. We don't provide financial advice, investment advice, trading signals, or broker services. All trading decisions are yours.",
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
      { title: "Velocity — Trade Smarter, Trade Disciplined" },
      { name: "description", content: "Velocity is the all-in-one trading journal that tracks your psychology, reveals your edge, and helps you review your trades and spot patterns in your own results." },
      { property: "og:title", content: "Velocity — Trade Smarter, Trade Disciplined" },
      { property: "og:description", content: "Premium trading journal & analytics for disciplined traders." },
    ],
    links: [{ rel: "canonical", href: "https://tradesentinel.co" }, { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=swap" }],
  }),
  component: Landing,
});

function smoothTo(id: string) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

const NAV: { label: string; id: string }[] = [
  { label: "Index", id: "intro" },
  { label: "Instrument", id: "instrument" },
  { label: "Capabilities", id: "features" },
  { label: "Pricing", id: "pricing" },
  { label: "Trust", id: "trust" },
  { label: "FAQ", id: "faq" },
];

/* ---------- Manifesto: words light up as you scroll ---------- */
const MANIFESTO: { w: string; i?: boolean }[] = (
  "Most journals *store* your trades. Velocity *reads* them back to you — which setups pay, which sessions bleed, and which emotion costs you the most."
)
  .split(" ")
  .map((w) => (w.startsWith("*") ? { w: w.replace(/\*/g, ""), i: true } : { w }));

function Manifesto() {
  const wrap = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const words = Array.from(el.querySelectorAll<HTMLElement>("[data-w]"));
    if (prefersReducedMotion()) { words.forEach((w) => (w.style.opacity = "1")); return; }
    let raf = 0;
    const update = () => {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const p = Math.max(0, Math.min(1, (vh * 0.82 - r.top) / (vh * 0.34 + r.height)));
      const pos = p * (words.length + 2);
      for (let i = 0; i < words.length; i++) {
        const lit = Math.max(0, Math.min(1, pos - i));
        words[i].style.opacity = (0.14 + 0.86 * lit).toFixed(3);
      }
    };
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => { window.removeEventListener("scroll", on); window.removeEventListener("resize", on); cancelAnimationFrame(raf); };
  }, []);
  return (
    <p ref={wrap} className="lp-manifesto lp-disp lp-bright">
      {MANIFESTO.map((t, i) => (
        <span key={i} data-w className={t.i ? "lp-ital lp-gold" : undefined} style={{ opacity: 0.14 }}>{t.w}{" "}</span>
      ))}
    </p>
  );
}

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

function Lines({ children, delay = 0 }: { children: React.ReactNode[]; delay?: number }) {
  return (
    <>
      {children.map((c, i) => (
        <span key={i} className="lp-line">
          <span className="lp-line-in" style={{ ["--d" as string]: `${delay + i * 130}ms` } as CSSProperties}>{c}</span>
        </span>
      ))}
    </>
  );
}

function Landing() {
  useScrollReveal();

  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState("intro");
  const bar = useRef<HTMLElement>(null);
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
    <div className="lp">
      <div className="lp-grain" aria-hidden />

      {/* Nav */}
      <header className={cn("lp-nav", scrolled && "is-scrolled")}>
        <button className="lp-brand" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Velocity">
          <span className="lp-brand-mark"><LogoMark className="h-[22px] w-[22px]" /></span>
          <span className="lp-wordmark lp-disp">Velocity</span>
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
            <button onClick={() => navigate({ to: "/dashboard" })} className="lp-pill">Open app <ArrowRight className="h-3.5 w-3.5" /></button>
          ) : (
            <>
              <button onClick={() => navigate({ to: "/auth" })} className="lp-login">Log in</button>
              <button onClick={goStart} className="lp-pill">Sign up <ArrowRight className="h-3.5 w-3.5" /></button>
            </>
          )}
        </div>
        <i ref={bar} className="lp-progress" aria-hidden />
      </header>

      {/* Hero */}
      <section id="intro" className="lp-hero">
        <div className="lp-hero-bg"><RidgeField /></div>
        <div className="lp-hero-shade" aria-hidden />
        <div className="lp-hero-inner">
          <p className="lp-eyebrow lp-mono lp-dim lp-fade" style={{ ["--d" as string]: "100ms" } as CSSProperties}>
            <i /> The trading journal &amp; replay lab
          </p>
          <h1 className="lp-h1 lp-disp lp-bright">
            <Lines delay={250}>{["Stop guessing.", <em key="b">Start measuring.</em>]}</Lines>
          </h1>
          <p className="lp-sub lp-dim lp-fade" style={{ ["--d" as string]: "900ms" } as CSSProperties}>
            Velocity reads your trades back to you — which setups pay, which sessions bleed, and which emotion costs you the most.
          </p>
          <div className="lp-cta-row lp-fade" style={{ ["--d" as string]: "1100ms" } as CSSProperties}>
            <button onClick={goStart} className="lp-btn lp-btn-solid">
              {signedIn ? "Open app" : "Start free"} <ArrowRight className="h-4 w-4" />
            </button>
            <button onClick={() => smoothTo("instrument")} className="lp-textlink">See it work <i /></button>
          </div>
        </div>
        <div className="lp-hero-foot lp-fade" style={{ ["--d" as string]: "1400ms" } as CSSProperties}>
          <div><span className="lp-mono lp-gold">01</span><p className="lp-dim">Journal — unlimited trades &amp; accounts</p></div>
          <div><span className="lp-mono lp-gold">02</span><p className="lp-dim">Replay — backtest on historical candles</p></div>
          <div><span className="lp-mono lp-gold">03</span><p className="lp-dim">Discipline — rules that hold under pressure</p></div>
          <div className="lp-hero-note"><span className="lp-mono lp-faint">7 days of full Pro · no card</span></div>
        </div>
      </section>

      {/* Manifesto */}
      <section className="lp-sec lp-sec-manifesto">
        <div className="lp-wrap">
          <Manifesto />
        </div>
      </section>

      {/* Instrument */}
      <section id="instrument" className="lp-sec scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <span className="lp-mono lp-gold">( 01 )</span>
            <h2 className="lp-h2 lp-disp lp-bright">The shape of <em>discipline.</em></h2>
            <p className="lp-dim">Same trader, same market. The curve bends the day the rules are written down — and you can see exactly where.</p>
          </div>
          <EquityInstrument />
        </div>
      </section>

      {/* Capabilities */}
      <section id="features" className="lp-sec scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <span className="lp-mono lp-gold">( 02 )</span>
            <h2 className="lp-h2 lp-disp lp-bright">Everything a serious trader <em>keeps score of.</em></h2>
          </div>
          <Chapters />
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="lp-sec scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <span className="lp-mono lp-gold">( 03 )</span>
            <h2 className="lp-h2 lp-disp lp-bright">Cheaper than <em>one bad trade.</em></h2>
            <p className="lp-dim">Every account starts with 7 days of full Pro, with no card. After that, stay on the free plan or continue with Pro.</p>
          </div>

          <div className="lp-plans" data-reveal>
            <div className="lp-plan">
              <div className="lp-plan-top"><span className="lp-mono lp-dim">Free</span></div>
              <div className="lp-price-row"><span className="lp-price lp-disp lp-bright lp-num">$0</span><span className="lp-faint">/ forever</span></div>
              <p className="lp-faint lp-plan-sub">No card needed. Yours to keep.</p>
              <ul>
                {["Trading journal, unlimited trades & accounts", "Analytics, calendar & trade reviews", "Share cards & cloud sync", "7 days of full Pro first, no card"].map((f) => (
                  <li key={f} className="lp-dim"><Check className="h-4 w-4" /><span>{f}</span></li>
                ))}
              </ul>
              <button onClick={goStart} className="lp-btn lp-btn-block">{signedIn ? "Open app" : "Start free"}</button>
            </div>
            {[
              { id: "pro_monthly" as const, title: "Pro Monthly", price: "10", period: "mo", sub: "Billed monthly. Cancel anytime.", features: ["Everything in Free", "Replay backtesting", "Discipline checklist & streaks", "Session breakdown & appearance studio"], featured: false },
              { id: "pro_yearly" as const, title: "Pro Yearly", price: "90", period: "yr", sub: "Equivalent to $7.50/month, billed once a year.", features: ["Everything in Pro Monthly", "Early access to new features", "Save $30 vs monthly"], featured: true },
            ].map((plan) => {
              const isLoading = checkoutLoading && pendingPlan === plan.id;
              return (
                <div key={plan.id} className={cn("lp-plan", plan.featured && "is-featured")}>
                  <div className="lp-plan-top">
                    <span className="lp-mono lp-dim">{plan.title}</span>
                    {plan.featured && <span className="lp-badge lp-mono lp-gold">Best value · Save 25%</span>}
                  </div>
                  <div className="lp-price-row">
                    {plan.featured && <span className="lp-faint lp-strike lp-num">$120</span>}
                    <span className="lp-price lp-disp lp-bright lp-num">${plan.price}</span>
                    <span className="lp-faint">/ {plan.period}</span>
                  </div>
                  <p className="lp-faint lp-plan-sub">{plan.sub}</p>
                  <ul>
                    {plan.features.map((f) => (
                      <li key={f} className="lp-dim"><Check className="h-4 w-4" /><span>{f}</span></li>
                    ))}
                  </ul>
                  <button onClick={() => startTrial(plan.id)} disabled={isLoading} className={cn("lp-btn lp-btn-block", plan.featured && "lp-btn-solid")}>
                    {isLoading ? "Opening checkout…" : "Get Pro"}
                  </button>
                </div>
              );
            })}
          </div>
          <p className="lp-faint lp-guarantee">
            <VerifiedSeal size={14} className="text-[#d9bf8a]" /> 30-day money-back guarantee · Secure checkout by Paddle
          </p>
        </div>
      </section>

      {/* Trust */}
      <section id="trust" className="lp-sec scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <span className="lp-mono lp-gold">( 04 )</span>
            <h2 className="lp-h2 lp-disp lp-bright">Paying a new tool should feel <em>safe.</em></h2>
            <p className="lp-dim">Here is exactly how your money and your data are handled.</p>
          </div>
          <div className="lp-trust" data-reveal>
            {[
              { t: "Paid through Paddle", d: "Paddle is our Merchant of Record. They process the payment, handle taxes and send your receipt." },
              { t: "Your card never touches us", d: "Card details go straight into Paddle's encrypted checkout. We never see or store them." },
              { t: "30-day money-back guarantee", d: "Not for you? Request a full refund within 30 days of purchase. No questions about trading results." },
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
            <span className="lp-mono lp-gold">( 05 )</span>
            <h2 className="lp-h2 lp-disp lp-bright">Straight <em>answers.</em></h2>
            <p className="lp-dim">No hype, no fine print.</p>
          </div>
          <FaqList />
        </div>
      </section>

      {/* Closing */}
      <section className="lp-closing">
        <div className="lp-closing-bg"><RidgeField seed={4} amp={0.7} horizon={0.64} glow={0.85} /></div>
        <div className="lp-closing-inner" data-reveal>
          <h2 className="lp-disp lp-bright lp-closing-h">Your next 100 trades <em>deserve better.</em></h2>
          <p className="lp-dim">Log them properly and let the data tell you what to keep. Start free in under a minute — no card, 7 days of full Pro.</p>
          <div className="lp-cta-row">
            <button onClick={goStart} className="lp-btn lp-btn-solid">
              {signedIn ? "Open app" : "Start free"} <ArrowRight className="h-4 w-4" />
            </button>
            <button onClick={() => smoothTo("pricing")} className="lp-textlink">Compare plans <i /></button>
          </div>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-giant lp-disp" aria-hidden>Velocity</div>
        <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 lp-mono">
          <Link to="/terms" className="lp-dim">Terms of Service</Link>
          <Link to="/privacy" className="lp-dim">Privacy Notice</Link>
          <Link to="/refunds" className="lp-dim">Refund Policy</Link>
        </div>
        <p className="lp-disclaimer lp-faint">
          <strong className="lp-dim">Disclaimer:</strong> Velocity is an analytical trading journal and educational software tool. We do not provide
          financial advice, investment advice, trading signals, or broker services. Trading financial markets involves high risk, and users are solely
          responsible for their trading decisions. Past performance does not guarantee future results. Backtests and replays use historical data
          and simulated execution, which have inherent limitations and do not reflect real market conditions such as slippage, liquidity or fees.
          Figures shown on this page are sample data for illustration, not real results.
        </p>
        <p className="lp-faint mt-6">© {new Date().getFullYear()} Sentinel Ltd. Velocity — trade with discipline.</p>
        <p className="lp-faint mx-auto mt-2 max-w-2xl text-[10.5px] leading-relaxed">
          Sentinel Ltd., Aghmasheneblis 44, Kobuleti, Georgia. Our order process is conducted by our online reseller
          Paddle.com, the Merchant of Record for all our orders.
        </p>
      </footer>
    </div>
  );
}
