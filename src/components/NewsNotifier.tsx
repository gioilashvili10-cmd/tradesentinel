import { useEffect } from "react";
import { toast } from "@/lib/island-toast";
import { NOTIFY_ICON, getNewsPrefs, markFired, refreshBreaking, refreshNews, useNewsFeed, useNewsPrefs, wasFired } from "@/lib/news-store";
import type { BreakingItem } from "@/lib/news.functions";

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

  // Unscheduled headlines: poll fast, alert only on genuinely new, market-relevant items.
  useEffect(() => {
    if (!prefs.notify || !prefs.breaking) return;
    let primed = false;
    const run = async () => {
      const all = await refreshBreaking();
      const now = Date.now();
      for (const it of all as BreakingItem[]) {
        const key = `b|${it.id}`;
        if (wasFired(key)) continue;
        markFired(key);
        // First pass after enabling/opening: everything already published is background, not news.
        if (!primed || !it.hot || now - it.ts > 30 * 60_000) continue;
        try {
          if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(`⚡ ${it.source}`, { body: it.title, tag: key, icon: NOTIFY_ICON, badge: NOTIFY_ICON });
        } catch {
          /* ignore */
        }
        if (document.visibilityState === "visible") toast(`⚡ ${it.source}`, { description: it.title, duration: 15_000 });
      }
      primed = true;
    };
    void run();
    const id = window.setInterval(() => void run(), 25_000);
    return () => window.clearInterval(id);
  }, [prefs.notify, prefs.breaking]);

  useEffect(() => {
    if (!prefs.notify || events.length === 0) return;
    const tick = () => {
      const p = getNewsPrefs();
      const now = Date.now();
      for (const e of events) {
        if (e.holiday || !p.impacts[e.impact]) continue;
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
              new Notification(title, { body, tag: key, silent: false, icon: NOTIFY_ICON, badge: NOTIFY_ICON });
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
