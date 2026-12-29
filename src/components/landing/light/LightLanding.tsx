import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Compass } from "lucide-react";
import { CARD_TRIAL_DAYS, PRICES, YEARLY_PER_MONTH, YEARLY_SAVING_PCT, money } from "@/lib/billing";
import {
  DashboardPreview, DisciplineVisual, DistributionVisual, JournalVisual, MiniCalendar, ReviewVisual,
  SessionVisual, SetupVisual, ShareVisual, WinRing,
} from "./Preview";
import { reducedMotion, useInView, useReveal } from "./hooks";
import { scrollToId, startSmoothScroll } from "../motion/smooth";
import { PnlClips } from "./PnlClips";
import { Platforms } from "./Platforms";
import { Garland } from "./Garland";
import { Snowfall } from "../Snowfall";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import "./light.css";
import { HeroArt } from "./HeroArt";
import { SUPPORT_EMAIL } from "@/lib/legal";
import { usePayProvider } from "@/lib/use-pay-provider";

export interface FaqItem { q: string; a: string }
export type PlanId = "pro_monthly" | "pro_yearly";

interface Props {
  signedIn: boolean;
  faq: FaqItem[];
  freeAccountLimit: number;
  pendingPlan: PlanId | null;
  onStart: () => void;
  onLogin: () => void;
  onStartTrial: (id: PlanId) => void;
}

const NAV = [
  { id: "product", label: "Product" },
  { id: "features", label: "Features" },
  { id: "pricing", label: "Pricing" },
  { id: "integrations", label: "Integrations" },
] as const;

const Tick = () => <svg viewBox="0 0 16 16" aria-hidden><path d="M3.5 8.5l3 3 6-7" /></svg>;
const Plus = () => <svg viewBox="0 0 16 16" aria-hidden><path d="M8 2.5v11M2.5 8h11" /></svg>;

function go(id: string) {
  if (!document.getElementById(id)) return;
  scrollToId(id, -84); // Lenis glide (falls back to the browser's smooth scroll)
}

/** Eases a displayed number toward `target`, so switching billing period counts instead of jumping. */
function useTween(target: number, ms = 600) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reducedMotion()) { from.current = target; setV(target); return; }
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

