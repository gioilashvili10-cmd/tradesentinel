/**
 * Real-time 3D icicles hanging from the landing nav pill (Three.js).
 *
 * - Every icicle is its own mesh (procedural lathe-like geometry with lobes, bend and a needle tip),
 *   rendered with a physically based ice material (IOR 1.31, clearcoat, fresnel-weighted opacity,
 *   studio environment reflections, cold key + blue rim light) and trapped air bubbles.
 * - Click / tap one: stress vibration + branching cracks -> the root snaps -> it falls with gravity,
 *   drag, tumble and wobble -> hits an invisible floor -> splits into irregular 3D shards, dust and
 *   sparkles that bounce and settle. Only that icicle reacts; a broken icicle stays gone until reload.
 * - Orthographic camera in CSS pixels, so the scene stays glued to the real nav rectangle.
 * - Picking is analytic against each icicle's projected silhouette (exact for an ortho camera).
 */
import type * as T from "three";

export type IceHandle = { destroy(): void; setHidden(hidden: boolean): void };

type Ice = {
  i: number;
  u: number; // 0..1 position along the nav
  h: number; r0: number; com: number; bend: number; ex: number; ez: number;
  p1: number; p2: number; p3: number; p4: number;
  amp: number; w: number; ph: number;
  state: "attached" | "cracking" | "falling" | "broken";
  hv: number; hover: boolean;
  wobA: number; wobV: number;
  group: T.Group; front: T.Mesh; back: T.Mesh; cap: T.Mesh; extra: T.Object3D[];
  ax: number; ay: number; k: number; z: number;
  crack?: { lines: T.LineSegments; n: number; t: number; vib: number };
  // falling body
  x: number; y: number; vx: number; vy: number; rx: number; ry: number; rz: number; wx: number; wy: number; wz: number;
  tipX: number; tipY: number;
  tOff: number; // per-icicle time offset
  hidden: boolean;
};

type Fx = { update(dt: number): boolean; dispose(): void };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}


/* ------------------------------------------------------------------ snow */
/** smooth 1D value noise from a few sines (deterministic, no textures) */
const fbm = (x: number, ph: number[]) =>
  Math.sin(x * 9 + ph[0]) * 0.34 + Math.sin(x * 23 + ph[1]) * 0.26 + Math.sin(x * 51 + ph[2]) * 0.2 +
  Math.sin(x * 117 + ph[3]) * 0.12 + Math.sin(x * 263 + ph[4]) * 0.08;

/**
 * A continuous, lumpy snow bank that follows the real outline of the nav pill: along the straight edge,
 * then curving round the rounded ends, thinning out to nothing (no hard cut-offs). Built in world pixels.
 * Height / depth vary like real drifts, the cross-section is a soft rounded mound, and every vertex is
 * tinted by how much it faces the sky so crevices read blue-grey and crests read white.
 */
