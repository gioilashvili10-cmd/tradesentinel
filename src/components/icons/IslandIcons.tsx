import { useId, type ReactNode } from "react";
import { ChainShape } from "@/components/icons/ChainIcon";

/**
 * The icons of the top bar island: solid, one colour (white on a dark island, black on a light one; the colour comes from CSS),
 * each with its own silhouette so no two pages look alike. Details are cut out of the solid shape through a mask.
 */
type Draw = { shape: ReactNode; cut?: ReactNode; over?: ReactNode };

function make(name: string, { shape, cut, over }: Draw) {
  const Icon = ({ className }: { className?: string; strokeWidth?: number }) => {
    const id = `isl-${name}-${useId().replace(/:/g, "")}`;
    return (
      <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
        {cut ? (
          <>
            <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
              <rect width="24" height="24" fill="#fff" />
              <g fill="#000">{cut}</g>
            </mask>
            <g mask={`url(#${id})`}>{shape}</g>
          </>
        ) : (
          shape
        )}
        {over}
      </svg>
    );
  };
  Icon.displayName = `IslandIcon(${name})`;
  return Icon;
}

const line = (width: number) => ({ stroke: "#000", strokeWidth: width, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const });
const ink = (width: number) => ({ stroke: "currentColor", strokeWidth: width, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const });

/** four tiles */
export const IslandDashboard = make("dash", {
  shape: (
    <>
      <rect x="3" y="3" width="8.4" height="8.4" rx="2.7" />
      <rect x="12.6" y="3" width="8.4" height="8.4" rx="2.7" />
      <rect x="3" y="12.6" width="8.4" height="8.4" rx="2.7" />
      <rect x="12.6" y="12.6" width="8.4" height="8.4" rx="2.7" />
    </>
  ),
});

/** a pie with one slice drawn out of it */
export const IslandStatistics = make("stats", {
  shape: <path d="M11 4.6A8.4 8.4 0 1 0 19.4 13H11z" />,
  over: <path d="M14 2.8A7.4 7.4 0 0 1 21.2 10H14z" {...ink(1.2)} fill="currentColor" />,
});

/** one big pencil */
export const IslandLog = make("log", {
  shape: <path d="M15 4.1a3 3 0 0 1 4.3 0l.7.7a3 3 0 0 1 0 4.3L9.7 19.4 4 21a.8.8 0 0 1-1-1l1.6-5.7z" />,
  cut: <path d="M13 6.1l5 5" {...line(1.5)} />,
});

/** a calendar page with a bold 17 cut into it */
export const IslandCalendar = make("cal", {
  shape: (
    <>
      <rect x="3" y="4.2" width="18" height="17" rx="4" />
      <rect x="7.1" y="2" width="2.2" height="4.6" rx="1.1" />
      <rect x="14.7" y="2" width="2.2" height="4.6" rx="1.1" />
    </>
  ),
  cut: (
    <>
      <rect x="3" y="8.6" width="18" height="1.3" />
      <path d="M7.1 13.3l2.3-1.5h1.5v6.5H9.3v-4.5l-1.2.8z" stroke="#000" strokeWidth=".5" strokeLinejoin="round" />
      <path d="M12.3 11.8h5.1v1.5l-2.9 5h-2l2.8-4.8h-3z" stroke="#000" strokeWidth=".5" strokeLinejoin="round" />
    </>
  ),
});

/** a folded newspaper */
export const IslandNews = make("news", {
  shape: (
    <>
      <rect x="6.2" y="3.4" width="15" height="17.4" rx="3" />
      <path d="M8 8.2H5a2.4 2.4 0 0 0-2.4 2.4v7.8a2.4 2.4 0 0 0 2.4 2.4h5z" />
    </>
  ),
  cut: (
    <>
      <path d="M6.3 9v8.6" {...line(1.3)} />
      <rect x="9.3" y="6.6" width="8.8" height="4.6" rx="1.2" />
      <rect x="9.3" y="13.2" width="8.8" height="1.6" rx=".8" />
      <rect x="9.3" y="16.4" width="6" height="1.6" rx=".8" />
    </>
  ),
});

