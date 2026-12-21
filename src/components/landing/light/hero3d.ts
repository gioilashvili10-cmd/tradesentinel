/**
 * Landing hero, as an actual 3D scene (three.js, loaded lazily): soft black pebble-shaped "blobs" that float and tumble in real
 * 3D (perspective camera, physical material, studio reflections, soft cast shadows on the paper behind them), three layers of
 * rolling dark dunes along the bottom right, and fine contour lines that drift. The pointer parallaxes the camera and gently
 * pushes the blobs away. Nothing here is a photo: every pixel is rendered from geometry and lights.
 *
 * Layout is defined in normalised screen coordinates (-1..1, y up) and mapped to the camera's frustum at each object's depth,
 * so the composition follows any aspect ratio; sizes follow min(half-height, 0.6 * half-width) so portrait screens get smaller
 * blobs at the edges instead of ones that cover the headline.
 */
import type * as TT from "three";

type Three = typeof TT;

export type HeroScene = { destroy(): void };

type Kind = "tri" | "peanut" | "bean" | "ball";
type BlobDef = { kind: Kind; x: number; y: number; z: number; r: number; rot: number; ph: number; big?: boolean };

// Composition: a cluster of blobs on the left, one big pebble on the right (like the reference picture)
const BLOBS: BlobDef[] = [
  { kind: "tri", x: -0.73, y: 0.38, z: 0.5, r: 0.27, rot: 0.22, ph: 0.0, big: true },
  { kind: "tri", x: -0.62, y: -0.3, z: 0.2, r: 0.17, rot: -0.35, ph: 1.7, big: true },
  { kind: "peanut", x: -0.86, y: -0.12, z: 0.1, r: 0.115, rot: -0.6, ph: 3.1, big: true },
  { kind: "bean", x: -0.7, y: 0.0, z: 0.0, r: 0.055, rot: 0.9, ph: 2.2 },
  { kind: "ball", x: -0.92, y: 0.2, z: 0.0, r: 0.04, rot: 0, ph: 4.0 },
  { kind: "ball", x: -0.63, y: 0.15, z: 0.0, r: 0.036, rot: 0, ph: 0.8 },
  { kind: "ball", x: -0.565, y: 0.03, z: 0.0, r: 0.02, rot: 0, ph: 5.2 },
  { kind: "ball", x: -0.43, y: -0.52, z: 0.3, r: 0.066, rot: 0, ph: 2.9 },
  { kind: "tri", x: 0.76, y: -0.4, z: 0.9, r: 0.25, rot: 0.1, ph: 4.6, big: true },
  { kind: "bean", x: 0.5, y: -0.6, z: 0.5, r: 0.105, rot: 0.55, ph: 1.1, big: true },
  { kind: "ball", x: 0.55, y: -0.41, z: 0.3, r: 0.024, rot: 0, ph: 3.7 },
];

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export async function createHeroScene(canvas: HTMLCanvasElement, opts: { still: boolean; onLost?: () => void }): Promise<HeroScene> {
  const [THREE, { RoomEnvironment }, { mergeVertices }] = await Promise.all([
    import("three") as Promise<Three>,
    import("three/examples/jsm/environments/RoomEnvironment.js"),
    import("three/examples/jsm/utils/BufferGeometryUtils.js"),
  ]);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "default" });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const FOV = 24;
  const CAM_Z = 14;
  const camera = new THREE.PerspectiveCamera(FOV, 1.78, 0.1, 60);
  camera.position.set(0, 0, CAM_Z);

  // key light from the upper left / front: shadows fall to the lower right, like in the reference
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(-3.5, 5, 10);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 9;
  key.shadow.blurSamples = 25;
  key.shadow.bias = -0.0006;
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 40;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xdfe6ff, 0.35);
  fill.position.set(6, -2, 6);
  scene.add(fill);

  // the paper the blobs cast their shadows on (invisible except for the shadows)
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.17, color: 0x16171c }));
  paper.position.z = -0.55;
  paper.receiveShadow = true;
  scene.add(paper);

  // ───────── blobs ─────────
  // A rounded pebble: a sphere pushed out into `lobes` lobes in the XY plane and flattened along Z (towards the camera).
  function pebble(lobes: number, amp: number, flat: number, bend: number, detail: number) {
    let g: TT.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
    g.deleteAttribute("uv");
    g.deleteAttribute("normal");
    g = mergeVertices(g, 1e-4);
    const pos = g.attributes.position as TT.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      const w = 1 - v.z * v.z;
      const phi = Math.atan2(v.y, v.x);
      const R = lobes ? 1 + amp * Math.cos(lobes * phi) * Math.pow(w, 0.85) : 1;
      v.multiplyScalar(R);
      v.z *= flat;
      if (bend) v.y += bend * v.x * v.x;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  }
  const geos: Record<string, TT.BufferGeometry> = {
    tri: pebble(3, 0.25, 0.78, 0, 28),
    peanut: pebble(2, 0.32, 0.8, 0, 28),
    bean: pebble(2, 0.24, 0.82, 0.22, 22),
    ball: pebble(0, 0, 0.96, 0, 14),
  };
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x141518,
    roughness: 0.46,
    metalness: 0,
    clearcoat: 0.3,
    clearcoatRoughness: 0.45,
    envMapIntensity: 0.75,
  });
  type Blob = { d: BlobDef; mesh: TT.Mesh; off: TT.Vector2; vel: TT.Vector2 };
  const blobs: Blob[] = BLOBS.map((d) => {
    const mesh = new THREE.Mesh(geos[d.kind], mat);
    mesh.castShadow = true;
    scene.add(mesh);
    return { d, mesh, off: new THREE.Vector2(), vel: new THREE.Vector2() };
  });

  // ───────── dunes ─────────
  const NX = 120, NY = 12;
  type Dune = { mesh: TT.Mesh; crest: number; base: number; lift: number; a1: number; k1: number; s1: number; a2: number; k2: number; s2: number; z: number; ph: number };
  const duneDefs = [
    { crest: 0.085, z: -0.35, base: -1.18, lift: 0.8, a1: 0.06, k1: 1.7, s1: 0.32, a2: 0.03, k2: 3.1, s2: -0.26, ph: 0.4 },
    { crest: 0.052, z: 0.05, base: -1.18, lift: 0.6, a1: 0.055, k1: 2.1, s1: -0.28, a2: 0.026, k2: 3.7, s2: 0.31, ph: 2.2 },
    { crest: 0.032, z: 0.45, base: -1.18, lift: 0.42, a1: 0.05, k1: 2.5, s1: 0.36, a2: 0.024, k2: 4.2, s2: -0.3, ph: 4.1 },
  ];
  const dunes: Dune[] = duneDefs.map((d) => {
    const g = new THREE.PlaneGeometry(1, 1, NX, NY);
    // crest to base: a soft graphite gradient, like the reference's layered waves
    const col = new Float32Array((NX + 1) * (NY + 1) * 3);
    for (let r = 0; r <= NY; r++) {
      const v = 1 - r / NY;
      const c = 0.006 + (d.crest - 0.006) * Math.pow(v, 2.0);
      for (let i = 0; i <= NX; i++) col.set([c, c, c * 1.04], (r * (NX + 1) + i) * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.75, metalness: 0, envMapIntensity: 0.4 }));
    m.frustumCulled = false;
    scene.add(m);
    return { mesh: m, ...d };
  });

  // ───────── contour lines ─────────
  const LINES = 4, LN = 140;
  const lineMat = new THREE.LineBasicMaterial({ color: 0x8e8f94, transparent: true, opacity: 0.42 });
  type Contour = { line: TT.Line; side: number; k: number };
  const contours: Contour[] = [];
  for (const side of [-1, 1]) {
    for (let k = 0; k < LINES; k++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(LN * 3), 3));
      const line = new THREE.Line(g, lineMat);
      line.frustumCulled = false;
      scene.add(line);
      contours.push({ line, side, k });
    }
  }

  // ───────── state ─────────
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, nx: 9, ny: 9 }; // smoothed parallax + raw NDC pointer
  let halfH = 3, halfW = 5.3, aspect = 1.78, unit = 3;
  let alive = true;
  let visible = true;
  let raf = 0;
  let last = 0;
  let dtS = 0.016;
  const t0 = performance.now();

  const hAt = (z: number) => Math.tan((FOV * Math.PI) / 360) * (CAM_Z - z);

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.round(r.width * dpr));
    const h = Math.max(2, Math.round(r.height * dpr));
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    aspect = r.width / Math.max(1, r.height);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    halfH = hAt(0);
    halfW = halfH * aspect;
    unit = Math.min(halfH, halfW * 0.6);
    paper.position.z = -0.14 * unit; // keeps the shadows close to their blobs at any size
    // the paper and the shadow frustum cover the whole view
    paper.scale.set(halfW * 3.2, halfH * 3.2, 1);
    const ext = Math.max(halfW, halfH) * 1.6;
    const sc = key.shadow.camera;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext;
    sc.updateProjectionMatrix();
  }

  const SPEED = 0.36; // everything drifts at about a third of the first version's pace
  function frame(rt: number, dt: number) {
    const t = rt * SPEED;
    // camera parallax
    mouse.x += (mouse.tx - mouse.x) * (1 - Math.exp(-dt * 1.6));
    mouse.y += (mouse.ty - mouse.y) * (1 - Math.exp(-dt * 1.6));
    camera.position.set(mouse.x * 0.45, mouse.y * 0.3, CAM_Z);
    camera.lookAt(0, 0, 0);

    // blobs: float, tumble a little in 3D, get pushed away by the pointer
    for (const b of blobs) {
      const d = b.d;
      const h = hAt(d.z);
      // portrait: keep the text band clear: the left cluster moves to the top, the right one to the bottom
      let nx = d.x, ny = d.y, nr = d.r;
      if (aspect < 0.9) {
        if (d.x < 0) { nx = d.x * 0.9; ny = 0.58 + (d.y + 0.55) * 0.4; nr = d.r * 0.85; }
        else { nx = 0.3 + d.x * 0.6; ny = -0.8 + (d.y + 0.6) * 0.22; nr = d.r * 0.8; }
      }
      const wx = nx * h * aspect, wy = ny * h;
      const s = (nr * unit * (hAt(0) / hAt(d.z))) / (d.kind === "ball" ? 1 : 1.15);
      // pointer repel (in world units at the blob's depth)
      const px = mouse.nx * h * aspect, py = mouse.ny * h;
      const dx = wx + b.off.x - px, dy = wy + b.off.y - py;
      const dist = Math.hypot(dx, dy) + 1e-4;
      const reach = s * 1.9 + 0.9;
      const push = dist < reach ? Math.pow(1 - dist / reach, 2) * 0.8 : 0;
      const tx = (dx / dist) * push, ty = (dy / dist) * push;
      b.vel.x += (tx - b.off.x) * dt * 4.5 - b.vel.x * dt * 4.2;
      b.vel.y += (ty - b.off.y) * dt * 4.5 - b.vel.y * dt * 4.2;
      b.off.x += b.vel.x * dt;
      b.off.y += b.vel.y * dt;
      const f = 0.5 + (d.big ? 0 : 0.3);
      const bob = Math.sin(t * (0.55 + f * 0.3) + d.ph) * 0.07 * unit * (d.big ? 0.6 : 1.0);
      const sway = Math.cos(t * (0.42 + f * 0.2) + d.ph * 1.3) * 0.05 * unit;
      b.mesh.position.set(wx + sway + b.off.x, wy + bob + b.off.y, d.z);
      b.mesh.scale.setScalar(s * (1 + Math.sin(t * 0.7 + d.ph) * 0.008));
      b.mesh.rotation.set(
        -0.32 + Math.sin(t * 0.31 + d.ph) * 0.42,
        Math.sin(t * 0.27 + d.ph * 0.7) * 0.55,
        d.rot + Math.sin(t * 0.19 + d.ph) * 0.35,
      );
    }

    // dunes: rolling surfaces whose top edge travels; the top edge curves towards the camera so the light shades it
    for (const u of dunes) {
      const h = hAt(u.z), w = h * aspect;
      const pos = (u.mesh.geometry as TT.PlaneGeometry).attributes.position as TT.BufferAttribute;
      for (let j = 0; j <= NY; j++) {
        const v = j / NY; // 0 = bottom, 1 = top edge
        for (let i = 0; i <= NX; i++) {
          const xn = (i / NX) * 2.4 - 1.2;
          const lift = u.lift * (aspect < 0.9 ? 0.55 : aspect < 1.1 ? 0.8 : 1) * smooth(aspect < 1.1 ? -1.0 : -0.2, 1.0, xn);
          const top = u.base + lift + u.a1 * Math.sin(u.k1 * xn * Math.PI + t * u.s1 + u.ph) + u.a2 * Math.sin(u.k2 * xn * Math.PI + t * u.s2 + u.ph * 2);
          const yn = -1.3 + (top + 1.3) * v;
          pos.setXYZ((NY - j) * (NX + 1) + i, xn * w, yn * h, u.z + Math.pow(v, 1.7) * 0.9); // PlaneGeometry rows run top to bottom
        }
      }
      pos.needsUpdate = true;
      u.mesh.geometry.computeVertexNormals();
    }

    // contour lines
    for (const c of contours) {
      const p = (c.line.geometry.attributes.position as TT.BufferAttribute);
      const h = hAt(-0.6), w = h * aspect;
      for (let i = 0; i < LN; i++) {
        const s = i / (LN - 1);
        const yn = 1.15 - 2.3 * s;
        let xn: number;
        if (c.side < 0) xn = -0.5 + 0.2 * Math.sin(s * 5.4 + t * 0.12) + 0.07 * Math.sin(s * 11 - t * 0.17) + c.k * 0.05 - 0.1 * s;
        else xn = 0.66 + 0.22 * Math.sin(s * 4.6 + 1.2 + t * 0.1) + 0.06 * Math.sin(s * 10 + t * 0.15) + c.k * 0.055 - 0.2 * s;
        p.setXYZ(i, xn * w, yn * h, -0.6);
      }
      p.needsUpdate = true;
    }

    renderer.render(scene, camera);
  }

  resize();
  const ro = new ResizeObserver(() => {
    resize();
    if (opts.still) frame(3.0, 0.016);
  });
  ro.observe(canvas);

  const io = new IntersectionObserver(([e]) => {
    visible = !!e?.isIntersecting;
    if (visible) kick();
  });
  io.observe(canvas);

  const onVis = () => { if (!document.hidden) kick(); };
  document.addEventListener("visibilitychange", onVis);

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    const r = canvas.getBoundingClientRect();
    mouse.nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    mouse.ny = -(((e.clientY - r.top) / r.height) * 2 - 1);
    mouse.tx = (e.clientX / window.innerWidth - 0.5) * 2;
    mouse.ty = -(e.clientY / window.innerHeight - 0.5) * 2;
  };
  const onLeave = () => { mouse.nx = 9; mouse.ny = 9; mouse.tx = 0; mouse.ty = 0; };
  window.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerleave", onLeave);

  const onLost = (e: Event) => {
    e.preventDefault();
    alive = false;
    opts.onLost?.();
  };
  canvas.addEventListener("webglcontextlost", onLost);

  function loop(now: number) {
    raf = 0;
    if (!alive) return;
    if (visible && !document.hidden) {
      const raw = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      dtS += (raw - dtS) * 0.15; // smoothed so an occasional slow frame doesn't make the motion hitch
      frame((now - t0) / 1000, dtS);
    }
    raf = requestAnimationFrame(loop);
  }
  function kick() {
    if (opts.still) return;
    if (!raf && alive) raf = requestAnimationFrame(loop);
  }

  if (opts.still) frame(3.0, 0.016);
  else {
    frame(0, 0.016);
    kick();
  }

  return {
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      document.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("webglcontextlost", onLost);
      Object.values(geos).forEach((g) => g.dispose());
      mat.dispose();
      for (const u of dunes) { u.mesh.geometry.dispose(); (u.mesh.material as TT.Material).dispose(); }
      for (const c of contours) c.line.geometry.dispose();
      lineMat.dispose();
      paper.geometry.dispose();
      (paper.material as TT.Material).dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
