import { useState } from "react";
import { firmById } from "@/lib/prop-firms";

/** Firms whose logo is drawn in white: they have a dark-ink twin (<id>-ink.png) for the light theme. */
const INK = new Set(["alpha", "apex", "ftmo", "fundednext", "the5ers", "topstep", "tpt", "tradeify"]);

/**
 * A firm's mark. If a logo file exists at /firms/<id>.svg (or .png) it is used; otherwise a quiet monogram tile in the
 * firm's accent colour. Drop official logo files into public/firms/ and they appear everywhere with no code change.
 */
export function FirmMark({ id, size = 36, className = "" }: { id?: string; size?: number; className?: string }) {
  const firm = firmById(id);
  const [ext, setExt] = useState<"png" | "svg" | null>("png");
  if (!firm) return null;
  const r = Math.round(size * 0.28);
  return (
    <span
      data-firm={firm.id}
      className={`firm-mark ${ext ? "has-logo" : ""} relative inline-grid shrink-0 place-items-center ${ext ? "" : "overflow-hidden border border-white/10 bg-gradient-to-b from-white/[0.08] to-white/[0.02]"} ${className}`}
      // A real logo is shown bare (no outline or ring around it); only the monogram fallback keeps a quiet tile.
      style={{ width: size, height: size, borderRadius: r, ...(ext ? {} : { boxShadow: `inset 0 1px 0 rgba(255,255,255,0.08), 0 0 0 1px ${firm.accent}1f` }) }}
      aria-hidden
    >
      {ext ? (
        <>
          <img
            src={`/firms/${firm.id}.${ext}`}
            alt=""
            className={`h-full w-full object-contain ${INK.has(firm.id) ? "firm-own" : ""}`}
            onError={() => setExt(ext === "png" ? "svg" : null)}
          />
          {INK.has(firm.id) && <img src={`/firms/${firm.id}-ink.png`} alt="" className="firm-ink h-full w-full object-contain" />}
        </>
      ) : (
        <>
          <span className="font-semibold tracking-tight text-foreground/90" style={{ fontSize: size * 0.36, fontFamily: '"Instrument Serif", ui-serif, serif', letterSpacing: "-0.02em" }}>
            {firm.mono}
          </span>
          <i className="absolute bottom-[0.1875rem] left-1/2 h-[2px] w-[34%] -translate-x-1/2 rounded-full" style={{ background: firm.accent, opacity: 0.85 }} />
        </>
      )}
    </span>
  );
}
