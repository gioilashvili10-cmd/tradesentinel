import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowRight, Zap, TrendingUp, Shield, BarChart3, Sparkles, Globe, ShieldCheck, Check, PencilLine, LineChart, Brain } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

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

/* ---------- Animated counter hook ---------- */
function useCountUp(target: number, duration = 1500, decimals = 0) {
  const [value, setValue] = useState(0);
  useEffect(() => {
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
  }, [target, duration]);
  return decimals === 0 ? Math.round(value) : Number(value.toFixed(decimals));
}

function fmt(n: number, decimals = 0) {
  return n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/* ---------- Smooth scroll helper ---------- */
function smoothTo(id: string) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function Landing() {
  const balance = useCountUp(247890, 1500);
  const pnl = useCountUp(4280, 1500);
  const winRate = useCountUp(78.3, 1500, 1);
  const rr = useCountUp(2.87, 1500, 2);
  const dd = useCountUp(3.2, 1500, 1);

  /* Cursor-follow aura */
  const heroRef = useRef<HTMLDivElement>(null);
  const [aura, setAura] = useState({ x: 50, y: 30 });
  useEffect(() => {
    const el = heroRef.current;
    if (!el) return;
    const onMove = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      setAura({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
    };
    el.addEventListener("mousemove", onMove);
    return () => el.removeEventListener("mousemove", onMove);
  }, []);

  const navLinks: { label: string; id: string }[] = [
    { label: "Features", id: "features" },
    { label: "How It Works", id: "how-it-works" },
    { label: "Pricing", id: "pricing" },
    { label: "FAQ", id: "faq" },
  ];

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#07090c] text-foreground">
      {/* Nav */}
      <header className="sticky top-0 z-30 mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-5 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-md bg-gradient-to-br from-emerald-400 to-green-600 shadow-[0_0_20px_rgba(34,197,94,0.6)]">
            <ShieldCheck className="h-4 w-4 text-black" />
          </div>
          <span className="text-lg font-extrabold tracking-tight text-white">Trade Sentinel</span>
        </div>
        <nav className="hidden items-center gap-8 md:flex">
          {navLinks.map((l) => (
            <button
              key={l.id}
              onClick={() => smoothTo(l.id)}
              className="group relative text-sm text-white/70 transition hover:text-emerald-300"
            >
              <span className="drop-shadow-[0_0_6px_rgba(34,197,94,0)] group-hover:drop-shadow-[0_0_8px_rgba(34,197,94,0.6)] transition">
                {l.label}
              </span>
              <span className="pointer-events-none absolute -bottom-1 left-0 h-[2px] w-full origin-left scale-x-0 bg-emerald-400 shadow-[0_0_8px_rgba(34,197,94,0.7)] transition-transform duration-300 group-hover:scale-x-100" />
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <button className="hidden items-center gap-1 text-sm text-white/60 hover:text-white sm:flex">
            <Globe className="h-4 w-4" /> EN
          </button>
          <Link to="/auth" className="text-sm font-medium text-white/80 hover:text-white">Log In</Link>
          <Link to="/auth">
            <Button className="rounded-full bg-emerald-400 px-5 font-semibold text-black shadow-[0_0_25px_rgba(34,197,94,0.55)] hover:bg-emerald-300">
              Get Started
            </Button>
          </Link>
        </div>
      </header>

      {/* Hero */}
      <div ref={heroRef} className="relative">
        {/* ambient neon-green glows + cursor aura */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-40 left-1/2 h-[600px] w-[900px] -translate-x-1/2 rounded-full opacity-40 blur-3xl"
            style={{ background: "radial-gradient(closest-side, rgba(34,197,94,0.35), transparent 70%)" }} />
          <div
            className="absolute h-[500px] w-[500px] rounded-full opacity-40 blur-3xl transition-[left,top] duration-500 ease-out"
            style={{
              left: `calc(${aura.x}% - 250px)`,
              top: `calc(${aura.y}% - 250px)`,
              background: "radial-gradient(closest-side, rgba(16,185,129,0.35), transparent 70%)",
            }}
          />
        </div>

        <section className="relative z-10 mx-auto grid w-full max-w-7xl gap-12 px-6 pb-24 pt-10 lg:grid-cols-2 lg:items-center">
          <div className="animate-fade-in">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-3 py-1 text-xs text-emerald-200 backdrop-blur">
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" /> Built for serious traders
            </div>
            <h1 className="text-5xl font-black leading-[1.05] tracking-tight text-white sm:text-6xl lg:text-7xl">
              Trade Smarter,
              <br />
              <span className="bg-gradient-to-r from-emerald-300 via-green-400 to-emerald-500 bg-clip-text text-transparent">
                Trade Disciplined
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-white/60 sm:text-lg">
              Trade Sentinel is the all-in-one trading journal that tracks your psychology, reveals your edge with powerful insights, and helps you become a consistently profitable trader.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/auth">
                <Button size="lg" className="group rounded-full bg-emerald-400 px-6 font-semibold text-black shadow-[0_0_35px_rgba(34,197,94,0.55)] hover:bg-emerald-300">
                  Start Free Trial <ArrowRight className="ml-1 h-4 w-4 transition group-hover:translate-x-0.5" />
                </Button>
              </Link>
            </div>
          </div>

          {/* Visual card */}
          <div className="relative animate-scale-in">
            <div className="absolute inset-0 -m-6 rounded-3xl bg-gradient-to-br from-emerald-500/20 via-green-500/10 to-emerald-400/20 blur-2xl" />
            <div className="relative rounded-2xl border border-emerald-400/10 bg-[#0b0f13]/90 p-6 shadow-[0_0_60px_rgba(34,197,94,0.20)] backdrop-blur">
              <div className="mb-5 flex items-center justify-between">
                <div className="flex gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-yellow-400/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                </div>
                <span className="text-[11px] font-semibold uppercase tracking-widest text-emerald-300/60">Trade Sentinel</span>
              </div>

              <div className="flex items-baseline justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-widest text-white/40">Portfolio Value</div>
                  <div className="mt-1 text-4xl font-black tracking-tight text-white tabular-nums">${fmt(balance)}</div>
                </div>
              </div>

              {/* chart */}
              <div className="mt-5 h-24 w-full overflow-hidden rounded-lg border border-white/5 bg-black/40">
                <svg viewBox="0 0 400 100" className="h-full w-full" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="lg" x1="0" x2="1">
                      <stop offset="0%" stopColor="#34d399" />
                      <stop offset="100%" stopColor="#22c55e" />
                    </linearGradient>
                    <linearGradient id="lgf" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="#22c55e" stopOpacity="0.35" />
                      <stop offset="100%" stopColor="#22c55e" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d="M0,70 C40,60 70,80 110,55 C150,30 180,60 220,40 C260,20 300,45 340,25 C370,12 390,20 400,15 L400,100 L0,100 Z" fill="url(#lgf)" />
                  <path d="M0,70 C40,60 70,80 110,55 C150,30 180,60 220,40 C260,20 300,45 340,25 C370,12 390,20 400,15" fill="none" stroke="url(#lg)" strokeWidth="2.5" />
                </svg>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-widest text-white/40">Win Rate</div>
                  <div className="mt-1 text-2xl font-extrabold tracking-tight text-emerald-300 tabular-nums">{winRate.toFixed(1)}%</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-widest text-white/40">Avg R:R</div>
                  <div className="mt-1 text-2xl font-extrabold tracking-tight text-emerald-300 tabular-nums">{rr.toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-widest text-white/40">Risk</div>
                  <div className="mt-1 text-2xl font-extrabold tracking-tight text-emerald-300 tabular-nums">1.2%</div>
                </div>
              </div>

              <div className="mt-5 flex items-center gap-2 rounded-lg border border-emerald-400/20 bg-emerald-400/5 px-3 py-2 text-xs text-emerald-200">
                <Zap className="h-3.5 w-3.5" /> Trading on Track: Strong Momentum
              </div>
            </div>

            {/* floating chips */}
            <div className="absolute -left-4 top-6 hidden rounded-xl border border-emerald-400/30 bg-black/70 px-3 py-2 shadow-[0_0_25px_rgba(34,197,94,0.30)] backdrop-blur sm:block">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-white/40">Today's P&amp;L</div>
              <div className="text-lg font-black text-emerald-300 tabular-nums">+${fmt(pnl)}</div>
            </div>
            <div className="absolute -right-3 top-1/3 hidden rounded-xl border border-emerald-400/30 bg-black/70 px-3 py-2 shadow-[0_0_25px_rgba(34,197,94,0.25)] backdrop-blur sm:block">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-white/40">Streak</div>
              <div className="text-lg font-black text-emerald-300">12W</div>
            </div>
            <div className="absolute -bottom-3 right-6 hidden rounded-xl border border-emerald-400/20 bg-black/70 px-3 py-2 shadow-[0_0_25px_rgba(34,197,94,0.20)] backdrop-blur sm:block">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-white/40">Max DD</div>
              <div className="text-lg font-black text-white tabular-nums">{dd.toFixed(1)}%</div>
            </div>
          </div>
        </section>
      </div>

      {/* Features */}
      <section id="features" className="relative z-10 mx-auto grid w-full max-w-6xl scroll-mt-24 gap-4 px-6 pb-24 sm:grid-cols-3">
        {[
          { i: TrendingUp, t: "Edge Analytics", d: "Uncover which setups and sessions actually make you money." },
          { i: Shield, t: "Risk Discipline", d: "Enforce your rules with tilt lock, R:R tracking, and journaling." },
          { i: BarChart3, t: "Deep Insights", d: "Psychology tags, equity curves, and calendar-based performance." },
        ].map((f) => (
          <div key={f.t} className="rounded-2xl border border-emerald-400/10 bg-white/[0.03] p-6 backdrop-blur transition hover:border-emerald-400/40 hover:shadow-[0_0_30px_rgba(34,197,94,0.15)]">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-gradient-to-br from-emerald-500/30 to-green-600/30">
              <f.i className="h-5 w-5 text-emerald-300" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-white">{f.t}</h3>
            <p className="mt-2 text-sm text-white/60">{f.d}</p>
          </div>
        ))}
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="relative z-10 mx-auto w-full max-w-6xl scroll-mt-24 px-6 pb-24">
        <div className="mb-12 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-3 py-1 text-xs text-emerald-200">How It Works</div>
          <h2 className="mt-4 text-4xl font-black tracking-tight text-white sm:text-5xl">Three steps to a disciplined edge</h2>
        </div>
        <div className="grid gap-6 md:grid-cols-3">
          {[
            { i: PencilLine, t: "1. Log Every Trade", d: "Capture setups, screenshots, R:R, and psychology tags in seconds." },
            { i: LineChart, t: "2. Reveal Your Edge", d: "Deep analytics surface your best setups, sessions, and mistakes." },
            { i: Brain, t: "3. Master Discipline", d: "Enforce rules, track streaks, and compound consistency over time." },
          ].map((s) => (
            <div key={s.t} className="relative rounded-2xl border border-emerald-400/10 bg-[#0b0f13]/80 p-6 backdrop-blur transition hover:border-emerald-400/40 hover:shadow-[0_0_40px_rgba(34,197,94,0.2)]">
              <div className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-400/15 shadow-[0_0_20px_rgba(34,197,94,0.25)]">
                <s.i className="h-5 w-5 text-emerald-300" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-white">{s.t}</h3>
              <p className="mt-2 text-sm text-white/60">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="relative z-10 mx-auto w-full max-w-6xl scroll-mt-24 px-6 pb-24">
        <div className="mb-12 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-3 py-1 text-xs text-emerald-200">Pricing</div>
          <h2 className="mt-4 text-4xl font-black tracking-tight text-white sm:text-5xl">Plans that scale with your edge</h2>
        </div>
        <div className="grid gap-6 md:grid-cols-3">
          {[
            { name: "Free", price: "$0", tag: "Get started", features: ["Log up to 30 trades / mo", "Basic analytics", "1 account"], highlight: false },
            { name: "Pro", price: "$19", tag: "Most popular", features: ["Unlimited trades", "Advanced analytics & tags", "Unlimited accounts", "Discord export"], highlight: true },
            { name: "Team", price: "$49", tag: "For prop firms", features: ["Everything in Pro", "Team dashboards", "Risk enforcement", "Priority support"], highlight: false },
          ].map((p) => (
            <div
              key={p.name}
              className={`relative rounded-2xl border p-6 backdrop-blur transition ${
                p.highlight
                  ? "border-emerald-400/60 bg-emerald-400/[0.06] shadow-[0_0_50px_rgba(34,197,94,0.25)]"
                  : "border-emerald-400/10 bg-[#0b0f13]/80 hover:border-emerald-400/30"
              }`}
            >
              {p.highlight && (
                <span className="absolute -top-3 left-6 rounded-full bg-emerald-400 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-black shadow-[0_0_20px_rgba(34,197,94,0.6)]">
                  {p.tag}
                </span>
              )}
              <div className="text-sm font-semibold uppercase tracking-widest text-emerald-300/80">{p.name}</div>
              <div className="mt-3 flex items-baseline gap-1">
                <span className="text-5xl font-black tracking-tight text-white">{p.price}</span>
                <span className="text-sm text-white/50">/mo</span>
              </div>
              <ul className="mt-6 space-y-2.5">
                {p.features.map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm text-white/75">
                    <Check className="h-4 w-4 text-emerald-400" /> {f}
                  </li>
                ))}
              </ul>
              <Link to="/auth" className="mt-6 block">
                <Button
                  className={`w-full rounded-full font-semibold ${
                    p.highlight
                      ? "bg-emerald-400 text-black shadow-[0_0_25px_rgba(34,197,94,0.55)] hover:bg-emerald-300"
                      : "bg-white/5 text-white hover:bg-white/10"
                  }`}
                >
                  Choose {p.name}
                </Button>
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="relative z-10 mx-auto w-full max-w-3xl scroll-mt-24 px-6 pb-24">
        <div className="mb-10 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-3 py-1 text-xs text-emerald-200">FAQ</div>
          <h2 className="mt-4 text-4xl font-black tracking-tight text-white sm:text-5xl">Common questions</h2>
        </div>
        <Accordion type="single" collapsible className="space-y-3">
          {[
            { q: "Is Trade Sentinel free to start?", a: "Yes. The Free plan lets you log up to 30 trades per month with basic analytics — no credit card required." },
            { q: "Which markets does it support?", a: "Futures, forex, stocks, options, and crypto. Log any instrument with custom sizing and R:R tracking." },
            { q: "Can I import my broker history?", a: "CSV import is supported on Pro. Automatic broker sync is on the roadmap." },
            { q: "Is my data private?", a: "Absolutely. Your trades are encrypted at rest, isolated per account, and never shared." },
            { q: "Can I cancel anytime?", a: "Yes — cancel with one click. You keep access until the end of the billing period." },
          ].map((item, i) => (
            <AccordionItem
              key={i}
              value={`item-${i}`}
              className="overflow-hidden rounded-xl border border-emerald-400/15 bg-[#0b0f13]/80 px-4 backdrop-blur transition hover:border-emerald-400/40 hover:shadow-[0_0_25px_rgba(34,197,94,0.15)]"
            >
              <AccordionTrigger className="text-left text-white hover:no-underline">{item.q}</AccordionTrigger>
              <AccordionContent className="text-white/65">{item.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      <footer className="relative z-10 border-t border-emerald-400/10 py-8 text-center text-xs text-white/40">
        © {new Date().getFullYear()} Trade Sentinel. Trade with an edge.
      </footer>
    </div>
  );
}
