import type { ReactNode } from "react";

/**
 * Duotone "soft glass" icons for the top bar island. Every icon is a dark graphite back shape with a frosted light front shape that
 * has a bright rim and casts a soft shadow on the back one. Fills are gradients driven by CSS variables (--ic-a1/--ic-a2 strong,
 * --ic-b1/--ic-b2/--ic-b3 frosted, --ic-hl rim) so they follow the theme. The gradients live inside every icon, so the variables
 * resolve against the key the icon sits in.
 */
type Paint = {
  /** strong graphite fill */
  A: string;
  /** frosted front fill */
  B: string;
  /** rim colour for front shapes */
  hl: string;
  /** soft shadow filter for front shapes */
  S: string;
};

function make(name: string, draw: (p: Paint) => ReactNode) {
  const Icon = ({ className }: { className?: string; strokeWidth?: number }) => {
    const A = `url(#isl-${name}-a)`;
    const B = `url(#isl-${name}-b)`;
    const S = `url(#isl-${name}-s)`;
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none">
        <defs>
          <linearGradient id={`isl-${name}-a`} x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0" style={{ stopColor: "var(--ic-a1)" }} />
            <stop offset="1" style={{ stopColor: "var(--ic-a2)" }} />
          </linearGradient>
          <linearGradient id={`isl-${name}-b`} x1="0.1" y1="0" x2="0.4" y2="1">
            <stop offset="0" style={{ stopColor: "var(--ic-b1)" }} />
            <stop offset="0.48" style={{ stopColor: "var(--ic-b2)" }} />
            <stop offset="1" style={{ stopColor: "var(--ic-b3)" }} />
          </linearGradient>
          <linearGradient id={`isl-${name}-r`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--ic-hl)" }} />
            <stop offset="0.45" style={{ stopColor: "var(--ic-hl)", stopOpacity: 0.35 }} />
            <stop offset="1" style={{ stopColor: "var(--ic-hl)", stopOpacity: 0.08 }} />
          </linearGradient>
          <filter id={`isl-${name}-s`} x="-30%" y="-30%" width="160%" height="170%" colorInterpolationFilters="sRGB">
            <feDropShadow dx="0" dy="0.7" stdDeviation="0.75" floodColor="#10131c" floodOpacity="0.34" />
          </filter>
        </defs>
        {draw({ A, B, hl: `url(#isl-${name}-r)`, S })}
      </svg>
    );
  };
  Icon.displayName = `IslandIcon(${name})`;
  return Icon;
}

const rim = (hl: string) => ({ stroke: hl, strokeWidth: 0.8 });

/** four tiles: two graphite, two frosted */
export const IslandDashboard = make("dash", ({ A, B, hl, S }) => (
  <>
    <rect x="3" y="3" width="8.4" height="8.4" rx="2.7" fill={A} />
    <rect x="12.6" y="12.6" width="8.4" height="8.4" rx="2.7" fill={A} />
    <rect x="12.6" y="3" width="8.4" height="8.4" rx="2.7" fill={B} filter={S} {...rim(hl)} />
    <rect x="3" y="12.6" width="8.4" height="8.4" rx="2.7" fill={B} filter={S} {...rim(hl)} />
  </>
));

/** a frosted page with a graphite pencil */
export const IslandLog = make("log", ({ A, B, hl, S }) => (
  <>
    <g transform="rotate(40 17 13.6)">
      <rect x="15" y="4.6" width="4" height="12.4" rx="1.6" fill={A} />
      <path d="M15 17h4l-2 4.6z" fill={A} />
    </g>
    <rect x="3" y="3.4" width="13" height="17.4" rx="3.6" fill={B} filter={S} {...rim(hl)} />
    <rect x="6" y="8.2" width="6.6" height="1.6" rx=".8" fill={A} />
    <rect x="6" y="11.6" width="4.4" height="1.6" rx=".8" fill={A} />
  </>
));

