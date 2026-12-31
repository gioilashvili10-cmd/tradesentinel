import { PRICES, money } from "@/lib/billing";
import { ArrowRight, Check, Clock, ListChecks, Lock, Palette, Rewind, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const CSS = `
@keyframes tsd-rise{from{opacity:0;transform:translateY(0.625rem)}to{opacity:1;transform:none}}
@keyframes tsd-glow{0%,100%{opacity:.55}50%{opacity:.9}}
.tsd-in{opacity:0;animation:tsd-rise .55s cubic-bezier(.2,.8,.2,1) forwards}
.tsd-glow{animation:tsd-glow 5s ease-in-out infinite}
.tsd-tile{transition:border-color .2s,background .2s,transform .2s}
.tsd-tile:hover{border-color:rgba(255,255,255,.2);background:rgba(255,255,255,.055);transform:translateY(-1px)}
/* this popup is always dark: the light theme's !important text and wash overrides must not reach inside it.
   (they live in cascade layers, so only an earlier layer can win against them) */
@layer theme{
html .tsd :is(h2,p,span,li,div,button,svg){color:#fff!important}
html .tsd [class~="text-white/45"]{color:rgba(255,255,255,.45)!important}
html .tsd [class~="text-white/50"]{color:rgba(255,255,255,.50)!important}
html .tsd [class~="text-white/55"]{color:rgba(255,255,255,.55)!important}
html .tsd [class~="text-white/60"]{color:rgba(255,255,255,.60)!important}
html .tsd [class~="text-white/75"]{color:rgba(255,255,255,.75)!important}
html .tsd [class~="text-white/80"]{color:rgba(255,255,255,.80)!important}
html .tsd [class~="text-white/90"]{color:rgba(255,255,255,.90)!important}
html .tsd [class*="bg-white/"]:not(.tsd-cta){background-color:rgba(255,255,255,.045)!important}
html .tsd [class*="border-white/"]{border-color:rgba(255,255,255,.12)!important}
html .tsd .tsd-cta{background-color:#fff!important}
html .tsd .tsd-cta,html .tsd .tsd-cta *{color:#000!important}
}
@media (max-height:44rem) and (min-width:700px){
.tsd{max-width:40rem}
.tsd-body{padding:1.125rem 1.5rem}
.tsd-title{margin-top:.625rem;font-size:1.375rem}
.tsd-title br{display:none}
.tsd-desc{margin-top:.375rem;max-width:none}
.tsd-days{margin-top:.75rem}
.tsd-features{margin-top:.75rem;grid-template-columns:repeat(4,1fr)}
.tsd-plans{margin-top:.875rem;grid-template-columns:1.25fr 1fr}
.tsd-cta{margin-top:.875rem;height:2.5rem}
.tsd-alt{margin-top:.5rem}
}
@media (prefers-reduced-motion:reduce){.tsd-in{animation:none;opacity:1}.tsd-glow{animation:none}.tsd-tile{transition:none}}
`;

const FEATURES = [
  { icon: Rewind, title: "Replay backtesting", sub: "Real markets, candle by candle" },
  { icon: ListChecks, title: "Discipline checklist", sub: "Your rules, every trade" },
  { icon: Clock, title: "Session breakdown", sub: "Asia, London, New York" },
  { icon: Palette, title: "Appearance studio", sub: "Colours, fonts, saved looks" },
];

const frame =
  "tsd max-w-[28.75rem] gap-0 overflow-x-hidden rounded-[1.875rem] border border-white/[0.09] bg-[#09090b] p-0 shadow-[0_3.75rem_10rem_-2.5rem_rgba(0,0,0,1),inset_0_1px_0_rgba(255,255,255,0.06)] [&>button]:text-white/50";

function Glow() {
  return (
    <>
      <style>{CSS}</style>
      <div aria-hidden className="tsd-glow pointer-events-none absolute inset-x-0 top-0 h-56" style={{ background: "radial-gradient(70% 100% at 50% 0%, rgba(255,255,255,0.10), transparent 72%)" }} />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.45), transparent)" }} />
    </>
  );
}

