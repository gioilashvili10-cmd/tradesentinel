import { useCallback, useEffect, useRef, useState } from "react";
import { registerIsland, type ToastItem } from "@/lib/island-toast";
import { RollingText } from "@/components/RollingText";

function Icon({ kind }: { kind: ToastItem["kind"] }) {
  if (kind === "loading") {
    return (
      <svg viewBox="0 0 28 28" className="itoast-spin" aria-hidden>
        <circle cx="14" cy="14" r="10" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.4" />
        <path d="M14 4a10 10 0 0 1 10 10" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 28 28" aria-hidden className={`itoast-svg is-${kind}`}>
      <circle className="itoast-disc" cx="14" cy="14" r="12" />
      <circle className="itoast-ring" cx="14" cy="14" r="12" pathLength={1} />
      {(kind === "success" || kind === "celebrate") && <path className="itoast-mark" d="M8.6 14.4l3.6 3.6 7.2-8" pathLength={1} />}
      {kind === "error" && <path className="itoast-mark" d="M9.6 9.6l8.8 8.8M18.4 9.6l-8.8 8.8" pathLength={1} />}
      {kind === "warning" && <path className="itoast-mark" d="M14 8.6v6.4M14 18.9v.1" pathLength={1} />}
      {(kind === "info" || kind === "default") && <path className="itoast-mark" d="M14 13v6M14 9.1v.1" pathLength={1} />}
    </svg>
  );
}

/**
 * A notification written by the top bar: it grows downward (same drawer as the greeting), draws its icon — a ring and
 * a check for "saved" — rests a few seconds and folds back. A newer message replaces the old one in place.
 */
/** Writes text in: every character (or word) rises out of a blur, one after another (CSS: .sp-w, --d is each piece's delay). */
function Split({ text, by, base, step }: { text: string; by: "char" | "word"; base: number; step: number }) {
  let n = 0;
  const words = text.split(" ");
  return (
    <span aria-label={text}>
      {words.map((w, wi) => (
        <span key={wi} aria-hidden>
          {by === "char" ? (
            <span className="sp-nw">
              {Array.from(w).map((ch, ci) => (
                <span key={ci} className="sp-w" style={{ ["--d" as string]: `${base + n++ * step}ms` }}>
                  {ch}
                </span>
              ))}
            </span>
          ) : (
            <span className="sp-w" style={{ ["--d" as string]: `${base + n++ * step}ms` }}>
              {w}
            </span>
          )}
          {wi < words.length - 1 ? " " : null}
        </span>
      ))}
    </span>
  );
}

export function IslandToast() {
  const [item, setItem] = useState<ToastItem | null>(null);
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const gone = useRef<number | undefined>(undefined);
  const openRaf = useRef<number | undefined>(undefined);
  const [ringOn, setRingOn] = useState(false);
  const kindRef = useRef<string>("");
  const crRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const anims = useRef<Animation[]>([]);
  const natural = useRef(0);
  const wasOpen = useRef(false);
  const openRef = useRef(false);
  const replayT = useRef<number | undefined>(undefined);
  openRef.current = open;

  const close = useCallback(() => {
    window.clearTimeout(timer.current);
    setOpen(false);
    window.clearTimeout(gone.current);
    gone.current = window.setTimeout(() => setItem(null), kindRef.current === "celebrate" ? 1500 : 1100);
  }, []);

  useEffect(() => {
    return registerIsland((t, dismissId) => {
      if (!t) {
        setItem((cur) => {
          if (cur && (dismissId === undefined || cur.id === dismissId)) close();
          return cur;
        });
        return;
      }
      window.clearTimeout(gone.current);
      window.clearTimeout(timer.current);
      // the celebration asked for again while it is still on screen: fade its content out and write it in again without folding the bar
      const replay = t.kind === "celebrate" && kindRef.current === "celebrate" && openRef.current;
      kindRef.current = t.kind;
      setItem(t);
      cancelAnimationFrame(openRaf.current ?? 0);
      window.clearTimeout(replayT.current);
      if (replay) {
        setOpen(false);
        replayT.current = window.setTimeout(() => setOpen(true), 520);
      } else {
        // mounted closed first, so opening is a transition
        openRaf.current = requestAnimationFrame(() => (openRaf.current = requestAnimationFrame(() => setOpen(true))));
      }
      if (Number.isFinite(t.duration)) timer.current = window.setTimeout(close, t.duration);
    });
  }, [close]);

  useEffect(() => () => {
    window.clearTimeout(timer.current);
    window.clearTimeout(gone.current);
    cancelAnimationFrame(openRaf.current ?? 0);
    window.clearTimeout(replayT.current);
  }, []);

  // the bright stretches of the celebration ring travel around the perimeter: advance the mask's start angle every frame
  const celebrating = item?.kind === "celebrate";
  // The celebration morphs the bar like a Dynamic Island: width first, then the card drops open with a small spring; closing is the reverse
  // (content writes out, card lifts, bar narrows). Explicit px sizes driven by the Web Animations API, measured from layout (offsetWidth/
  // offsetHeight ignore the bar's entrance scale), so nothing depends on intrinsic-size transitions.
  const islRef = useRef<HTMLElement | null>(null);
  useEffect(() => () => { islRef.current?.style.removeProperty("min-width"); }, [celebrating]);
  useEffect(() => {
    const card = cardRef.current;
    const isl = card?.closest(".isl") as HTMLElement | null;
    const content = card?.querySelector(".itoast-in") as HTMLElement | null;
    if (!celebrating || !card || !isl || !content) {
      anims.current.forEach((a) => a.cancel());
      anims.current = [];
      wasOpen.current = false;
      isl?.style.removeProperty("min-width");
      return;
    }
    islRef.current = isl;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || typeof card.animate !== "function";
    if (!open && !wasOpen.current) {
      natural.current = isl.offsetWidth; // mounted closed: the row's own width
      return;
    }
    wasOpen.current = true;
    if (reduced) {
      card.style.height = open ? "auto" : "0px";
      return;
    }
    const target = Math.min(600, window.innerWidth - 24);
    const curW = isl.offsetWidth;
    const curH = card.offsetHeight;
    // The card's end height is measured at the width it will end up with, not the bar's current (narrower) width.
    content.style.width = `${target - 2}px`;
    const endH = content.offsetHeight;
    content.style.width = "";
    anims.current.forEach((a) => a.cancel());
    anims.current = [];
    const run = (el: HTMLElement, from: string, to: string, o: KeyframeAnimationOptions) => {
      const a = el.animate([{ [el === isl ? "minWidth" : "height"]: from }, { [el === isl ? "minWidth" : "height"]: to }], { fill: "both", ...o });
      anims.current.push(a);
      return a;
    };
    if (open) {
      if (natural.current < target) {
        // Once wide enough, hand the width back to the layout (min-width keeps it wide) so hover-expanding nav never clips.
        const w = run(isl, `${curW}px`, `${target}px`, { duration: 900, easing: "cubic-bezier(.22, 1, .36, 1)" });
        w.finished.then(() => { isl.style.minWidth = `${target}px`; w.cancel(); }).catch(() => {});
      }
      const h = run(card, `${curH}px`, `${endH}px`, { duration: 1100, delay: 120, easing: "cubic-bezier(.3, 1.18, .42, 1)" });
      h.finished.then(() => { card.style.height = "auto"; h.cancel(); }).catch(() => {});
    } else {
      const h = run(card, `${curH}px`, "0px", { duration: 760, delay: 300, easing: "cubic-bezier(.65, 0, .35, 1)" });
      h.finished.then(() => { card.style.height = ""; }).catch(() => {});
      isl.style.minWidth = "";
      if (natural.current < target) {
        const w = run(isl, `${curW}px`, `${natural.current}px`, { duration: 760, delay: 520, easing: "cubic-bezier(.65, 0, .35, 1)" });
        w.finished.then(() => w.cancel()).catch(() => {});
      }
    }
  }, [celebrating, open, item?.n]);

  useEffect(() => {
    if (!celebrating) return setRingOn(false);
    if (!open) return;
    const h = window.setTimeout(() => setRingOn(true), 350);
    return () => window.clearTimeout(h);
  }, [celebrating, open, item?.n]);
  useEffect(() => {
    if (!celebrating) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const el = crRef.current;
      if (el) {
        el.style.setProperty("--ca", `${(((now - t0) / 3100) * 360) % 360}deg`);
        el.style.setProperty("--cb", `${(((now - t0) / 4600) * 360) % 360}deg`);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [celebrating, item?.n]);

  if (!item) return null;

  if (item.kind === "celebrate") {
    return (
      <div role="status" aria-live="polite" className={`itoast ${open ? "is-open" : ""}`} data-kind="celebrate" ref={cardRef}>
        <div className="cr" aria-hidden ref={crRef}>
          {ringOn &&
            ["glow", "dust2", "dust", "line"].map((l) => (
              <i key={l} className={`cr-l cr-${l}`}>
                <b />
              </i>
            ))}
        </div>
        <div className="itoast-in itoast-cel" onClick={close}>
          <div className="cel-pad">
          <div className="cel-head">
            <div className="itoast-ic cel-rise" key={item.n} style={{ ["--od" as string]: "400ms", ["--cd" as string]: "170ms" }}>
              <Icon kind="celebrate" />
            </div>
            <div className="itoast-text">
              <div className="itoast-title cel-title">
                {typeof item.title === "string" ? <Split text={item.title} by="char" base={470} step={26} /> : item.title}
              </div>
              {item.description ? (
                <div className="itoast-desc cel-desc">
                  {typeof item.description === "string" ? <Split text={item.description} by="word" base={760} step={60} /> : item.description}
                </div>
              ) : null}
            </div>
          </div>
          {item.stats && item.stats.length > 0 && (
            <div className="cel-stats">
              {item.stats.map((s, i) => (
                <div
                  key={s.label}
                  className="cel-stat cel-rise"
                  style={{ ["--od" as string]: `${860 + i * 120}ms`, ["--cd" as string]: `${30 + (item.stats!.length - 1 - i) * 40}ms`, ["--ch" as string]: s.value.length }}
                >
                  <span className="cel-k">{s.label}</span>
                  <span className={`cel-v ${s.tone ? `is-${s.tone}` : ""}`}>
                    <RollingText key={item.n} text={s.value} play={open} delay={980 + i * 120} duration={1900} />
                  </span>
                </div>
              ))}
            </div>
          )}
          {item.progress && (
            <div className="cel-prog cel-rise" style={{ ["--od" as string]: "1250ms", ["--cd" as string]: "0ms" }}>
              <div className="cel-prog-row">
                <span>{item.progress.label}</span>
                <span>{Math.round(item.progress.value * 100)}%</span>
              </div>
              <div className="cel-bar">
                <i style={{ ["--w" as string]: `${Math.max(0, Math.min(1, item.progress.value)) * 100}%` }} />
              </div>
            </div>
          )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div role="status" aria-live="polite" className={`itoast ${open ? "is-open" : ""}`} data-kind={item.kind}>
      <div className="itoast-in" onClick={() => !item.action && close()}>
        <div className="itoast-ic" key={item.n}>
          <Icon kind={item.kind} />
        </div>
        <div className="itoast-text">
          <div className="itoast-title">{item.title}</div>
          {item.description ? <div className="itoast-desc">{item.description}</div> : null}
        </div>
        {item.action && (
          <button
            type="button"
            className="itoast-act"
            onClick={(e) => {
              e.stopPropagation();
              item.action!.onClick();
              close();
            }}
          >
            {item.action.label}
          </button>
        )}
      </div>
    </div>
  );
}
