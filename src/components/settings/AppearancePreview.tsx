import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LayoutGrid, Share2 } from "lucide-react";
import { LogoMark } from "@/components/LogoMark";
import { PnlTrajectory } from "@/components/dashboard/overview/PnlTrajectory";
import { StatCards } from "@/components/dashboard/overview/StatCards";
import { TraderRadar } from "@/components/dashboard/overview/TraderRadar";
import { money } from "@/components/dashboard/overview/dashStats";
import "@/components/dashboard/overview/overview.css";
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

/** A small, live copy of the dashboard: the real cards, so every setting shows exactly as it will on the page. */
export function AppearancePreview() {
  const [trades] = useState<Trade[]>(() => (typeof window === "undefined" ? [] : loadTrades(true)));
  const sample = useMemo(sampleTrades, []);
  const list = trades.length >= 4 ? trades : sample;
  const total = list.reduce((s, t) => s + t.returned, 0);

  const room = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 0.5, width: 0, height: 0 });
  useLayoutEffect(() => {
    const r = room.current, s = stage.current;
    if (!r || !s) return;
    const measure = () => {
      // side by side it must fit the column's height too; stacked (narrow windows) only the width matters
      const tall = window.matchMedia("(min-width: 1024px)").matches && r.clientHeight > 0 ? r.clientHeight / s.offsetHeight : 1;
      const scale = Math.min(1, r.clientWidth / s.offsetWidth, tall);
      setFit({ scale, width: s.offsetWidth * scale, height: s.offsetHeight * scale });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(r);
    ro.observe(s);
    return () => ro.disconnect();
  }, []);

  // nothing inside is meant to be used: it is a picture that happens to be live
  useEffect(() => { stage.current?.setAttribute("inert", ""); }, []);

  return (
    <div ref={room} className="aps-fit" aria-hidden>
    <div className="aps-pv" style={{ width: fit.width || undefined, height: fit.height || undefined }}>
      <div ref={stage} className="aps-pv-stage" style={{ transform: `scale(${fit.scale})` }}>
        <div className="aps-pv-bar">
          <LogoMark className="h-6 w-6" />
          <b>Realm</b>
          <span className="aps-pv-tab"><LayoutGrid className="h-3.5 w-3.5" /></span>
          {Array.from({ length: 7 }, (_, i) => <i key={i} />)}
        </div>
        <div className="db-wrap">
          <section className="premium-card db-card aps-pv-hero">
            <p>Net P&amp;L</p>
            <div className={`metric-num gp-hero-num ${total >= 0 ? "neon-pos" : "neon-neg"}`}>{money(total, { cents: true })}</div>
            <div className="aps-pv-pills">
              <span><Share2 className="h-3 w-3" />Share</span>
            </div>
          </section>
          <StatCards trades={list} />
          <div className="aps-pv-grid">
            <TraderRadar trades={list} />
            <PnlTrajectory trades={list} />
          </div>
        </div>
      </div>
    </div>
    </div>
  );
}