/** a shield with a tick: the rules you keep */
export const IslandDiscipline = make("disc", {
  shape: <path d="M11.5 2.4a1.4 1.4 0 0 1 1 0l7 2.6c.6.2 1 .8 1 1.5v4.9c0 4.8-3.3 8.3-8 10.2a1.4 1.4 0 0 1-1 0c-4.700-1.900-8-5.400-8-10.200V6.500c0-.7.4-1.300 1-1.500z" />,
  cut: <path d="M8.2 11.9l2.6 2.6 5-5.200" {...line(2.2)} />,
});

/** a folder */
export const IslandReviews = make("rev", {
  shape: <path d="M3 7a3.200 3.200 0 0 1 3.200-3.200h3.600c.8 0 1.500.3 2.100.9l.8.9h5.100A3.200 3.200 0 0 1 21 8.800v8.800a3.200 3.200 0 0 1-3.200 3.200H6.200A3.200 3.200 0 0 1 3 17.600z" />,
  cut: <path d="M3 9.800h18" {...line(1.4)} />,
});

/** a board on its stand, with a line drawn across it */
export const IslandBoard = make("board", {
  shape: <rect x="2.6" y="3" width="18.8" height="13.6" rx="3" />,
  cut: <path d="M6.4 11.800c1.300-3 2.600 1 4-.8s1.800-3.200 3.200-2 2.200.2 3.800-1.800" {...line(1.6)} />,
  over: <path d="M8.600 17.400L6.600 21.400M15.400 17.400l2 4" {...ink(2)} />,
});

/** a planet with its ring */
export const IslandGalaxy = make("gal", {
  shape: (
    <>
      <path d="M2 12a10 3.700 0 0 1 20 0" transform="rotate(-24 12 12)" {...ink(1.8)} />
      <circle cx="12" cy="12" r="6.400" />
    </>
  ),
  cut: <path d="M2 12a10 3.700 0 0 0 20 0" transform="rotate(-24 12 12)" {...line(3.6)} />,
  over: <path d="M2 12a10 3.700 0 0 0 20 0" transform="rotate(-24 12 12)" {...ink(1.8)} />,
});

/** a lab flask */
export const IslandBacktest = make("bt", {
  shape: (
    <>
      <path d="M9.200 3.600h5.600v5l4.500 7.900a3.200 3.200 0 0 1-2.800 4.800H7.500a3.200 3.200 0 0 1-2.800-4.800l4.500-7.900z" />
      <rect x="7.600" y="2.200" width="8.800" height="2.500" rx="1.250" />
    </>
  ),
  cut: (
    <>
      <path d="M6.200 14.400c2-1.400 3.700.9 5.900.2s3.600-1.500 5.800-.4" {...line(1.5)} />
      <circle cx="10.200" cy="18" r="1.150" />
      <circle cx="14" cy="17" r=".8" />
    </>
  ),
});

/** two people */
export const IslandAdmin = make("adm", {
  shape: (
    <>
      <circle cx="16.400" cy="7" r="3.200" />
      <path d="M10.200 19.800v-.4a6.200 6.400 0 0 1 12.200 0v.4z" />
    </>
  ),
  cut: (
    <>
      <circle cx="8.600" cy="9" r="4.700" />
      <path d="M.8 22v-1a7.800 8 0 0 1 15.6 0v1z" />
    </>
  ),
  over: (
    <>
      <circle cx="8.600" cy="9" r="3.500" />
      <path d="M2.200 21.400v-.4a6.400 6.600 0 0 1 12.8 0v.4z" />
    </>
  ),
});

/** the chain the owner picked */
export const IslandLinks = make("links", { shape: <ChainShape fill="currentColor" /> });

/** Pulse: a speech bubble with a heartbeat cut through it */
export const IslandPulse = make("pulse", {
  shape: <path d="M21.6 11.3c0 4.7-4.3 8.4-9.6 8.4-1.2 0-2.4-.2-3.4-.6L3.6 21l1.4-4.1c-1.6-1.5-2.6-3.4-2.6-5.6 0-4.7 4.3-8.4 9.6-8.4s9.6 3.7 9.6 8.4z" />,
  cut: <path d="M6 11.6h2.8l1.7-3.5 2.8 6.6 1.6-3.1H18" {...line(1.9)} />,
});

export const ISLAND_ICONS: Record<string, ReturnType<typeof make>> = {
  "/pulse": IslandPulse,
  "/dashboard": IslandDashboard,
  "/statistics": IslandStatistics,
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
