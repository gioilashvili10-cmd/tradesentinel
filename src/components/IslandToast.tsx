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
  const widthAnim = useRef<Animation | null>(null);
  const natural = useRef(0);
  const wasOpen = useRef(false);
  const openRef = useRef(false);
  const replayT = useRef<number | undefined>(undefined);
  openRef.current = open;

  const close = useCallback(() => {
    window.clearTimeout(timer.current);
    setOpen(false);
    window.clearTimeout(gone.current);
    gone.current = window.setTimeout(() => setItem(null), kindRef.current === "celebrate" ? 1900 : 1100);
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
  // The bar's width is animated here, in explicit px: natural row width ↔ card width (a child's width can't drive a shrink-to-fit parent reliably)
  useEffect(() => {
    const isl = cardRef.current?.closest(".isl") as HTMLElement | null;
    if (!celebrating || !isl) {
      widthAnim.current?.cancel();
      widthAnim.current = null;
      wasOpen.current = false;
      return;
    }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || typeof isl.animate !== "function") return;
    const target = Math.min(388, window.innerWidth - 24);
    if (!open && !wasOpen.current) {
      natural.current = isl.getBoundingClientRect().width; // mounted closed: the row's own width
      return;
    }
    const from = isl.getBoundingClientRect().width;
    const to = open ? target : natural.current;
    if (!open && !wasOpen.current) return;
    wasOpen.current = true;
    if (natural.current >= target) return; // the row is already as wide as the card
    widthAnim.current?.cancel();
    widthAnim.current = isl.animate([{ width: `${from}px` }, { width: `${to}px` }], {
      duration: open ? 950 : 950,
      delay: open ? 0 : 700,
      easing: "cubic-bezier(.22, 1, .36, 1)",
      fill: "forwards",
    });
  }, [celebrating, open, item?.n]);

  useEffect(() => {
    if (!celebrating) return setRingOn(false);
    if (!open) return;
    const h = window.setTimeout(() => setRingOn(true), 450);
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
          <div className="cel-head">
            <div className="itoast-ic cel-rise" key={item.n} style={{ ["--od" as string]: "520ms", ["--cd" as string]: "300ms" }}>
              <Icon kind="celebrate" />
            </div>
            <div className="itoast-text">
              <div className="itoast-title cel-title">
                {typeof item.title === "string" ? <Split text={item.title} by="char" base={640} step={30} /> : item.title}
              </div>
              {item.description ? (
                <div className="itoast-desc cel-desc">
                  {typeof item.description === "string" ? <Split text={item.description} by="word" base={950} step={70} /> : item.description}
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
                  style={{ ["--od" as string]: `${1050 + i * 130}ms`, ["--cd" as string]: `${100 + (item.stats!.length - 1 - i) * 55}ms` }}
                >
                  <span className="cel-k">{s.label}</span>
                  <span className={`cel-v ${s.tone ? `is-${s.tone}` : ""}`}>
                    <RollingText key={item.n} text={s.value} play={open} delay={1200 + i * 130} duration={1900} />
                  </span>
                </div>
              ))}
            </div>
          )}
          {item.progress && (
            <div className="cel-prog cel-rise" style={{ ["--od" as string]: "1500ms", ["--cd" as string]: "0ms" }}>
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
