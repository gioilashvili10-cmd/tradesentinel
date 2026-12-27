/**
 * The film's pictures, each one a function of the second it is drawn at (intro.ts runs the clock):
 * close on the matte mark as light slides over it, back to see it whole, its middle opens like a door, through the door,
 * down a passage walled with candlestick charts, to the light at the end.
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { createMark, outlinePoints } from "./mark";
import { OUTLINE } from "./outline";
import { BACKDROP, FINISH, FULL, PASSAGE, SOLID } from "./shaders";
import { T, clamp, inOut, mix, out, span, spring } from "./timing";

const GREEN = 0x2fe0a8;

/** A theme colour ("r, g, b") as a light: its hue kept, bright enough to glow in the dark. */
function glow(rgb: string, fallback: number) {
  const [r, g, b] = rgb.split(",").map(Number);
  const c = Number.isFinite(b) ? new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace) : new THREE.Color(fallback);
  return c.multiplyScalar(0.74 / Math.max(0.05, c.r, c.g, c.b));
}

/** How fast we are flying (0..1) at second `t`. */
const speedAt = (t: number) =>
  0.16 + 0.84 * inOut(span(t, T.dive, T.warp + 0.08)) - 0.86 * inOut(span(t, T.slow, T.slow + 0.5)) + 0.6 * inOut(span(t, T.portal - 0.16, T.end));

/** The distance flown by second `t`, added up once so that any moment can be drawn on its own. */
const STEP = 1 / 240;
const flown = (() => {
  const d = [0];
  for (let t = STEP; t <= T.end + 0.2; t += STEP) d.push(d[d.length - 1] + speedAt(t) * 21 * STEP);
  return (t: number) => d[Math.round(clamp(t, 0, T.end + 0.19) / STEP)] ?? d[d.length - 1];
})();

/** A dark room with a few soft boxes of light in it: what the mark's surface picks up. */
function studio(renderer: THREE.WebGLRenderer, accent: THREE.Color) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x030304);
  const box = (w: number, h: number, color: THREE.ColorRepresentation, power: number, x: number, y: number, z: number) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  };
  box(10, 4, 0xffffff, 2.6, -2, 7, 4); // the broad one overhead, as in the artwork
  box(1.4, 9, accent, 2.4, 8, -2, -3);
  box(1.2, 9, 0xbcd2ff, 1.6, -8, 1, -2);
  box(6, 5, 0xffffff, 0.34, -5, 3, 8); // a faint fill from the front
  const maker = new THREE.PMREMGenerator(renderer);
  const map = maker.fromScene(room, 0.035).texture;
  maker.dispose();
  return map;
}

