import { cn } from "@/lib/utils";

const N = 8; // lobes
const SEAL = (() => {
  const pts: string[] = [];
  const steps = 120;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = 10.2 + 1.05 * Math.cos(N * a);
    pts.push(`${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
})();

/** Scalloped "verified" seal with a check mark. Seal takes `currentColor`; the check is `checkColor`. */
export function VerifiedSeal({ className, size = 20, checkColor = "#050505" }: { className?: string; size?: number; checkColor?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={cn("shrink-0", className)} aria-hidden="true">
      <path d={SEAL} fill="currentColor" />
      <path d="M7.6 12.4l3 3 5.8-6.3" fill="none" stroke={checkColor} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
