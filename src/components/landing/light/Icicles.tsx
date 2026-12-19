import { useEffect, useRef } from "react";
import { ICES, attachIcicles } from "./icicles";

/** Ice hanging under the nav. Press an icicle and it drops, shatters on the bottom of the window, then regrows. */
export function Icicles({ hidden = false }: { hidden?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => (root.current ? attachIcicles(root.current) : undefined), []);

  return (
    <div className="es-ice" ref={root} hidden={hidden} aria-hidden>
      {/* shared gradients: the 3D look comes from lit facets, a bright core, a dark rim and a soft shadow */}
      <svg width="0" height="0" style={{ position: "absolute" }} focusable="false">
        <defs>
          <linearGradient id="es-ice-b" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#d9f0ff" stopOpacity=".96" />
            <stop offset=".2" stopColor="#f0faff" stopOpacity=".82" />
            <stop offset=".46" stopColor="#cbe8fb" stopOpacity=".5" />
            <stop offset=".74" stopColor="#8ec0e8" stopOpacity=".72" />
            <stop offset="1" stopColor="#4f86c4" stopOpacity=".95" />
          </linearGradient>
          <linearGradient id="es-ice-v" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".92" />
            <stop offset=".3" stopColor="#fff" stopOpacity=".1" />
            <stop offset=".82" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#fff" stopOpacity=".7" />
          </linearGradient>
        </defs>
      </svg>
      {ICES.map((c) => (
        <span
          key={c.id}
          className="es-ice-i"
          data-drip={c.drip ? "" : undefined}
          style={{ left: `${c.x}%`, ["--w" as string]: c.w, ["--h" as string]: c.h, ["--sk" as string]: c.sk, ["--fx" as string]: c.fx, ["--dd" as string]: `${c.dd}s` }}
        >
          <svg viewBox="0 0 24 100" preserveAspectRatio="none" focusable="false">
            <path d={c.d} fill="url(#es-ice-b)" />
            <path d={c.d} fill="url(#es-ice-v)" />
            <path d={c.rip} fill="none" stroke="rgba(255,255,255,.42)" strokeWidth="1" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <path d={c.sh} fill="none" stroke="rgba(48,100,172,.4)" strokeWidth="1.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <path d={c.hl2} fill="none" stroke="rgba(255,255,255,.5)" strokeWidth=".9" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <path d={c.hl} fill="none" stroke="rgba(255,255,255,.97)" strokeWidth="1.8" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <circle cx={12 - 2.2} cy="30" r="1" fill="rgba(255,255,255,.9)" />
            <circle cx={12 + 1.4} cy="47" r=".7" fill="rgba(255,255,255,.8)" />
            <path d={c.d} fill="none" stroke="rgba(104,160,212,.95)" strokeWidth="1" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
        </span>
      ))}
    </div>
  );
}
