/** What both halves of the film share: the accent colour, the dark studio it reflects, and the mark's matte material. */
import * as THREE from "three";

const GREEN = 0x2fe0a8;

/** A theme colour ("r, g, b") as a light: its hue kept, bright enough to glow in the dark. */
export function glow(rgb: string, fallback: number = GREEN) {
  const [r, g, b] = rgb.split(",").map(Number);
  const c = Number.isFinite(b) ? new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace) : new THREE.Color(fallback);
  return c.multiplyScalar(0.74 / Math.max(0.05, c.r, c.g, c.b));
}

/** A dark room with a few soft boxes of light in it: what the mark's surface picks up. */
function room(renderer: THREE.WebGLRenderer, accent: THREE.Color) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030304);
  const box = (w: number, h: number, color: THREE.ColorRepresentation, power: number, x: number, y: number, z: number) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    scene.add(panel);
  };
  box(10, 4, 0xffffff, 2.6, -2, 7, 4); // the broad one overhead, as in the artwork
  box(1.4, 9, accent, 2.4, 8, -2, -3);
  box(1.2, 9, 0xbcd2ff, 1.6, -8, 1, -2);
  box(6, 5, 0xffffff, 0.34, -5, 3, 8); // a faint fill from the front
  const maker = new THREE.PMREMGenerator(renderer);
  const map = maker.fromScene(scene, 0.035).texture;
  maker.dispose();
  return map;
}

export interface Stage {
  renderer: THREE.WebGLRenderer;
  accent: THREE.Color;
  env: THREE.Texture;
  /** The mark's own soft matte black. */
  matte: () => THREE.MeshPhysicalMaterial;
}

export function createStage(renderer: THREE.WebGLRenderer, accent: THREE.Color): Stage {
  return {
    renderer,
    accent,
    env: room(renderer, accent),
    matte: () => new THREE.MeshPhysicalMaterial({ color: 0x141518, roughness: 0.5, metalness: 0.12, clearcoat: 0.18, clearcoatRoughness: 0.42 }),
  };
}

/** How an act asks for its picture to be finished at a given moment. */
export interface Look {
  exposure?: number;
  fringe?: number;
  flash?: number;
}

/** One half of the film: a scene and a camera, posed for any second on request. */
export interface Act {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  resize: (width: number, height: number) => void;
  update: (t: number) => Look;
  lighten?: () => void;
  dispose?: () => void;
}

export function disposeScene(scene: THREE.Scene) {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const m = mesh.material;
    if (Array.isArray(m)) m.forEach((x) => x.dispose());
    else m?.dispose();
  });
}