/** Shown once, right after the account is created: the card-less Realm+ trial has started. */
export function WelcomeTrialDialog({ open, onClose, endDate, onPlans }: { open: boolean; onClose: () => void; endDate: string | null; onPlans: () => void }) {
  const end = endDate ? new Date(endDate).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "day 7";
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={frame}>
        <Glow />
        <div className="tsd-body relative px-7 pb-7 pt-9 text-center sm:px-9">
          <div className="tsd-in mx-auto inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-[0.65625rem] font-medium uppercase tracking-[0.24em] text-white/80" style={{ animationDelay: "0ms" }}>
            <Sparkles className="h-3 w-3" /> Realm+ trial · No card
          </div>
          <DialogTitle className="tsd-in tsd-title mt-5 text-[1.75rem] font-semibold leading-[1.12] tracking-[-0.025em] text-white" style={{ animationDelay: "70ms" }}>
            Your free Realm+ trial<br />has started
          </DialogTitle>
          <DialogDescription className="tsd-in tsd-desc mx-auto mt-3 max-w-[20.625rem] text-[0.8125rem] leading-relaxed text-white/55" style={{ animationDelay: "130ms" }}>
            Everything is unlocked until <span className="font-medium text-white/90">{end}</span>. Nothing is charged and no card is on file.
          </DialogDescription>

          <div className="tsd-in tsd-days mt-6 flex items-center justify-center gap-1.5" style={{ animationDelay: "190ms" }} aria-hidden>
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i} className="h-1.5 rounded-full" style={{ width: i === 0 ? 30 : 22, background: i === 0 ? "#fff" : "rgba(255,255,255,0.16)" }} />
            ))}
          </div>

          <div className="tsd-features mt-6 grid grid-cols-2 gap-2.5 text-left">
            {FEATURES.map((f, i) => (
              <div key={f.title} className="tsd-in tsd-tile rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5" style={{ animationDelay: `${250 + i * 60}ms` }}>
                <f.icon className="h-[1.125rem] w-[1.125rem] text-white/80" strokeWidth={1.7} />
                <div className="mt-2.5 text-[0.8125rem] font-medium leading-tight text-white">{f.title}</div>
                <div className="mt-1 text-[0.71875rem] leading-snug text-white/45">{f.sub}</div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="tsd-in tsd-cta mt-7 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[0.875rem] font-semibold text-black transition-[background-color,transform] duration-200 hover:bg-white/90 active:scale-[0.985]"
            style={{ animationDelay: "520ms" }}
          >
            Start exploring <ArrowRight className="h-4 w-4" />
          </button>
          <button type="button" onClick={onPlans} className="tsd-in tsd-alt mt-3 text-[0.78125rem] text-white/45 underline decoration-white/15 underline-offset-4 transition-colors hover:text-white/80" style={{ animationDelay: "560ms" }}>
            See Realm+ plans
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Shown once when that trial is over: continue with Realm+, or stay on the free plan. */
export function TrialEndedDialog({ open, onContinue, onStayFree }: { open: boolean; onContinue: () => void; onStayFree: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onStayFree(); }}>
      <DialogContent className={frame}>
        <Glow />
        <div className="tsd-body relative px-7 pb-7 pt-9 text-center sm:px-9">
          <div className="tsd-in mx-auto inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-[0.65625rem] font-medium uppercase tracking-[0.24em] text-white/80">
            <Clock className="h-3 w-3" /> Trial ended
          </div>
          <DialogTitle className="tsd-in tsd-title mt-5 text-[1.75rem] font-semibold leading-[1.12] tracking-[-0.025em] text-white" style={{ animationDelay: "70ms" }}>
            Keep Realm+, or stay free
          </DialogTitle>
          <DialogDescription className="tsd-in tsd-desc mx-auto mt-3 max-w-[20.625rem] text-[0.8125rem] leading-relaxed text-white/55" style={{ animationDelay: "130ms" }}>
            Your free trial is over. Your Realm and all your data stay either way.
          </DialogDescription>

          <div className="tsd-plans mt-6 grid gap-2.5 text-left">
            <div className="tsd-in rounded-2xl border border-white/20 bg-white/[0.06] p-4" style={{ animationDelay: "190ms" }}>
              <div className="flex items-baseline justify-between">
                <span className="text-[0.84375rem] font-semibold text-white">Realm+</span>
                <span className="text-[0.78125rem] text-white/60"><span className="font-semibold text-white">{money(PRICES.monthly)}</span> / month</span>
              </div>
              <ul className="mt-3 grid gap-1.5">
                {FEATURES.map((f) => (
                  <li key={f.title} className="flex items-center gap-2 text-[0.78125rem] text-white/75"><Check className="h-3.5 w-3.5 text-white" />{f.title}</li>
                ))}
              </ul>
            </div>
            <div className="tsd-in rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4" style={{ animationDelay: "250ms" }}>
              <div className="flex items-baseline justify-between">
                <span className="text-[0.84375rem] font-semibold text-white">Free</span>
                <span className="text-[0.78125rem] text-white/45">forever</span>
              </div>
              <p className="mt-2 text-[0.78125rem] leading-snug text-white/50">Realm, analytics, calendar, reviews and share cards. Backtesting, discipline, session breakdown and appearance are locked <Lock className="-mt-0.5 inline h-3 w-3" />.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onContinue}
            className="tsd-in tsd-cta mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[0.875rem] font-semibold text-black transition-[background-color,transform] duration-200 hover:bg-white/90 active:scale-[0.985]"
            style={{ animationDelay: "320ms" }}
          >
            Continue with Realm+ <ArrowRight className="h-4 w-4" />
          </button>
          <button type="button" onClick={onStayFree} className="tsd-in tsd-alt mt-3 text-[0.78125rem] text-white/50 underline decoration-white/15 underline-offset-4 transition-colors hover:text-white/85" style={{ animationDelay: "360ms" }}>
            Stay on the free plan
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
