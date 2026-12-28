/**
 * The first half: the mark itself. Close on its matte surface as light slides over it, back to see it whole, its middle
 * opens like a door (the other half shows through it), and we go in (until T.warp).
 */
import * as THREE from "three";
import { createMark, outlinePoints } from "./mark";
import { BACKDROP, DOOR_FRAGMENT, DOOR_VERTEX } from "./mark-shaders";
import { FULL } from "./shaders";
import { disposeScene, type Act, type Stage } from "./studio";
import { T, clamp, inOut, mix, out, span, spring } from "../timing";

export function createOpening(stage: Stage, inside: THREE.Texture): Act {
  const up = stage.accent;
  const scene = new THREE.Scene();
  scene.environment = stage.env;
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200);
  let width = 1, height = 1;

  // the wall behind
  const sheet = new THREE.PlaneGeometry(2, 2);
  const wall = new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader: BACKDROP, uniforms: { uAspect: { value: 1 }, uLight: { value: 0 }, uUp: { value: up } }, depthTest: false, depthWrite: false });
  const backdrop = new THREE.Mesh(sheet, wall);
  backdrop.renderOrder = -10;
  backdrop.frustumCulled = false;
  scene.add(backdrop);

  // the mark
  const mark = createMark();
  const matte = stage.matte();
  // a ripple that runs out through the body when something happens to it: it is soft
  const ripple = { uAmount: { value: 0 }, uPhase: { value: 0 } };
  matte.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, ripple);
    shader.vertexShader = "uniform float uAmount, uPhase;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "float run = sin(length(position.xy) * 8.0 - uPhase);\nvec3 transformed = position * (1.0 + uAmount * run * 0.6) + vec3(0.0, 0.0, sign(position.z) * uAmount * run * 0.5);",
    );
  };
  const logo = new THREE.Group();
  const body = new THREE.Mesh(mark.geometry, matte);
  body.frustumCulled = false;
  logo.add(body);
  // under the face are more of it: they come apart in depth before the way opens
  const layers = [1, 2, 3].map(() => {
    const layer = new THREE.Mesh(mark.geometry, matte);
    layer.frustumCulled = false;
    logo.add(layer);
    return layer;
  });

  // what shows through its middle
  const res = { value: new THREE.Vector2(1, 1) };
  const zoom = { value: 1 };
  const door = new THREE.Mesh(
    new THREE.ShapeGeometry(new THREE.Shape(outlinePoints())),
    new THREE.ShaderMaterial({ vertexShader: DOOR_VERTEX, fragmentShader: DOOR_FRAGMENT, uniforms: { uInside: { value: inside }, uRes: res, uZoom: zoom }, depthTest: false, depthWrite: false }),
  );
  door.renderOrder = -5;
  const rimPoints = outlinePoints(120).map((p) => new THREE.Vector3(p.x, p.y, 0));
  const rim = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPoints, true), 300, 0.011, 8, true),
    new THREE.MeshBasicMaterial(),
  );
  logo.add(door, rim);
  scene.add(logo);

  const key = new THREE.DirectionalLight(0xffffff, 0);
  const back = new THREE.DirectionalLight(0xdce8ff, 0);
  const tint = new THREE.DirectionalLight(up, 0);
  scene.add(key, back, tint);

  const eye = new THREE.Vector3(), aim = new THREE.Vector3(), white = new THREE.Color(0xffffff);

  return {
    scene,
    camera,
    resize(w, h) {
      width = w;
      height = h;
      res.value.set(w, h);
      wall.uniforms.uAspect.value = w / h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    update(t) {
      const fit = Math.min(1, (width / height) * 0.9); // a tall screen gets a smaller mark
      const size = 1.6 * fit;

      const pull = inOut(span(t, T.pull, T.hero));
      const settle = out(span(t, T.pull - 0.2, T.hero + 0.1));
      const open = clamp(spring(span(t, T.open, T.open + 0.46)), 0, 1.1) * 0.62 + inOut(span(t, T.dive, T.warp)) * 0.3;

      mark.shape(open);
      const rush = Math.pow(span(t, T.dive - 0.12, T.warp), 2);
      // weight: it arrives and wobbles, gathers itself, and lets go
      const wobble = (since: number, hard: number) => (since > 0 ? hard * Math.exp(-since * 6) * Math.sin(since * 21) : 0);
      const gather = Math.sin(Math.PI * span(t, T.open - 0.26, T.open + 0.02));
      const squash = wobble(t - (T.hero - 0.36), 0.13) + 0.13 * gather - wobble(t - T.open - 0.02, 0.16);
      logo.scale.set(size * (1 + squash), size * (1 - squash), size * (1 - 0.6 * squash));
      const since = t > T.open ? t - T.open : t - (T.hero - 0.36);
      ripple.uAmount.value = since > 0 ? (t > T.open ? 0.07 : 0.045) * Math.exp(-since * 5) : 0;
      ripple.uPhase.value = Math.max(0, since) * 24;

      const apart = span(t, T.open - 0.02, T.warp - 0.1);
      const turn = Math.sin(Math.PI * apart); // seen from the side while it is apart, so the depth shows
      layers.forEach((layer, i) => {
        const k = i + 1, out_ = clamp(spring(span(t, T.open + i * 0.055, T.open + 0.42 + i * 0.055)), 0, 1.2);
        layer.visible = out_ > 0.005;
        const wide = (1 - 0.05 * k) * (1 + rush * (0.9 + k * 0.25)); // and out of the way as we go through
        layer.position.z = -0.52 * k * out_;
        layer.rotation.z = (k % 2 ? 1 : -1) * 0.2 * k * out_ * (1 - 0.5 * rush);
        layer.scale.set(wide, wide, 0.55);
      });
      logo.rotation.set(
        mix(0.42, 0, settle) + Math.sin(t * 1.9) * 0.025 * (1 - rush) + 0.3 * turn,
        mix(-0.85, 0, settle) + Math.cos(t * 1.4) * 0.03 * (1 - rush) - 0.62 * turn,
        mix(0.3, 0, settle) - 0.16 * span(t, T.hero, T.open) + 0.9 * inOut(span(t, T.open, T.warp)),
      );

      // close on the upper lobe, then back to the whole
      const near = span(t, 0, T.pull);
      aim.set(mix(mix(-0.74, -0.58, near) * size, 0, pull), mix(mix(0.66, 0.78, near) * size, 0, pull), mix(0.25 * size, 0, pull));
      const far = mix(10.4, 9.8, out(span(t, T.hero, T.open))) + 0.7 * Math.sin(Math.PI * span(t, T.open, T.dive + 0.1)); // draws back before it goes
      eye.set(
        mix(mix(-2.05, -1.35, near) * size, 0, pull),
        mix(mix(0.75, 1.15, near) * size, 0, pull),
        mix(mix(2.5, 2.75, near) * size, mix(far, 0.12, rush), pull),
      );
      camera.fov = mix(32, 66, rush);
      camera.position.copy(eye);
      camera.lookAt(aim);
      camera.updateProjectionMatrix();

      const opened = open > 0.004;
      door.visible = rim.visible = opened;
      if (opened) {
        const wide = Math.min(0.99, open * 1.2);
        door.scale.set(wide, wide, 1);
        rim.scale.set(open, open, 1);
        (rim.material as THREE.MeshBasicMaterial).color.copy(up).lerp(white, 0.4).multiplyScalar(0.8 * span(open, 0, 0.18) * (1 - rush));
        // the passage fits the doorway, and comes up to full size as the doorway does
        const half = Math.tan((camera.fov * Math.PI) / 360) * Math.max(0.05, eye.length());
        const doorway = (open * size * 0.78) / half; // its radius against half the picture's height
        zoom.value = clamp(doorway * (height / Math.min(width, height)) * 1.15, 0.05, 1);
      }

      // the light slides over the surface, then holds as the artwork has it
      const slide = inOut(span(t, 0, T.hero));
      key.position.set(mix(-9, -1.5, slide), mix(2.5, 7, slide), mix(1.5, 6, slide));
      key.intensity = 1.5 * inOut(span(t, 0.1, 0.8));
      back.position.set(mix(-6, 6, inOut(span(t, 0, 1.5))), 4, -4);
      back.intensity = 3.4 * inOut(span(t, 0, 0.5));
      tint.position.set(6, mix(-7, -3, slide), -3);
      tint.intensity = 3.6 * inOut(span(t, 0.2, 1.1)) + 1.2 * span(open, 0, 0.6);
      wall.uniforms.uLight.value = inOut(span(t, T.pull - 0.25, T.hero)) * (1 - rush);

      return {
        exposure: mix(0.1, 1.08, out(span(t, 0, 0.5))),
        fringe: 0.012,
        flash: 0.7 * Math.max(0, 1 - Math.abs(t - T.warp) / 0.14),
      };
    },
    dispose() {
      disposeScene(scene);
    },
  };
}
