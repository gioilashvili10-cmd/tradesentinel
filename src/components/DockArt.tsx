/**
 * The black shape of a side dock and the white light beneath its edge. Drawn once for the right edge; the left one is
 * its mirror image. Two proportions: the small resting dock, and the wider drawer that holds the trackers.
 */
export interface DockShape {
  width: number;
  height: number;
  rim: string;
}

export const REST: DockShape = {
  width: 278,
  height: 1670,
  rim: "M278 0C278 90 228 152 143 153C78 154 0 190 0 290V1290C0 1390 63 1432 138 1434C223 1436 278 1490 278 1585",
};

export const DRAWER: DockShape = {
  width: 480,
  height: 2420,
  rim: "M480 0C480 117 394 198 247 199C135 200 0 247 0 377V1900C0 2030 109 2085 238 2087C385 2090 480 2160 480 2283",
};

// the brighter patch that travels under the edge: a long faint tail, a middle and a short head
const COMET = ["sd-tail", "sd-mid", "sd-head"];

export function DockArt({ shape, side }: { shape: DockShape; side: "left" | "right" }) {
  const { width, rim } = shape;
  // the black runs a little past the screen edge, so no hairline can open between the two, even mid-animation
  const body = `${rim}H${width + 62}V0H${width}Z`;
  return (
    <g transform={side === "left" ? `matrix(-1 0 0 1 ${width} 0)` : undefined}>
      {/* everything here lies UNDER the black shape, so only the light that spills past its edge is seen */}
      <g className="sd-under">
        <path className="sd-shade" d={body} />
        <g className="sd-steady">
          <path className="sd-bloom" d={rim} />
          <path className="sd-edge" d={rim} />
        </g>
        <g className="sd-travel">
          {COMET.map((part) => (
            <path key={part} className={`sd-comet ${part}`} d={rim} pathLength={100} />
          ))}
        </g>
      </g>
      <path className="sd-body" d={body} />
    </g>
  );
}
