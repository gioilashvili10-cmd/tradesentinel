import { useEffect } from "react";
import { toast } from "sonner";
import { getNewsPrefs, markFired, refreshNews, useNewsFeed, useNewsPrefs, wasFired } from "@/lib/news-store";

const POLL_MS = 2 * 60_000; // server caches for 3 min; this just keeps the shared copy fresh
const GRACE_MS = 2 * 60_000; // an alert is only worth sending close to its time — never a flood after a long sleep

function label(lead: number) {
  return lead === 0 ? "Releasing now" : `In ${lead} min`;
}

/** Background alerts for USD events. Mounted once for the signed-in app; works in the browser tab and the desktop app. */
export function NewsNotifier() {
  const { events } = useNewsFeed();
  const { prefs } = useNewsPrefs();

  useEffect(() => {
    if (!prefs.notify) return;
    void refreshNews();
    const id = window.setInterval(() => void refreshNews(), POLL_MS);
    const vis = () => document.visibilityState === "visible" && void refreshNews();
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [prefs.notify]);

  useEffect(() => {
    if (!prefs.notify || events.length === 0) return;
    const tick = () => {
      const p = getNewsPrefs();
      const now = Date.now();
      for (const e of events) {
        if (!p.impacts[e.impact]) continue;
        for (const lead of p.leads) {
          const at = e.ts - lead * 60_000;
          if (now < at || now > at + GRACE_MS) continue;
          const key = `${e.id}|${lead}`;
          if (wasFired(key)) continue;
          markFired(key);
          const body = [label(lead), e.forecast && `Forecast ${e.forecast}`, e.previous && `Previous ${e.previous}`].filter(Boolean).join(" · ");
          const title = `${e.impact === "High" ? "🔴 " : e.impact === "Medium" ? "🟠 " : "🟡 "}USD · ${e.title}`;
          try {
            if (typeof Notification !== "undefined" && Notification.permission === "granted") {
              new Notification(title, { body, tag: key, silent: false });
            }
          } catch {
            /* notification API unavailable */
          }
          if (document.visibilityState === "visible") toast(title, { description: body, duration: 12_000 });
        }
      }
    };
    tick();
    const id = window.setInterval(tick, 5_000);
    return () => window.clearInterval(id);
  }, [events, prefs.notify]);

  return null;
}
