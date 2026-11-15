import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { LogoMark } from "@/components/LogoMark";
import { ArrowRight, Check, Plus } from "lucide-react";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import { useEffect, useRef, useState } from "react";
import { getSession } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { TangentField } from "@/components/landing/TangentField";
import { EquityInstrument } from "@/components/landing/EquityInstrument";
import { Tour } from "@/components/landing/Tour";
import { useScrollReveal } from "@/components/landing/hooks";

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
  { label: "Product", id: "product" },
  { label: "Features", id: "features" },
  { label: "Pricing", id: "pricing" },
  { label: "Trust", id: "trust" },
  { label: "FAQ", id: "faq" },
];

const INDEX: { n: string; t: string; d: string; pro?: boolean }[] = [
  { n: "01", t: "Dashboard", d: "Equity curve, win rate, profit factor and average R at a glance." },
  { n: "02", t: "Trade log", d: "A fast entry form with screenshots, tags, emotions and notes." },
  { n: "03", t: "Calendar", d: "Daily P&L, weekly totals and a month card you can share." },
  { n: "04", t: "Analytics", d: "Breakdowns by setup, weekday and tag, ranked in real R." },
  { n: "05", t: "Replay backtester", d: "Practise on historical candles with a real stop and target.", pro: true },
  { n: "06", t: "Discipline", d: "Your pre-session checklist and a streak you do not want to break.", pro: true },
  { n: "07", t: "Reviews", d: "Weekly and monthly write-ups that turn results into decisions." },
  { n: "08", t: "News", d: "The market news you care about, next to the journal you keep." },
  { n: "09", t: "Whiteboard", d: "Sketch setups and plans without leaving the app." },
  { n: "10", t: "Vision board", d: "The goals you are trading for, where you will see them daily." },
  { n: "11", t: "Zen zone", d: "A reset space for the minutes between trades." },
  { n: "12", t: "Share cards", d: "Designed trade, P&L and calendar cards, on your own background." },
  { n: "13", t: "Appearance studio", d: "Your colours, your dashboard.", pro: true },
  { n: "14", t: "Multiple accounts", d: "Live, demo and prop accounts tracked separately." },
  { n: "15", t: "Desktop app", d: "Windows and Mac, in its own window." },
  { n: "16", t: "Cloud sync", d: "Everything follows your account to any device." },
];

const COMPARE: [string, string, string][] = [
  ["Logging a trade", "Typing into cells", "One form: screenshots, tags, emotion"],
  ["Seeing what works", "Build your own formulas and charts", "Setup, session and tag breakdowns, automatic"],
  ["Practising a setup", "Not possible", "Replay on historical candles (Pro)"],
  ["Staying disciplined", "Willpower", "Checklist and streaks (Pro)"],
  ["Sharing your results", "Screenshot a sheet", "Designed share cards"],
  ["Cost", "Free", "Free · Pro $10/mo"],
];

