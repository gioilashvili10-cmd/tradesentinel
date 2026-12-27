/**
 * The second half: inside the mark. Openings of its shape in the same matte black, one behind another, each shut until
 * we come near, when it unwinds and springs open, then flares out of the way as we pass. Far off, the light we are
 * flying to. Also seen, small, through the doorway before we are through it (from T.open).
 */
import * as THREE from "three";
import { outlinePoints } from "./mark";
import { HOLE, opening, ringGeometry } from "./passage-ring";
import { disposeScene, type Act, type Stage } from "./studio";
import { T, clamp, inOut, mix, span, spring } from "./timing";

const RINGS = 30;
const END = 52; // how far off the light is

/** How fast we are flying (0..1) at second `t`: a surge, a long easing, a last push. */
const speedAt = (t: number) =>
  0.1 + 0.9 * inOut(span(t, T.dive, T.warp + 0.05)) - 0.8 * inOut(span(t, T.warp + 0.25, T.slow + 0.4)) + 0.55 * inOut(span(t, T.portal - 0.3, T.end));

/** The distance flown by second `t`, added up once so that any moment can be drawn on its own. */
const STEP = 1 / 240;
const flown = (() => {
  const d = [0];
  for (let t = STEP; t <= T.end + 0.2; t += STEP) d.push(d[d.length - 1] + (t < T.open ? 0 : speedAt(t)) * 14 * STEP);
  return (t: number) => d[Math.round(clamp(t, 0, T.end + 0.19) / STEP)] ?? d[d.length - 1];
})();

/** How far the passage has turned by second `t`: the way out (intro.ts) turns with it. */
export const rollAt = (t: number) => inOut(span(t, T.dive, T.end)) * 1.7;

export function createPassage(stage: Stage): Act {
  const { renderer, accent } = stage;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.environment = stage.env;
  const dark = new THREE.Color(0x020405), lightAir = new THREE.Color(0x7f9b9a);
  const fog = new THREE.FogExp2(dark.clone(), 0.04);
  scene.fog = fog;
  scene.background = fog.color;
  const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 200);

  const geometry = ringGeometry();
  const open = new THREE.InstancedBufferAttribute(new Float32Array(RINGS), 1);
  const glows = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 3), 3);
  geometry.setAttribute("aOpen", open);
  geometry.setAttribute("aGlow", glows);
  const matte = opening(new THREE.MeshStandardMaterial({ color: 0x24272e, roughness: 0.44, metalness: 0.2, envMapIntensity: 0.9 }), true);
  const rings = new THREE.InstancedMesh(geometry, matte, RINGS);
  rings.customDepthMaterial = opening(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), false);
  rings.castShadow = rings.receiveShadow = true;
  rings.frustumCulled = false;
  scene.add(rings);

  // the light at the end
  const sun = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(outlinePoints())), new THREE.MeshBasicMaterial({ fog: false }));
  sun.position.z = -END;
  sun.scale.setScalar(4.2);
  scene.add(sun);

  // a lamp over the viewer's shoulder, so each opening lays its shadow on the next
  const lamp = new THREE.SpotLight(0xf1f5ff, 0, 60, 1.25, 0.7, 0.8);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.camera.near = 0.5;
  lamp.shadow.camera.far = 40;
  lamp.shadow.bias = -0.0015;
  lamp.shadow.radius = 4;
  scene.add(lamp, lamp.target);
  const side = new THREE.DirectionalLight(accent, 0.9);
  side.position.set(6, -5, 2);
  const beyond = new THREE.PointLight(0xdffbf0, 12, 30, 1.3);
  scene.add(side, beyond, new THREE.HemisphereLight(0xbccbe0, 0x040608, 0.12));

  // where each opening hangs: not evenly, so it does not read as a pattern
  const depth = Array.from({ length: RINGS }, (_, k) => 2.4 + k * 1.42 + Math.sin(k * 1.9) * 0.38);
  const place = new THREE.Object3D(), white = new THREE.Color(0xdfe9ff), tone = new THREE.Color();
  let narrow = 1;

  return {
    scene,
    camera,
    resize(width, height) {
      camera.aspect = width / height;
      narrow = clamp(camera.aspect * 1.15, 0.62, 1); // a tall screen gets narrower openings
      camera.updateProjectionMatrix();
    },
    update(t) {
      const z = flown(t), speed = speedAt(t), end = span(t, T.portal - 0.45, T.portal + 0.3);

      // the camera has some weight: it swings wide of the middle and banks into the turn
      const swing = Math.sin(t * 2.3) * 0.22 * (1 - end), bob = Math.cos(t * 1.7) * 0.16 * (1 - end);
      camera.position.set(swing, bob, -z);
      camera.lookAt(-swing * 1.6, -bob * 1.6, -z - 9);
      camera.rotateZ(rollAt(t));
      camera.fov = mix(58, 80, clamp(speed));
      camera.updateProjectionMatrix();

      for (let k = 0; k < RINGS; k++) {
        const away = depth[k] - z; // how far ahead of us it is
        const near = clamp((10.5 - away) / 7); // 0 far off, 1 arrived
        const sprung = near <= 0 ? 0 : spring(near);
        const passing = clamp((2.4 - away) / 2.4);
        const leaving = clamp((t - T.portal + 0.15 - k * 0.012) / 0.4);
        open.setX(k, mix(0.3, 1, sprung) * (1 + 0.55 * passing * passing + 0.3 * inOut(leaving)) + 0.035 * Math.sin(t * 11 - k * 0.9) * near * (1 - near * 0.6));

        const turn = (k % 2 ? 1 : -1) * 1.15 * (1 - sprung); // wound up, and unwinding as we come
        place.position.set(Math.sin(k * 0.55) * 0.3, Math.cos(k * 0.43) * 0.24, -depth[k]);
        place.rotation.set(Math.sin(k * 2.1) * 0.07 * (1 - near), Math.cos(k * 1.3) * 0.07 * (1 - near), k * 0.21 + turn);
        place.scale.set(narrow, narrow, 1);
        place.updateMatrix();
        rings.setMatrixAt(k, place.matrix);

        // a pulse of light runs towards us; an edge also catches as it springs
        const wave = 24 - ((t * 24) % 30);
        const power = 0.015 + 0.75 * Math.exp(-((away - wave) ** 2) / 2.5) + 0.3 * Math.exp(-(((near - 0.5) / 0.2) ** 2)) + end * 0.25;
        tone.copy(k % 3 === 1 ? accent : white).multiplyScalar(power);
        glows.setXYZ(k, tone.r, tone.g, tone.b);
      }
      rings.instanceMatrix.needsUpdate = open.needsUpdate = glows.needsUpdate = true;

      // inside the openings and just ahead, so a ring we have passed can never black everything out
      lamp.position.set(-0.75, 0.85, -z - 0.25);
      lamp.target.position.set(0.3, -0.4, -z - 8);
      lamp.intensity = 17;
      beyond.position.set(0, 0, -z - 13);
      beyond.intensity = 12 + 90 * end * end;

      sun.rotation.z = t * 0.9;
      (sun.material as THREE.MeshBasicMaterial).color.setRGB(0.85, 1, 0.95).multiplyScalar(1.4 + 4 * end * end);
      fog.color.copy(dark).lerp(lightAir, end * end);
      fog.density = 0.04 + 0.025 * end;
      return { exposure: 1.12, fringe: 0.018 * speed };
    },
    lighten() {
      lamp.castShadow = false;
    },
    dispose() {
      disposeScene(scene);
      rings.customDepthMaterial?.dispose();
      lamp.shadow.map?.dispose();
      rings.dispose();
    },
  };
}
