import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { LogoMark } from "@/components/LogoMark";
import { ObIcon } from "./ObIcon";
import { ObGuide, ObRings } from "./ObStage";
import "./onboarding.css";
import { CreateAccountDialog } from "@/components/CreateAccountDialog";
import { markOnboarded, type Session } from "@/lib/auth";
import { useSubscription } from "@/hooks/useSubscription";
import { nsSet } from "@/lib/storage";
import { enterRealm } from "@/lib/enterRealm";
import { holdScreen, isFilmQueued, preloadFilm, queueFilm } from "@/lib/introFilm";
import {
  DISCOVERY, EXPERIENCE, MARKETS, PLATFORMS, GOALS, EMPTY_ANSWERS,
  cleanAnswers, clearDraft, loadOnboarding, pauseOnboarding, readDraft, saveOnboarding, writeDraft,
  type Answers, type Option,
} from "@/lib/onboardingProfile";

type Question =
  | { key: "discovery_source" | "experience_level"; multi: false; title: string; options: Option[]; cols: 2 | 3 }
  | { key: "markets" | "platforms" | "goals"; multi: true; title: string; options: Option[]; cols: 2 | 3 };

// steps 2..6; step 1 is the welcome and step 7 the finish
const QUESTIONS: Question[] = [
  { key: "discovery_source", multi: false, title: "How did you discover REALM?", options: DISCOVERY, cols: 3 },
  { key: "experience_level", multi: false, title: "How long have you been trading?", options: EXPERIENCE, cols: 2 },
  { key: "markets", multi: true, title: "What markets do you trade?", options: MARKETS, cols: 3 },
  { key: "platforms", multi: true, title: "Which platforms do you currently use?", options: PLATFORMS, cols: 3 },
  { key: "goals", multi: true, title: "What do you want to achieve with REALM?", options: GOALS, cols: 2 },
];
const DONE = 7;

const picked = (a: Answers, q: Question): string[] => {
  const v = a[q.key];
  return Array.isArray(v) ? v : v ? [v] : [];
};

