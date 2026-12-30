/**
 * One opening of the passage: the mark's outline as a soft rounded lip with a wide wall round it. The inner edge is
 * held apart from the rest (attribute aEdge) so that each copy can be open or shut by its own amount.
 */
import * as THREE from "three";
import { radiusAt } from "../outline";

const AROUND = 140;
const LIP = 0.55; // how far in the edge is rounded
const THICK = 0.36;
const WIDE = 4.2; // the wall beyond the edge
export const HOLE = 1.55; // the doorway's size when fully open

export function ringGeometry() {
  // across the wall: a fat round edge like the mark's own, a hollow, a second low swell; front, then the same behind
  const front: Array<[off: number, z: number, nr: number, nz: number]> = [];
  for (let j = 0; j <= 14; j++) {
    const a = (j / 14) * (Math.PI / 2), nr = -Math.cos(a) / LIP, nz = Math.sin(a) / THICK, n = Math.hypot(nr, nz);
    front.push([LIP * (1 - Math.cos(a)), THICK * Math.sin(a), nr / n, nz / n]);
  }
  const height = (off: number) => THICK * (0.5 + 0.5 * Math.exp(-(((off - LIP) / 0.55) ** 2)) + 0.38 * Math.exp(-(((off - 2.1) / 0.6) ** 2)));
  for (let off = LIP + 0.14; off < WIDE; off += off < 2.9 ? 0.16 : 0.65) {
    const slope = (height(off + 0.01) - height(off - 0.01)) / 0.02, n = Math.hypot(slope, 1);
    front.push([off, height(off), -slope / n, 1 / n]);
  }
  const loop = [...[...front].reverse().slice(0, -1).map(([off, z, nr, nz]) => [off, -z, nr, -nz] as const), ...front];

  const pos: number[] = [], nor: number[] = [], edge: number[] = [], lip: number[] = [], index: number[] = [];
  for (let i = 0; i < AROUND; i++) {
    const a = (i / AROUND) * Math.PI * 2, r = radiusAt(a) * HOLE, cos = Math.cos(a), sin = -Math.sin(a);
    for (const [off, z, nr, nz] of loop) {
      pos.push(cos * off, sin * off, z);
      nor.push(cos * nr, sin * nr, nz);
      edge.push(cos * r, sin * r);
      lip.push(Math.exp(-off * 60) * (z >= 0 ? 1 : 0.4));
    }
  }
  const L = loop.length;
  for (let i = 0; i < AROUND; i++) {
    for (let k = 0; k < L - 1; k++) {
      const a = i * L + k, b = ((i + 1) % AROUND) * L + k;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("aEdge", new THREE.Float32BufferAttribute(edge, 2));
  g.setAttribute("aLip", new THREE.Float32BufferAttribute(lip, 1));
  g.setIndex(index);
  return g;
}

const DECLARE = "attribute vec2 aEdge; attribute float aLip; attribute float aOpen; attribute vec3 aGlow; varying float vLip; varying vec3 vGlow;\n";
const PLACE = "vec3 transformed = vec3(position.xy + aEdge * aOpen, position.z); vLip = aLip; vGlow = aGlow;";

/** Teaches a three.js material to open the edge per copy, and to light it. */
export function opening<M extends THREE.Material>(material: M, lit: boolean): M {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = DECLARE + shader.vertexShader.replace("#include <begin_vertex>", PLACE);
    if (lit) shader.fragmentShader = "varying float vLip; varying vec3 vGlow;\n" + shader.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * vLip;");
  };
  material.customProgramCacheKey = () => `ring-${lit}`;
  return material;
}
