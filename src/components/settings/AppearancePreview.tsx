import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BackdropStill } from "@/components/AppBackdrop";
import { DashboardBody } from "@/components/dashboard/DashboardBody";
import { SideDocks } from "@/components/SideDocks";
import { useDisplayPrefs } from "@/lib/display-prefs";
import { loadTrades, type Trade } from "@/lib/trades";

/** Figures for a journal that is still empty, so the preview has something to show. */
function sampleTrades(): Trade[] {
  const now = Date.now();
  const results = [320, -140, 560, 210, -180, 440, 690, -90, 380, -220, 510, 150, 620, -130, 270, 480, -160, 350];
  return results.map((returned, i) => ({
    id: `sample-${i}`,
    datetime: new Date(now - (results.length - i) * 9 * 86_400_000).toISOString(),
    ticker: "NQ",
    direction: "Long",
    status: returned > 0 ? "Win" : "Loss",
    risked: 150,
    returned,
    narrativeCorrect: i % 4 !== 1,
  })) as Trade[];
}

/**
 * The dashboard as it is on this screen, made small: the same page, wallpaper, top bar and side docks, as wide as the
 * window (so every column falls where it does for real) less the empty margins of a very wide one. It can be scrolled.
 */
export function AppearancePreview() {
  const [trades] = useState<Trade[]>(() => (typeof window === "undefined" ? [] : loadTrades(true)));
  const sample = useMemo(sampleTrades, []);
  const list = trades.length >= 4 ? trades : sample;
  const { prefs } = useDisplayPrefs();

  const room = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const chrome = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  // w / h: the page being pictured; scale: how much smaller the picture is; tall: the picture's height in the page's own pixels
  const [fit, setFit] = useState({ w: 1280, h: 720, scale: 0.4, tall: 720 });
  useLayoutEffect(() => {
    const r = room.current;
    if (!r) return;
    const measure = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      // past this width the page only gains empty margins, so the picture leaves them out and comes out bigger
      const w = Math.min(window.innerWidth, Math.round(89 * rem)), h = window.innerHeight;
      const scale = Math.min(1, r.clientWidth / w);
      if (!scale) return;
      // side by side the picture takes the column's height; stacked (narrow windows) it stays short, above the settings
      const beside = window.matchMedia("(min-width: 1024px)").matches && r.clientHeight > 0;
      const tall = (beside ? r.clientHeight : Math.min(h * scale, h * 0.4)) / scale;
      setFit({ w, h, scale, tall });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(r);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // nothing inside is meant to be used: it is a picture that happens to be live (the box around the page still scrolls)
  useEffect(() => {
    page.current?.setAttribute("inert", "");
    chrome.current?.setAttribute("inert", "");
  }, []);

  // the top bar is a copy of the one on screen, taken again when a setting could have changed what is in it
  useEffect(() => {
    const t = window.setTimeout(() => {
      const real = document.querySelector<HTMLElement>("header .isl:not(.isl-pill)");
      if (!real || !bar.current) return;
      const copy = real.cloneNode(true) as HTMLElement;
      copy.classList.remove("isl-away"); // the real one is tucked out of the way while this window is open
      copy.removeAttribute("style");
      delete copy.dataset.open;
      copy.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
      bar.current.replaceChildren(copy);
    }, 60);
    return () => window.clearTimeout(t);
  }, [prefs]);

  const docks = prefs.sideDocks;
  return (
    <div ref={room} className="aps-fit" aria-hidden>
      <div className="aps-pv" style={{ width: fit.w * fit.scale, height: fit.tall * fit.scale }}>
        <div className="aps-pv-stage app-shell" style={{ width: fit.w, height: fit.tall, zoom: fit.scale }}>
          <BackdropStill />
          <div className="aps-pv-scroll" tabIndex={-1}>
            <div ref={page} className={`relative flex min-w-0 flex-col overflow-x-clip pb-6 ${docks ? "sd-room" : ""}`}>
              <div className="h-14 shrink-0 min-[1100px]:h-[4.5rem]" />
              <DashboardBody trades={list} still />
            </div>
          </div>
          <div ref={chrome} className="aps-pv-chrome" style={{ height: Math.min(fit.h, fit.tall) }}>
            <div ref={bar} className="absolute inset-x-0 top-0 flex h-14 items-start justify-center px-3 pt-2 min-[1100px]:h-[4.5rem]" />
            {docks && <SideDocks />}
          </div>
        </div>
      </div>
    </div>
  );
}