export function LightLanding({ signedIn, faq, freeAccountLimit, pendingPlan, onStart, onLogin, onStartTrial }: Props) {
  const pay = usePayProvider();
  const root = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState(false);
  const [active, setActive] = useState("");
  // Once the page leaves the top, the header becomes one white bar.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const [cycle, setCycle] = useState<"monthly" | "yearly">("monthly");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [secOpen, setSecOpen] = useState(false);
  const secRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!secOpen) return;
    const onDown = (e: PointerEvent) => { if (secRef.current && !secRef.current.contains(e.target as Node)) setSecOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setSecOpen(false);
      secRef.current?.querySelector<HTMLButtonElement>(".es-info")?.focus();
    };
    const raf = requestAnimationFrame(() => document.getElementById("es-sec-pop")?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" }));
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { cancelAnimationFrame(raf); document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [secOpen]);
  const proShown = useTween(cycle === "monthly" ? PRICES.monthly : PRICES.yearly);

  // page-level switches: light canvas for the whole document, reveal hiding only while motion is allowed
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.classList.add("es-light");
    if (!reducedMotion()) html.classList.add("es-anim");
    return () => html.classList.remove("es-light", "es-anim");
  }, []);
  useReveal(root);
  useEffect(() => startSmoothScroll(), []); // inertial smooth scrolling; plain native scroll for reduced motion

  useEffect(() => {
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setActive(e.target.id); }, { rootMargin: "-45% 0px -50% 0px" });
    NAV.forEach((n) => { const el = document.getElementById(n.id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!menu) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [menu]);

  const [featRef, featSeen] = useInView<HTMLDivElement>(0.2);
  const [anRef, anSeen] = useInView<HTMLDivElement>(0.3);

  const jump = (id: string) => { setMenu(false); go(id); };
  const whole = Math.floor(proShown + 0.0001);
  const cents = String(Math.min(99, Math.max(0, Math.round((proShown - whole) * 100)))).padStart(2, "0");
  const planId: PlanId = cycle === "monthly" ? "pro_monthly" : "pro_yearly";
  const loading = pendingPlan === planId;
  // both periods are laid out on top of each other and only one is shown, so the card never changes size on the switch
  // (a size change makes the garland around it rebuild)
  const proPlans = [
    {
      id: "monthly",
      sub: `${CARD_TRIAL_DAYS}-day free trial for new accounts (card required). Cancel anytime.`,
      features: ["Everything in Free", "Unlimited accounts", "Discipline checklist & streaks", "Session breakdown & appearance studio"],
    },
    {
      id: "yearly",
      sub: `Equivalent to ${money(YEARLY_PER_MONTH)}/month, billed once a year.`,
      features: ["Everything in Pro Monthly", "Early access to new features", `Save ${money(Math.round((PRICES.monthly * 12 - PRICES.yearly) * 100) / 100)} vs monthly`],
    },
  ];

  return (
    <div className="es" ref={root}>
      <div className="es-winter" aria-hidden />
      <Snowfall />
      {/* ───────── nav ───────── */}
      <header className={`es-nav${scrolled ? " is-scrolled" : ""}`}>
        <div className="es-nav-in">
          <nav className="es-links" aria-label="Primary">
            {NAV.map((n) => (
              <a key={n.id} href={`#${n.id}`} className={`es-link${active === n.id ? " is-active" : ""}`} onClick={(e) => { e.preventDefault(); go(n.id); }}>{n.label}</a>
            ))}
          </nav>
          <a href="#top" className="es-brand-mark-link" aria-label="Realm" onClick={(e) => { e.preventDefault(); setMenu(false); scrollToId(null); }}>
            <img src="/logo-mark.webp" width="28" height="28" alt="" draggable={false} />
            <span className="es-nav-word">Realm</span>
          </a>
          <div className="es-nav-r">
            {signedIn ? (
              <button className="es-nav-cta" onClick={onStart}>Open app <ArrowRight size={13} /></button>
            ) : (
              <>
                <button className="es-login" onClick={onLogin}>Log in</button>
                <button className="es-nav-cta" onClick={onStart}>Get started <ArrowRight size={13} /></button>
              </>
            )}
            <button className="es-nav-explore" onClick={() => go("product")}>Explore the platform</button>
          </div>
          <button className="es-burger" aria-label={menu ? "Close menu" : "Open menu"} aria-expanded={menu} aria-controls="es-sheet" onClick={() => setMenu((m) => !m)}><span /></button>
        </div>
      </header>
      <div id="es-sheet" data-lenis-prevent className={`es-sheet${menu ? " is-open" : ""}`} aria-hidden={!menu} inert={!menu}>
        {NAV.map((n) => <a key={n.id} href={`#${n.id}`} onClick={(e) => { e.preventDefault(); jump(n.id); }}>{n.label}</a>)}
        {!signedIn && <button className="es-sheet-l" onClick={() => { setMenu(false); onLogin(); }}>Log in</button>}
        <button className="es-btn es-btn-dark" onClick={() => { setMenu(false); onStart(); }}>{signedIn ? "Open app" : "Get started"} <ArrowRight size={16} /></button>
      </div>

      <main id="top">
        {/* ───────── hero ───────── */}
        <section className="es-hero" aria-labelledby="es-h1">
          <div className="es-frame">
            <div className="es-hero-panel is-photo">
            <HeroArt />
            <div className="es-hero-grid">
              <div className="es-hero-copy">
                <h1 id="es-h1" data-rv style={{ ["--d" as string]: "60ms" }}>Trade with <em className="ser">clarity</em></h1>
                <p className="lead" data-rv style={{ ["--d" as string]: "140ms" }}>Your trading performance, decisions and progress, organized in one intelligent Realm.</p>
                <div className="es-hero-cta" data-rv style={{ ["--d" as string]: "220ms" }}>
                  <button className="es-btn es-btn-dark es-cta-primary" onClick={onStart}><span>{signedIn ? "Open app" : "Get started"}</span> <ArrowRight size={16} className="es-cta-ico" /></button>
                  <button className="es-btn es-btn-light es-cta-secondary" onClick={() => go("product")}><Compass size={16} className="es-cta-ico" aria-hidden /><span>Explore the platform</span></button>
                </div>
                <div className="es-hero-note" data-rv style={{ ["--d" as string]: "300ms" }}>
                  <span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-7" /></svg>Free to start</span>
                  <span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-7" /></svg>No card needed</span>
                </div>
              </div>
            </div>
            </div>
          </div>
        </section>

        {/* ───────── product showcase ───────── */}
        <section id="product" className="es-show" aria-label="Product preview">
          <div className="es-wrap"><DashboardPreview /></div>
        </section>

        {/* ───────── platforms ───────── */}
        <Platforms />

        {/* ───────── value ───────── */}
        <section className="es-sec" aria-labelledby="es-value">
          <div className="es-wrap es-value">
            <span className="es-eyebrow" data-rv><i />Why Realm</span>
            <h2 id="es-value" data-rv>Most trading tools only record trades. Realm shows you <em className="ser">why</em> they happened.</h2>
            <p className="lead" data-rv>Profit alone hides the truth. Measure every decision, find the patterns behind your results, and build habits that last.</p>
            <div className="es-pillars">
              {[
                { b: "In R", t: "Every trade, measured by risk", d: "Judge your decisions by the risk you took, not by the dollars you happened to win." },
                { b: "By setup", t: "Patterns instead of guesses", d: "See which sessions, setups and tags actually pay you, and which quietly cost you." },
                { b: "Daily", t: "Discipline you can see", d: "A checklist and streaks that turn your trading rules into a habit you can track." },
              ].map((p, i) => (
                <div key={p.b} className="es-pillar" data-rv style={{ ["--d" as string]: `${i * 90}ms` }}>
                  <span className="big ser">{p.b}</span>
                  <h3>{p.t}</h3>
                  <p>{p.d}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ───────── features ───────── */}
        <section id="features" className="es-sec is-tint" aria-labelledby="es-feat">
          <div className="es-wrap" ref={featRef}>
            <div className="es-head">
              <span className="es-eyebrow" data-rv><i />Features</span>
              <h2 id="es-feat" data-rv>Everything you need to <em className="ser">see</em> your trading clearly.</h2>
            </div>
            <div className="es-bento">
              <article className="es-card s4" data-rv>
                <div className="es-card-copy"><h3>Trade Realm</h3><p>Log every trade with its risk, result, screenshots, tags and notes, so the story behind each decision is never lost.</p></div>
                <JournalVisual />
              </article>
              <article className="es-card s2" data-rv style={{ ["--d" as string]: "80ms" }}>
                <div className="es-card-copy"><h3>Session analytics</h3><p>Find the hours and sessions where you actually perform.</p></div>
                <SessionVisual run={featSeen} />
              </article>
              <article className="es-card s2" data-rv>
                <div className="es-card-copy"><h3>Trading calendar</h3><p>Every day at a glance, colored by how it went.</p></div>
                <div className="es-fv"><MiniCalendar /></div>
              </article>
              <article className="es-card s2" data-rv style={{ ["--d" as string]: "80ms" }}>
                <div className="es-card-copy"><h3>Setup breakdown</h3><p>Rank your setups by win rate and volume.</p></div>
                <SetupVisual run={featSeen} />
              </article>
              <article className="es-card s2 is-grey" data-rv style={{ ["--d" as string]: "160ms" }}>
                <div className="es-card-copy"><h3>Discipline<span className="es-pro">PRO</span></h3><p>A daily checklist and streaks for the rules you set.</p></div>
                <DisciplineVisual run={featSeen} />
              </article>
              <article className="es-card s3 is-grey" data-rv>
                <div className="es-card-copy"><h3>Share cards</h3><p>Turn a trade into a clean, shareable recap, as an image or a short video.</p></div>
                <ShareVisual />
              </article>
              <article className="es-card s3" data-rv style={{ ["--d" as string]: "80ms" }}>
                <div className="es-card-copy"><h3>Reviews &amp; notes</h3><p>Look back over the week with your own words next to the numbers, and spot what to repeat.</p></div>
                <ReviewVisual />
              </article>
            </div>
            <div className="es-also" data-rv>
              <span className="es-label">Also included</span>
              {["Multiple accounts", "Market news", "Whiteboard", "Cloud sync", "Appearance studio"].map((t) => <span key={t}>{t}</span>)}
            </div>
          </div>
        </section>

        {/* ───────── analytics detail ───────── */}
        <section className="es-sec is-tint" aria-labelledby="es-an">
          <div className="es-wrap es-an">
            <div className="es-an-copy">
              <span className="es-eyebrow" data-rv><i />Analytics</span>
              <h2 id="es-an" data-rv>Know exactly where your edge <em className="ser">lives.</em></h2>
              <p className="lead" data-rv>Win rate, profit factor and average R sit side by side, so one lucky week never hides a weak habit.</p>
              <ul className="es-ticks" data-rv>
                {["See how your wins and losses are really shaped with the R-multiple distribution", "Break results down by session, setup and tag", "Compare accounts, or look at everything together"].map((t) => <li key={t}><svg viewBox="0 0 16 16" aria-hidden><path d="M3.5 8.5l3 3 6-7" /></svg>{t}</li>)}
              </ul>
              <div className="es-hero-cta" data-rv><button className="es-btn es-btn-dark" onClick={onStart}>{signedIn ? "Open app" : "Start free"} <ArrowRight size={16} /></button></div>
            </div>
            <div className="es-an-vis" ref={anRef} data-rv>
              <div className="es-an-panel">
                <span className="es-label">Performance · sample data</span>
                <DistributionVisual run={anSeen} />
                <WinRing run={anSeen} />
              </div>
              <div className="es-an-panel2"><span className="es-label">Setups · sample data</span><SetupVisual run={anSeen} /></div>
            </div>
          </div>
        </section>

        {/* ───────── P&L clips ───────── */}
        <PnlClips signedIn={signedIn} onStart={onStart} />

        {/* ───────── pricing ───────── */}
        <section id="pricing" className="es-sec" aria-labelledby="es-pr">
          <div className="es-wrap">
            <div className="es-head es-price-head">
              <span className="es-eyebrow" data-rv><i />Pricing</span>
              <h2 id="es-pr" data-rv>Cheaper than <em className="ser">one bad trade.</em></h2>
              <p className="lead" data-rv>Start free, with no card. When you want more, try Pro for {CARD_TRIAL_DAYS} days on the monthly plan, then continue or cancel any time.</p>
            </div>
            <div className="es-cycle" data-rv>
              <div className="es-seg" role="tablist" aria-label="Billing period" data-cycle={cycle}>
                <button role="tab" aria-selected={cycle === "monthly"} className={cycle === "monthly" ? "is-on" : ""} onClick={() => setCycle("monthly")}>Monthly</button>
                <button role="tab" aria-selected={cycle === "yearly"} className={cycle === "yearly" ? "is-on" : ""} onClick={() => setCycle("yearly")}>Yearly <em>Save {YEARLY_SAVING_PCT}%</em></button>
              </div>
            </div>
            <div className="es-plans" data-rv>
              <div className="es-plan">
                <div className="es-plan-top"><span>Free</span></div>
                <div className="es-amt"><b>$0</b><span>/ forever</span></div>
                <p className="es-plan-sub">No card needed. Yours to keep.</p>
                <ul>
                  {[`Realm, unlimited trades, up to ${freeAccountLimit} accounts`, "Analytics, calendar & trade reviews", "Share cards & cloud sync", "No card, no time limit"].map((f) => <li key={f}><Tick />{f}</li>)}
                </ul>
                <button className="es-btn es-btn-light es-btn-block" onClick={onStart}>{signedIn ? "Open app" : "Start free"}</button>
              </div>
              <div className="es-plan is-pro" style={{ position: "relative" }}>
                <Garland />
                <div className="es-plan-top"><span>Pro</span>{/* kept in place but unseen on monthly, so the card does not change size */}<span className={`es-badge${cycle === "yearly" ? " is-on" : ""}`} style={cycle === "yearly" ? undefined : { visibility: "hidden" }}>Best value · Save {YEARLY_SAVING_PCT}%</span></div>
                <div className="es-amt"><b>${whole}<small>.{cents}</small></b><span>/ {cycle === "monthly" ? "mo" : "yr"}</span>{cycle === "yearly" && <s>{money(PRICES.monthly * 12)}</s>}</div>
                <div className="es-stack">
                  {proPlans.map((p) => <p key={p.id} className={`es-plan-sub ${p.id === cycle ? "es-swap" : "es-off"}`}>{p.sub}</p>)}
                </div>
                <div className="es-stack">
                  {proPlans.map((p) => <ul key={p.id} className={p.id === cycle ? "es-swap" : "es-off"}>{p.features.map((f) => <li key={f}><Tick />{f}</li>)}</ul>)}
                </div>
                <button className="es-btn es-btn-dark es-btn-block" disabled={loading} onClick={() => onStartTrial(planId)}>{loading ? "Opening checkout…" : "Get Pro"}</button>
              </div>
            </div>
            <div className="es-guar-wrap" ref={secRef}>
              <p className="es-guar" data-rv>
                <VerifiedSeal size={22} checkColor="#fff" className="es-guar-seal" />
                14-day money-back guarantee · Secure checkout
                <button type="button" className="es-info" aria-label="Why is checkout secure?" aria-expanded={secOpen} aria-controls="es-sec-pop" onClick={() => setSecOpen((o) => !o)}>
                  <svg viewBox="0 0 24 24" aria-hidden><circle className="es-info-ring" cx="12" cy="12" r="9.4" /><path className="es-info-bar" d="M12 7.3v5.1" /><circle className="es-info-dot" cx="12" cy="16.3" r="1.15" /></svg>
                </button>
              </p>
              {secOpen && (
                <div id="es-sec-pop" className="es-sec-pop" role="dialog" aria-label="Why your payment is safe">
                  <h3>Why your payment is safe</h3>
                  <ul>
                    <li><b>Handled by {pay.name}.</b> Payments are processed by our payment partner, {pay.name}. They handle the transaction and send your receipt.</li>
                    <li><b>Your card never touches us.</b> Card details go straight into the payment partner's checkout. We never see or store them.</li>
                    <li><b>14-day money-back guarantee.</b> Request a full refund within 14 days of your order. It goes back to your original payment method, with no questions about trading results.</li>
                    <li><b>Cancel any time.</b> From your account settings, and you keep access until the end of the period you paid for. New accounts try Pro free for {CARD_TRIAL_DAYS} days: a card is required, nothing is charged during the trial, and cancelling before it ends costs nothing.</li>
                    <li><b>Your Realm stays private.</b> Encrypted in transit, isolated per account with row-level access control. We do not sell personal data and use no advertising cookies or cross-site tracking.</li>
                  </ul>
                  <p className="es-sec-pop-foot">Run by Sentinel Ltd. · <Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link> · <Link to="/refunds">Refunds</Link></p>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ───────── trust + faq ───────── */}
        <section id="faq" className="es-sec is-tint" aria-labelledby="es-trust">
          <div className="es-wrap es-two">
            <div>
              <span className="es-eyebrow" data-rv><i />Trust</span>
              <h2 id="es-trust" data-rv style={{ marginTop: 16 }}>Paying a new tool should feel <em className="ser">safe.</em></h2>
              <div className="es-trust" data-rv>
                {[
                  { t: "Secure payment partner", d: `Payments are processed by ${pay.name}. They handle the transaction and send your receipt.` },
                  { t: "Your card never touches us", d: "Card details go straight into our payment partner's encrypted checkout. We never see or store them." },
                  { t: "14-day money-back guarantee", d: "Not for you? Request a full refund within 14 days of purchase. No questions about trading results." },
                  { t: "Your Realm stays private", d: "Encrypted in transit, isolated per account with row-level access control. We do not sell personal data." },
                ].map((x, i) => (
                  <div key={x.t}><span>{String(i + 1).padStart(2, "0")}</span><h3>{x.t}</h3><p>{x.d}</p></div>
                ))}
              </div>
              <p className="es-legal">Run by Sentinel Ltd. · <Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link> · <Link to="/refunds">Refunds</Link></p>
            </div>
            <div>
              <h2 data-rv style={{ marginBottom: 28 }}>Straight <em className="ser">answers.</em></h2>
              <div className="es-faq" data-rv>
                {faq.map((item, i) => {
                  const on = openFaq === i;
                  return (
                    <div key={item.q} className={`es-fq${on ? " is-open" : ""}`}>
                      <h3 style={{ margin: 0, fontSize: "inherit", letterSpacing: "inherit" }}>
                        <button className="es-fq-q" aria-expanded={on} aria-controls={`es-fa-${i}`} id={`es-fq-${i}`} onClick={() => setOpenFaq(on ? null : i)}>
                          <span>{item.q}</span><span className="es-fq-ic"><Plus /></span>
                        </button>
                      </h3>
                      <div className="es-fq-a" id={`es-fa-${i}`} role="region" aria-labelledby={`es-fq-${i}`}><div><p>{item.a}</p></div></div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* ───────── final cta ───────── */}
        <section className="es-close" aria-labelledby="es-cta">
          <div className="es-wrap es-close-in">
            <h2 id="es-cta" data-rv>Your next 100 trades deserve <em className="ser">a direction.</em></h2>
            <p className="lead" data-rv style={{ margin: "0 auto" }}>Log them properly and let the data show you what to keep. Start free in under a minute, no card needed.</p>
            <div className="es-hero-cta" data-rv>
              <button className="es-btn es-btn-dark" onClick={onStart}>{signedIn ? "Open app" : "Start free"} <ArrowRight size={16} /></button>
              <button className="es-btn es-btn-light" onClick={() => go("pricing")}>Compare plans</button>
            </div>
          </div>
        </section>
      </main>

      {/* ───────── footer ───────── */}
      <footer className="es-foot">
        <div className="es-wrap">
          <div className="es-foot-grid">
            <div className="es-foot-b">
              <span className="es-brand"><span className="es-brand-mark" aria-hidden><img src="/logo-mark-light.webp" width="20" height="20" alt="" draggable={false} /></span>Realm</span>
              <p>A trading and performance analytics platform for traders who want to improve on purpose.</p>
            </div>
            <nav className="es-foot-col" aria-label="Product">
              <h4>Product</h4>
              {NAV.map((n) => <a key={n.id} href={`#${n.id}`} onClick={(e) => { e.preventDefault(); go(n.id); }}>{n.label}</a>)}
            </nav>
            <nav className="es-foot-col" aria-label="Learn">
              <h4>Learn</h4>
              <Link to="/trading-journal">Trading journal</Link>
              <Link to="/futures-trading-journal">Futures trading journal</Link>
              <Link to="/automated-trade-syncing">Automated trade syncing</Link>
              <Link to="/trading-journal-alternatives">Journal alternatives</Link>
            </nav>
            <nav className="es-foot-col" aria-label="Account">
              <h4>Account</h4>
              {signedIn ? <button onClick={onStart}>Open app</button> : <><button onClick={onLogin}>Log in</button><button onClick={onStart}>Get started</button></>}
            </nav>
            <nav className="es-foot-col" aria-label="Legal">
              <h4>Legal</h4>
              <Link to="/terms">Terms of Service</Link>
              <Link to="/privacy">Privacy Notice</Link>
              <Link to="/refunds">Refund Policy</Link>
            </nav>
          </div>
          <p className="es-disc">
            <strong>Disclaimer:</strong> Realm is an analytical and educational software tool. We do not provide financial advice, investment advice, trading signals, or broker services. Trading financial markets involves high risk, and users are solely responsible for their trading decisions. Past performance does not guarantee future results. Figures, charts and trades shown on this page are sample data for illustration, not real results.
          </p>
          <div className="es-copy">
            <span>© {new Date().getFullYear()} Sentinel Ltd. Realm: trade with discipline.</span>
            <span>Sentinel Ltd., Aghmasheneblis 44, Kobuleti, Georgia. Payments are processed by {pay.name}. Support: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></span>
          </div>
        </div>
      </footer>
    </div>
  );
}
