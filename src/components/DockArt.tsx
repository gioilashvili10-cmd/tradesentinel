/**
 * The black shape of a side dock and the white light beneath its edge. Drawn once for the right edge; the left one is
 * its mirror image. The shape is that of the drawer that holds the trackers.
 */
export interface DockShape {
  width: number;
  height: number;
  rim: string;
}

/**
 * The drawer, pulled out by `wide` and `tall` drawing units. Only the straight stretches get longer, so the necks and
 * corners keep their shape at every size.
 */
export function drawerShape(wide = 0, tall = 0): DockShape {
  const x = (v: number) => v + wide;
  const y = (v: number) => v + tall;
  return {
    width: 480 + wide,
    height: 2420 + tall,
    rim: `M${x(480)} 0C${x(480)} 117 ${x(394)} 198 ${x(247)} 199L247 199C135 200 0 247 0 377V${y(1900)}C0 ${y(2030)} 109 ${y(2085)} 238 ${y(2087)}L${x(238)} ${y(2087)}C${x(385)} ${y(2090)} ${x(480)} ${y(2160)} ${x(480)} ${y(2283)}`,
  };
}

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