/** the reference calendar: graphite header with pegs, frosted body with a bold 17 */
export const IslandCalendar = make("cal", ({ A, B, hl, S }) => (
  <>
    <path d="M3.2 9.4V8a3.6 3.6 0 0 1 3.6-3.6h10.4A3.6 3.6 0 0 1 20.8 8v1.4z" fill={A} />
    <rect x="7.2" y="2.3" width="2" height="3.6" rx="1" fill={A} />
    <rect x="14.8" y="2.3" width="2" height="3.6" rx="1" fill={A} />
    <path d="M3.2 10.2a2 2 0 0 1 2-2h13.6a2 2 0 0 1 2 2v7.2a3.4 3.4 0 0 1-3.4 3.4H6.6a3.4 3.4 0 0 1-3.4-3.4z" fill={B} filter={S} {...rim(hl)} />
    <path d="M7.1 13.3l2.3-1.5h1.5v6.5H9.3v-4.5l-1.2.8z" fill={A} stroke={A} strokeWidth=".5" strokeLinejoin="round" />
    <path d="M12.3 11.8h5.1v1.5l-2.9 5h-2l2.8-4.8h-3z" fill={A} stroke={A} strokeWidth=".5" strokeLinejoin="round" />
  </>
));

/** the reference cards: a graphite card behind a frosted one with two bars */
export const IslandNews = make("news", ({ A, B, hl, S }) => (
  <>
    <rect x="9" y="3" width="12" height="12.4" rx="3.6" fill={A} />
    <rect x="3" y="8.2" width="12.2" height="12.4" rx="3.6" fill={B} filter={S} {...rim(hl)} />
    <rect x="5.8" y="12.2" width="6.6" height="1.5" rx=".75" fill={A} />
    <rect x="5.8" y="15.4" width="4.2" height="1.5" rx=".75" fill={A} />
  </>
));

/** a graphite clipboard behind a frosted checklist card */
export const IslandDiscipline = make("disc", ({ A, B, hl, S }) => (
  <>
    <rect x="8.4" y="3" width="12.6" height="14" rx="3.6" fill={A} />
    <rect x="3" y="7.2" width="13.6" height="13.8" rx="3.8" fill={B} filter={S} {...rim(hl)} />
    <path d="M6 11.6l1 1 1.8-2" stroke={A} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="10.2" y="11" width="3.8" height="1.5" rx=".75" fill={A} />
    <path d="M6 16l1 1 1.8-2" stroke={A} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="10.2" y="15.4" width="3.8" height="1.5" rx=".75" fill={A} />
  </>
));

/** the reference folder: graphite back with a tab, frosted front panel */
export const IslandReviews = make("rev", ({ A, B, hl, S }) => (
  <>
    <path d="M3.2 7a3.2 3.2 0 0 1 3.2-3.2h3.5c.8 0 1.5.3 2.1.9l.8.9h5a3.2 3.2 0 0 1 3.2 3.2v9a3.2 3.2 0 0 1-3.2 3.2H6.4a3.2 3.2 0 0 1-3.2-3.2z" fill={A} />
    <path d="M3.2 12.4a3 3 0 0 1 3-3h11.6a3 3 0 0 1 3 3v5.4a3 3 0 0 1-3 3H6.2a3 3 0 0 1-3-3z" fill={B} filter={S} {...rim(hl)} />
  </>
));

/** a frosted board with a graphite pen */
export const IslandBoard = make("board", ({ A, B, hl, S }) => (
  <>
    <rect x="3" y="3.6" width="16.4" height="14.6" rx="4" fill={B} filter={S} {...rim(hl)} />
    <path d="M6.8 10.4c1.3-1.5 2.3 1.5 3.7 0s1.8-.3 2.5-.3" stroke={A} strokeWidth="1.5" strokeLinecap="round" />
    <g transform="rotate(42 17.4 16.6)">
      <rect x="15.5" y="8.4" width="3.8" height="11.4" rx="1.5" fill={A} />
      <path d="M15.5 19.8h3.8l-1.9 3.6z" fill={A} />
    </g>
  </>
));

