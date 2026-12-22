import { useEffect, useState } from "react";
import { ERROR_CSS, ERROR_ICON, SUPPORT_FALLBACK_URL } from "@/lib/error-page";
import { SUPPORT_EMAIL } from "@/lib/legal";

/** Errors that a fresh load can fix: the network dropped, or a new version was published while this tab was open. */
const CONNECTION = /dynamically imported module|importing a module script failed|unable to preload|chunkloaderror|failed to fetch|networkerror|load failed/i;

const KEY = "realm:error-retries";
const SECONDS = 5;
const MAX_AUTO = 2; // never loop: after two automatic reloads within a minute, wait for the person

function recentRetries(): number {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) || "null") as { n: number; t: number } | null;
    return s && Date.now() - s.t < 60_000 ? s.n : 0;
  } catch {
    return MAX_AUTO; // no storage, no way to count: don't auto-reload
  }
}

/** Clears downloaded files and the service worker. It never touches localStorage, where trades and journal live. */
async function clearCacheAndReload() {
  try {
    if ("caches" in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
    const regs = (await navigator.serviceWorker?.getRegistrations()) ?? [];
    await Promise.all(regs.map((r) => r.unregister()));
  } catch {
    /* reload anyway */
  }
  window.location.reload();
}

export function ConnectionError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  const connection = CONNECTION.test(message);
  const [left, setLeft] = useState<number | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!connection) return;
    if (!navigator.onLine) {
      setOffline(true);
      const back = () => window.location.reload();
      window.addEventListener("online", back);
      return () => window.removeEventListener("online", back);
    }
    const done = recentRetries();
    if (done >= MAX_AUTO) return;
    let n = SECONDS;
    setLeft(n);
    const id = window.setInterval(() => {
      n -= 1;
      setLeft(n);
      if (n > 0) return;
      window.clearInterval(id);
      try {
        sessionStorage.setItem(KEY, JSON.stringify({ n: done + 1, t: Date.now() }));
      } catch {
        return;
      }
      window.location.reload();
    }, 1000);
    return () => window.clearInterval(id);
  }, [connection]);

  return (
    <main className="rx-err">
      <style>{ERROR_CSS}</style>
      <div className="rx-card" role="alert">
        <div className="rx-icon" dangerouslySetInnerHTML={{ __html: ERROR_ICON }} />
        <h1>{connection ? "Session Connection Interrupted" : "This Page Hit a Problem"}</h1>
        <p>
          {connection ? "Realm lost connection to the server." : "Something went wrong while showing this page."} Trades and
          journal entries you saved are safe.
        </p>
        <span className="rx-count" aria-live="polite">
          {offline ? "You're offline. We'll retry when you're back." : left !== null ? `Retrying in ${Math.max(left, 0)} seconds...` : null}
        </span>
        <div className="rx-actions">
          <button type="button" className="rx-btn rx-main" onClick={connection ? () => window.location.reload() : onRetry}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16m0 5v-5h5M3 12a9 9 0 0 1 15.5-6.2L21 8m0-5v5h-5" />
            </svg>
            Try again
          </button>
          <button type="button" className="rx-btn" onClick={() => window.location.reload()}>
            Force reload
          </button>
        </div>
        <div className="rx-links">
          <button type="button" onClick={() => void clearCacheAndReload()}>
            Clear cache &amp; retry
          </button>
          <span className="rx-dot" aria-hidden="true">•</span>
          <a href={SUPPORT_EMAIL ? `mailto:${SUPPORT_EMAIL}` : SUPPORT_FALLBACK_URL} target="_blank" rel="noopener noreferrer">
            Contact support
          </a>
        </div>
      </div>
    </main>
  );
}
