import type { ReactNode } from "react";

/**
 * Duotone "soft glass" icons for the top bar island. Each icon has a strong part (graphite on light themes) and a frosted part with a
 * white rim, both filled with gradients driven by CSS variables (--ic-a1/--ic-a2 strong, --ic-b1/--ic-b2 frosted, --ic-hl rim) so they
 * follow the theme. The gradients live inside every icon, so the variables resolve against the key the icon sits in.
 */
type Paint = { A: string; B: string; hl: string };

function make(name: string, draw: (p: Paint) => ReactNode) {
  const Icon = ({ className }: { className?: string; strokeWidth?: number }) => {
    const A = `url(#isl-${name}-a)`;
    const B = `url(#isl-${name}-b)`;
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none">
        <defs>
          <linearGradient id={`isl-${name}-a`} x1="0.15" y1="0" x2="0.85" y2="1">
            <stop offset="0" style={{ stopColor: "var(--ic-a1)" }} />
            <stop offset="1" style={{ stopColor: "var(--ic-a2)" }} />
          </linearGradient>
          <linearGradient id={`isl-${name}-b`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--ic-b1)" }} />
            <stop offset="1" style={{ stopColor: "var(--ic-b2)" }} />
          </linearGradient>
        </defs>
        {draw({ A, B, hl: "var(--ic-hl)" })}
      </svg>
    );
  };
  Icon.displayName = `IslandIcon(${name})`;
  return Icon;
}

const rim = (hl: string) => ({ stroke: hl, strokeWidth: 0.7 });

export const IslandDashboard = make("dash", ({ A, B, hl }) => (
  <>
    <rect x="3" y="3" width="8.4" height="8.4" rx="2.6" fill={A} />
    <rect x="12.6" y="3" width="8.4" height="8.4" rx="2.6" fill={B} {...rim(hl)} />
    <rect x="3" y="12.6" width="8.4" height="8.4" rx="2.6" fill={B} {...rim(hl)} />
    <rect x="12.6" y="12.6" width="8.4" height="8.4" rx="2.6" fill={A} />
  </>
));

export const IslandLog = make("log", ({ A, B, hl }) => (
  <>
    <rect x="3.2" y="3" width="13.6" height="17.6" rx="3.4" fill={B} {...rim(hl)} />
    <rect x="6.4" y="8" width="6.2" height="1.7" rx=".85" fill={A} />
    <rect x="6.4" y="11.6" width="4.2" height="1.7" rx=".85" fill={A} />
    <g transform="rotate(42 16.4 14.6)">
      <rect x="14.6" y="6.4" width="3.8" height="11.2" rx="1.5" fill={A} />
      <path d="M14.6 17.6h3.8l-1.9 4.2z" fill={A} />
    </g>
  </>
));

export const IslandCalendar = make("cal", ({ A, B, hl }) => (
  <>
    <rect x="3.2" y="5.4" width="17.6" height="15.6" rx="3.6" fill={B} {...rim(hl)} />
    <path d="M3.2 9.6V9a3.6 3.6 0 0 1 3.6-3.6h10.4A3.6 3.6 0 0 1 20.8 9v.6z" fill={A} />
    <rect x="7.4" y="2.6" width="2.2" height="4.4" rx="1.1" fill={A} />
    <rect x="14.4" y="2.6" width="2.2" height="4.4" rx="1.1" fill={A} />
    <rect x="6.8" y="12.6" width="2.6" height="2.6" rx=".9" fill={A} />
    <rect x="10.7" y="12.6" width="2.6" height="2.6" rx=".9" fill={A} />
    <rect x="14.6" y="12.6" width="2.6" height="2.6" rx=".9" fill={A} />
    <rect x="6.8" y="16.4" width="2.6" height="2.6" rx=".9" fill={A} />
  </>
));

