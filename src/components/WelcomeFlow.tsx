import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { LogoMark } from "@/components/LogoMark";
import { CreateAccountDialog } from "@/components/CreateAccountDialog";
import { markWelcomed, type Session } from "@/lib/auth";
import { isWelcomePending } from "@/lib/welcome";
import { useSubscription } from "@/hooks/useSubscription";
import { nsSet } from "@/lib/storage";

/* Everything here moves once, slowly, and then rests. Colours come from the theme (the global text/accent rules own them);
   hierarchy is made with opacity and size so it follows whatever look the person picks. */
const CSS = `
@keyframes wl-fade{from{opacity:0}to{opacity:1}}
@keyframes wl-rise{from{opacity:0;transform:translateY(1.125rem) scale(.985);filter:blur(0.75rem)}to{opacity:1;transform:none;filter:blur(0)}}
@keyframes wl-mark{0%{opacity:0;transform:scale(.82);filter:blur(0.875rem)}60%{opacity:1;filter:blur(0)}100%{opacity:1;transform:scale(1);filter:blur(0)}}
@keyframes wl-line{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes wl-aura{0%,100%{transform:translate3d(-50%,0,0) scale(1);opacity:.85}50%{transform:translate3d(-50%,-0.875rem,0) scale(1.06);opacity:1}}
.wl-root{animation:wl-fade .9s ease both;transition:opacity .55s ease,transform .55s cubic-bezier(.4,0,.2,1)}
.wl-root.is-leaving{opacity:0;transform:scale(1.015)}
.wl-in{opacity:0;animation:wl-rise 1s cubic-bezier(.16,1,.3,1) forwards}
.wl-mark{opacity:0;animation:wl-mark 1.3s cubic-bezier(.16,1,.3,1) .1s forwards}
.wl-line{transform-origin:left center;transform:scaleX(0);animation:wl-line 1.2s cubic-bezier(.16,1,.3,1) 1s forwards}
.wl-aura{animation:wl-aura 9s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.wl-root,.wl-in,.wl-mark,.wl-line,.wl-aura{animation:none!important;opacity:1;transform:none;filter:none}.wl-aura{transform:translateX(-50%)}}
`;

const SERIF = '"Instrument Serif", "Times New Roman", serif';

function firstName(s: Session): string {
  const raw = (s.fullName || "").trim().split(/\s+/)[0] || s.email.split("@")[0] || "Trader";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/**
 * First-run welcome. Shown once, only to someone who has just created their account (never on a normal login),
 * and offers to set up their first account right away.
 */
export function WelcomeFlow({ session }: { session: Session }) {
  // Decided once per sign-in: returning users never mount any of this (no extra requests, no flash).
  const [active] = useState(() => isWelcomePending(session));
  if (!active) return null;
  return <WelcomeInner session={session} />;
}

function WelcomeInner({ session }: { session: Session }) {
  const sub = useSubscription();
  const [show, setShow] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const closing = useRef(false);

  // Another tab or device may have finished it already.
  useEffect(() => {
    if (!closing.current && !isWelcomePending(session)) setShow(false);
  }, [session]);

  // Never talk over the person: Escape = later.
  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  function finish(openCreate: boolean) {
    if (closing.current) return;
    closing.current = true;
    setLeaving(true);
    void markWelcomed(session.userId);
    // this screen already told them about the trial: don't stack the older trial dialog on top
    try { nsSet("ts-welcome-trial-seen-v1", "1"); } catch { /* ignore */ }
    window.dispatchEvent(new Event("ts:welcome-done"));
    window.setTimeout(() => {
      setShow(false);
      if (openCreate) setCreateOpen(true);
    }, 520);
  }

  const name = firstName(session);

  return (
    <>
      {show && (
        <div
          className={`wl-root fixed inset-0 z-[9990] flex flex-col items-center justify-center overflow-hidden px-6 text-center ${leaving ? "is-leaving" : ""}`}
          style={{ background: "rgb(var(--bg-rgb, 0, 0, 0))" }}
          role="dialog"
          aria-modal="true"
          aria-label="Welcome to Realm"
        >
          <style>{CSS}</style>

          {/* quiet light from above, and a hairline vignette */}
          <div
            aria-hidden
            className="wl-aura absolute left-1/2 top-[-18%] h-[70vh] w-[110vw] max-w-[75rem]"
            style={{ pointerEvents: "none", background: "radial-gradient(closest-side, rgba(var(--theme-ui-rgb),0.20), rgba(var(--theme-ui-rgb),0.05) 55%, transparent 75%)" }}
          />
          <div aria-hidden className="absolute inset-0" style={{ pointerEvents: "none", background: "radial-gradient(120% 90% at 50% 50%, transparent 55%, rgba(0,0,0,0.55))" }} />

          <div className="relative flex w-full max-w-[35rem] flex-col items-center">
            <LogoMark size={52} className="wl-mark" tone="light" />

            <div className="wl-in mt-9 text-[0.6875rem] font-medium uppercase tracking-[0.34em]" style={{ animationDelay: "350ms" }}>
              <span style={{ opacity: 0.55 }}>Welcome to Realm</span>
            </div>

            <h1
              className="wl-in mt-5 text-[clamp(2.6rem,8vw,4.4rem)] font-normal leading-[1.02] tracking-[-0.025em]"
              style={{ fontFamily: SERIF, animationDelay: "520ms" }}
            >
              Good to have you,
              <br />
              <span className="wl-in inline-block" style={{ animationDelay: "780ms", fontStyle: "italic" }}>{name}.</span>
            </h1>

            <div className="wl-line mt-9 h-px w-24" style={{ background: "rgba(var(--theme-ui-rgb),0.55)" }} />

            <p className="wl-in mt-8 max-w-[26.25rem] text-[0.90625rem] leading-relaxed" style={{ animationDelay: "1050ms" }}>
              <span style={{ opacity: 0.62 }}>
                Your Realm is ready. Start by adding the account you trade, so every trade, rule and drawdown is tracked from day one.
              </span>
            </p>

            {sub.isWelcomeTrial && (
              <div className="wl-in mt-5 text-[0.71875rem] tracking-[0.04em]" style={{ animationDelay: "1200ms" }}>
                <span style={{ opacity: 0.45 }}>7 days of Pro are on us. No card needed.</span>
              </div>
            )}

            <div className="wl-in mt-10 flex w-full flex-col items-center gap-4" style={{ animationDelay: "1350ms" }}>
              <button
                type="button"
                onClick={() => finish(true)}
                className="ap-solid group inline-flex h-12 items-center justify-center gap-2.5 rounded-full bg-foreground px-8 text-[0.875rem] font-semibold tracking-tight transition-transform duration-200 hover:scale-[1.015] active:scale-[0.985]"
                style={{ background: "var(--theme-text-accent)", borderRadius: 999, boxShadow: "0 1.125rem 3.125rem -1.125rem rgba(var(--theme-ui-rgb),0.55)" }}
                autoFocus
              >
                Create an evaluation account
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
              <button
                type="button"
                onClick={() => finish(false)}
                className="text-[0.78125rem] transition-opacity duration-200 hover:opacity-100"
                style={{ opacity: 0.5, background: "transparent" }}
              >
                I'll do it later
              </button>
            </div>
          </div>
        </div>
      )}
      <CreateAccountDialog open={createOpen} onOpenChange={setCreateOpen} />
    </>
  );
}
