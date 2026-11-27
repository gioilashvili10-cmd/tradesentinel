import { PRICES, money } from "@/lib/billing";
import { ArrowRight, Check, Clock, ListChecks, Lock, Palette, Rewind, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const CSS = `
@keyframes tsd-rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes tsd-glow{0%,100%{opacity:.55}50%{opacity:.9}}
.tsd-in{opacity:0;animation:tsd-rise .55s cubic-bezier(.2,.8,.2,1) forwards}
.tsd-glow{animation:tsd-glow 5s ease-in-out infinite}
.tsd-tile{transition:border-color .2s,background .2s,transform .2s}
.tsd-tile:hover{border-color:rgba(255,255,255,.2);background:rgba(255,255,255,.055);transform:translateY(-1px)}
@media (prefers-reduced-motion:reduce){.tsd-in{animation:none;opacity:1}.tsd-glow{animation:none}.tsd-tile{transition:none}}
`;

const FEATURES = [
  { icon: Rewind, title: "Replay backtesting", sub: "Real markets, candle by candle" },
  { icon: ListChecks, title: "Discipline checklist", sub: "Your rules, every trade" },
  { icon: Clock, title: "Session breakdown", sub: "Asia, London, New York" },
  { icon: Palette, title: "Appearance studio", sub: "Colours, fonts, saved looks" },
];

const frame =
  "max-w-[460px] gap-0 overflow-hidden rounded-[30px] border border-white/[0.09] bg-[#09090b] p-0 shadow-[0_60px_160px_-40px_rgba(0,0,0,1),inset_0_1px_0_rgba(255,255,255,0.06)] [&>button]:text-white/50";

function Glow() {
  return (
    <>
      <style>{CSS}</style>
      <div aria-hidden className="tsd-glow pointer-events-none absolute inset-x-0 top-0 h-56" style={{ background: "radial-gradient(70% 100% at 50% 0%, rgba(255,255,255,0.10), transparent 72%)" }} />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.45), transparent)" }} />
    </>
  );
}

/** Shown once, right after the account is created: the 7-day Pro trial (no card) has started. */
export function WelcomeTrialDialog({ open, onClose, endDate, onPlans }: { open: boolean; onClose: () => void; endDate: string | null; onPlans: () => void }) {
  const end = endDate ? new Date(endDate).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "day 7";
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={frame}>
        <Glow />
        <div className="relative px-7 pb-7 pt-9 text-center sm:px-9">
          <div className="tsd-in mx-auto inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-[10.5px] font-medium uppercase tracking-[0.24em] text-white/80" style={{ animationDelay: "0ms" }}>
            <Sparkles className="h-3 w-3" /> Pro trial · No card
          </div>
          <DialogTitle className="tsd-in mt-5 text-[1.75rem] font-semibold leading-[1.12] tracking-[-0.025em] text-white" style={{ animationDelay: "70ms" }}>
            Your 7 days of Pro<br />have started
          </DialogTitle>
          <DialogDescription className="tsd-in mx-auto mt-3 max-w-[330px] text-[13px] leading-relaxed text-white/55" style={{ animationDelay: "130ms" }}>
            Everything is unlocked until <span className="font-medium text-white/90">{end}</span>. Nothing is charged and no card is on file.
          </DialogDescription>

          <div className="tsd-in mt-6 flex items-center justify-center gap-1.5" style={{ animationDelay: "190ms" }} aria-hidden>
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i} className="h-1.5 rounded-full" style={{ width: i === 0 ? 30 : 22, background: i === 0 ? "#fff" : "rgba(255,255,255,0.16)" }} />
            ))}
          </div>

          <div className="mt-6 grid grid-cols-2 gap-2.5 text-left">
            {FEATURES.map((f, i) => (
              <div key={f.title} className="tsd-in tsd-tile rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5" style={{ animationDelay: `${250 + i * 60}ms` }}>
                <f.icon className="h-[18px] w-[18px] text-white/80" strokeWidth={1.7} />
                <div className="mt-2.5 text-[13px] font-medium leading-tight text-white">{f.title}</div>
                <div className="mt-1 text-[11.5px] leading-snug text-white/45">{f.sub}</div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="tsd-in mt-7 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[14px] font-semibold text-black transition-[background-color,transform] duration-200 hover:bg-white/90 active:scale-[0.985]"
            style={{ animationDelay: "520ms" }}
          >
            Start exploring <ArrowRight className="h-4 w-4" />
          </button>
          <button type="button" onClick={onPlans} className="tsd-in mt-3 text-[12.5px] text-white/45 underline decoration-white/15 underline-offset-4 transition-colors hover:text-white/80" style={{ animationDelay: "560ms" }}>
            See Pro plans
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Shown once when the 7 days are over: continue with Pro, or stay on the free plan. */
export function TrialEndedDialog({ open, onContinue, onStayFree }: { open: boolean; onContinue: () => void; onStayFree: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onStayFree(); }}>
      <DialogContent className={frame}>
        <Glow />
        <div className="relative px-7 pb-7 pt-9 text-center sm:px-9">
          <div className="tsd-in mx-auto inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 text-[10.5px] font-medium uppercase tracking-[0.24em] text-white/80">
            <Clock className="h-3 w-3" /> Trial ended
          </div>
          <DialogTitle className="tsd-in mt-5 text-[1.75rem] font-semibold leading-[1.12] tracking-[-0.025em] text-white" style={{ animationDelay: "70ms" }}>
            Keep Pro, or stay free
          </DialogTitle>
          <DialogDescription className="tsd-in mx-auto mt-3 max-w-[330px] text-[13px] leading-relaxed text-white/55" style={{ animationDelay: "130ms" }}>
            Your 7-day trial is over. Your journal and all your data stay either way.
          </DialogDescription>

          <div className="mt-6 grid gap-2.5 text-left">
            <div className="tsd-in rounded-2xl border border-white/20 bg-white/[0.06] p-4" style={{ animationDelay: "190ms" }}>
              <div className="flex items-baseline justify-between">
                <span className="text-[13.5px] font-semibold text-white">Pro</span>
                <span className="text-[12.5px] text-white/60"><span className="font-semibold text-white">{money(PRICES.monthly)}</span> / month</span>
              </div>
              <ul className="mt-3 grid gap-1.5">
                {FEATURES.map((f) => (
                  <li key={f.title} className="flex items-center gap-2 text-[12.5px] text-white/75"><Check className="h-3.5 w-3.5 text-white" />{f.title}</li>
                ))}
              </ul>
            </div>
            <div className="tsd-in rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4" style={{ animationDelay: "250ms" }}>
              <div className="flex items-baseline justify-between">
                <span className="text-[13.5px] font-semibold text-white">Free</span>
                <span className="text-[12.5px] text-white/45">forever</span>
              </div>
              <p className="mt-2 text-[12.5px] leading-snug text-white/50">Journal, analytics, calendar, reviews and share cards. Backtesting, discipline, session breakdown and appearance are locked <Lock className="-mt-0.5 inline h-3 w-3" />.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onContinue}
            className="tsd-in mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[14px] font-semibold text-black transition-[background-color,transform] duration-200 hover:bg-white/90 active:scale-[0.985]"
            style={{ animationDelay: "320ms" }}
          >
            Continue with Pro <ArrowRight className="h-4 w-4" />
          </button>
          <button type="button" onClick={onStayFree} className="tsd-in mt-3 text-[12.5px] text-white/50 underline decoration-white/15 underline-offset-4 transition-colors hover:text-white/85" style={{ animationDelay: "360ms" }}>
            Stay on the free plan
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