export const IslandNews = make("news", ({ A, B, hl }) => (
  <>
    <rect x="8.2" y="3" width="12.8" height="14.6" rx="3.4" fill={A} />
    <rect x="3" y="7.4" width="13.4" height="13.6" rx="3.4" fill={B} {...rim(hl)} />
    <rect x="6" y="11.6" width="7.4" height="1.7" rx=".85" fill={A} />
    <rect x="6" y="15.2" width="5" height="1.7" rx=".85" fill={A} />
  </>
));

export const IslandDiscipline = make("disc", ({ A, B, hl }) => (
  <>
    <rect x="3.6" y="3" width="16.8" height="18" rx="4" fill={B} {...rim(hl)} />
    <path d="M7 8.6l1.2 1.2 2.1-2.4" stroke={A} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="12.2" y="8" width="5.2" height="1.7" rx=".85" fill={A} />
    <path d="M7 14.4l1.2 1.2 2.1-2.4" stroke={A} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="12.2" y="13.8" width="5.2" height="1.7" rx=".85" fill={A} />
  </>
));

export const IslandReviews = make("rev", ({ A, B, hl }) => (
  <>
    <rect x="5.2" y="3" width="15.6" height="18" rx="3.6" fill={B} {...rim(hl)} />
    <rect x="3" y="5.4" width="4.4" height="13.2" rx="2.2" fill={A} />
    <rect x="10.4" y="8" width="6.4" height="1.7" rx=".85" fill={A} />
    <rect x="10.4" y="11.6" width="6.4" height="1.7" rx=".85" fill={A} />
    <rect x="10.4" y="15.2" width="4" height="1.7" rx=".85" fill={A} />
  </>
));

export const IslandBoard = make("board", ({ A, B, hl }) => (
  <>
    <rect x="3" y="4" width="18" height="14.4" rx="4" fill={B} {...rim(hl)} />
    <path d="M7 9.4c1.4-1.4 2.4 1.6 3.8 0s2-.2 2.4-.2" stroke={A} strokeWidth="1.5" strokeLinecap="round" />
    <g transform="rotate(42 17.2 16.4)">
      <rect x="15.4" y="8" width="3.8" height="11.6" rx="1.5" fill={A} />
      <path d="M15.4 19.6h3.8l-1.9 3.6z" fill={A} />
    </g>
  </>
));

export const IslandGalaxy = make("gal", ({ A, B, hl }) => (
  <>
    <circle cx="12" cy="12" r="7" fill={B} {...rim(hl)} />
    <ellipse cx="12" cy="12" rx="10" ry="3.8" transform="rotate(-24 12 12)" stroke={A} strokeWidth="1.8" />
    <circle cx="17.4" cy="6.6" r="2" fill={A} />
  </>
));

export const IslandBacktest = make("bt", ({ A, B, hl }) => (
  <>
    <path d="M9.2 3.6h5.6v5l4.5 7.9a3.2 3.2 0 0 1-2.8 4.8H7.5a3.2 3.2 0 0 1-2.8-4.8l4.5-7.9z" fill={B} {...rim(hl)} />
    <rect x="7.8" y="2.4" width="8.4" height="2.4" rx="1.2" fill={A} />
    <path d="M6.2 14.6h11.6l1.5 2.7a2.4 2.4 0 0 1-2.1 3.6H6.8a2.4 2.4 0 0 1-2.1-3.6z" fill={A} />
  </>
));

export const IslandAdmin = make("adm", ({ A, B, hl }) => (
  <>
    <path d="M12 2.6l7.8 2.9v6.2c0 4.7-3.2 8.2-7.8 9.8-4.6-1.6-7.8-5.1-7.8-9.8V5.5z" fill={B} {...rim(hl)} />
    <path d="M8.5 12.2l2.5 2.5 4.6-5" stroke={A} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </>
));

export const ISLAND_ICONS: Record<string, ReturnType<typeof make>> = {
  "/dashboard": IslandDashboard,
  "/log": IslandLog,
  "/calendar": IslandCalendar,
  "/news": IslandNews,
  "/discipline": IslandDiscipline,
  "/reviews": IslandReviews,
  "/board": IslandBoard,
  "/galaxy": IslandGalaxy,
  "/backtest": IslandBacktest,
  "/admin": IslandAdmin,
};
