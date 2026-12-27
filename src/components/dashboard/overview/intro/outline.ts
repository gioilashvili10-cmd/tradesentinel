/** The Realm mark's outline: radius every 5 degrees from its centre (clockwise from the right), traced from the artwork. */
export const OUTLINE = [.99,.956,.902,.822,.738,.67,.626,.592,.575,.56,.557,.557,.567,.582,.606,.641,.689,.751,.824,.89,.946,.976,.988,.976,.941,.895,.831,.763,.704,.655,.621,.594,.579,.57,.572,.577,.589,.611,.643,.689,.748,.812,.87,.914,.946,.963,.966,.956,.934,.895,.841,.78,.721,.67,.633,.604,.584,.57,.565,.565,.572,.584,.604,.636,.675,.731,.795,.861,.914,.961,.99,1];

/** Its radius at any angle, on a smooth curve through those (straight pieces would show as creases on the solid). */
export function radiusAt(angle: number) {
  const u = ((((angle / (Math.PI * 2)) % 1) + 1) % 1) * 72, i = Math.floor(u), f = u - i;
  const p0 = OUTLINE[(i + 71) % 72], p1 = OUTLINE[i % 72], p2 = OUTLINE[(i + 1) % 72], p3 = OUTLINE[(i + 2) % 72];
  return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
}

/** The outline as an SVG path, `size` being its longest radius. */
export function logoPath(x: number, y: number, size: number, turn: number) {
  let d = "";
  for (let i = 0; i < 180; i++) {
    const at = (i / 180) * Math.PI * 2, a = at + turn, r = radiusAt(at) * size;
    d += `${i ? "L" : "M"}${(x + Math.cos(a) * r).toFixed(1)} ${(y + Math.sin(a) * r).toFixed(1)}`;
  }
  return `${d}Z`;
}
