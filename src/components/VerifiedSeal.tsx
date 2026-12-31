import { useId } from "react";
import { cn } from "@/lib/utils";

/** A scalloped disc of radius `r` in the 24×24 box (12 lobes, as on the share card). */
function scallop(r: number): string {
  const pts: string[] = [];
  const steps = 96;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const rr = r * (0.92 + 0.08 * Math.cos(12 * a));
    pts.push(`${(12 + rr * Math.cos(a)).toFixed(2)} ${(12 + rr * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}

/** Rim (light to shade) and dish colours. Blue is the share card's own; green marks the promises under the checkout. */
const TONES = {
  blue: { rim: ["#b9e0ff", "#2f8cf5", "#0a47b8"], dish: ["#1f7cf0", "#3d9bff"] },
  green: { rim: ["#c4f8d8", "#22b85a", "#0b6330"], dish: ["#169c49", "#35cf72"] },
} as const;

const R = 11.6;
const RIM = scallop(R);
const DISH = scallop(R * 0.8);
const at = (dx: number, dy: number) => `${(12 + R * dx).toFixed(2)} ${(12 + R * dy).toFixed(2)}`;
const CHECK = `M${at(-0.34, 0.02)}L${at(-0.08, 0.28)}L${at(0.38, -0.24)}`;

/**
 * The "verified" seal as a small 3D object, the same one the share card draws (lib/shareCard/draw.ts): a bevelled rim
 * lit from the top-left, a dish lit from the other side, a glossy highlight, a white check and a soft shadow.
 */
export function VerifiedSeal({ className, size = 20, tone = "blue" }: { className?: string; size?: number; tone?: keyof typeof TONES }) {
  const c = TONES[tone];
  // every seal carries its own gradients: a shared id would break when the first one on the page is hidden
  const id = `seal${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={cn("shrink-0 overflow-visible [filter:drop-shadow(0_1px_1.5px_rgba(0,0,0,0.45))]", className)} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}r`} gradientUnits="userSpaceOnUse" x1={12 - R} y1={12 - R} x2={12 + R} y2={12 + R}>
          <stop offset="0" stopColor={c.rim[0]} />
          <stop offset="0.5" stopColor={c.rim[1]} />
          <stop offset="1" stopColor={c.rim[2]} />
        </linearGradient>
        <linearGradient id={`${id}f`} gradientUnits="userSpaceOnUse" x1={12 - R * 0.7} y1={12 - R * 0.7} x2={12 + R * 0.7} y2={12 + R * 0.7}>
          <stop offset="0" stopColor={c.dish[0]} />
          <stop offset="1" stopColor={c.dish[1]} />
        </linearGradient>
        <linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1="12" y1={12 - R} x2="12" y2={12 + R * 0.1}>
          <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${id}c`}><path d={DISH} /></clipPath>
      </defs>
      <path d={RIM} fill={`url(#${id}r)`} />
      <path d={DISH} fill={`url(#${id}f)`} stroke="#fff" strokeOpacity="0.28" strokeWidth="0.5" />
      <g clipPath={`url(#${id}c)`}>
        <ellipse cx={12 - R * 0.1} cy={12 - R * 0.32} rx={R * 0.78} ry={R * 0.5} transform={`rotate(-14 ${12 - R * 0.1} ${12 - R * 0.32})`} fill={`url(#${id}g)`} />
      </g>
      <path d={CHECK} transform="translate(0 0.9)" fill="none" stroke="#000" strokeOpacity="0.3" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d={CHECK} fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
