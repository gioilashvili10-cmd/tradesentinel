/**
 * The black shape of a side dock and the white light beneath its edge. Drawn once for the right edge; the left one is
 * its mirror image. The shape is that of the drawer that holds the trackers.
 */
export interface DockShape {
  width: number;
  height: number;
  rim: string;
  /** Where the rim leaves the screen edge and where it comes back to it. */
  from: number;
  to: number;
}

/**
 * The drawer, pulled out by `wide` drawing units, its two necks flattened by `flat` (0..1). Resting, it flares into
 * the screen edge above and below; fully out, those ears are gone and it meets the edge square.
 */
export function drawerShape(wide = 0, flat = 0): DockShape {
  const x = (v: number) => v + wide;
  // a point of a neck: where it is at rest, moving onto the straight top or bottom edge as the neck flattens
  const y = (v: number, edge: number) => v + (edge - v) * flat;
  const from = y(0, 199), to = y(2283, 2087);
  return {
    width: 480 + wide,
    height: 2420,
    rim: `M${x(480)} ${from}C${x(480)} ${y(117, 199)} ${x(394)} ${y(198, 199)} ${x(247)} 199L247 199C135 200 0 247 0 377V1900C0 2030 109 2085 238 2087L${x(238)} 2087C${x(385)} ${y(2090, 2087)} ${x(480)} ${y(2160, 2087)} ${x(480)} ${to}`,
    from,
    to,
  };
}

// the brighter patch that travels under the edge: a long faint tail, a middle and a short head
const COMET = ["sd-tail", "sd-mid", "sd-head"];

export function DockArt({ shape, side }: { shape: DockShape; side: "left" | "right" }) {
  const { width, rim, from, to } = shape;
  // the black runs a little past the screen edge, so no hairline can open between the two, even mid-animation
  const body = `${rim}H${width + 62}V${from}H${width}Z`;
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