/** A round soft speck for the dust. */
function speck() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fill.addColorStop(0, "rgba(255,255,255,1)");
  fill.addColorStop(0.35, "rgba(255,255,255,.55)");
  fill.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = fill;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createScene(canvas: HTMLCanvasElement, colours: { up: string; down: string }) {
  const up = glow(colours.up, GREEN), down = glow(colours.down, 0xd06767);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x010203);
  const scene = new THREE.Scene();
  scene.environment = studio(renderer, up);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200);

  // the wall behind
  const sheet = new THREE.PlaneGeometry(2, 2);
  const wall = new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader: BACKDROP, uniforms: { uAspect: { value: 1 }, uLight: { value: 0 }, uUp: { value: up } }, depthTest: false, depthWrite: false });
  const backdrop = new THREE.Mesh(sheet, wall);
  backdrop.renderOrder = -10;
  backdrop.frustumCulled = false;
  scene.add(backdrop);

  // the mark
  const mark = createMark();
  const matte = new THREE.MeshPhysicalMaterial({ color: 0x141518, roughness: 0.5, metalness: 0.12, clearcoat: 0.18, clearcoatRoughness: 0.42 });
  const logo = new THREE.Group();
  const body = new THREE.Mesh(mark.geometry, matte);
  body.frustumCulled = false;
  logo.add(body);

  // what shows through its middle: the passage, small and far inside, until we are in it
  const passage = {
    uRes: { value: new THREE.Vector2(1, 1) },
    uOutline: { value: OUTLINE.slice(0, 72) },
    uTravel: { value: 0 },
    uBlur: { value: 0 },
    uSpeed: { value: 0 },
    uRoll: { value: 0 },
    uZoom: { value: 1 },
    uEnd: { value: 0 },
    uTaps: { value: 13 },
    uUp: { value: up },
    uDown: { value: down },
  };
  const door = new THREE.Mesh(
    new THREE.ShapeGeometry(new THREE.Shape(outlinePoints())),
    new THREE.ShaderMaterial({ vertexShader: SOLID, fragmentShader: PASSAGE, uniforms: passage }),
  );
  const rimPoints = outlinePoints(120).map((p) => new THREE.Vector3(p.x, p.y, 0));
  const rim = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPoints, true), 300, 0.011, 8, true),
    new THREE.MeshBasicMaterial(),
  );
  logo.add(door, rim);
  scene.add(logo);

  const inside = new THREE.Mesh(sheet, new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader: PASSAGE, uniforms: passage, depthTest: false, depthWrite: false }));
  inside.frustumCulled = false;
  scene.add(inside);

  const key = new THREE.DirectionalLight(0xffffff, 0);
  const back = new THREE.DirectionalLight(0xdce8ff, 0);
  const tint = new THREE.DirectionalLight(up, 0);
  scene.add(key, back, tint);

  // dust in the air, a few motes close to the lens
  const map = speck();
  const cloud = (n: number, size: number, opacity: number, wide: number, high: number, near: number, far: number) => {
    const at = new Float32Array(n * 3);
    for (let i = 0; i < at.length; i += 3) {
      at[i] = (Math.random() - 0.5) * wide;
      at[i + 1] = (Math.random() - 0.5) * high;
      at[i + 2] = mix(far, near, Math.random());
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute("position", new THREE.BufferAttribute(at, 3));
    const points = new THREE.Points(shape, new THREE.PointsMaterial({ map, color: 0xa9c4d6, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(points);
    return points;
  };
  const dust = cloud(1100, 0.055, 0.5, 26, 16, 3, -10);
  const motes = cloud(18, 0.38, 0.06, 14, 8, 7, 2);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.62, 0.62, 0.78);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const finish = new ShaderPass(FINISH);
  composer.addPass(finish);

  let width = 1, height = 1;
  const resize = (w: number, h: number, ratio: number) => {
    width = w;
    height = h;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
    renderer.getDrawingBufferSize(passage.uRes.value);
    wall.uniforms.uAspect.value = w / h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };

  const eye = new THREE.Vector3(), aim = new THREE.Vector3(), white = new THREE.Color(0xffffff);

  /** Draws the film at second `t`; says how far the passage has turned, so the way out can turn with it. */
  const render = (t: number) => {
    const fit = Math.min(1, (width / height) * 0.9); // a tall screen gets a smaller mark
    const size = 1.6 * fit;
    const through = t >= T.warp;
    const roll = inOut(span(t, T.dive, T.end)) * 2.4;

    passage.uTravel.value = flown(t);
    passage.uSpeed.value = speedAt(t);
    passage.uBlur.value = Math.pow(speedAt(t), 3) * 1.8;
    passage.uRoll.value = roll;
    passage.uEnd.value = Math.pow(span(t, T.portal - 0.45, T.portal + 0.25), 2);

    inside.visible = through;
    backdrop.visible = logo.visible = dust.visible = motes.visible = !through;
    renderer.toneMappingExposure = mix(0.1, 1.08, out(span(t, 0, 0.5)));
    finish.uniforms.uTime.value = t;
    finish.uniforms.uFringe.value = through ? 0.045 * passage.uSpeed.value : 0.012;
    finish.uniforms.uFlash.value = 0.7 * Math.max(0, 1 - Math.abs(t - T.warp) / 0.14);

    if (through) {
      passage.uZoom.value = 1;
    } else {
      const pull = inOut(span(t, T.pull, T.hero));
      const settle = out(span(t, T.pull - 0.2, T.hero + 0.1));
      const open = clamp(spring(span(t, T.open, T.open + 0.46)), 0, 1.1) * 0.62 + inOut(span(t, T.dive, T.warp)) * 0.3;
      const rush = Math.pow(span(t, T.dive - 0.12, T.warp), 2);

      mark.shape(open);
      logo.scale.setScalar(size * (1 - 0.07 * Math.sin(Math.PI * span(t, T.open - 0.22, T.open + 0.08)))); // a breath in
      logo.rotation.set(
        mix(0.42, 0, settle) + Math.sin(t * 1.9) * 0.025 * (1 - rush),
        mix(-0.85, 0, settle) + Math.cos(t * 1.4) * 0.03 * (1 - rush),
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
        door.scale.set(open, open, 1);
        rim.scale.set(open, open, 1);
        (rim.material as THREE.MeshBasicMaterial).color.copy(up).lerp(white, 0.4).multiplyScalar(2.3 * span(open, 0, 0.18) * (1 - rush * 0.5));
        // the passage fits the doorway, and comes up to full size as the doorway does
        const half = Math.tan((camera.fov * Math.PI) / 360) * Math.max(0.05, eye.length());
        const doorway = (open * size * 0.78) / half; // its radius against half the picture's height
        passage.uZoom.value = clamp(doorway * (height / Math.min(width, height)) * 1.15, 0.05, 1);
      }

      // the light slides over the surface, then holds as the artwork has it
      const slide = inOut(span(t, 0, T.hero));
      key.position.set(mix(-9, -1.5, slide), mix(2.5, 7, slide), mix(1.5, 6, slide));
      key.intensity = 1.5 * inOut(span(t, 0.1, 0.8));
      back.position.set(mix(-6, 6, inOut(span(t, 0, 1.5))), 4, -4);
      back.intensity = 3.4 * inOut(span(t, 0, 0.5));
      tint.position.set(6, mix(-7, -3, slide), -3);
      tint.intensity = 4.4 * inOut(span(t, 0.2, 1.1)) + 3 * span(open, 0, 0.6);
      wall.uniforms.uLight.value = inOut(span(t, T.pull - 0.25, T.hero)) * (1 - rush);

      const drawn = inOut(span(t, T.open - 0.1, T.warp)); // the dust goes in at the door
      dust.rotation.z = t * 0.025 + drawn * drawn * 2.2;
      dust.scale.set(1 - 0.85 * drawn * drawn, 1 - 0.85 * drawn * drawn, 1);
      motes.position.x = (t - 1) * 0.22;
    }
    composer.render();
    return roll;
  };

  return {
    resize,
    render,
    /** Spares a machine that cannot keep up: no glow, fewer samples, no extra pixels. */
    lighten() {
      bloom.enabled = false;
      passage.uTaps.value = 5;
      resize(width, height, 1);
    },
    dispose() {
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const m = mesh.material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else m?.dispose();
      });
      map.dispose();
      scene.environment?.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
