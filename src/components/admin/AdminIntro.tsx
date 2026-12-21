import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LogoMark } from "@/components/LogoMark";
import { cn } from "@/lib/utils";

const MIN_MS = 2400;

const reduced = () => {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
};

/**
 * The entrance to the control room. A short, quiet sequence on black: the mark draws itself, the name settles in,
 * the status line walks through what is really being checked (the session, then the admin role), and a curtain lifts.
 * It never delays the page: it leaves as soon as access is confirmed and the minimum time has passed. Click or Esc skips.
 */
export function AdminIntro({ ready, denied }: { ready: boolean; denied: boolean }) {
  const [phase, setPhase] = useState<"show" | "out" | "gone">("show");
  const [step, setStep] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [calm, setCalm] = useState(false);
  const t0 = useRef(0);

  // Reduced motion gets a still, shorter version of the same screen rather than no screen at all.
  useEffect(() => {
    t0.current = Date.now();
    setCalm(reduced());
    setMounted(true);
  }, []);

  useEffect(() => {
    if (phase !== "show") return;
    const a = window.setTimeout(() => setStep(1), 700);
    const b = window.setTimeout(() => setStep(2), 1350);
    return () => { window.clearTimeout(a); window.clearTimeout(b); };
  }, [phase]);

  useEffect(() => {
    if (phase !== "show" || !ready) return;
    const wait = Math.max(0, (calm ? 1300 : MIN_MS) - (Date.now() - t0.current));
    const t = window.setTimeout(() => setPhase("out"), wait);
    return () => window.clearTimeout(t);
  }, [ready, phase, calm]);

  useEffect(() => {
    if (phase !== "out") return;
    const t = window.setTimeout(() => setPhase("gone"), 950);
    return () => window.clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    if (phase !== "show") return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPhase("out"); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  if (!mounted || denied || phase === "gone") return null;

  const label = step >= 2 && ready ? "Access granted" : step >= 1 ? "Checking permissions" : "Verifying session";
  const done = step >= 2 && ready;

  // Portal to <body>: an ancestor with a transform or its own stacking context must never trap or hide it.
  return createPortal(
    <div className={cn("adm-intro", calm && "is-calm", phase === "out" && "is-out")} role="status" aria-live="polite" onClick={() => setPhase("out")}>
      <div className="adm-intro-rule is-top" aria-hidden />
      <div className="adm-intro-rule is-bottom" aria-hidden />
      <div className="adm-intro-core">
        <div className="adm-intro-mark">
          <svg viewBox="0 0 120 120" className="adm-intro-ring" aria-hidden>
            <circle cx="60" cy="60" r="54" fill="none" stroke="currentColor" strokeWidth="1" pathLength={1} />
          </svg>
          <LogoMark className="adm-intro-logo" tone="light" />
        </div>
        <div className="adm-intro-word">ESSENCE</div>
        <div className="adm-intro-sub">CONTROL ROOM</div>
      </div>
      <div className="adm-intro-status">
        <i className={cn(done && "is-done")} />
        <span key={label}>{label}{!done && <em>…</em>}</span>
      </div>
      <div className="adm-intro-bar" aria-hidden><i /></div>
      <span className="adm-intro-skip">Click to skip</span>
    </div>,
    document.body,
  );
}
