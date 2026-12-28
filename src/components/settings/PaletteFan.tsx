import type { CSSProperties } from "react";
import { luminance } from "@/lib/theme-preferences";

/** A palette as a hand of stitched swatch cards, fanned out, each with its code. Styled in appearance-studio.css. */
export function PaletteFan({ colours }: { colours: string[] }) {
  const mid = (colours.length - 1) / 2;
  return (
    <span className="aps-fan" style={{ "--gaps": Math.max(1, colours.length - 1) } as CSSProperties}>
      {colours.map((c, i) => (
        // --k: places from the middle; --t: the same as -1 … 1, for the tilt and the arc. Two colours may be equal.
        <i key={i} style={{ background: c, color: luminance(c) > 0.35 ? "#262a33" : "#fff", "--k": i - mid, "--t": mid ? (i - mid) / mid : 0 } as CSSProperties}>
          <span>#</span>
          <span>{c.slice(1).toUpperCase()}</span>
        </i>
      ))}
    </span>
  );
}