const DAY: { k: string; t: string; items: string[] }[] = [
  { k: "Before", t: "Set the rules", items: ["Run the pre-session checklist", "Skim the news tab", "Look at your vision board"] },
  { k: "During", t: "Log without friction", items: ["Add the trade in seconds", "Attach the screenshot", "Tag the setup and how you feel"] },
  { k: "After", t: "Close the loop", items: ["Read the day on the calendar", "Review the leaks in analytics", "Write the weekly review"] },
];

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
  const [active, setActive] = useState("intro");
  const bar = useRef<HTMLElement>(null);
  const heroRef = useRef<HTMLElement>(null);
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
      {/* Nav */}
      <header className={cn("lp-nav", scrolled && "is-scrolled")}>
        <button className="lp-brand" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Velocity">
          <span className="lp-brand-mark"><LogoMark className="h-[24px] w-[24px]" /></span>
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
      <section id="intro" className="lp-hero" ref={heroRef}>
        <div className="lp-hero-art-wrap"><TangentField className="lp-hero-art" /></div>
        <div className="lp-hero-inner">
          <h1 className="lp-h1 lp-disp lp-bright">Speed is nothing without <em>direction.</em></h1>
          <p className="lp-sub lp-dim">The trading journal &amp; replay lab that shows whether you are actually improving.</p>
          <div className="lp-cta-row">
            <button onClick={goStart} className="lp-btn lp-btn-solid lp-btn-big">
              <span>{signedIn ? "Open app" : "Sign up"}</span><span className="lp-btn-orb"><ArrowRight className="h-4 w-4" /></span>
            </button>
            <button onClick={() => smoothTo("product")} className="lp-btn lp-btn-glass lp-btn-big">
              <span>See it inside</span>
              <svg className="lp-btn-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 9l6 6 6-6" /></svg>
            </button>
          </div>
        </div>
        <button className="lp-scroll lp-mono lp-faint" onClick={() => smoothTo("product")} aria-label="Scroll"><span>Scroll</span><i /></button>
      </section>

      {/* Definition */}
      <section className="lp-sec lp-sec-def">
        <div className="lp-wrap lp-def">
          <div data-reveal>
            <div className="lp-mono lp-faint">noun</div>
            <h2 className="lp-disp lp-bright lp-def-word">ve·loc·i·ty</h2>
            <p className="lp-def-pron lp-mono lp-faint">/ vəˈlɒsɪti /</p>
            <p className="lp-def-line lp-disp lp-bright">1. The speed of something <em>in a given direction.</em></p>
            <p className="lp-def-line lp-disp lp-dim">2. In trading: how fast — and which way — your edge is moving.</p>
          </div>
          <div className="lp-def-list" data-reveal>
            {[
              ["Speed", "How much you earn per unit of risk. Average R, expectancy and profit factor — per setup, per session, per day."],
              ["Direction", "Whether you are improving. The equity curve, drawdown and the calendar show the trend, not the noise."],
              ["Control", "Whether you followed your own rules. Checklist, streaks, and tags for emotion and mistakes."],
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

      {/* Product tour */}
      <section id="product" className="lp-sec scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <span className="lp-mono lp-faint">( 01 )</span>
            <h2 className="lp-h2 lp-disp lp-bright">Inside the <em>product.</em></h2>
            <p className="lp-dim">Pick a tool. Everything below is the real shape of the app — the numbers are sample data.</p>
          </div>
          <Tour />
        </div>
      </section>

      {/* Instrument */}
      <section id="instrument" className="lp-sec scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <span className="lp-mono lp-faint">( 02 )</span>
            <h2 className="lp-h2 lp-disp lp-bright">The shape of <em>discipline.</em></h2>
            <p className="lp-dim">Same trader, same market. The curve bends the day the rules are written down — and you can see exactly where. Move across it.</p>
          </div>
          <EquityInstrument />
        </div>
      </section>

      {/* Feature index */}
      <section id="features" className="lp-sec scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <span className="lp-mono lp-faint">( 03 )</span>
            <h2 className="lp-h2 lp-disp lp-bright">Everything a serious trader <em>keeps score of.</em></h2>
          </div>
          <div className="lp-index" data-reveal>
            {INDEX.map((f) => (
              <div key={f.n} className="lp-index-cell">
                <div className="lp-index-top"><span className="lp-mono lp-faint">{f.n}</span>{f.pro && <span className="lp-mono lp-tag">Pro</span>}</div>
                <h3 className="lp-disp lp-bright">{f.t}</h3>
                <p className="lp-dim">{f.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* A day */}
      <section className="lp-sec">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <span className="lp-mono lp-faint">( 04 )</span>
            <h2 className="lp-h2 lp-disp lp-bright">A trading day, in <em>three beats.</em></h2>
          </div>
          <div className="lp-day" data-reveal>
            {DAY.map((d, i) => (
              <div key={d.k} className="lp-day-col">
                <div className="lp-mono lp-faint">{String(i + 1).padStart(2, "0")} · {d.k}</div>
                <h3 className="lp-disp lp-bright">{d.t}</h3>
                <ul>{d.items.map((x) => <li key={x} className="lp-dim">{x}</li>)}</ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Compare */}
      <section className="lp-sec">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <span className="lp-mono lp-faint">( 05 )</span>
            <h2 className="lp-h2 lp-disp lp-bright">Beyond the <em>spreadsheet.</em></h2>
            <p className="lp-dim">A spreadsheet can store your trades. It cannot tell you what to do about them.</p>
          </div>
          <div className="lp-cmp" data-reveal>
            <div className="lp-cmp-row lp-cmp-head lp-mono lp-faint"><span /><span>Spreadsheet</span><span className="lp-bright">Velocity</span></div>
            {COMPARE.map(([k, a, b]) => (
              <div key={k} className="lp-cmp-row">
                <span className="lp-mono lp-faint">{k}</span>
                <span className="lp-dim">{a}</span>
                <span className="lp-bright">{b}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="lp-sec scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <span className="lp-mono lp-faint">( 06 )</span>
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
                    {plan.featured && <span className="lp-badge lp-mono lp-bright">Best value · Save 25%</span>}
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
            <VerifiedSeal size={14} className="text-white" /> 30-day money-back guarantee · Secure checkout by Paddle
          </p>
        </div>
      </section>

      {/* Trust */}
      <section id="trust" className="lp-sec scroll-mt-16">
        <div className="lp-wrap">
          <div className="lp-sechead" data-reveal>
            <span className="lp-mono lp-faint">( 07 )</span>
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
            <span className="lp-mono lp-faint">( 08 )</span>
            <h2 className="lp-h2 lp-disp lp-bright">Straight <em>answers.</em></h2>
            <p className="lp-dim">No hype, no fine print.</p>
          </div>
          <FaqList />
        </div>
      </section>

      {/* Closing */}
      <section className="lp-closing">
        <div className="lp-closing-art-wrap"><TangentField className="lp-closing-art" count={180} /></div>
        <div className="lp-closing-inner" data-reveal>
          <h2 className="lp-disp lp-bright lp-closing-h">Your next 100 trades <em>deserve a direction.</em></h2>
          <p className="lp-dim">Log them properly and let the data tell you what to keep. Start free in under a minute — no card, 7 days of full Pro.</p>
          <div className="lp-cta-row">
            <button onClick={goStart} className="lp-btn lp-btn-solid lp-btn-big">
              <span>{signedIn ? "Open app" : "Start free"}</span><span className="lp-btn-orb"><ArrowRight className="h-4 w-4" /></span>
            </button>
            <button onClick={() => smoothTo("pricing")} className="lp-btn lp-btn-glass lp-btn-big"><span>Compare plans</span></button>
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