function buildSnowBand(
  THREE: typeof T, seed: number, side: "top" | "bottom",
  rect: { left: number; right: number; y: number; r: number }, hMin: number, hMax: number,
) {
  const rnd = mulberry32(seed);
  const ph = [0, 1, 2, 3, 4].map(() => rnd() * 6.28), ph2 = [0, 1, 2].map(() => rnd() * 6.28);
  const { left, right, y, r } = rect;
  const sgn = side === "top" ? -1 : 1; // css y direction of the outward normal
  const phi = 1.15; // how far the snow wraps round each rounded end (radians)
  const arc = r * phi, straight = Math.max(1, right - left - 2 * r), L = 2 * arc + straight;
  const SX = clamp(Math.round(L / 3.2), 80, 640), SR = 16;
  const cyc = y - sgn * r; // y of the centre of the rounded ends
  // centre line + outward normal for arc length s
  const frame = (s: number) => {
    let x: number, yy: number, nx: number, ny: number;
    if (s < arc) {
      const al = phi - s / r;
      nx = -Math.sin(al); ny = sgn * Math.cos(al);
      x = left + r + r * nx; yy = cyc + r * ny;
    } else if (s <= arc + straight) {
      nx = 0; ny = sgn; x = left + r + (s - arc); yy = y;
    } else {
      const al = (s - arc - straight) / r;
      nx = Math.sin(al); ny = sgn * Math.cos(al);
      x = right - r + r * nx; yy = cyc + r * ny;
    }
    return { x, yy, nx, ny };
  };
  const pos = new Float32Array((SX + 1) * SR * 3);
  for (let i = 0; i <= SX; i++) {
    const s = (i / SX) * L;
    const f = frame(s);
    const lump = clamp(0.5 + fbm(s / 1400, ph) * 0.75, 0, 1);
    const e = Math.min(s, L - s);
    const taper = clamp(e / 46, 0, 1), tp = taper * taper * (3 - 2 * taper);
    const h = (hMin + (hMax - hMin) * lump * lump) * (0.05 + 0.95 * tp);
    const d = h * (side === "top" ? 1.1 : 0.85);
    for (let j = 0; j < SR; j++) {
      const th = (j / SR) * Math.PI * 2;
      const fine = 1 + 0.1 * Math.sin(th * 3 + s * 0.12 + ph2[0]) + 0.07 * Math.sin(th * 2 - s * 0.23 + ph2[1]) + 0.05 * Math.sin(s * 0.46 + th * 5 + ph2[2]);
      const off = h * (side === "top" ? 0.42 : 0.5) + Math.cos(th) * h * 0.5 * fine * (side === "top" && Math.cos(th) < 0 ? 0.6 : 1);
      const o = (i * SR + j) * 3;
      pos[o] = f.x + f.nx * off;
      pos[o + 1] = -(f.yy + f.ny * off); // css-y flipped; the mesh is lifted by the viewport height at layout time
      pos[o + 2] = Math.sin(th) * d * fine * 0.5;
    }
  }
  const idx: number[] = [];
  const flip = side === "bottom"; // mirrored basis -> flip winding so faces point outwards
  for (let i = 0; i < SX; i++) for (let j = 0; j < SR; j++) {
    const a = i * SR + j, b = i * SR + ((j + 1) % SR), c = (i + 1) * SR + j, d = (i + 1) * SR + ((j + 1) % SR);
    if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.getAttribute("normal") as T.BufferAttribute;
  const col = new Float32Array(pos.length);
  for (let v = 0; v < n.count; v++) {
    const sky = clamp(n.getY(v) * 0.55 + n.getZ(v) * 0.45 + 0.42, 0, 1);
    const k = 0.74 + 0.26 * sky * sky;
    col[v * 3] = k * (0.9 + 0.1 * sky); col[v * 3 + 1] = k * (0.94 + 0.06 * sky); col[v * 3 + 2] = Math.min(1, k * 1.04);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

/** An irregular clump of snow (no two alike) for the root of each icicle. */
function buildClump(THREE: typeof T, rnd: () => number) {
  const g = new THREE.SphereGeometry(1, 22, 14);
  const pos = g.getAttribute("position") as T.BufferAttribute;
  const ph = [0, 1, 2, 3].map(() => rnd() * 6.28);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = Math.sin(x * 3.1 + ph[0]) * Math.sin(y * 2.7 + ph[1]) * 0.22 + Math.sin(z * 4.3 + x * 2 + ph[2]) * 0.12 + Math.sin(x * 9 + y * 7 + z * 8 + ph[3]) * 0.05;
    const flat = y < 0 ? 0.55 : 1; // soft underside, domed top
    pos.setXYZ(i, x * (1 + n), y * (1 + n * 0.8) * flat, z * (1 + n));
  }
  return g;
}

/** Grainy, sparkling snow shading patched into a standard material. */
function snowPatch(shader: { vertexShader: string; fragmentShader: string }) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vSnowP;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSnowP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>
      varying vec3 vSnowP;
      float snH(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      {
        vec2 sc = floor(vSnowP.xy * 2.2);
        vec3 gr = vec3(snH(sc) - 0.5, snH(sc + 7.3) - 0.5, snH(sc + 13.1) - 0.5);
        normal = normalize(normal + gr * 0.42);
      }`)
    .replace("#include <opaque_fragment>", `
      {
        vec2 sp = floor(vSnowP.xy * 1.35);
        float glint = step(0.972, snH(sp + 3.7));
        outgoingLight += vec3(0.55, 0.62, 0.7) * glint * (0.5 + 0.5 * snH(sp + 9.1));
      }
      #include <opaque_fragment>`);
}

/* ------------------------------------------------------------------ icicle shape */
const lobe = (c: Ice, a: number, u: number) => 1 + 0.1 * Math.sin(a * 3 + c.p1 + u * 5) + 0.06 * Math.sin(a * 5 + c.p2 - u * 7);
const rad = (c: Ice, u: number) => {
  const flare = u < 0.07 ? 1 + (1 - u / 0.07) * 0.55 : 1; // wider where it grows out of the pill
  return c.r0 * Math.pow(1 - u, 0.9) * (1 + 0.12 * Math.sin(u * 8 + c.p3)) * flare;
};
const cxAt = (c: Ice, u: number) => c.bend * Math.pow(u, 1.4) * c.h + Math.sin(u * 5 + c.p4) * c.r0 * 0.18 * u;
const surf = (c: Ice, u: number, a: number, k = 1): [number, number, number] => {
  const r = rad(c, u) * lobe(c, a, u) * k;
  return [cxAt(c, u) + r * Math.cos(a) * c.ex, c.com - u * c.h, r * Math.sin(a) * c.ez];
};

/** Local frame has its origin at the centre of mass so the body spins around it when it falls. */
function buildGeometry(THREE: typeof T, c: Ice) {
  const R = 14, H = 34;
  const pos = new Float32Array((H + 1) * R * 3);
  for (let i = 0; i <= H; i++) {
    const u = Math.min(1, (i / H) ** 1.12);
    for (let j = 0; j < R; j++) {
      const p = surf(c, u, (j / R) * Math.PI * 2);
      const o = (i * R + j) * 3;
      pos[o] = p[0]; pos[o + 1] = p[1]; pos[o + 2] = p[2];
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < H; i++) for (let j = 0; j < R; j++) {
    const a = i * R + j, b = i * R + ((j + 1) % R), d = (i + 1) * R + j, e = (i + 1) * R + ((j + 1) % R);
    idx.push(a, d, b, b, d, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildShard(THREE: typeof T, rnd: () => number) {
  const base = new THREE.IcosahedronGeometry(1, 0); // non-indexed, 20 faces
  const pos = base.getAttribute("position") as T.BufferAttribute;
  const jit = new Map<string, [number, number, number]>();
  const sx = 0.7 + rnd() * 0.5, sy = 1.5 + rnd() * 1.4, sz = 0.45 + rnd() * 0.4;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    let j = jit.get(key);
    if (!j) { j = [(rnd() - 0.5) * 0.55, (rnd() - 0.5) * 0.55, (rnd() - 0.5) * 0.55]; jit.set(key, j); }
    pos.setXYZ(i, (x + j[0]) * sx, (y + j[1]) * sy, (z + j[2]) * sz);
  }
  base.computeVertexNormals();
  return base;
}

/* ------------------------------------------------------------------ mount */
export async function mountIce3D(getNav: () => HTMLElement | null, onError?: (e: unknown) => void): Promise<IceHandle> {
  const THREE = await import("three");
  const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");

  const nav = getNav();
  if (!nav) throw new Error("ice3d: nav not found");

  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  if (!renderer.getContext()) throw new Error("ice3d: no WebGL");
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.ice3d = "1";
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:51;display:block";
  document.body.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1200, 1200);
  camera.position.z = 600;

  // studio environment: soft boxes for reflections, tinted cold
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.9;
  scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x93b4da, 0.5));
  const key = new THREE.DirectionalLight(0xf4f9ff, 2.1); key.position.set(-300, 420, 700); scene.add(key);
  const rim = new THREE.DirectionalLight(0x78aaff, 1.5); rim.position.set(420, 80, -320); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xdff0ff, 0.6); fill.position.set(260, -200, 500); scene.add(fill);

  /* ---- materials */
  const fresnelPatch = (strength: number) => (shader: { fragmentShader: string }) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `#include <opaque_fragment>
      {
        float iceF = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.6);
        vec3 iceS = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
        float iceA = clamp(diffuseColor.a + iceF * ${strength.toFixed(2)} + max(max(iceS.r, iceS.g), iceS.b) * 0.85, 0.0, 1.0);
        gl_FragColor = vec4(outgoingLight, iceA);
      }`,
    );
  };
  const fresnelFront = fresnelPatch(0.55), fresnelBack = fresnelPatch(0.3), fresnelShard = fresnelPatch(0.6);

  const frontMat = () => {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0xe4f3ff, roughness: 0.09, metalness: 0, ior: 1.31, clearcoat: 1, clearcoatRoughness: 0.05,
      transparent: true, opacity: 0.34, envMapIntensity: 1.25, depthWrite: false, side: THREE.FrontSide,
    });
    m.onBeforeCompile = fresnelFront;
    return m;
  };
  const backMat = new THREE.MeshPhysicalMaterial({
    color: 0xa9cff0, roughness: 0.16, metalness: 0, ior: 1.31, clearcoat: 0.6,
    transparent: true, opacity: 0.3, envMapIntensity: 0.7, depthWrite: false, side: THREE.BackSide,
  });
  backMat.onBeforeCompile = fresnelBack;
  const shardMat = new THREE.MeshPhysicalMaterial({
    color: 0xdcefff, roughness: 0.1, metalness: 0, ior: 1.31, clearcoat: 1, clearcoatRoughness: 0.06,
    transparent: true, opacity: 0.42, envMapIntensity: 1.4, depthWrite: false, flatShading: true,
  });
  shardMat.onBeforeCompile = fresnelShard;
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xe9eff8, roughness: 0.92, metalness: 0, vertexColors: true, envMapIntensity: 0.55, side: THREE.DoubleSide });
  snowMat.onBeforeCompile = snowPatch;
  const clumpMat = new THREE.MeshStandardMaterial({ color: 0xeef3fa, roughness: 0.92, metalness: 0, envMapIntensity: 0.55 });
  clumpMat.onBeforeCompile = snowPatch;
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.15, transparent: true, opacity: 0.5, depthWrite: false, envMapIntensity: 1.2,
  });
  const crackMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false });
  const bubbleGeo = new THREE.SphereGeometry(1, 10, 8);

  const rnd = mulberry32(2026);
  const shardGeos = [0, 1, 2, 3, 4].map(() => buildShard(THREE, rnd));
  const ringGeo = new THREE.RingGeometry(0.92, 1, 40);

  /* ---- snow banks hugging the pill outline (geometry is rebuilt whenever the nav size changes) */
  const snowBottom = new THREE.Mesh(new THREE.BufferGeometry(), snowMat);
  const snowTop = new THREE.Mesh(new THREE.BufferGeometry(), snowMat);
  snowBottom.renderOrder = 6; snowTop.renderOrder = 6;
  snowBottom.position.z = 3; snowTop.position.z = 3;
  snowBottom.frustumCulled = false; snowTop.frustumCulled = false;
  scene.add(snowBottom, snowTop);
  let snowKey = "";
  const clumpGeos = [0, 1, 2, 3].map(() => buildClump(THREE, rnd));

  /* ---- icicles */
  const N = 15;
  const ices: Ice[] = [];
  for (let i = 0; i < N; i++) {
    const long = rnd() < 0.3;
    const h = long ? 66 + rnd() * 50 : 24 + rnd() * 36;
    const c: Ice = {
      i, u: (i + 0.5) / N + (rnd() - 0.5) * (0.62 / N),
      h, r0: 3.4 + h * 0.045 + rnd() * 1.3, com: h * (0.26 + rnd() * 0.04),
      bend: (rnd() - 0.5) * 0.12, ex: 0.85 + rnd() * 0.3, ez: 0.8 + rnd() * 0.35,
      p1: rnd() * 6.28, p2: rnd() * 6.28, p3: rnd() * 6.28, p4: rnd() * 6.28,
      amp: 0.004 + rnd() * 0.01, w: 0.5 + rnd() * 0.7, ph: rnd() * 6.28,
      state: "attached", hv: 0, hover: false, wobA: 0, wobV: 0,
      group: new THREE.Group(), front: null as unknown as T.Mesh, back: null as unknown as T.Mesh, cap: null as unknown as T.Mesh, extra: [],
      ax: 0, ay: 0, k: 1, z: (rnd() - 0.5) * 16,
      x: 0, y: 0, vx: 0, vy: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, tipX: 0, tipY: 0,
      tOff: rnd() * 100, hidden: false,
    };
    const geo = buildGeometry(THREE, c);
    c.back = new THREE.Mesh(geo, backMat); c.back.renderOrder = 1;
    c.front = new THREE.Mesh(geo, frontMat()); c.front.renderOrder = 2;
    c.group.add(c.back, c.front);
    const nb = 3 + Math.floor(rnd() * 3);
    for (let b = 0; b < nb; b++) {
      const u = 0.12 + rnd() * 0.55, a = rnd() * 6.28, rr = rad(c, u) * 0.45 * rnd();
      const m = new THREE.Mesh(bubbleGeo, bubbleMat);
      const s = 0.5 + rnd() * 0.9;
      m.scale.set(s, s * (1 + rnd() * 0.6), s);
      m.position.set(cxAt(c, u) + rr * Math.cos(a), c.com - u * c.h, rr * Math.sin(a));
      m.renderOrder = 3;
      c.group.add(m);
    }
    c.cap = new THREE.Mesh(clumpGeos[i % clumpGeos.length], clumpMat);
    c.cap.rotation.y = rnd() * 6.28;
    c.cap.scale.set(c.r0 * 2.1, c.r0 * 1.0, c.r0 * 1.6);
    c.cap.renderOrder = 6;
    scene.add(c.group, c.cap);
    ices.push(c);
  }

  /* ---- layout from the real nav rectangle */
  let lastDpr = 0, lastW = 0, lastH = 0;
  let W = 1, H = 1, groundY = 0, navBottom = 0, span = 1, left = 0, mobile = false;
  const layout = () => {
    W = window.innerWidth; H = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (dpr !== lastDpr || W !== lastW || H !== lastH) {
      lastDpr = dpr; lastW = W; lastH = H;
      renderer.setPixelRatio(dpr);
      renderer.setSize(W, H, false);
      camera.left = 0; camera.right = W; camera.top = H; camera.bottom = 0;
      camera.updateProjectionMatrix();
    }

    const r = nav.getBoundingClientRect();
    const br = parseFloat(getComputedStyle(nav).borderTopLeftRadius) || r.height / 2;
    const pad = Math.min(br, r.height / 2) + 8;
    left = r.left + pad; span = Math.max(40, r.width - pad * 2);
    navBottom = r.bottom;
    mobile = W < 640;
    const k = clamp(r.width / 1400, 0.62, 1);
    const ay = H - (r.bottom - 1);
    groundY = 10; // the floor is the bottom edge of the window

    for (const c of ices) {
      c.k = k; c.ax = left + c.u * span; c.ay = ay;
      c.hidden = mobile && c.i % 2 === 1;
      if (c.state === "attached" || c.state === "cracking") c.group.visible = !c.hidden;
      c.cap.visible = !c.hidden || c.state === "broken";
      const s = c.state === "broken" ? 1 : 1;
      c.cap.position.set(c.ax, c.ay - 0.5 * k, c.z + 1);
      c.cap.scale.set(c.r0 * 2.1 * k * s, c.r0 * 1.0 * k, c.r0 * 1.6 * k);
    }
    snowBottom.position.y = H; snowTop.position.y = H; // viewport height can change without the nav changing
    const key = [r.left, r.top, r.width, r.height, br].map((v) => Math.round(v)).join(",");
    if (key !== snowKey) {
      snowKey = key;
      const rr = Math.min(br, r.height / 2);
      const rect = (y: number) => ({ left: r.left, right: r.right, y, r: rr });
      snowBottom.geometry.dispose();
      snowTop.geometry.dispose();
      snowBottom.geometry = buildSnowBand(THREE, 7, "bottom", rect(r.bottom - 1), 5 * k, 11 * k);
      snowTop.geometry = buildSnowBand(THREE, 11, "top", rect(r.top + 1), 7 * k, 17 * k);
    }
    if (reduce) render();
  };

  const place = (c: Ice, t: number, extraRot = 0) => {
    const idle = reduce ? 0 : c.amp * Math.sin(t * c.w + c.ph + c.tOff);
    const phi = idle + c.wobA + extraRot;
    const cc = c.com * c.k;
    c.group.position.set(c.ax + cc * Math.sin(phi), c.ay - cc * Math.cos(phi), c.z);
    c.group.rotation.set(0, 0, phi);
    c.group.scale.set(c.k, c.k, c.k);
  };

  /* ---- fx: fragments, dust, ring */
  const fx: Fx[] = [];

  const spawnShard = (x: number, y: number, size: number, vx: number, vy: number, life: number, spark = false) => {
    const m = new THREE.Mesh(shardGeos[Math.floor(Math.random() * shardGeos.length)], shardMat);
    m.renderOrder = 4;
    scene.add(m);
    let px = x, py = y, pvx = vx, pvy = vy, age = 0, rest = false;
    let rx = Math.random() * 6, ry = Math.random() * 6, rz = Math.random() * 6;
    let wx = (Math.random() - 0.5) * 16, wy = (Math.random() - 0.5) * 16, wz = (Math.random() - 0.5) * 16;
    const pz = (Math.random() - 0.5) * 30, sy = size * (spark ? 0.7 : 1);
    const lift = sy * 0.85;
    return fx.push({
      update(dt) {
        age += dt;
        if (!rest) {
          pvy -= 2300 * dt; pvx *= 1 - 0.25 * dt;
          px += pvx * dt; py += pvy * dt;
          rx += wx * dt; ry += wy * dt; rz += wz * dt;
          if (py - lift <= groundY) {
            py = groundY + lift;
            if (Math.abs(pvy) < 70) { rest = true; wx = wy = wz = 0; pvx = pvy = 0; }
            else {
              pvy = -pvy * (0.32 + Math.random() * 0.14); pvx *= 0.7;
              wx *= 0.65; wy *= 0.65; wz *= 0.65;
            }
          }
        }
        const fade = clamp((life - age) / 0.45, 0, 1); // melts away by shrinking, no opacity fade
        const s = sy * (0.3 + 0.7 * fade) * (spark ? 0.45 : 0.5);
        m.position.set(px, py, pz);
        m.rotation.set(rx, ry, rz);
        m.scale.set(s, s, s);
        return age < life;
      },
      dispose() { scene.remove(m); },
    });
  };

  const spawnDust = (x: number, y: number, n: number) => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const vel: number[] = [];
    for (let i = 0; i < n; i++) {
      pos[i * 3] = x + (Math.random() - 0.5) * 14; pos[i * 3 + 1] = y + Math.random() * 4; pos[i * 3 + 2] = 8;
      const a = Math.PI * (0.12 + Math.random() * 0.76);
      const s = 90 + Math.random() * 360;
      vel.push(Math.cos(a) * s * (Math.random() < 0.5 ? -1 : 1) * 0.9, Math.sin(a) * s);
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({
      color: 0xf2f9ff, size: 2.6, sizeAttenuation: false, transparent: true, opacity: 0.8, depthWrite: false,
    });
    const pts = new THREE.Points(g, m);
    pts.renderOrder = 5; pts.frustumCulled = false;
    scene.add(pts);
    let age = 0;
    fx.push({
      update(dt) {
        age += dt;
        const a = g.getAttribute("position") as T.BufferAttribute;
        for (let i = 0; i < n; i++) {
          vel[i * 2 + 1] -= 1300 * dt; vel[i * 2] *= 1 - 1.6 * dt;
          a.setX(i, a.getX(i) + vel[i * 2] * dt);
          a.setY(i, Math.max(groundY, a.getY(i) + vel[i * 2 + 1] * dt));
        }
        a.needsUpdate = true;
        m.opacity = 0.8 * clamp(1 - age / 0.95, 0, 1);
        return age < 0.95;
      },
      dispose() { scene.remove(pts); g.dispose(); m.dispose(); },
    });
  };

  const spawnRing = (x: number, y: number, power: number) => {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    const r = new THREE.Mesh(ringGeo, m);
    r.renderOrder = 5; r.position.set(x, y + 1, 6);
    scene.add(r);
    let age = 0;
    fx.push({
      update(dt) {
        age += dt;
        const p = clamp(age / 0.42, 0, 1), e = 1 - (1 - p) * (1 - p);
        r.scale.set(6 + e * 60 * power, 1.4 + e * 9 * power, 1);
        m.opacity = 0.5 * (1 - p);
        return age < 0.42;
      },
      dispose() { scene.remove(r); m.dispose(); },
    });
  };

  const shatter = (c: Ice) => {
    const gx = c.x, gy = c.y;
    const cs = Math.cos(c.rz), sn = Math.sin(c.rz);
    // impact point: where the tip touched the floor
    const ix = c.tipX, iy = groundY;
    const size = c.h * c.k;
    const n = clamp(Math.round(5 + size / 22), 5, 9);
    for (let s = 0; s < n; s++) {
      const t = (s + 0.5) / n; // spread the pieces along the former body
      const lx = cxAt(c, 0.15 + t * 0.8) * c.k, ly = (c.com - (0.1 + t * 0.85) * c.h) * c.k;
      const wx = gx + lx * cs - ly * sn, wy = gy + lx * sn + ly * cs;
      const px = clamp(wx, ix - 40, ix + 40), py = Math.max(wy, groundY + 4);
      const dir = (Math.random() - 0.5) * 2;
      spawnShard(px, py, (c.r0 * (0.9 + Math.random() * 0.9) + 2) * c.k,
        dir * (140 + Math.random() * 380), 180 + Math.random() * 520 * (1 - t * 0.4), 2.6 + Math.random() * 1.0);
    }
    for (let s = 0; s < 4; s++) {
      spawnShard(ix + (Math.random() - 0.5) * 12, iy + 3, 2 + Math.random() * 1.6,
        (Math.random() - 0.5) * 760, 260 + Math.random() * 560, 0.8 + Math.random() * 0.5, true);
    }
    spawnDust(ix, iy, 34);
    spawnRing(ix, iy, clamp(size / 70, 0.6, 1.3));
    c.state = "broken";
    scene.remove(c.group);
    (c.front.material as T.Material).dispose();
    if (c.crack) { c.crack.lines.geometry.dispose(); }
  };

  /* ---- cracks (appear near the root and branch downwards) */
  const startCrack = (c: Ice) => {
    c.state = "cracking";
    const segs: number[] = [];
    const walk = (u0: number, a0: number, depth: number) => {
      let u = u0, a = a0;
      const steps = depth === 0 ? 6 + Math.floor(Math.random() * 4) : 2 + Math.floor(Math.random() * 3);
      let prev = surf(c, u, a, 1.04);
      for (let s = 0; s < steps; s++) {
        u = Math.min(0.62, u + 0.035 + Math.random() * 0.05);
        a += (Math.random() - 0.5) * (depth === 0 ? 0.7 : 1.1);
        const nx = surf(c, u, a, 1.04);
        segs.push(prev[0], prev[1], prev[2], nx[0], nx[1], nx[2]);
        if (depth < 2 && Math.random() < 0.38) walk(u, a + (Math.random() < 0.5 ? -1 : 1) * 0.5, depth + 1);
        prev = nx;
      }
    };
    const a0 = (Math.random() - 0.5) * 1.2 + Math.PI * 0.5; // visible side (towards the camera, +z)
    for (let s = 0; s < 3; s++) walk(0.02, a0 + (s - 1) * 0.55 + (Math.random() - 0.5) * 0.3, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(segs), 3));
    g.setDrawRange(0, 0);
    const lines = new THREE.LineSegments(g, crackMat);
    lines.renderOrder = 5; lines.frustumCulled = false;
    c.group.add(lines);
    c.crack = { lines, n: segs.length / 3, t: 0, vib: Math.random() * 6 };
  };

  const detach = (c: Ice, t: number) => {
    // the root breaks: a jagged stub stays on the pill, the icicle leaves with its own momentum
    c.cap.scale.set(c.r0 * 1.7 * c.k, c.r0 * 1.15 * c.k, c.r0 * 1.4 * c.k);
    c.cap.rotation.z = (Math.random() - 0.5) * 0.5;
    const phi = c.amp * Math.sin(t * c.w + c.ph + c.tOff) + c.wobA;
    const cc = c.com * c.k;
    c.x = c.ax + cc * Math.sin(phi); c.y = c.ay - cc * Math.cos(phi);
    c.vx = (Math.random() - 0.5) * 60; c.vy = -40;
    c.rx = 0; c.ry = 0; c.rz = phi;
    c.wz = (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 1.6);
    c.wx = (Math.random() - 0.5) * 1.8; c.wy = (Math.random() - 0.5) * 1.6;
    c.state = "falling";
    for (let s = 0; s < 3; s++) spawnShard(c.ax + (Math.random() - 0.5) * 6, c.ay - 2, 1.4 + Math.random(), (Math.random() - 0.5) * 140, 40 + Math.random() * 90, 0.9, true);
  };

  /* ---- picking: analytic against the projected silhouette (exact for an orthographic camera) */
  let pointerX = -1e4, pointerY = -1e4, pointerType = "mouse";
  const pick = (): Ice | null => {
    let best: Ice | null = null, bd = 1e9;
    const pad = pointerType === "touch" ? 13 : 5;
    for (const c of ices) {
      if (c.state !== "attached" || c.hidden) continue;
      const hk = c.h * c.k, dy = pointerY - navBottom;
      if (dy < -6 || dy > hk + pad) continue;
      const u = clamp(dy / hk, 0, 1);
      const phi = c.wobA;
      const cx = c.ax + cxAt(c, u) * c.k + dy * Math.sin(phi);
      const w = rad(c, u) * c.k * 1.05 + pad;
      const d = Math.abs(pointerX - cx);
      if (d <= w && d < bd) { bd = d; best = c; }
    }
    return best;
  };
  let hovered: Ice | null = null;
  const setCursor = (on: boolean) => { document.documentElement.style.cursor = on ? "pointer" : ""; };
  const onMove = (e: PointerEvent) => {
    pointerX = e.clientX; pointerY = e.clientY; pointerType = e.pointerType || "mouse";
    if (hidden || pointerType === "touch") return;
    const h = pick();
    if (h !== hovered) {
      if (hovered) hovered.hover = false;
      hovered = h;
      if (h) { h.hover = true; h.wobV += (Math.random() < 0.5 ? -1 : 1) * 0.9; }
      setCursor(!!h);
      if (reduce) render();
    }
  };
  const onDown = (e: PointerEvent) => {
    pointerX = e.clientX; pointerY = e.clientY; pointerType = e.pointerType || "mouse";
    if (hidden) return;
    const h = pick();
    if (!h) return;
    h.hover = false; if (hovered === h) { hovered = null; setCursor(false); }
    if (reduce) {
      h.state = "broken"; h.group.visible = false;
      h.cap.scale.set(h.r0 * 1.7 * h.k, h.r0 * 1.1 * h.k, h.r0 * 1.4 * h.k);
      render();
      return;
    }
    startCrack(h);
  };
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerdown", onDown, { passive: true });

  /* ---- simulation */
  let t = 0, last = 0, raf = 0, hidden = false, destroyed = false;
  const rotate = (x: number, y: number, rx: number, ry: number, rz: number): [number, number] => {
    // z only matters for the silhouette height; x/y tumbles foreshorten it
    const cz = Math.cos(rz), sz = Math.sin(rz);
    const x1 = x * cz - y * sz, y1 = x * sz + y * cz;
    return [x1 * Math.cos(ry), y1 * Math.cos(rx)];
  };

  const update = (dt: number) => {
    t += dt;
    if (!reduce) {
      const er = (scene as unknown as { environmentRotation?: { y: number } }).environmentRotation;
      if (er) er.y = Math.sin(t * 0.22) * 0.35;
      key.position.x = -300 + Math.sin(t * 0.3) * 40;
    }
    for (const c of ices) {
      if (c.state === "broken") continue;
      if (c.state === "attached" || c.state === "cracking") {
        c.hv += ((c.hover ? 1 : 0) - c.hv) * Math.min(1, dt * 10);
        c.wobV += (-190 * c.wobA - 7 * c.wobV) * dt; c.wobA += c.wobV * dt;
        const m = c.front.material as T.MeshPhysicalMaterial;
        m.emissive.setRGB(0.16 * c.hv, 0.32 * c.hv, 0.55 * c.hv);
        m.envMapIntensity = 1.25 + 1.0 * c.hv;
        m.opacity = 0.34 + 0.06 * c.hv;
        let vib = 0;
        if (c.state === "cracking" && c.crack) {
          const k = c.crack;
          k.t += dt;
          const p = clamp(k.t / 0.05, 0, 1);
          k.lines.geometry.setDrawRange(0, Math.floor((k.n * p) / 2) * 2);
          vib = Math.sin(k.t * 90 + k.vib) * 0.02 * p * (1 - 0.2 * Math.sin(k.t * 31));
          if (k.t >= 0.07) { place(c, t, vib); detach(c, t); continue; }
        }
        place(c, t, vib);
        if (c.state === "cracking") c.group.position.x += Math.sin(t * 140) * 0.5 * c.k;
      } else if (c.state === "falling") {
        const step = Math.min(dt, 1 / 30);
        c.vy -= 2300 * step;
        c.vx *= 1 - 0.1 * step; c.vy *= 1 - 0.06 * step; // air resistance
        c.vx += Math.sin(t * 9 + c.tOff) * 22 * step; // flutter
        c.x += c.vx * step; c.y += c.vy * step;
        c.wz *= 1 - 0.1 * step;
        c.wz += Math.sin(t * 6 + c.tOff) * 0.6 * step;
        c.rz += c.wz * step; c.rx += c.wx * step; c.ry += c.wy * step;
        c.group.position.set(c.x, c.y, c.z + 20);
        c.group.rotation.set(c.rx, c.ry, c.rz);
        // lowest point of the body decides contact
        const tip = rotate(cxAt(c, 1) * c.k, (c.com - c.h) * c.k, c.rx, c.ry, c.rz);
        const rootL = rotate(-c.r0 * c.k, c.com * c.k, c.rx, c.ry, c.rz);
        const rootR = rotate(c.r0 * c.k, c.com * c.k, c.rx, c.ry, c.rz);
        c.tipX = c.x + tip[0];
        const low = Math.min(c.y + tip[1], c.y + rootL[1], c.y + rootR[1]);
        if (low <= groundY) { shatter(c); }
      }
    }
    for (let i = fx.length - 1; i >= 0; i--) {
      if (!fx[i].update(dt)) { fx[i].dispose(); fx.splice(i, 1); }
    }
  };

  const render = () => renderer.render(scene, camera);
  const frame = (now: number) => {
    if (destroyed || hidden) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
    last = now;
    try { update(dt); render(); } catch (e) { api.destroy(); onError?.(e); }
  };
  const start = () => { cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(frame); };
  const onVis = () => { if (document.hidden) cancelAnimationFrame(raf); else if (!hidden && !reduce) start(); };

  layout();
  for (const c of ices) place(c, 0);
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("resize", layout);
  const ro = new ResizeObserver(layout);
  ro.observe(nav);
  if (reduce) render(); else start();

  const api: IceHandle = {
    setHidden(h: boolean) {
      hidden = h;
      canvas.style.display = h ? "none" : "block";
      if (h) { cancelAnimationFrame(raf); setCursor(false); }
      else { layout(); if (reduce) render(); else start(); }
    },
    destroy() {
      destroyed = true; cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", layout);
      document.removeEventListener("visibilitychange", onVis);
      ro.disconnect(); setCursor(false);
      for (const f of fx) f.dispose();
      fx.length = 0;
      const geos = new Set<T.BufferGeometry>();
      for (const c of ices) { geos.add(c.front.geometry); (c.front.material as T.Material).dispose(); if (c.crack) geos.add(c.crack.lines.geometry); }
      geos.forEach((g) => g.dispose());
      snowBottom.geometry.dispose(); snowTop.geometry.dispose();
      [bubbleGeo, ringGeo, ...clumpGeos, ...shardGeos].forEach((g) => g.dispose());
      [snowMat, clumpMat, backMat, shardMat, bubbleMat, crackMat].forEach((m) => m.dispose());
      envTex.dispose(); pmrem.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
  return api;
}
