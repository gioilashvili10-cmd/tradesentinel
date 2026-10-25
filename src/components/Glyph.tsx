import type { ReactNode, SVGProps } from "react";

/**
 * Trade Sentinel's own icon set — one consistent line style (1.6 stroke, round joins) with a
 * soft inner fill for depth. Replaces emoji everywhere an account or goal picks an "icon".
 * Stored values are the ids below; old emoji values are still understood and mapped.
 */
const P = ({ children }: { children: ReactNode }) => <>{children}</>;

const GLYPHS: Record<string, { label: string; body: ReactNode }> = {
  briefcase: {
    label: "Briefcase",
    body: (
      <P>
        <rect x="3" y="7.5" width="18" height="12" rx="3" className="g-fill" />
        <path d="M9 7.5v-1a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1M3 12.5h18M10.5 12.5V14h3v-1.5" />
      </P>
    ),
  },
  wallet: {
    label: "Wallet",
    body: (
      <P>
        <rect x="3.5" y="8" width="17" height="11.5" rx="3" className="g-fill" />
        <path d="M6 8V7a2 2 0 0 1 2-2h8.5a1.5 1.5 0 0 1 1.5 1.5V8" />
        <circle cx="16.3" cy="13.8" r="1.15" />
      </P>
    ),
  },
  target: {
    label: "Target",
    body: (
      <P>
        <circle cx="12" cy="12" r="8.5" className="g-fill" />
        <circle cx="12" cy="12" r="4.6" />
        <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      </P>
    ),
  },
  bolt: {
    label: "Bolt",
    body: <path d="M13.2 3 5.5 13.4h5.3L9.8 21l8.2-11h-5.4z" className="g-fill" />,
  },
  flame: {
    label: "Flame",
    body: (
      <path
        d="M12.2 2.8c.7 3.7-5.2 6-5.2 11.1a5 5 0 0 0 10 0c0-1.9-.8-3.3-1.9-4.4.1 2.1-.9 3.2-2 3.5 1.1-4.4-.2-8.2-.9-10.2z"
        className="g-fill"
      />
    ),
  },
  shield: {
    label: "Shield",
    body: (
      <P>
        <path d="M12 3.5 19 6v5.5c0 4.2-2.8 7.4-7 9-4.2-1.6-7-4.8-7-9V6z" className="g-fill" />
        <path d="m9 12 2.2 2.2L15.4 10" />
      </P>
    ),
  },
  rocket: {
    label: "Rocket",
    body: (
      <P>
        <path d="M12 3c3.2 1.8 5 5 5 8.5l-2 3.5H9l-2-3.5C7 8 8.8 4.8 12 3z" className="g-fill" />
        <circle cx="12" cy="9.4" r="1.6" />
        <path d="m7.4 13.4-2.4 3 3-.5M16.6 13.4l2.4 3-3-.5M10.6 17.6 12 20.5l1.4-2.9" />
      </P>
    ),
  },
  crown: {
    label: "Crown",
    body: <path d="m4 8 4 4 4-6 4 6 4-4-1.4 10H5.4z" className="g-fill" />,
  },
  gem: {
    label: "Gem",
    body: (
      <P>
        <path d="M6.2 4h11.6l3.7 5L12 20.5 2.5 9z" className="g-fill" />
        <path d="M2.5 9h19M9 4 7 9l5 11.5M15 4l2 5-5 11.5" />
      </P>
    ),
  },
  globe: {
    label: "Globe",
    body: (
      <P>
        <circle cx="12" cy="12" r="8.8" className="g-fill" />
        <ellipse cx="12" cy="12" rx="3.8" ry="8.8" />
        <path d="M3.2 12h17.6" />
      </P>
    ),
  },
  chart: {
    label: "Chart",
    body: (
      <P>
        <path d="M4 4.5V19.5h16" />
        <path d="m7.5 15.2 3.6-4 3 2.4 4.4-5.6" />
        <circle cx="18.5" cy="7.9" r="1.1" fill="currentColor" />
      </P>
    ),
  },
  layers: {
    label: "Layers",
    body: (
      <P>
        <path d="M12 4 20.5 8.5 12 13 3.5 8.5z" className="g-fill" />
        <path d="m3.5 12.6 8.5 4.5 8.5-4.5M3.5 16.4l8.5 4.5 8.5-4.5" />
      </P>
    ),
  },
  trophy: {
    label: "Trophy",
    body: (
      <P>
        <path d="M8 4h8v5a4 4 0 0 1-8 0z" className="g-fill" />
        <path d="M8 6H5v1.5A3 3 0 0 0 8 10.5M16 6h3v1.5a3 3 0 0 1-3 3M12 13v4M9.5 20h5M10 17h4" />
      </P>
    ),
  },
  star: {
    label: "Star",
    body: <path d="m12 3.6 2.6 5.3 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.8z" className="g-fill" />,
  },
  spark: {
    label: "Spark",
    body: <path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7z" className="g-fill" />,
  },
  compass: {
    label: "Compass",
    body: (
      <P>
        <circle cx="12" cy="12" r="8.8" className="g-fill" />
        <path d="m15.6 8.4-2.1 5.1-5.1 2.1 2.1-5.1z" />
      </P>
    ),
  },
};

export const GLYPH_IDS = Object.keys(GLYPHS);
/** Pickers: accounts and goals each show a curated subset. */
export const ACCOUNT_GLYPHS = ["briefcase", "wallet", "target", "bolt", "flame", "shield", "rocket", "crown", "gem", "layers"];
export const GOAL_GLYPHS = ["target", "wallet", "flame", "trophy", "star", "rocket", "gem", "shield", "spark", "chart"];

const EMOJI_MAP: Record<string, string> = {
  "💼": "briefcase", "💰": "wallet", "🎯": "target", "⚡": "bolt", "🔥": "flame", "🛡": "shield",
  "🚀": "rocket", "🏆": "trophy", "⭐": "star", "💎": "gem", "🧠": "spark", "🌐": "globe",
};

export function glyphId(value: string | null | undefined, fallback = "briefcase"): string {
  if (!value) return fallback;
  if (GLYPHS[value]) return value;
  const stripped = value.replace(/️/g, "");
  return EMOJI_MAP[stripped] ?? fallback;
}

export function Glyph({
  value,
  fallback,
  className = "h-4 w-4",
  ...rest
}: { value?: string | null; fallback?: string } & Omit<SVGProps<SVGSVGElement>, "value">) {
  const g = GLYPHS[glyphId(value, fallback)];
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`glyph ${className}`}
      aria-hidden
      {...rest}
    >
      {g.body}
    </svg>
  );
}

export function glyphLabel(value: string | null | undefined) {
  return GLYPHS[glyphId(value)].label;
}
