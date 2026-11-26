import { useEffect, useState } from "react";
import type { Session } from "@/lib/auth";
import { isWelcomePending } from "@/lib/welcome";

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

/**
 * "Welcome back": the top bar itself grows downward once a day, writes the greeting, rests a few seconds, then folds back.
 * Never on the first visit of a brand-new account (that has its own welcome), never on every page load.
 */
export function WelcomeBack({ session }: { session: Session }) {
  const [phase, setPhase] = useState<"idle" | "ready" | "in" | "out" | "gone">("idle");

  useEffect(() => {
    // a new account sees the full welcome today: no second greeting right after it
    const onDone = () => { handled = true; markToday(session.userId); };
    window.addEventListener("ts:welcome-done", onDone);
    return () => window.removeEventListener("ts:welcome-done", onDone);
  }, [session.userId]);

  useEffect(() => {
    if (handled) return;
    if (isWelcomePending(session)) return;
    handled = true;
    let last: string | null = null;
    try { last = localStorage.getItem(`ts:wb:${session.userId}`); } catch { /* ignore */ }
    if (last === dayKey()) { setPhase("gone"); return; }
    markToday(session.userId);
    setPhase("ready"); // mounted closed, so opening it is a transition
    const t = [
      window.setTimeout(() => setPhase("in"), 1000),
      window.setTimeout(() => setPhase("out"), 1000 + 1000 + 3400),
      window.setTimeout(() => setPhase("gone"), 1000 + 1000 + 3400 + 1000),
    ];
    return () => t.forEach(window.clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        <div className="wb-cap" style={{ fontFamily: MONO, fontSize: 9.5, letterSpacing: "0.34em", textTransform: "uppercase" }}>
          <span style={{ opacity: 0.5 }}>Welcome back</span>
        </div>
        {name && (
          <div className="wb-name" style={{ fontFamily: SERIF, fontSize: 30, fontStyle: "italic", lineHeight: 1.05, letterSpacing: "-0.01em" }}>
            {name}
          </div>
        )}
        <div className="wb-rule" aria-hidden />
        <div className="wb-date" style={{ fontFamily: MONO, fontSize: 10, letterSpacing: "0.16em", textTransform: "uppercase" }}>
          <span style={{ opacity: 0.4 }}>{when}</span>
        </div>
      </div>
    </div>
  );
}
