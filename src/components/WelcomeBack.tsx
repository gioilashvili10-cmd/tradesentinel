import { useEffect, useRef, useState } from "react";
import type { Session } from "@/lib/auth";
import { whenBooted } from "@/lib/bootVeil";
import { FILM_DONE, isFilmPlaying, isFilmQueued } from "@/lib/introFilm";
import { WELCOME_FLOW_FROM, isWelcomePending } from "@/lib/welcome";

const SERIF = '"Instrument Serif", "Times New Roman", serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';

// once per page load, whatever happens to the route or the session object
let handled = false;

function dayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function firstName(s: Session): string {
  const raw = (s.fullName || "").trim().split(/\s+/)[0] || s.email.split("@")[0] || "";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function markToday(userId: string) {
  try { localStorage.setItem(`ts:wb:${userId}`, dayKey()); } catch { /* private mode: it will simply show once per visit */ }
}

function hasKey(userId: string): boolean {
  try { return localStorage.getItem(`ts:wb:${userId}`) !== null; } catch { return false; }
}

/**
 * The greeting: the top bar itself grows downward, writes it, rests a few seconds, then folds back.
 *  - a brand-new account is greeted with just "Welcome" (once, right after its first-run screen closes)
 *  - after that, "Welcome back" once a day — never on every page load
 */
export function WelcomeBack({ session }: { session: Session }) {
  const [phase, setPhase] = useState<"idle" | "ready" | "in" | "out" | "gone">("idle");
  const [word, setWord] = useState("Welcome back");
  const timers = useRef<number[]>([]);

  const run = (w: string, delay: number) => {
    handled = true;
    markToday(session.userId);
    setWord(w);
    setPhase("ready"); // mounted closed, so opening it is a transition
    timers.current.forEach(window.clearTimeout);
    timers.current = [
      window.setTimeout(() => setPhase("in"), delay),
      window.setTimeout(() => setPhase("out"), delay + 1000 + 3600),
      window.setTimeout(() => setPhase("gone"), delay + 1000 + 3600 + 1000),
    ];
  };

  // A new account has just closed its first-run screen: this is its first greeting.
  useEffect(() => {
    const onDone = () => { if (!hasKey(session.userId)) run("Welcome", 1300); else { handled = true; markToday(session.userId); } };
    window.addEventListener("ts:welcome-done", onDone);
    return () => window.removeEventListener("ts:welcome-done", onDone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.userId]);

  useEffect(() => {
    const greet = () => {
      if (handled) return;
      if (isWelcomePending(session)) return; // its first-run screen comes first; the greeting follows it
      handled = true;
      let last: string | null = null;
      try { last = localStorage.getItem(`ts:wb:${session.userId}`); } catch { /* ignore */ }
      if (last === dayKey()) { setPhase("gone"); return; }
      const created = Date.parse(session.createdAt || "");
      const isNewAccount = Number.isFinite(created) && created >= WELCOME_FLOW_FROM;
      run(isNewAccount && last === null ? "Welcome" : "Welcome back", 1000);
    };
    // a new account watches the opening film first: greet it when the film is over
    if (isFilmPlaying() || (location.pathname.startsWith("/dashboard") && isFilmQueued(session.userId))) {
      window.addEventListener(FILM_DONE, greet, { once: true });
      return () => window.removeEventListener(FILM_DONE, greet);
    }
    return whenBooted(greet);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => timers.current.forEach(window.clearTimeout), []);

  // While the greeting plays the page must not be rebuilt underneath it (see bumpKv in the root).
  const playing = phase === "ready" || phase === "in" || phase === "out";
  useEffect(() => {
    if (playing) document.documentElement.dataset.greeting = "1";
    else delete document.documentElement.dataset.greeting;
    return () => { delete document.documentElement.dataset.greeting; };
  }, [playing]);

  if (phase === "idle" || phase === "gone") return null;

  const name = firstName(session);
  const d = new Date();
  const when = `${d.toLocaleDateString("en-US", { weekday: "long" })} · ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`wb ${phase === "in" ? "is-open" : ""}`}
      onClick={() => setPhase((p) => (p === "in" ? "out" : p))}
    >
      <div className="wb-in">
        <div className="wb-cap" style={{ fontFamily: MONO, fontSize: "0.59375rem", letterSpacing: "0.34em", textTransform: "uppercase" }}>
          <span style={{ opacity: 0.5 }}>{word}</span>
        </div>
        {name && (
          <div className="wb-name" style={{ fontFamily: SERIF, fontSize: "1.875rem", fontStyle: "italic", lineHeight: 1.1, letterSpacing: "-0.01em" }}>
            <span className="wb-sheen">{name}</span>
          </div>
        )}
        <div className="wb-rule" aria-hidden />
        <div className="wb-date" style={{ fontFamily: MONO, fontSize: "0.625rem", letterSpacing: "0.16em", textTransform: "uppercase" }}>
          <span style={{ opacity: 0.4 }}>{when}</span>
        </div>
      </div>
    </div>
  );
}