// `test`: the new-account experience for trying it out. It starts blank and saves nothing.
export function OnboardingFlow({ session, restart, test = false, onLeave }: { session: Session; restart: boolean; test?: boolean; onLeave: () => void }) {
  const uid = session.userId;
  const sub = useSubscription();
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(1);
  const [dir, setDir] = useState<1 | -1>(1);
  const [answers, setAnswers] = useState<Answers>(EMPTY_ANSWERS);
  const [busy, setBusy] = useState<null | "finish" | "skip">(null);
  const [failed, setFailed] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [rushing, setRushing] = useState(false); // on the way in: the openings behind rush past
  const heading = useRef<HTMLHeadingElement>(null);
  const leave = useRef(onLeave);
  leave.current = onLeave;
  // leaving on purpose (finish or skip) gets the animated hand-over; automatic redirects stay instant
  // A new account gets the opening film on its way in (the page changes under a dark screen); otherwise the curtain.
  const enter = useCallback(() => {
    if (!isFilmQueued(uid) || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      enterRealm(() => leave.current());
      return;
    }
    setRushing(true);
    window.setTimeout(holdScreen, 240);
    window.setTimeout(() => leave.current(), 560);
  }, [uid]);

  useEffect(() => { if (!restart) preloadFilm(); }, [restart]);

  // Pick up where the person left off: the saved row, or this device's newer draft.
  useEffect(() => {
    if (test) { setLoading(false); return; }
    let dead = false;
    void (async () => {
      const res = await loadOnboarding(uid);
      if (dead) return;
      if (res.kind === "missing-table") {
        // the database part is not installed yet: behave exactly like before, never trap anyone here
        pauseOnboarding(uid);
        leave.current();
        return;
      }
      const row = res.kind === "ok" ? res.row : null;
      if (row && (row.onboarding_completed || row.skipped) && !restart) {
        markOnboarded(uid);
        leave.current();
        return;
      }
      const draft = readDraft(uid);
      const useDraft = draft && (!row || draft.at >= Date.parse(row.updated_at) - 5000);
      if (useDraft) {
        setAnswers(draft.answers);
        setStep(draft.step);
      } else if (row) {
        setAnswers(cleanAnswers(row));
        setStep(restart ? 1 : Math.min(6, Math.max(1, row.current_step)));
      }
      setLoading(false);
    })();
    return () => { dead = true; };
  }, [uid, restart, test]);

  useEffect(() => {
    if (!loading && !test && step < DONE) writeDraft(uid, step, answers);
  }, [uid, step, answers, loading, test]);

  useEffect(() => {
    if (!loading) heading.current?.focus({ preventScroll: true });
  }, [step, loading]);

  const q = step >= 2 && step <= 6 ? QUESTIONS[step - 2] : null;
  const canContinue = !q || picked(answers, q).length > 0;

  const toggle = useCallback((question: Question, id: string) => {
    setAnswers((a) => {
      if (!question.multi) return { ...a, [question.key]: id };
      const cur = a[question.key] as string[];
      return { ...a, [question.key]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
    });
  }, []);

  const go = (to: number) => {
    setFailed(false);
    setDir(to > step ? 1 : -1);
    setStep(to);
  };

  const next = async (current: Answers = answers) => {
    if (busy || step >= DONE) return;
    if (step < 6) {
      // progress is saved in the background; the local draft covers a failed request
      if (q && !test) void saveOnboarding(uid, current, step + 1);
      go(step + 1);
      return;
    }
    if (test) { queueFilm(uid); go(DONE); return; }
    setBusy("finish");
    setFailed(false);
    const ok = await saveOnboarding(uid, current, DONE, "completed");
    setBusy(null);
    if (!ok) { setFailed(true); return; }
    clearDraft(uid);
    markOnboarded(uid);
    if (!restart) queueFilm(uid);
    // the welcome/trial note is part of the last screen, so the older pop-up is not stacked on the dashboard
    try { nsSet("ts-welcome-trial-seen-v1", "1"); } catch { /* ignore */ }
    window.dispatchEvent(new Event("ts:welcome-done"));
    go(DONE);
  };

  const skip = async () => {
    if (busy) return;
    if (test) { queueFilm(uid); enter(); return; }
    if (restart) { clearDraft(uid); leave.current(); return; }
    setBusy("skip");
    const ok = await saveOnboarding(uid, answers, step, "skipped");
    if (ok) {
      clearDraft(uid);
      markOnboarded(uid);
      queueFilm(uid);
      try { nsSet("ts-welcome-trial-seen-v1", "1"); } catch { /* ignore */ }
      window.dispatchEvent(new Event("ts:welcome-done"));
    } else {
      pauseOnboarding(uid); // not saved: let them through now and ask again another time
    }
    enter();
  };

  // the light on an answer sits under the pointer
  const lightUnder = (e: React.PointerEvent<HTMLDivElement>) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>(".ob-opt");
    if (!card) return;
    const box = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${e.clientX - box.left}px`);
    card.style.setProperty("--my", `${e.clientY - box.top}px`);
  };

  // Keyboard: 1–9 pick an option, Enter continues.
  useEffect(() => {
    if (loading || createOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (q && /^[1-9]$/.test(e.key)) {
        const o = q.options[Number(e.key) - 1];
        if (o) { e.preventDefault(); toggle(q, o.id); }
        return;
      }
      if (e.key !== "Enter") return;
      const el = e.target as HTMLElement;
      if (el.closest("button:not(.ob-opt), a")) return; // those act on their own
      e.preventDefault();
      if (step >= DONE) { enter(); return; }
      if (q && el.classList.contains("ob-opt") && !canContinue) {
        const id = el.dataset.id;
        if (id) toggle(q, id);
        return;
      }
      if (canContinue) void next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Arrow keys move between options (and choose, for single-choice questions, like radio buttons).
  const onArrows = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const move = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!move || !q) return;
    e.preventDefault();
    const all = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(".ob-opt"));
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = all[(i < 0 ? 0 : i + move + all.length) % all.length];
    to.focus();
    if (!q.multi && to.dataset.id) toggle(q, to.dataset.id);
  };

  return (
    <div className="ob">
      <ObRings depth={step} rushing={rushing} />
      <header className="ob-top">
        <span className="ob-brand">
          <LogoMark className="h-[1.375rem] w-[1.375rem]" tone="light" />
          REALM
        </span>
        {!loading && step < DONE && (
          <button type="button" className="ob-link" onClick={() => void skip()} disabled={!!busy}>
            {restart ? "Close" : busy === "skip" ? "Skipping…" : "Skip setup"}
          </button>
        )}
      </header>

      {q && !loading && (
        <div className="ob-progress" role="progressbar" aria-valuemin={1} aria-valuemax={5} aria-valuenow={step - 1} aria-label={`Question ${step - 1} of 5`}>
          {QUESTIONS.map((_, i) => (
            <i key={i} className={i < step - 1 ? "is-on" : ""} />
          ))}
        </div>
      )}

      <main className="ob-main">
        {q && !loading && <ObGuide step={step} answers={answers} />}
        {loading ? (
          <div className="ob-spin late-in" role="status" aria-label="Loading" />
        ) : (
          <section key={step} className={`ob-step ${dir > 0 ? "from-right" : "from-left"}`}>
            {step === 1 && (
              <div className="ob-hero">
                <div className="ob-emblem" aria-hidden>
                  <i /><i />
                  <span><LogoMark className="h-10 w-10" tone="light" /></span>
                </div>
                <h1 ref={heading} tabIndex={-1} className="ob-title is-big">Welcome to REALM.</h1>
                <p className="ob-sub">Let's personalize your trading experience.</p>
                <button type="button" className="ob-primary" onClick={() => void next()}>
                  Get started <ArrowRight className="h-4 w-4" />
                </button>
                <p className="ob-note">Five short questions.</p>
              </div>
            )}

            {q && (
              <>
                <p className="ob-kicker">{step - 1} of 5</p>
                <h1 ref={heading} tabIndex={-1} className="ob-title" aria-label={q.title}>
                  {q.title.split(" ").map((word, i) => (
                    <span key={i} aria-hidden>
                      <span className="ob-word" style={{ "--i": i } as React.CSSProperties}>{word}</span>{" "}
                    </span>
                  ))}
                </h1>
                <p className="ob-sub">{q.multi ? "Choose all that apply." : "Choose one."}</p>
                <div className={`ob-grid cols-${q.cols}`} role={q.multi ? "group" : "radiogroup"} aria-label={q.title} onKeyDown={onArrows} onPointerMove={lightUnder}>
                  {q.options.map((o, i) => {
                    const on = picked(answers, q).includes(o.id);
                    return (
                      <button
                        key={o.id}
                        type="button"
                        data-id={o.id}
                        role={q.multi ? "checkbox" : "radio"}
                        aria-checked={on}
                        className="ob-opt"
                        style={{ animationDelay: `${60 + i * 35}ms` }}
                        onClick={() => toggle(q, o.id)}
                      >
                        <ObIcon question={q.key} id={o.id} />
                        <span className="ob-name">{o.label}</span>
                        <i className={q.multi ? "ob-mark is-box" : "ob-mark"} aria-hidden>
                          <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="#06140f" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round">
                            <path d="M4.5 12.5 9.5 17.5 19.5 7" pathLength={1} />
                          </svg>
                        </i>
                      </button>
                    );
                  })}
                </div>
                {failed && <p className="ob-error" role="alert">Your answers could not be saved. Check the connection and try again.</p>}
                <footer className="ob-nav">
                  <button type="button" className="ob-ghost" onClick={() => go(step - 1)} disabled={!!busy}>
                    <ArrowLeft className="h-4 w-4" /> Back
                  </button>
                  <button type="button" className="ob-primary" onClick={() => void next()} disabled={!canContinue || !!busy}>
                    {busy === "finish" ? "Saving…" : failed ? "Try again" : "Continue"} <ArrowRight className="h-4 w-4" />
                  </button>
                </footer>
              </>
            )}

            {step === DONE && (
              <div className="ob-hero">
                <div className="ob-seal" aria-hidden>
                  <svg viewBox="0 0 96 96">
                    <circle className="ob-ring" cx="48" cy="48" r="44" />
                    <path className="ob-tick" d="M31 49.5 43 61l23-25" />
                  </svg>
                </div>
                <h1 ref={heading} tabIndex={-1} className="ob-title is-big">Your trading journey starts here.</h1>
                <p className="ob-sub">Your REALM workspace is ready.</p>
                <button type="button" className="ob-primary" onClick={enter}>
                  Enter REALM <ArrowRight className="h-4 w-4" />
                </button>
                <button type="button" className="ob-link" onClick={() => setCreateOpen(true)}>
                  Add your trading account first
                </button>
                {sub.isWelcomeTrial && <p className="ob-note">Realm+ is on us for now. No card needed.</p>}
              </div>
            )}
          </section>
        )}
      </main>
      <CreateAccountDialog open={createOpen} onOpenChange={(o) => { setCreateOpen(o); if (!o) enter(); }} />
    </div>
  );
}
