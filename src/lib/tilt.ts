import { useEffect, useState } from "react";
import { nsGet, nsSet, nsRemove } from "./storage";

const KEY = "trading-journal-tilt-until";
const EVT = "tilt-lock-change";

export const TILT_DURATION_MS = 5 * 60 * 1000;

export function startTiltLock(durationMs = TILT_DURATION_MS) {
  const until = Date.now() + durationMs;
  nsSet(KEY, String(until));
  window.dispatchEvent(new Event(EVT));
  return until;
}

export function clearTiltLock() {
  nsRemove(KEY);
  window.dispatchEvent(new Event(EVT));
}

function readUntil(): number {
  if (typeof window === "undefined") return 0;
  const raw = nsGet(KEY);
  const n = raw ? Number(raw) : 0;
  return Number.isFinite(n) ? n : 0;
}

export function useTiltLock() {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setUntil(readUntil());
    const onChange = () => setUntil(readUntil());
    window.addEventListener(EVT, onChange);
    window.addEventListener("storage", onChange);
    return () => {
      window.removeEventListener(EVT, onChange);
      window.removeEventListener("storage", onChange);
    };
  }, []);

  // Tick once a second only while a lock is actually running (and the tab is visible).
  const active = until > Date.now();
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") setNow(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [active, until]);

  const remaining = Math.max(0, until - now);
  return { locked: remaining > 0, remainingMs: remaining };
}

export function formatRemaining(ms: number) {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
