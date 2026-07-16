import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowRight, Play, Zap, TrendingUp, Shield, BarChart3, Sparkles, Globe } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Sydview — Trade Smarter, Not Harder" },
      { name: "description", content: "The all-in-one trading journal that tracks your psychology, reveals your edge, and helps you become a consistently profitable trader." },
      { property: "og:title", content: "Sydview — Trade Smarter, Not Harder" },
      { property: "og:description", content: "Premium trading journal & analytics for disciplined traders." },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#07070a] text-foreground">
      {/* ambient glows */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/2 h-[600px] w-[900px] -translate-x-1/2 rounded-full opacity-40 blur-3xl"
          style={{ background: "radial-gradient(closest-side, rgba(120,80,255,0.35), transparent 70%)" }} />
        <div className="absolute top-1/3 -right-40 h-[500px] w-[500px] rounded-full opacity-30 blur-3xl"
          style={{ background: "radial-gradient(closest-side, rgba(0,255,180,0.35), transparent 70%)" }} />
        <div className="absolute bottom-0 -left-40 h-[500px] w-[500px] rounded-full opacity-20 blur-3xl"
          style={{ background: "radial-gradient(closest-side, rgba(80,140,255,0.35), transparent 70%)" }} />
      </div>

      {/* Nav */}
      <header className="relative z-20 mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-md bg-gradient-to-br from-fuchsia-500 to-indigo-500 shadow-[0_0_20px_rgba(180,80,255,0.6)]">
            <Zap className="h-4 w-4 text-white" />
          </div>
          <span className="text-lg font-extrabold tracking-tight text-white">Sydview</span>
        </div>
        <nav className="hidden items-center gap-8 md:flex">
          {["Features", "How It Works", "Pricing", "FAQ"].map((l) => (
            <a key={l} href={`#${l.toLowerCase().replace(/\s+/g, "-")}`} className="text-sm text-white/70 transition hover:text-white">{l}</a>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <button className="hidden items-center gap-1 text-sm text-white/60 hover:text-white sm:flex">
            <Globe className="h-4 w-4" /> EN
          </button>
          <Link to="/auth" className="text-sm font-medium text-white/80 hover:text-white">Log In</Link>
          <Link to="/auth">
            <Button className="rounded-full bg-gradient-to-r from-fuchsia-500 to-indigo-500 px-5 font-semibold text-white shadow-[0_0_25px_rgba(180,80,255,0.5)] hover:opacity-95">
              Get Started
            </Button>
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="relative z-10 mx-auto grid w-full max-w-7xl gap-12 px-6 pb-24 pt-16 lg:grid-cols-2 lg:items-center">
        <div>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/70 backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 text-fuchsia-400" /> Built for serious traders
          </div>
          <h1 className="text-5xl font-black leading-[1.05] tracking-tight text-white sm:text-6xl lg:text-7xl">
            Trade Smarter,
            <br />
            <span className="bg-gradient-to-r from-indigo-400 via-fuchsia-400 to-emerald-300 bg-clip-text text-transparent">
              Not Harder
            </span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-white/60 sm:text-lg">
            The all-in-one trading journal that tracks your psychology, reveals your edge with powerful insights, and helps you become a consistently profitable trader.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/auth">
              <Button size="lg" className="group rounded-full bg-gradient-to-r from-indigo-500 to-fuchsia-500 px-6 font-semibold text-white shadow-[0_0_35px_rgba(140,90,255,0.55)] hover:opacity-95">
                Start Free Trial <ArrowRight className="ml-1 h-4 w-4 transition group-hover:translate-x-0.5" />
              </Button>
            </Link>
            <button className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-6 py-2.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/10">
              <Play className="h-4 w-4" /> Watch Demo
            </button>
          </div>
        </div>

        {/* Visual card */}
        <div className="relative">
          <div className="absolute inset-0 -m-6 rounded-3xl bg-gradient-to-br from-indigo-500/20 via-fuchsia-500/10 to-emerald-400/20 blur-2xl" />
          <div className="relative rounded-2xl border border-white/10 bg-[#0b0b12]/90 p-6 shadow-[0_0_60px_rgba(120,80,255,0.25)] backdrop-blur">
            {/* window dots */}
            <div className="mb-5 flex items-center justify-between">
              <div className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-red-500/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-yellow-400/80" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-widest text-white/40">Sydview Pro</span>
            </div>

            <div className="flex items-baseline justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-widest text-white/40">Portfolio Value</div>
                <div className="mt-1 text-4xl font-black tracking-tight text-white">$247,890</div>
              </div>
            </div>

            {/* fake chart */}
            <div className="mt-5 h-24 w-full overflow-hidden rounded-lg border border-white/5 bg-black/30">
              <svg viewBox="0 0 400 100" className="h-full w-full" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="lg" x1="0" x2="1">
                    <stop offset="0%" stopColor="#22d3ee" />
                    <stop offset="100%" stopColor="#a78bfa" />
                  </linearGradient>
                  <linearGradient id="lgf" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#a78bfa" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d="M0,70 C40,60 70,80 110,55 C150,30 180,60 220,40 C260,20 300,45 340,25 C370,12 390,20 400,15 L400,100 L0,100 Z" fill="url(#lgf)" />
                <path d="M0,70 C40,60 70,80 110,55 C150,30 180,60 220,40 C260,20 300,45 340,25 C370,12 390,20 400,15" fill="none" stroke="url(#lg)" strokeWidth="2.5" />
              </svg>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-4">
              {[
                { l: "Win Rate", v: "78.3%", c: "text-emerald-300" },
                { l: "Sharpe", v: "2.87", c: "text-indigo-300" },
                { l: "Risk", v: "1.2%", c: "text-fuchsia-300" },
              ].map((s) => (
                <div key={s.l}>
                  <div className="text-[11px] font-semibold uppercase tracking-widest text-white/40">{s.l}</div>
                  <div className={`mt-1 text-2xl font-extrabold tracking-tight ${s.c}`}>{s.v}</div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex items-center gap-2 rounded-lg border border-emerald-400/20 bg-emerald-400/5 px-3 py-2 text-xs text-emerald-200">
              <Zap className="h-3.5 w-3.5" /> Trading on Track: Strong Momentum
            </div>
          </div>

          {/* floating chips */}
          <div className="absolute -left-4 top-6 hidden rounded-xl border border-emerald-400/30 bg-black/70 px-3 py-2 shadow-[0_0_25px_rgba(0,255,180,0.25)] backdrop-blur sm:block">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-white/40">Today's P&amp;L</div>
            <div className="text-lg font-black text-emerald-300">+$4,280</div>
          </div>
          <div className="absolute -right-3 top-1/3 hidden rounded-xl border border-fuchsia-400/30 bg-black/70 px-3 py-2 shadow-[0_0_25px_rgba(200,80,255,0.25)] backdrop-blur sm:block">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-white/40">Streak</div>
            <div className="text-lg font-black text-fuchsia-300">12W</div>
          </div>
          <div className="absolute -bottom-3 right-6 hidden rounded-xl border border-indigo-400/30 bg-black/70 px-3 py-2 shadow-[0_0_25px_rgba(120,120,255,0.25)] backdrop-blur sm:block">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-white/40">Max DD</div>
            <div className="text-lg font-black text-indigo-300">3.2%</div>
          </div>
        </div>
      </section>

      {/* Features strip */}
      <section id="features" className="relative z-10 mx-auto grid w-full max-w-6xl gap-4 px-6 pb-24 sm:grid-cols-3">
        {[
          { i: TrendingUp, t: "Edge Analytics", d: "Uncover which setups and sessions actually make you money." },
          { i: Shield, t: "Risk Discipline", d: "Enforce your rules with tilt lock, R:R tracking, and journaling." },
          { i: BarChart3, t: "Deep Insights", d: "Psychology tags, equity curves, and calendar-based performance." },
        ].map((f) => (
          <div key={f.t} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-gradient-to-br from-indigo-500/30 to-fuchsia-500/30">
              <f.i className="h-5 w-5 text-white" />
            </div>
            <h3 className="mt-4 text-lg font-bold text-white">{f.t}</h3>
            <p className="mt-2 text-sm text-white/60">{f.d}</p>
          </div>
        ))}
      </section>

      <footer className="relative z-10 border-t border-white/5 py-8 text-center text-xs text-white/40">
        © {new Date().getFullYear()} Sydview. Trade with an edge.
      </footer>
    </div>
  );
}