/** a frosted planet with a graphite ring passing behind and in front of it */
export const IslandGalaxy = make("gal", ({ A, B, hl, S }) => (
  <>
    <g transform="rotate(-24 12 12)">
      <path d="M2 12a10 3.7 0 0 1 20 0" stroke={A} strokeWidth="1.9" strokeLinecap="round" />
    </g>
    <circle cx="12" cy="12" r="6.2" fill={B} filter={S} {...rim(hl)} />
    <g transform="rotate(-24 12 12)">
      <path d="M2 12a10 3.7 0 0 0 20 0" stroke={A} strokeWidth="1.9" strokeLinecap="round" />
    </g>
  </>
));

/** a frosted flask with graphite liquid */
export const IslandBacktest = make("bt", ({ A, B, hl, S }) => (
  <>
    <path d="M9.2 3.6h5.6v5l4.5 7.9a3.2 3.2 0 0 1-2.8 4.8H7.5a3.2 3.2 0 0 1-2.8-4.8l4.5-7.9z" fill={B} filter={S} {...rim(hl)} />
    <rect x="7.8" y="2.4" width="8.4" height="2.4" rx="1.2" fill={A} />
    <path d="M6.2 14.6h11.6l1.5 2.7a2.4 2.4 0 0 1-2.1 3.6H6.8a2.4 2.4 0 0 1-2.1-3.6z" fill={A} />
  </>
));

/** the reference pair of people: graphite one behind, frosted one in front */
export const IslandAdmin = make("adm", ({ A, B, hl, S }) => (
  <>
    <circle cx="16.2" cy="6.8" r="3.3" fill={A} />
    <path d="M9.8 20.8v-.4a6.2 6.4 0 0 1 12.4 0v.4z" fill={A} />
    <circle cx="8.6" cy="9" r="3.4" fill={B} filter={S} {...rim(hl)} />
    <path d="M2.2 21.6v-.4a6.4 6.6 0 0 1 12.8 0v.4z" fill={B} filter={S} {...rim(hl)} />
  </>
));

/** two chain links: a graphite one behind, a frosted one in front */
export const IslandLinks = make("links", ({ A, B, hl, S }) => (
  <g transform="rotate(-45 12 12)">
    <path d="M13.6 8.2h3.6a3.8 3.8 0 0 1 0 7.600h-3.6a3.8 3.8 0 0 1 0-7.600zm0 2.700a1.1 1.1 0 0 0 0 2.2h3.6a1.1 1.1 0 0 0 0-2.200z" fill={A} fillRule="evenodd" />
    <path d="M6.8 7h4.4a5 5 0 0 1 0 10H6.8a5 5 0 0 1 0-10zm0 3.400a1.6 1.6 0 0 0 0 3.200h4.4a1.6 1.6 0 0 0 0-3.200z" fill={B} fillRule="evenodd" filter={S} {...rim(hl)} />
  </g>
));

/** REALM Signature: an orbit around a four-point light */
export const IslandSignature = make("sig", ({ A, B, hl, S }) => (
  <>
    <ellipse cx="12" cy="12" rx="10" ry="4.2" stroke={A} strokeWidth="1.8" transform="rotate(-30 12 12)" />
    <path d="M12 3.5c.9 5 3.500 7.600 8.500 8.500-5 .9-7.600 3.500-8.500 8.500-.9-5-3.500-7.600-8.500-8.500 5-.9 7.600-3.500 8.500-8.500z" fill={B} filter={S} {...rim(hl)} />
  </>
));

export const ISLAND_ICONS: Record<string, ReturnType<typeof make>> = {
  "/signature": IslandSignature,
  "/dashboard": IslandDashboard,
  "/log": IslandLog,
  "/calendar": IslandCalendar,
  "/news": IslandNews,
  "/discipline": IslandDiscipline,
  "/reviews": IslandReviews,
  "/board": IslandBoard,
  "/galaxy": IslandGalaxy,
  "/links": IslandLinks,
  "/backtest": IslandBacktest,
  "/admin": IslandAdmin,
};
