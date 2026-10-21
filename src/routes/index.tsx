import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowRight, Zap, TrendingUp, Shield, BarChart3, Sparkles, Globe, ShieldCheck, PencilLine, LineChart, Brain, Check, Crown, Star } from "lucide-react";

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
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { getSession } from "@/lib/auth";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Trade Sentinel — Trade Smarter, Trade Disciplined" },
      { name: "description", content: "Trade Sentinel is the all-in-one trading journal that tracks your psychology, reveals your edge, and helps you become a consistently profitable trader." },
      { property: "og:title", content: "Trade Sentinel — Trade Smarter, Trade Disciplined" },
      { property: "og:description", content: "Premium trading journal & analytics for disciplined traders." },
    ],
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
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(target * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else setValue(target);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [started, target, duration]);

  const display = decimals === 0 ? Math.round(value) : Number(value.toFixed(decimals));
  return { ref, value: display };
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
      { threshold: 0.15, rootMargin: "0px 0px -60px 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

/* ---------- Rotating hero word ---------- */
const ROTATING_WORDS = ["with an edge.", "with data.", "with discipline.", "without fear.", "like a pro."];
function useRotatingWord(interval = 2200) {
  const [i, setI] = useState(0);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const t = setInterval(() => {
      setLeaving(true);
      setTimeout(() => {
        setI((n) => (n + 1) % ROTATING_WORDS.length);
        setLeaving(false);
      }, 480);
    }, interval);
    return () => clearInterval(t);
  }, [interval]);
  return { word: ROTATING_WORDS[i], leaving };
}

/* ---------- Cursor spotlight tracker ---------- */
function spotlightMove(e: ReactMouseEvent<HTMLElement>) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  el.style.setProperty("--mx", `${e.clientX - r.left}px`);
  el.style.setProperty("--my", `${e.clientY - r.top}px`);
}

