import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { CARD_TRIAL_DAYS, PRICES, YEARLY_PER_MONTH, YEARLY_SAVING_PCT, money } from "@/lib/billing";
import { Mascot, type MascotState } from "./Mascot";
import {
  DashboardPreview, DisciplineVisual, DistributionVisual, JournalVisual, MiniCalendar, ReviewVisual,
  SessionVisual, SetupVisual, ShareVisual, WinRing,
} from "./Preview";
import { reducedMotion, useInView, useReveal } from "./hooks";
import "./light.css";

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
  { id: "how", label: "How it works" },
  { id: "pricing", label: "Pricing" },
] as const;

const Tick = () => <svg viewBox="0 0 16 16" aria-hidden><path d="M3.5 8.5l3 3 6-7" /></svg>;
const Plus = () => <svg viewBox="0 0 16 16" aria-hidden><path d="M8 2.5v11M2.5 8h11" /></svg>;

function go(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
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

const STATES: { k: MascotState; label: string }[] = [
  { k: "idle", label: "Idle" },
  { k: "curious", label: "Curious" },
  { k: "focused", label: "Focused" },
  { k: "thinking", label: "Thinking" },
  { k: "happy", label: "Happy" },
  { k: "surprised", label: "Surprised" },
  { k: "celebrating", label: "Celebrating" },
  { k: "sleeping", label: "Sleeping" },
];

export function LightLanding({ signedIn, faq, freeAccountLimit, pendingPlan, onStart, onLogin, onStartTrial }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  const [active, setActive] = useState("");
  const [cycle, setCycle] = useState<"monthly" | "yearly">("monthly");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mood, setMood] = useState<MascotState>("idle");
  const proShown = useTween(cycle === "monthly" ? PRICES.monthly : PRICES.yearly);

  // page-level switches: light canvas for the whole document, reveal hiding only while motion is allowed
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.classList.add("es-light");
    if (!reducedMotion()) html.classList.add("es-anim");
    return () => html.classList.remove("es-light", "es-anim");
  }, []);
  useReveal(root);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener("scroll", on, { passive: true });
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setActive(e.target.id); }, { rootMargin: "-45% 0px -50% 0px" });
    NAV.forEach((n) => { const el = document.getElementById(n.id); if (el) io.observe(el); });
    return () => { window.removeEventListener("scroll", on); io.disconnect(); };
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
  const proFeatures = cycle === "monthly"
    ? ["Everything in Free", "Unlimited accounts", "Discipline checklist & streaks", "Session breakdown & appearance studio"]
    : ["Everything in Pro Monthly", "Early access to new features", `Save ${money(Math.round((PRICES.monthly * 12 - PRICES.yearly) * 100) / 100)} vs monthly`];

  return (
    <div className="es" ref={root}>
      {/* ───────── nav ───────── */}
      <header className={`es-nav${scrolled ? " is-scrolled" : ""}`}>
        <div className="es-nav-in">
          <a href="#top" className="es-brand" aria-label="Essence, back to top" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" }); }}>
            <span className="es-brand-mark" aria-hidden><svg width="15" height="15" viewBox="0 0 24 24"><path d="M12 1.5c.9 7.6 4.9 11 10.5 10.5-5.6.5-9.6 3.9-10.5 10.5C11.1 15.9 7.1 12.5 1.5 12 7.1 12.5 11.1 9.1 12 1.5z" fill="currentColor" /></svg></span>
            Essence
          </a>
          <nav className="es-links" aria-label="Primary">
            {NAV.map((n) => (
              <a key={n.id} href={`#${n.id}`} className={`es-link${active === n.id ? " is-active" : ""}`} onClick={(e) => { e.preventDefault(); go(n.id); }}>{n.label}</a>
            ))}
          </nav>
          <div className="es-nav-r">
            {signedIn ? (
              <button className="es-btn es-btn-dark es-btn-sm" onClick={onStart}>Open app <ArrowRight size={15} /></button>
            ) : (
              <>
                <button className="es-login" onClick={onLogin}>Log in</button>
                <button className="es-btn es-btn-dark es-btn-sm" onClick={onStart}>Get started <ArrowRight size={15} /></button>
              </>
            )}
          </div>
          <button className="es-burger" aria-label={menu ? "Close menu" : "Open menu"} aria-expanded={menu} aria-controls="es-sheet" onClick={() => setMenu((m) => !m)}><span /></button>
        </div>
      </header>
      <div id="es-sheet" className={`es-sheet${menu ? " is-open" : ""}`} aria-hidden={!menu} inert={!menu}>
        {NAV.map((n) => <a key={n.id} href={`#${n.id}`} onClick={(e) => { e.preventDefault(); jump(n.id); }}>{n.label}</a>)}
        {!signedIn && <button className="es-sheet-l" onClick={() => { setMenu(false); onLogin(); }}>Log in</button>}
        <button className="es-btn es-btn-dark" onClick={() => { setMenu(false); onStart(); }}>{signedIn ? "Open app" : "Get started"} <ArrowRight size={16} /></button>
      </div>

      <main id="top">
        {/* ───────── hero ───────── */}
        <section className="es-hero" aria-labelledby="es-h1">
          <div className="es-wrap">
            <div className="es-hero-grid">
              <div className="es-hero-copy">
                <span className="es-eyebrow" data-rv><i />The trading journal for disciplined traders</span>
                <h1 id="es-h1" data-rv style={{ ["--d" as string]: "60ms" }}>Trade with <em className="ser">clarity.</em></h1>
                <p className="lead" data-rv style={{ ["--d" as string]: "140ms" }}>Your trading performance, decisions and progress, organized in one intelligent journal.</p>
                <div className="es-hero-cta" data-rv style={{ ["--d" as string]: "220ms" }}>
                  <button className="es-btn es-btn-dark" onClick={onStart}>{signedIn ? "Open app" : "Get started"} <ArrowRight size={16} /></button>
                  <button className="es-btn es-btn-light" onClick={() => go("product")}>Explore the platform</button>
                </div>
                <div className="es-hero-note" data-rv style={{ ["--d" as string]: "300ms" }}>
                  <span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-7" /></svg>Free to start</span>
                  <span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-7" /></svg>No card needed</span>
                  <span><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-7" /></svg>Futures, forex, stocks &amp; crypto</span>
                </div>
              </div>
              <div className="es-stage" data-rv style={{ ["--d" as string]: "120ms" }}>
                <div className="es-chip c1" aria-hidden><span className="es-label">Win rate</span><b>58.3%</b><small>sample</small></div>
                <Mascot src="/landing/essence/hero.webp" width={537} height={672} eyes priority alt="Essence, the hooded trading companion with a glowing halo" />
                <div className="es-chip c2" aria-hidden><span className="es-label">Average R</span><b className="is-pos">+0.46R</b><small>sample</small></div>
              </div>
            </div>
          </div>
        </section>

        {/* ───────── product showcase ───────── */}
        <section id="product" className="es-show" aria-label="Product preview">
          <div className="es-wrap"><DashboardPreview /></div>
        </section>

        {/* ───────── value ───────── */}
        <section className="es-sec" aria-labelledby="es-value">
          <div className="es-wrap es-value">
            <span className="es-eyebrow" data-rv><i />Why Essence</span>
            <h2 id="es-value" data-rv>Most journals record trades. Essence shows you <em className="ser">why</em> they happened.</h2>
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
                <div className="es-card-copy"><h3>Trade journal</h3><p>Log every trade with its risk, result, screenshots, tags and notes, so the story behind each decision is never lost.</p></div>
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

        {/* ───────── how it works ───────── */}
        <section id="how" className="es-sec" aria-labelledby="es-how">
          <div className="es-wrap">
            <div className="es-head">
              <span className="es-eyebrow" data-rv><i />How it works</span>
              <h2 id="es-how" data-rv>From a single trade to a <em className="ser">repeatable</em> edge.</h2>
            </div>
            <ol className="es-steps" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {[
                { t: "Log every trade", d: "Enter the instrument, side, entry, exit and risk, then add screenshots and notes.", v: <div className="es-mini-lines"><i /><i /><i /></div> },
                { t: "Add the context", d: "Tag the session, the setup and your state of mind while the trade is fresh.", v: <div className="es-mini-tags"><span>Opening drive</span><span>A+ setup</span><span>Calm</span></div> },
                { t: "Review the numbers", d: "Your dashboard, calendar and analytics update the moment you save.", v: <div className="es-mini-bars">{[38, 62, 44, 80, 58, 92].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div> },
                { t: "Improve with discipline", d: "Turn what you learn into rules, and follow them with a daily checklist.", v: <div className="es-mini-check"><span>Risk defined</span><span>Only A+ setups</span><span>No revenge trades</span></div> },
              ].map((s, i) => (
                <li key={s.t} className="es-step" data-rv style={{ ["--d" as string]: `${i * 90}ms` }}>
                  <span className="es-step-n">{String(i + 1).padStart(2, "0")}</span>
                  <h3>{s.t}</h3>
                  <p>{s.d}</p>
                  <div className="es-step-v" aria-hidden>{s.v}</div>
                </li>
              ))}
            </ol>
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
              <div className="es-an-mascot"><Mascot src="/landing/essence/pose-laptop.webp" width={450} height={492} alt="" label="Essence at work on a laptop. Press to say hello." state="focused" /></div>
            </div>
          </div>
        </section>

        {/* ───────── mascot brand moment ───────── */}
        <section className="es-sec es-brand-sec" aria-labelledby="es-meet">
          <div className="es-wrap es-brand-in">
            <span className="es-eyebrow" data-rv><i />Your trading companion</span>
            <h2 id="es-meet" data-rv>Meet <em className="ser">Essence.</em></h2>
            <p className="lead" data-rv style={{ margin: "0 auto" }}>Calm, precise and always paying attention. Move your cursor, or pick a mood.</p>
            <div className="es-play" data-rv>
              <Mascot src="/landing/essence/hero.webp" width={537} height={672} eyes state={mood} alt="Essence" label="Essence. Press to say hello." />
            </div>
            <div className="es-states" role="group" aria-label="Essence moods" data-rv>
              {STATES.map((s) => <button key={s.k} type="button" aria-pressed={mood === s.k} onClick={() => setMood(s.k)}>{s.label}</button>)}
            </div>
            <p className="es-brand-sub">Tip: click Essence for a surprise.</p>
          </div>
        </section>

        {/* ───────── pricing ───────── */}
        <section id="pricing" className="es-sec" aria-labelledby="es-pr">
          <div className="es-wrap">
            <div className="es-head es-price-head">
              <span className="es-eyebrow" data-rv><i />Pricing</span>
              <h2 id="es-pr" data-rv>Cheaper than <em className="ser">one bad trade.</em></h2>
              <p className="lead" data-rv>Start free, with no card. When you want more, try Pro for {CARD_TRIAL_DAYS} days on the monthly plan, then continue or cancel any time.</p>
            </div>
            <div className="es-cycle" data-rv>
              <div className="es-seg" role="tablist" aria-label="Billing period">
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
                  {[`Trading journal, unlimited trades, up to ${freeAccountLimit} accounts`, "Analytics, calendar & trade reviews", "Share cards & cloud sync", "No card, no time limit"].map((f) => <li key={f}><Tick />{f}</li>)}
                </ul>
                <button className="es-btn es-btn-light es-btn-block" onClick={onStart}>{signedIn ? "Open app" : "Start free"}</button>
              </div>
              <div className="es-plan is-pro">
                <div className="es-plan-top"><span>Pro</span><span className={`es-badge${cycle === "yearly" ? " is-on" : ""}`}>Best value · Save {YEARLY_SAVING_PCT}%</span></div>
                <div className="es-amt"><b>${whole}<small>.{cents}</small></b><span>/ {cycle === "monthly" ? "mo" : "yr"}</span>{cycle === "yearly" && <s>{money(PRICES.monthly * 12)}</s>}</div>
                <p key={cycle} className="es-plan-sub es-swap">{cycle === "monthly" ? `${CARD_TRIAL_DAYS}-day free trial for new accounts (card required). Cancel anytime.` : `Equivalent to ${money(YEARLY_PER_MONTH)}/month, billed once a year.`}</p>
                <ul key={`l${cycle}`} className="es-swap">{proFeatures.map((f) => <li key={f}><Tick />{f}</li>)}</ul>
                <button className="es-btn es-btn-dark es-btn-block" disabled={loading} onClick={() => onStartTrial(planId)}>{loading ? "Opening checkout…" : "Get Pro"}</button>
              </div>
            </div>
            <p className="es-guar" data-rv>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" /><path d="M9 12l2 2 4-4" /></svg>
              7-day money-back guarantee · Secure checkout
            </p>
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
                  { t: "Secure payment partner", d: "Payments are processed by Whop. They handle the transaction and send your receipt." },
                  { t: "Your card never touches us", d: "Card details go straight into our payment partner's encrypted checkout. We never see or store them." },
                  { t: "7-day money-back guarantee", d: "Not for you? Request a full refund within 7 days of purchase. No questions about trading results." },
                  { t: "Your journal stays private", d: "Encrypted in transit, isolated per account with row-level access control. We do not sell personal data." },
                ].map((x, i) => (
                  <div key={x.t}><span>{String(i + 1).padStart(2, "0")}</span><h3>{x.t}</h3><p>{x.d}</p></div>
                ))}
              </div>
              <p className="es-legal">Run by Sentinel Ltd. · <Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link> · <Link to="/refunds">Refunds</Link></p>
              <div className="es-think" data-rv><Mascot src="/landing/essence/pose-think.webp" width={472} height={332} alt="" state="thinking" label="Essence thinking. Press to say hello." /></div>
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
          <div className="es-close-m" data-rv><Mascot src="/landing/essence/pose-wave.webp" width={448} height={420} alt="" state="happy" label="Essence waving. Press to say hello." /></div>
        </section>
      </main>

      {/* ───────── footer ───────── */}
      <footer className="es-foot">
        <div className="es-wrap">
          <div className="es-foot-grid">
            <div className="es-foot-b">
              <span className="es-brand"><span className="es-brand-mark" aria-hidden><svg width="15" height="15" viewBox="0 0 24 24"><path d="M12 1.5c.9 7.6 4.9 11 10.5 10.5-5.6.5-9.6 3.9-10.5 10.5C11.1 15.9 7.1 12.5 1.5 12 7.1 12.5 11.1 9.1 12 1.5z" fill="currentColor" /></svg></span>Essence</span>
              <p>A trading journal and performance analytics platform for traders who want to improve on purpose.</p>
            </div>
            <nav className="es-foot-col" aria-label="Product">
              <h4>Product</h4>
              {NAV.map((n) => <a key={n.id} href={`#${n.id}`} onClick={(e) => { e.preventDefault(); go(n.id); }}>{n.label}</a>)}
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
            <strong>Disclaimer:</strong> Essence is an analytical trading journal and educational software tool. We do not provide financial advice, investment advice, trading signals, or broker services. Trading financial markets involves high risk, and users are solely responsible for their trading decisions. Past performance does not guarantee future results. Figures, charts and trades shown on this page are sample data for illustration, not real results.
          </p>
          <div className="es-copy">
            <span>© {new Date().getFullYear()} Sentinel Ltd. Essence: trade with discipline.</span>
            <span>Sentinel Ltd., Aghmasheneblis 44, Kobuleti, Georgia. Payments are processed by Whop.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
