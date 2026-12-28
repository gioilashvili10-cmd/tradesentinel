/**
 * The Realm mark as a solid that can open: a soft cushion with the logo's silhouette, whose middle parts into a doorway
 * of the same shape (`open` 0 is the logo as it is; towards 1 it is a thin ring).
 */
import * as THREE from "three";
import { radiusAt } from "../outline";
import { mix } from "../timing";

const AROUND = 180; // steps round the outline
const ACROSS = 36; // steps from the inner edge to the outer one
const LOOP = ACROSS * 2 + 1; // over the front, then back under
const THICK = 0.36;

export function createMark() {
  const position = new THREE.BufferAttribute(new Float32Array(AROUND * LOOP * 3), 3);
  const normal = new THREE.BufferAttribute(new Float32Array(AROUND * LOOP * 3), 3);
  const index: number[] = [];
  for (let i = 0; i < AROUND; i++) {
    for (let k = 0; k < LOOP; k++) {
      const a = i * LOOP + k, b = ((i + 1) % AROUND) * LOOP + k, c = i * LOOP + ((k + 1) % LOOP), d = ((i + 1) % AROUND) * LOOP + ((k + 1) % LOOP);
      index.push(a, b, c, c, b, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", position);
  geometry.setAttribute("normal", normal);
  geometry.setIndex(index);

  const radius = Array.from({ length: AROUND }, (_, i) => radiusAt((i / AROUND) * Math.PI * 2));
  let shaped = -1;
  const shape = (open: number) => {
    if (Math.abs(open - shaped) < 0.001) return;
    shaped = open;
    const P = position.array as Float32Array;
    for (let i = 0; i < AROUND; i++) {
      const a = (i / AROUND) * Math.PI * 2, R = radius[i], cos = Math.cos(a), sin = -Math.sin(a);
      const inner = open * R, lip = R * Math.min(open * 0.9, (1 - open) * 0.45); // how far the inner edge is rounded
      for (let k = 0; k < LOOP; k++) {
        const front = k <= ACROSS, j = front ? k : LOOP - 1 - k;
        const u = (1 - Math.cos((Math.PI * j) / ACROSS)) / 2; // closer together at both edges, where it curves
        const q = inner + u * mix(0.64, R, u * u) * (1 - open); // rounder towards the middle, so no creases run into it
        const d = q - inner;
        const round = lip > 0 && d < lip ? Math.sqrt(Math.max(0, 1 - ((lip - d) / lip) ** 2)) : 1;
        const z = THICK * (1 - open * 0.3) * Math.sqrt(Math.max(0, 1 - u ** 2.5)) * round * (1 - (1 - R) * u ** 3 * 0.5);
        const v = (i * LOOP + k) * 3;
        P[v] = cos * q;
        P[v + 1] = sin * q;
        P[v + 2] = front ? z : -z;
      }
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    if (open < 0.002) {
      // every step round meets in one point front and back: give it one normal, or it shows as a star
      const N = geometry.attributes.normal as THREE.BufferAttribute;
      for (let i = 0; i < AROUND; i++) {
        N.setXYZ(i * LOOP, 0, 0, 1);
        N.setXYZ(i * LOOP + LOOP - 1, 0, 0, -1);
      }
    }
    geometry.computeBoundingSphere();
  };
  shape(0);
  return { geometry, shape };
}

/** Points along the outline, for flat shapes and wires in its image. */
export const outlinePoints = (n = 144) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2, r = radiusAt(a);
  return new THREE.Vector2(Math.cos(a) * r, -Math.sin(a) * r);
});
