import { LOGO_PATH } from "@/lib/logo-path";

/** Trade Sentinel brand mark (single colour, inherits `currentColor`). */
export function LogoMark({ className, size, style }: { className?: string; size?: number; style?: React.CSSProperties }) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      style={style}
      fill="currentColor"
      aria-hidden="true"
    >
      <path fillRule="evenodd" d={LOGO_PATH} />
    </svg>
  );
}