function fmt(n: number, decimals = 0) {
  return n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function smoothTo(id: string) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function Landing() {
  const balance = useCountUpInView(247890, 1600);
  const pnl = useCountUpInView(4280, 1600);
  const winRate = useCountUpInView(78.3, 1600, 1);
  const rr = useCountUpInView(2.87, 1600, 2);
  const dd = useCountUpInView(3.2, 1600, 1);
  const rotator = useRotatingWord();
  useScrollReveal();

  /* 3D tilt on hero visual card */
  const tiltRef = useRef<HTMLDivElement>(null);
  const handleTilt = (e: ReactMouseEvent<HTMLDivElement>) => {
    const el = tiltRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `perspective(1100px) rotateX(${(-py * 8).toFixed(2)}deg) rotateY(${(px * 10).toFixed(2)}deg) translateZ(0)`;
  };
  const resetTilt = () => {
    const el = tiltRef.current;
    if (el) el.style.transform = "perspective(1100px) rotateX(0deg) rotateY(0deg)";
  };
  const pageRef = useRef<HTMLDivElement>(null);
  const [mouse, setMouse] = useState({ x: 50, y: 30 });
  useEffect(() => {
    const el = pageRef.current;
    if (!el) return;
    let raf = 0;
    const onMove = (e: MouseEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        setMouse({
          x: ((e.clientX - r.left) / r.width) * 100,
          y: ((e.clientY - r.top) / r.height) * 100,
        });
      });
    };
    el.addEventListener("mousemove", onMove, { passive: true });
    return () => { el.removeEventListener("mousemove", onMove); cancelAnimationFrame(raf); };
  }, []);

  const navLinks: { label: string; id: string }[] = [
    { label: "Features", id: "features" },
    { label: "How It Works", id: "how-it-works" },
    { label: "Pricing", id: "pricing" },
    { label: "FAQ", id: "faq" },
  ];

  const navigate = useNavigate();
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
    if (session) {
      smoothTo("pricing");
    } else {
      navigate({ to: "/auth" });
    }
  };

  return (
    <div
      ref={pageRef}
      className="ts-landing ts-grain relative min-h-screen w-full overflow-x-hidden bg-background text-foreground"
      style={{ contain: "paint" }}
    >
      {/* Animated neon grid mesh */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(var(--theme-ui-rgb),0.10) 1px, transparent 1px), linear-gradient(90deg, rgba(var(--theme-ui-rgb),0.10) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
            maskImage: `radial-gradient(circle at ${mouse.x}% ${mouse.y}%, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.55) 35%, transparent 75%)`,
            WebkitMaskImage: `radial-gradient(circle at ${mouse.x}% ${mouse.y}%, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.55) 35%, transparent 75%)`,
            transition: "mask-image 400ms ease-out, -webkit-mask-image 400ms ease-out",
          }}
        />
        {/* soft neon aura following mouse */}
        <div
          className="absolute h-[620px] w-[620px] rounded-full opacity-40 blur-3xl"
          style={{
            left: `calc(${mouse.x}% - 310px)`,
            top: `calc(${mouse.y}% - 310px)`,
            background: "radial-gradient(closest-side, rgba(var(--theme-ui-rgb),0.35), transparent 70%)",
            transition: "left 500ms ease-out, top 500ms ease-out",
          }}
        />
        {/* Aurora drifting blobs */}
        <div className="ts-aurora absolute left-[-10%] top-[8%] h-[520px] w-[520px]" />
        <div className="ts-aurora absolute right-[-8%] top-[35%] h-[420px] w-[420px]" style={{ animationDelay: "-8s", opacity: 0.4 }} />
      </div>

      {/* Nav */}
      <header className="relative z-20 mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-md bg-gradient-to-br from-primary to-primary/70 shadow-[0_0_20px_rgba(var(--theme-ui-rgb),calc(0.6*var(--glow)))]">
            <ShieldCheck className="h-4 w-4 text-black" />
          </div>
          <span className="text-lg font-extrabold tracking-tight text-white">Trade Sentinel</span>
        </div>
        <nav className="hidden items-center gap-8 md:flex">
          {navLinks.map((l) => (
            <button
              key={l.id}
              onClick={() => smoothTo(l.id)}
              className="group relative text-sm text-foreground/70 transition hover:text-primary"
            >
              <span className="drop-shadow-[0_0_6px_rgba(var(--theme-ui-rgb),calc(0*var(--glow)))] group-hover:drop-shadow-[0_0_8px_rgba(var(--theme-ui-rgb),calc(0.6*var(--glow)))] transition">
                {l.label}
              </span>
              <span className="pointer-events-none absolute -bottom-1 left-0 h-[2px] w-full origin-left scale-x-0 bg-primary shadow-[0_0_8px_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))] transition-transform duration-300 group-hover:scale-x-100" />
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <button className="hidden items-center gap-1 text-sm text-white/60 hover:text-white sm:flex">
            <Globe className="h-4 w-4" /> EN
          </button>
          <button onClick={() => navigate({ to: "/auth" })} className="text-sm font-medium text-white/80 hover:text-white">Log In</button>
          <Button onClick={goStart} className="rounded-full bg-primary px-5 font-semibold text-primary-foreground shadow-[0_0_25px_rgba(var(--theme-ui-rgb),calc(0.55*var(--glow)))] hover:bg-primary/90">
            Get Started
          </Button>
        </div>
      </header>

      {/* Hero */}
      <section className="relative z-10 mx-auto grid w-full max-w-7xl gap-12 px-6 pb-24 pt-10 lg:grid-cols-2 lg:items-center">
        <div>
          <div className="ts-rise mb-5 flex flex-wrap items-center gap-2" style={{ "--d": "60ms" } as CSSProperties}>
            <div className="ts-badge-float inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary shadow-[0_0_18px_rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))]">
              <span className="relative inline-flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-70" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
              </span>
              Free forever plan · Pro from $7.50/mo
            </div>
            <div
              className="ts-badge-float inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs text-primary backdrop-blur"
              style={{ animationDelay: "-2.5s" }}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Built with prop-firm traders
            </div>
          </div>
          <h1 className="text-5xl font-black leading-[1.03] tracking-tight text-white sm:text-6xl lg:text-[4.6rem]">
            {["Stop", "guessing.", "Start"].map((w, i) => (
              <span key={w} className="ts-word" style={{ animationDelay: `${180 + i * 110}ms` }}>
                {w}&nbsp;
              </span>
            ))}
            <br />
            <span className="ts-rotator align-baseline">
              <span
                key={rotator.word}
                className={cn("ts-grad-green ts-rotator-word", rotator.leaving && "leaving")}
              >
                Trading {rotator.word}
              </span>
              <span className="ts-caret" aria-hidden />
            </span>
          </h1>
          <p
            className="ts-rise mt-6 max-w-xl text-base leading-relaxed text-white/60 sm:text-lg"
            style={{ "--d": "620ms" } as CSSProperties}
          >
            Trade Sentinel turns your raw trade history into a brutally honest edge report — which
            setups pay, which sessions bleed you, and which emotion costs you the most money. Log in
            seconds, see the truth in one screen, and hold your own line.
          </p>
          <div className="ts-rise mt-8 flex flex-wrap items-center gap-3" style={{ "--d": "760ms" } as CSSProperties}>
            <Button onClick={goStart} size="lg" className="group ts-cta ts-sheen rounded-full bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90 hover:scale-[1.03] active:scale-[0.98] transition-transform">
              Claim your edge — free <ArrowRight className="ml-1 h-4 w-4 transition-transform duration-300 group-hover:translate-x-1.5" />
            </Button>
            <button onClick={() => smoothTo("features")} className="group rounded-full border border-primary/30 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white/80 backdrop-blur transition hover:border-primary/60 hover:text-white hover:bg-white/10">
              See it in action{" "}
              <span className="inline-block transition-transform duration-300 group-hover:translate-y-0.5">↓</span>
            </button>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/40">
            {["No card to start", "Cancel in one click", "Your data stays yours"].map((t, i) => (
              <span
                key={t}
                className="ts-rise ts-trust inline-flex items-center gap-1.5"
                style={{ "--d": `${880 + i * 110}ms` } as CSSProperties}
              >
                <Check className="h-3.5 w-3.5 text-primary" /> {t}
              </span>
            ))}
          </div>
        </div>




        {/* Visual card */}
        <div
          ref={tiltRef}
          onMouseMove={handleTilt}
          onMouseLeave={resetTilt}
          className="relative animate-scale-in ts-tilt-card"
        >
          <div className="ts-breathe absolute inset-0 -m-6 rounded-3xl bg-gradient-to-br from-primary/25 via-primary/10 to-primary/25 blur-3xl" />
          <div className="ts-beam relative rounded-2xl border border-primary/20 bg-card/90 p-6 shadow-[0_0_60px_rgba(var(--theme-ui-rgb),calc(0.30*var(--glow)))] backdrop-blur overflow-hidden">
            <span className="pointer-events-none absolute right-5 top-5 z-10 inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-primary">
              <span className="ts-blink h-1.5 w-1.5 rounded-full bg-primary" /> Live
            </span>
            <div className="ts-scan" />
            <div className="mb-5 flex items-center justify-between">
              <div className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-red-500/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-yellow-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-primary/80" />
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-widest text-primary/60">Trade Sentinel</span>
            </div>

            <div className="flex items-baseline justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-widest text-white/40">Portfolio Value</div>
                <div className="mt-1 text-4xl font-black tracking-tight text-white tabular-nums">
                  $<span ref={balance.ref}>{fmt(balance.value)}</span>
                </div>
              </div>
            </div>

            {/* chart */}
            <div className="mt-5 h-24 w-full overflow-hidden rounded-lg border border-white/5 bg-black/40">
              <svg viewBox="0 0 400 100" className="h-full w-full" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="lg" x1="0" x2="1">
                    <stop offset="0%" stopColor="var(--theme-ui-accent)" />
                    <stop offset="100%" stopColor="var(--theme-ui-accent)" />
                  </linearGradient>
                  <linearGradient id="lgf" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="var(--theme-ui-accent)" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="var(--theme-ui-accent)" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path className="ts-area-in" d="M0,70 C40,60 70,80 110,55 C150,30 180,60 220,40 C260,20 300,45 340,25 C370,12 390,20 400,15 L400,100 L0,100 Z" fill="url(#lgf)" />
                <path className="ts-draw" d="M0,70 C40,60 70,80 110,55 C150,30 180,60 220,40 C260,20 300,45 340,25 C370,12 390,20 400,15" fill="none" stroke="url(#lg)" strokeWidth="2.5" strokeLinecap="round" />

              </svg>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-white/40">Win Rate</div>
                <div className="mt-1 text-2xl font-extrabold tracking-tight text-primary tabular-nums">
                  <span ref={winRate.ref}>{winRate.value.toFixed(1)}</span>%
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-white/40">Avg R:R</div>
                <div className="mt-1 text-2xl font-extrabold tracking-tight text-primary tabular-nums">
                  <span ref={rr.ref}>{rr.value.toFixed(2)}</span>
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-white/40">Risk</div>
                <div className="mt-1 text-2xl font-extrabold tracking-tight text-primary tabular-nums">1.2%</div>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-primary">
              <Zap className="h-3.5 w-3.5" /> Trading on Track: Strong Momentum
            </div>
          </div>

          {/* floating chips */}
          <div className="ts-float absolute -left-4 top-6 hidden rounded-xl border border-primary/30 bg-background/70 px-3 py-2 shadow-[0_0_25px_rgba(var(--theme-ui-rgb),calc(0.30*var(--glow)))] backdrop-blur sm:block">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-white/40">Today's P&amp;L</div>
            <div className="text-lg font-black text-primary tabular-nums">
              +$<span ref={pnl.ref}>{fmt(pnl.value)}</span>
            </div>
          </div>
          <div className="ts-float-alt absolute -right-3 top-1/3 hidden rounded-xl border border-primary/30 bg-background/70 px-3 py-2 shadow-[0_0_25px_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))] backdrop-blur sm:block">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-white/40">Streak</div>
            <div className="text-lg font-black text-primary">12W</div>
          </div>
          <div className="ts-float absolute -bottom-3 right-6 hidden rounded-xl border border-primary/20 bg-background/70 px-3 py-2 shadow-[0_0_25px_rgba(var(--theme-ui-rgb),calc(0.20*var(--glow)))] backdrop-blur sm:block" style={{ animationDelay: "-3s" }}>
            <div className="text-[10px] font-semibold uppercase tracking-widest text-white/40">Max DD</div>
            <div className="text-lg font-black text-white tabular-nums">
              <span ref={dd.ref}>{dd.value.toFixed(1)}</span>%
            </div>
          </div>
        </div>
      </section>

      {/* Live activity marquee */}
      <section className="relative z-10 mx-auto w-full max-w-7xl px-6 pb-16" data-reveal>
        <div className="relative rounded-2xl border border-primary/15 bg-card/40 backdrop-blur px-4 py-3 overflow-hidden">
          <div className="ts-marquee">
            <div className="ts-marquee-track">
              {[
                ["NQ", "+$482", "Order Block"],
                ["ES", "+$1,240", "FVG Retest"],
                ["MNQ", "+$96", "Liquidity Sweep"],
                ["EURUSD", "+$317", "BOS + Tape"],
                ["BTC", "+$2,105", "H4 Trend Continuation"],
                ["GC", "-$180", "Stop Respected"],
                ["MES", "+$62", "London Session"],
                ["NQ", "+$820", "CHoCH Reversal"],
                ["ES", "+$1,240", "FVG Retest"],
                ["MNQ", "+$96", "Liquidity Sweep"],
                ["EURUSD", "+$317", "BOS + Tape"],
                ["BTC", "+$2,105", "H4 Trend"],
                ["GC", "-$180", "Stop Respected"],
                ["MES", "+$62", "London Session"],
              ].map(([sym, pnl, tag], idx) => {
                const isLoss = pnl.startsWith("-");
                return (
                  <div key={idx} className="flex flex-none items-center gap-3 text-xs">
                    <span className="font-bold tracking-widest text-primary">{sym}</span>
                    <span className={cn("font-black tabular-nums", isLoss ? "text-red-400" : "text-primary drop-shadow-[0_0_8px_rgba(var(--theme-ui-rgb),calc(0.6*var(--glow)))]")}>{pnl}</span>
                    <span className="text-white/50">· {tag}</span>
                    <span className="text-white/20">•</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Proof band */}
      <section className="relative z-10 mx-auto w-full max-w-6xl px-6 pb-24" data-reveal>
        <div className="ts-lift grid gap-px overflow-hidden rounded-2xl border border-primary/15 bg-primary/[0.06] backdrop-blur sm:grid-cols-4">
          {[
            ["1.4M+", "Trades analysed"],
            ["+38%", "Avg. R:R improvement"],
            ["11 min", "Weekly review time"],
            ["4.9/5", "Trader rating"],
          ].map(([v, l], i) => (
            <div key={l} data-reveal style={{ transitionDelay: `${i * 90}ms` }} className="bg-card/60 px-6 py-7 text-center">
              <div className="text-3xl font-black tracking-tight text-primary tabular-nums drop-shadow-[0_0_14px_rgba(var(--theme-ui-rgb),calc(0.45*var(--glow)))] sm:text-4xl">{v}</div>
              <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/45">{l}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="features" className="relative z-10 mx-auto w-full max-w-6xl scroll-mt-24 px-6 pb-24">
        <div className="mb-12 text-center" data-reveal>
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs uppercase tracking-[0.2em] text-primary">The Edge Engine</div>
          <h2 className="mt-4 text-4xl font-black tracking-tight text-white sm:text-5xl">
            Your journal should <span className="ts-grad-green">make you money</span>
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-white/55">
            Most journals just store trades. Trade Sentinel interrogates them — and tells you exactly what to stop doing.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
        {[
          { i: TrendingUp, t: "Edge Analytics", d: "See the exact setups, sessions and instruments that print — and the ones quietly draining your account." },
          { i: Shield, t: "Risk Discipline", d: "Tilt lock, hard R:R limits and rule checks that stop revenge trades before they cost you a week." },
          { i: BarChart3, t: "Deep Insights", d: "Equity curves, psychology tags and a P&L calendar that turns 60 trades into one clear verdict." },
        ].map((f, i) => (
          <div
            key={f.t}
            data-reveal
            style={{ transitionDelay: `${i * 120}ms` }}
            onMouseMove={spotlightMove}
            className="ts-spotlight ts-lift group rounded-2xl border border-primary/10 bg-card/40 p-6 backdrop-blur hover:border-primary/50 hover:shadow-[0_0_50px_rgba(var(--theme-ui-rgb),calc(0.28*var(--glow)))]"
          >
            <div className="grid h-11 w-11 place-items-center rounded-lg bg-gradient-to-br from-primary/30 to-primary/10 transition-transform duration-500 group-hover:rotate-6 group-hover:scale-110 group-hover:shadow-[0_0_25px_rgba(var(--theme-ui-rgb),calc(0.5*var(--glow)))]">
              <f.i className="h-5 w-5 text-primary" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-white transition-colors group-hover:text-primary">{f.t}</h3>
            <p className="mt-2 text-sm text-white/60">{f.d}</p>
          </div>
        ))}
        </div>
      </section>


      {/* How It Works */}
      <section id="how-it-works" className="relative z-10 mx-auto w-full max-w-6xl scroll-mt-24 px-6 pb-24">
        <div className="mb-12 text-center" data-reveal>
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs uppercase tracking-[0.2em] text-primary">How It Works</div>
          <h2 className="mt-4 text-4xl font-black tracking-tight text-white sm:text-5xl">From messy notes to a <span className="ts-grad-green">repeatable edge</span></h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-white/55">Three steps. Ten minutes a week. Compounding forever.</p>
        </div>
        <div className="grid gap-6 md:grid-cols-3">
          {[
            { i: PencilLine, t: "01 · Log it honestly", d: "Entry, exit, screenshot, R:R and how you felt — logged in under 20 seconds, on desktop or phone." },
            { i: LineChart, t: "02 · Find the leak", d: "Analytics rank every setup, session and emotion by real dollars, so your edge stops being a hunch." },
            { i: Brain, t: "03 · Hold the line", d: "Goals, streaks and tilt lock keep you executing the plan on the days your discipline usually breaks." },

          ].map((s, i) => (
            <div
              key={s.t}
              data-reveal
              style={{ transitionDelay: `${i * 140}ms` }}
              onMouseMove={spotlightMove}
              className="ts-spotlight group relative rounded-2xl border border-primary/10 bg-card/80 p-6 backdrop-blur transition-all duration-500 hover:-translate-y-1 hover:border-primary/50 hover:shadow-[0_0_50px_rgba(var(--theme-ui-rgb),calc(0.28*var(--glow)))]"
            >
              <div className="grid h-11 w-11 place-items-center rounded-xl bg-primary/15 shadow-[0_0_20px_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))] transition-transform duration-500 group-hover:-translate-y-1 group-hover:scale-110 group-hover:shadow-[0_0_35px_rgba(var(--theme-ui-rgb),calc(0.6*var(--glow)))]">
                <s.i className="h-5 w-5 text-primary" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-white transition-colors group-hover:text-primary">{s.t}</h3>
              <p className="mt-2 text-sm text-white/60">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Testimonials */}
      <section className="relative z-10 mx-auto w-full max-w-6xl px-6 pb-24">
        <div className="mb-10 text-center" data-reveal>
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs uppercase tracking-[0.2em] text-primary">Trader Verdicts</div>
          <h2 className="mt-4 text-4xl font-black tracking-tight text-white sm:text-5xl">
            The review that matters is <span className="ts-grad-green">your equity curve</span>
          </h2>
        </div>
        <div className="ts-scroll-wrap ts-fade-y grid max-h-[420px] gap-4 overflow-hidden sm:grid-cols-2 lg:grid-cols-3" data-reveal>
          {[0, 1, 2].map((col) => (
            <div key={col} className={cn("ts-scroll-col flex flex-col gap-4", col === 1 && "slow")} style={{ animationDelay: `${col * -6}s` }}>
              {[...TESTIMONIALS.slice(col * 3, col * 3 + 3), ...TESTIMONIALS.slice(col * 3, col * 3 + 3)].map((t, i) => (
                <figure
                  key={i}
                  onMouseMove={spotlightMove}
                  className="ts-spotlight rounded-2xl border border-primary/10 bg-card/60 p-5 backdrop-blur"
                >
                  <div className="mb-3 flex gap-0.5 text-primary">
                    {Array.from({ length: 5 }).map((_, s) => (
                      <Star key={s} className="h-3.5 w-3.5 fill-current drop-shadow-[0_0_6px_rgba(var(--theme-ui-rgb),calc(0.6*var(--glow)))]" />
                    ))}
                  </div>
                  <blockquote className="text-sm leading-relaxed text-white/75">“{t.q}”</blockquote>
                  <figcaption className="mt-4 flex items-center gap-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-full border border-primary/30 bg-primary/10 text-[11px] font-bold text-primary">
                      {t.n.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="text-xs">
                      <span className="block font-semibold text-white/90">{t.n}</span>
                      <span className="block text-white/40">{t.r}</span>
                    </span>
                  </figcaption>
                </figure>
              ))}
            </div>
          ))}
        </div>
      </section>


      {/* Pricing */}
      <section id="pricing" className="relative z-10 mx-auto w-full max-w-6xl scroll-mt-24 px-6 pb-24">
        <div className="mb-12 text-center" data-reveal>
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs uppercase tracking-[0.2em] text-primary">
            Pricing
          </div>
          <h2 className="mt-4 text-4xl font-black tracking-tight text-white sm:text-5xl">
            Cheaper than <span className="ts-grad-green">one bad trade</span>
          </h2>
          <p className="mt-3 text-white/60">7 days free, no card charged today. One click to cancel.</p>
        </div>


        <div className="mx-auto grid max-w-4xl gap-6 sm:grid-cols-2">
          {[
            {
              id: "pro_monthly" as const,
              title: "Pro Monthly",
              price: "10",
              period: "mo",
              subtext: "Then $10/month. Cancel anytime.",
              features: [
                "Unlimited Trade Logs",
                "Advanced AI Analytics",
                "Risk Desk Calculator",
                "Custom Tagging",
              ],
              featured: false,
            },
            {
              id: "pro_yearly" as const,
              title: "Pro Yearly",
              price: "90",
              period: "yr",
              subtext: "Equivalent to $7.50/month, billed annually after trial.",
              features: [
                "Everything in Pro Monthly",
                "Priority Cloud Sync",
                "Early access to beta features",
                "Save $30 vs monthly",
              ],
              featured: true,
            },
          ].map((plan, idx) => {
            const isLoading = checkoutLoading && pendingPlan === plan.id;
            return (
              <div
                key={plan.id}
                data-reveal
                style={{ transitionDelay: `${idx * 160}ms` }}
                onMouseMove={spotlightMove}
                className={cn(
                  "ts-spotlight relative flex flex-col rounded-2xl border p-6 backdrop-blur transition-all duration-500 hover:-translate-y-1 sm:p-7",
                  plan.featured
                    ? "ts-beam border-primary/60 bg-gradient-to-b from-primary/10 via-card/80 to-card/80 shadow-[0_0_50px_-10px_rgba(var(--theme-ui-rgb),calc(0.55*var(--glow)))] hover:shadow-[0_0_70px_-5px_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]"
                    : "border-primary/15 bg-card/70 hover:border-primary/40 hover:shadow-[0_0_40px_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))]",
                )}
              >
                {plan.featured && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full border border-primary/60 bg-primary/20 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-primary shadow-[0_0_20px_rgba(var(--theme-ui-rgb),calc(0.55*var(--glow)))]">
                    <span className="inline-flex items-center gap-1"><Crown className="h-3 w-3" /> Most Popular</span>
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold uppercase tracking-widest text-primary/80">{plan.title}</div>
                  {plan.featured && (
                    <span className="rounded-full border border-primary/50 bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                      Save 25%
                    </span>
                  )}
                </div>

                <div className="mt-4 flex items-end gap-2">
                  {plan.featured && (
                    <span className="pb-2 text-lg font-semibold text-white/40 line-through decoration-red-500/60 tabular-nums">$120</span>
                  )}
                  <span className="text-5xl font-black tracking-tight text-white tabular-nums sm:text-6xl">
                    ${plan.price}
                  </span>
                  <span className="pb-2 text-sm text-white/50">/{plan.period}</span>
                </div>
                <p className="mt-1 text-xs text-white/50">{plan.subtext}</p>

                <ul className="mt-6 space-y-2.5 text-sm">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5 text-white/80">
                      <Check className="mt-0.5 h-4 w-4 flex-none text-primary drop-shadow-[0_0_6px_rgba(var(--theme-ui-rgb),calc(0.6*var(--glow)))]" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>

                <Button
                  onClick={() => startTrial(plan.id)}
                  disabled={isLoading}
                  size="lg"
                  className={cn(
                    "mt-7 h-12 w-full rounded-full font-semibold",
                    plan.featured
                      ? "bg-primary text-primary-foreground shadow-[0_0_30px_rgba(var(--theme-ui-rgb),calc(0.55*var(--glow)))] hover:bg-primary/90"
                      : "bg-white/10 text-white hover:bg-white/15",
                  )}
                >
                  {isLoading ? "Opening checkout…" : "Start 7-Day Free Trial"}
                </Button>
              </div>
            );
          })}
        </div>

        <p className="mt-6 text-center text-xs text-white/40">
          No charge until day 7. Secure checkout powered by Paddle.
        </p>
      </section>

      {/* FAQ */}
      <section id="faq" className="relative z-10 mx-auto w-full max-w-3xl scroll-mt-24 px-6 pb-24">
        {/* Ambient glow */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-20 mx-auto h-64 w-[80%] rounded-full bg-primary/10 blur-3xl" />

        <div className="mb-12 text-center rise-in">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/5 px-3 py-1 text-xs uppercase tracking-[0.2em] text-primary shadow-[0_0_20px_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))]">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
            </span>
            FAQ
          </div>
          <h2 className="mt-5 text-4xl font-black tracking-tight text-white sm:text-5xl">
            Everything you need to <span className="bg-gradient-to-r from-primary via-primary to-primary/70 bg-clip-text text-transparent">know</span>
          </h2>
          <p className="mt-3 text-sm text-white/50">Straight answers. No hype, no fine print.</p>
        </div>

        <Accordion type="single" collapsible className="space-y-3">
          {[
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
          ].map((item, i) => (
            <AccordionItem
              key={i}
              value={`item-${i}`}
              style={{ animationDelay: `${i * 70}ms` }}
              className="group rise-in overflow-hidden rounded-xl border border-primary/15 bg-card/60 px-4 backdrop-blur-xl transition-all duration-500 hover:border-primary/50 hover:bg-card/80 hover:shadow-[0_0_40px_-5px_rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))] hover:-translate-y-0.5 data-[state=open]:border-primary/60 data-[state=open]:bg-card/90 data-[state=open]:shadow-[0_0_50px_-5px_rgba(var(--theme-ui-rgb),calc(0.4*var(--glow)))]"
            >
              <AccordionTrigger className="text-left font-semibold text-white hover:no-underline group-hover:text-primary transition-colors [&[data-state=open]]:text-primary">
                {item.q}
              </AccordionTrigger>
              <AccordionContent className="text-white/70 leading-relaxed">
                {item.a}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      {/* Closing CTA */}
      <section className="relative z-10 mx-auto w-full max-w-5xl px-6 pb-24" data-reveal>
        <div
          onMouseMove={spotlightMove}
          className="ts-spotlight ts-beam relative overflow-hidden rounded-3xl border border-primary/25 bg-gradient-to-b from-primary/[0.12] via-card/70 to-card/70 px-6 py-14 text-center backdrop-blur"
        >
          <div className="ts-breathe pointer-events-none absolute left-1/2 top-full h-72 w-[70%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/25 blur-3xl" />
          <h2 className="relative text-3xl font-black tracking-tight text-white sm:text-5xl">
            Your next 100 trades <span className="ts-grad-green">deserve better</span>
          </h2>
          <p className="relative mx-auto mt-4 max-w-xl text-sm text-white/60 sm:text-base">
            Log them properly and let the data tell you what to keep. Start free in under a minute — no card, no setup call, no fluff.
          </p>
          <div className="relative mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button onClick={goStart} size="lg" className="group ts-cta rounded-full bg-primary px-7 font-semibold text-primary-foreground hover:bg-primary/90 hover:scale-[1.03] transition-transform">
              Start free now <ArrowRight className="ml-1 h-4 w-4 transition group-hover:translate-x-1" />
            </Button>
            <button onClick={() => smoothTo("pricing")} className="rounded-full border border-primary/30 bg-white/5 px-6 py-3 text-sm font-semibold text-white/80 backdrop-blur transition hover:border-primary/60 hover:text-white">
              Compare plans
            </button>
          </div>
        </div>
      </section>


      <footer className="relative z-10 border-t border-primary/10 py-8 text-center text-xs text-foreground/40 space-y-3">
        <div className="flex flex-wrap justify-center gap-x-5 gap-y-2">
          <Link to="/terms" className="hover:text-primary transition-colors">Terms of Service</Link>
          <Link to="/privacy" className="hover:text-primary transition-colors">Privacy Notice</Link>
          <Link to="/refunds" className="hover:text-primary transition-colors">Refund Policy</Link>
        </div>
        <div className="mx-auto max-w-2xl rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-primary/90">
          <strong>Disclaimer:</strong> Trade Sentinel is an analytical trading journal and educational
          software tool. We do not provide financial advice, investment advice, trading signals, or
          broker services. Trading financial markets involves high risk, and users are solely
          responsible for their trading decisions.
        </div>
        <div>© {new Date().getFullYear()} Sentinel Ltd. Trade Sentinel — trade with an edge.</div>
        <div className="text-[10px] text-white/30">
          Sentinel Ltd., 123 Business Street, Suite 100, London, EC1A 1BB, United Kingdom. Our order
          process is conducted by our online reseller Paddle.com, the Merchant of Record for all our
          orders.
        </div>
      </footer>
    </div>
  );
}
