/**
 * A real 3D pine garland (Three.js), drawn once around a card.
 *
 * - Thousands of individual needles on spiralling sprigs (instanced), lit by a soft key light with real shadows, so the
 *   inside of the garland is dark and the outside catches the light.
 * - Metal baubles (red, gold, silver, navy) with a clear coat that reflect a studio environment, gold caps and hooks.
 * - Pine cones built from overlapping scales, berry clusters, puffy snow lumps and little warm bulbs with a soft glow.
 * - It is rendered once (and again if the card changes size): no animation loop, so it costs nothing while you read.
 *   The twinkle of the bulbs is done outside, in CSS, from the positions returned here.
 * Same approach as ice3d.ts: dynamic import, alpha canvas, ACES tone mapping, RoomEnvironment reflections.
 */
import type * as T from "three";

type Pt = { x: number; y: number; tx: number; ty: number };
export type Garland3D = { destroy(): void; lights: { x: number; y: number; c: string }[] };

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function createGarland3D(opts: {
  host: HTMLElement;
  route: Pt[];
  OW: number;
  OH: number;
  dpr: number;
  narrow: boolean;
  onLost?: () => void;
}): Promise<Garland3D> {
  const THREE = await import("three");
  const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
  const { host, route, OW, OH, dpr, narrow } = opts;
  const R = rng(2024);

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;filter:drop-shadow(0 7px 8px rgba(40,50,110,.3))";
  host.insertBefore(canvas, host.firstChild);

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  if (!renderer.getContext()) {
    canvas.remove();
    throw new Error("garland3d: no WebGL");
  }
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(dpr);
  renderer.setSize(OW, OH, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const onLost = (e: Event) => {
    e.preventDefault();
    opts.onLost?.();
  };
  canvas.addEventListener("webglcontextlost", onLost);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.5;

  // pixel-exact at the plane of the card, with a touch of perspective for depth
  const D = 1500;
  const camera = new THREE.PerspectiveCamera((2 * Math.atan(OH / 2 / D) * 180) / Math.PI, OW / OH, 10, 4000);
  camera.position.set(OW / 2, OH / 2, D);
  camera.lookAt(OW / 2, OH / 2, 0);

  // lights: soft key from the upper left, a cool fill from the right, sky/ground ambient
  const key = new THREE.DirectionalLight(0xfff3e2, 2.7);
  key.position.set(OW / 2 - 560, OH / 2 + 760, 900);
  key.target.position.set(OW / 2, OH / 2, 0);
  key.castShadow = true;
  const sm = narrow ? 2048 : 4096;
  key.shadow.mapSize.set(sm, sm);
  const ext = Math.max(OW, OH) * 0.78;
  Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 100, far: 2400 });
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.35;
  key.shadow.radius = 3;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xbcd2ff, 0.7);
  fill.position.set(OW / 2 + 500, OH / 2 - 200, 700);
  scene.add(fill);
  scene.add(new THREE.HemisphereLight(0xe3ecff, 0x162a1e, 0.75));

  const disposables: { dispose(): void }[] = [];
  const track = <X extends { dispose(): void }>(x: X): X => (disposables.push(x), x);

  // ---------- geometry along the route ----------
  const N = route.length;
  const wz = (i: number) => 3.5 * Math.sin(i / 60) + 2 * Math.sin(i / 23 + 1);
  const P = (i: number) => new THREE.Vector3(route[i].x, OH - route[i].y, wz(i));
  const Tg = (i: number) => new THREE.Vector3(route[i].tx, -route[i].ty, 0).normalize();
  const UP = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);

  // dark core, so nothing shows through the needles
  {
    const pts: T.Vector3[] = [];
    for (let i = 0; i < N; i += 6) pts.push(P(i));
    const curve = new THREE.CatmullRomCurve3(pts, true, "catmullrom", 0.2);
    const tube = track(new THREE.TubeGeometry(curve, Math.min(900, pts.length * 2), 4.6, 8, true));
    const mat = track(new THREE.MeshStandardMaterial({ color: 0x14260f, roughness: 0.95 }));
    const mesh = new THREE.Mesh(tube, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // needles on sprigs
  const needles: { m: T.Matrix4; c: T.Color }[] = [];
  const stems: T.Matrix4[] = [];
  const inner = new THREE.Color(0x07200f);
  const mid = new THREE.Color(0x174a29);
  const outer = new THREE.Color(0x2f7340);
  const frost = new THREE.Color(0xcfe8dc);
  const tmpC = new THREE.Color();
  const unit = new THREE.Vector3(1, 1, 1);
  const STEP = narrow ? 2.3 : 1.65;
  for (let f = 0; f < N; f += STEP) {
    const i = Math.floor(f);
    const p = P(i);
    const t = Tg(i);
    const n1 = new THREE.Vector3(-t.y, t.x, 0);
    for (let b = 0; b < 3; b++) {
      const phi = R() * Math.PI * 2;
      const dir = n1.clone().multiplyScalar(Math.cos(phi)).addScaledVector(Z, Math.sin(phi) * 0.95).multiplyScalar(0.95);
      dir.addScaledVector(t, (R() - 0.5) * 0.95);
      dir.y -= 0.1;
      dir.normalize();
      const L = 11 + R() * 11;
      stems.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(UP, dir), new THREE.Vector3(1, L, 1)));
      const u = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : UP).normalize();
      const v = new THREE.Vector3().crossVectors(dir, u);
      const k = Math.max(6, Math.round(L / 1.3));
      let theta = R() * 6.283;
      for (let j = 0; j < k; j++) {
        const s = (j + 0.6) / k;
        theta += 2.399;
        const alpha = 1.0 - 0.45 * s;
        const nd = dir.clone().multiplyScalar(Math.cos(alpha)).addScaledVector(u, Math.cos(theta) * Math.sin(alpha)).addScaledVector(v, Math.sin(theta) * Math.sin(alpha)).normalize();
        const pos = p.clone().addScaledVector(dir, L * s);
        const len = (12.5 - 5 * s) * (0.75 + R() * 0.55);
        const q = new THREE.Quaternion().setFromUnitVectors(UP, nd);
        // inner needles are dark, outer ones catch light; a few tips are frosted
        const depth = Math.min(1, s * 0.85 + R() * 0.25);
        tmpC.copy(depth < 0.5 ? inner : mid).lerp(depth < 0.5 ? mid : outer, depth < 0.5 ? depth * 2 : (depth - 0.5) * 2);
        tmpC.offsetHSL((R() - 0.5) * 0.03, (R() - 0.5) * 0.12, (R() - 0.5) * 0.05);
        if (s > 0.75 && R() < 0.06) tmpC.lerp(frost, 0.6);
        needles.push({ m: new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, len, 1)), c: tmpC.clone() });
      }
      // a needle at the very tip, pointing straight on
      const tipPos = p.clone().addScaledVector(dir, L);
      needles.push({
        m: new THREE.Matrix4().compose(tipPos, new THREE.Quaternion().setFromUnitVectors(UP, dir), new THREE.Vector3(1, 8, 1)),
        c: outer.clone().offsetHSL(0, 0, (R() - 0.5) * 0.06),
      });
    }
  }
  {
    const g = track(new THREE.ConeGeometry(0.8, 1, 6, 1, true));
    g.translate(0, 0.5, 0);
    const mat = track(new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, side: THREE.DoubleSide }));
    const mesh = new THREE.InstancedMesh(g, mat, needles.length);
    needles.forEach((n, i) => {
      mesh.setMatrixAt(i, n.m);
      mesh.setColorAt(i, n.c);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    const sg = track(new THREE.CylinderGeometry(0.75, 0.4, 1, 5));
    sg.translate(0, 0.5, 0);
    const sMat = track(new THREE.MeshStandardMaterial({ color: 0x3a2a14, roughness: 0.9 }));
    const sMesh = new THREE.InstancedMesh(sg, sMat, stems.length);
    stems.forEach((m, i) => sMesh.setMatrixAt(i, m));
    sMesh.receiveShadow = true;
    scene.add(sMesh);
  }

  // keep ornaments off the very same spots
  const used: number[] = [];
  const free = (i: number, gap: number) => used.every((u) => Math.min(Math.abs(u - i), N - Math.abs(u - i)) > gap);
  // a point on the garland, pushed toward the viewer so ornaments sit on top of the foliage
  const onTop = (i: number, spread: number, front: number) => {
    const t = Tg(i);
    const n1 = new THREE.Vector3(-t.y, t.x, 0);
    return P(i).addScaledVector(n1, (R() - 0.5) * spread).add(new THREE.Vector3(0, 0, front));
  };

  // ---------- baubles ----------
  const ballDefs = [
    { color: 0xc4121f, metalness: 0.75, roughness: 0.14 }, // red
    { color: 0xd9a52a, metalness: 1, roughness: 0.2 }, // gold
    { color: 0xd5d9e0, metalness: 1, roughness: 0.1 }, // silver
    { color: 0x1d3f8f, metalness: 0.85, roughness: 0.16 }, // navy
    { color: 0xc4121f, metalness: 0.75, roughness: 0.14 },
    { color: 0xd9a52a, metalness: 1, roughness: 0.2 },
  ];
  const ballMats = ballDefs.map((d) =>
    track(new THREE.MeshPhysicalMaterial({ color: d.color, metalness: d.metalness, roughness: d.roughness, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.5 })),
  );
  const capMat = track(new THREE.MeshStandardMaterial({ color: 0xe0b857, metalness: 1, roughness: 0.28 }));
  const ballGeo = track(new THREE.SphereGeometry(1, 40, 28));
  const capGeo = track(new THREE.CylinderGeometry(0.34, 0.4, 0.36, 14));
  const loopGeo = track(new THREE.TorusGeometry(0.2, 0.05, 8, 18));
  let colorIdx = 0;
  const addBall = (pos: T.Vector3, r: number, ci: number) => {
    const m = new THREE.Mesh(ballGeo, ballMats[ci % ballMats.length]);
    m.position.copy(pos);
    m.scale.setScalar(r);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    const cap = new THREE.Mesh(capGeo, capMat);
    cap.position.set(pos.x, pos.y + r * 1.02, pos.z);
    cap.scale.setScalar(r);
    cap.castShadow = true;
    scene.add(cap);
    const loop = new THREE.Mesh(loopGeo, capMat);
    loop.position.set(pos.x, pos.y + r * 1.34, pos.z);
    loop.scale.setScalar(r);
    scene.add(loop);
  };
  const cornerIdx: number[] = [];
  function PADish(rt: Pt[], which: number) {
    // the four extreme corner positions along the route (nearest to the bounding corners)
    const xs = rt.map((p) => p.x), ys = rt.map((p) => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const target = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]][which];
    let best = 0, bd = Infinity;
    rt.forEach((p, i) => {
      const d = (p.x - target[0]) ** 2 + (p.y - target[1]) ** 2;
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
  for (let c = 0; c < 4; c++) cornerIdx.push(PADish(route, c));
  for (const ci of cornerIdx) {
    used.push(ci);
    const base = P(ci);
    addBall(base.clone().add(new THREE.Vector3(-5, 5, 12)), 13.5, colorIdx++);
    addBall(base.clone().add(new THREE.Vector3(13, -6, 9)), 10, colorIdx++);
    addBall(base.clone().add(new THREE.Vector3(-4, -13, 6)), 8.2, colorIdx++);
  }
  for (let i = 20; i < N; i += 46 + Math.floor(R() * 30)) {
    if (!free(i, 44)) continue;
    used.push(i);
    addBall(onTop(i, 12, 9 + R() * 7), 8.6 + R() * 5.2, colorIdx++);
  }

  // ---------- pine cones ----------
  {
    const g = track(new THREE.ConeGeometry(2.3, 3.4, 5));
    g.translate(0, 1.7, 0);
    const mat = track(new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0 }));
    const items: { m: T.Matrix4; c: T.Color }[] = [];
    const brown = new THREE.Color(0x6b4423);
    const place = (i: number) => {
      const c = onTop(i, 10, 6 + R() * 6);
      const t = Tg(i);
      const axis = t.clone().multiplyScalar(R() < 0.5 ? 1 : -1).addScaledVector(Z, 0.35).addScaledVector(UP, (R() - 0.5) * 0.6).normalize();
      const side = new THREE.Vector3().crossVectors(axis, Z).normalize();
      const nrm = new THREE.Vector3().crossVectors(axis, side).normalize();
      const rows = 9;
      const half = 12;
      for (let r = 0; r < rows; r++) {
        const s = (r + 0.5) / rows;
        const along = (s - 0.5) * 2 * half;
        const rad = 7 * Math.sin(Math.PI * (0.12 + 0.8 * s));
        const count = Math.max(4, Math.round((2 * Math.PI * rad) / 4.2));
        for (let k = 0; k < count; k++) {
          const a = (k / count) * Math.PI * 2 + (r % 2) * (Math.PI / count);
          const radial = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(nrm, Math.sin(a));
          const pos = c.clone().addScaledVector(axis, along).addScaledVector(radial, rad);
          const dir = radial.clone().multiplyScalar(0.9).addScaledVector(axis, 0.32 * (s < 0.5 ? -1 : 1) * 0).normalize();
          const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
          const sc = 1.15 + 0.4 * Math.sin(Math.PI * s);
          const col = brown.clone().offsetHSL((R() - 0.5) * 0.02, (R() - 0.5) * 0.1, (R() - 0.5) * 0.1 + (s > 0.5 ? 0.02 : -0.02));
          items.push({ m: new THREE.Matrix4().compose(pos, q, new THREE.Vector3(sc, sc, sc)), c: col });
        }
      }
    };
    for (const ci of cornerIdx) place((ci + 26) % N);
    for (let i = 60; i < N; i += 115 + Math.floor(R() * 80)) {
      if (!free(i, 34)) continue;
      used.push(i);
      place(i);
    }
    if (items.length) {
      const mesh = new THREE.InstancedMesh(g, mat, items.length);
      items.forEach((it, idx) => {
        mesh.setMatrixAt(idx, it.m);
        mesh.setColorAt(idx, it.c);
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }

  // ---------- berries ----------
  {
    const g = track(new THREE.SphereGeometry(1, 16, 12));
    const mat = track(new THREE.MeshPhysicalMaterial({ color: 0xb4121f, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.2 }));
    const spots: T.Vector3[] = [];
    for (let i = 33; i < N; i += 70 + Math.floor(R() * 50)) {
      if (!free(i, 22)) continue;
      const c = onTop(i, 9, 5 + R() * 5);
      const cnt = 3 + Math.floor(R() * 3);
      for (let k = 0; k < cnt; k++) spots.push(c.clone().add(new THREE.Vector3((R() - 0.5) * 8, (R() - 0.5) * 8, (R() - 0.5) * 4)));
    }
    const mesh = new THREE.InstancedMesh(g, mat, spots.length);
    spots.forEach((p, i) => mesh.setMatrixAt(i, new THREE.Matrix4().compose(p, new THREE.Quaternion(), new THREE.Vector3(2.9, 2.9, 2.9).multiplyScalar(0.9 + R() * 0.3))));
    mesh.castShadow = true;
    scene.add(mesh);
  }

  // ---------- snow lumps ----------
  {
    const g = track(new THREE.IcosahedronGeometry(1, 3));
    const pos = g.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const r = 1 + 0.2 * Math.sin(v.x * 3.1 + 1.2) * Math.cos(v.y * 2.7) + 0.14 * Math.sin(v.z * 4.3 + 0.7) + 0.08 * Math.sin((v.x + v.y) * 6.1);
      v.multiplyScalar(r);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    const mat = track(new THREE.MeshStandardMaterial({ color: 0xf5f8ff, roughness: 0.92, emissive: 0x2a3550, emissiveIntensity: 0.22 }));
    const blobs: T.Matrix4[] = [];
    for (let i = 8; i < N; i += 20 + Math.floor(R() * 26)) {
      const topHalf = route[i].y < OH * 0.45;
      const onSide = Math.abs(route[i].ty) > 0.8;
      if (!(topHalf && !onSide) && R() > 0.18) continue; // mostly on top of the top swags
      const base = P(i).add(new THREE.Vector3((R() - 0.5) * 6, 11 + R() * 6, 4 + R() * 8));
      const n = 3 + Math.floor(R() * 3);
      const big = topHalf && !onSide ? 1 : 0.6;
      for (let k = 0; k < n; k++) {
        const c = base.clone().add(new THREE.Vector3((k - n / 2) * (7 + R() * 3.5), (R() - 0.3) * 2.5, (R() - 0.5) * 6));
        const sc = new THREE.Vector3((8.5 + R() * 6) * big, (5.6 + R() * 3.6) * big, (6.8 + R() * 4.6) * big);
        blobs.push(new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 0.5, R() * 3, R() * 0.5)), sc));
      }
    }
    const mesh = new THREE.InstancedMesh(g, mat, blobs.length);
    blobs.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // ---------- warm bulbs ----------
  const lights: { x: number; y: number; c: string }[] = [];
  {
    const bulbGeo = track(new THREE.SphereGeometry(1, 14, 10));
    const glowCv = document.createElement("canvas");
    glowCv.width = glowCv.height = 64;
    const gx = glowCv.getContext("2d");
    if (gx) {
      const gr = gx.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, "rgba(255,255,255,1)");
      gr.addColorStop(0.25, "rgba(255,255,255,0.55)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      gx.fillStyle = gr;
      gx.fillRect(0, 0, 64, 64);
    }
    const glowTex = track(new THREE.CanvasTexture(glowCv));
    const cols = [0xffe2a6, 0xffc678, 0xffd3dc, 0xd6e8ff];
    let n = 0;
    for (let i = 26; i < N; i += 44 + Math.floor(R() * 26)) {
      if (!free(i, 14)) continue;
      const p = onTop(i, 14, 7 + R() * 5);
      const col = cols[n++ % cols.length];
      const bulb = new THREE.Mesh(bulbGeo, track(new THREE.MeshBasicMaterial({ color: col })));
      bulb.position.copy(p);
      bulb.scale.setScalar(2.9);
      scene.add(bulb);
      const glow = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: glowTex, color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 })));
      glow.position.copy(p);
      glow.scale.setScalar(42);
      scene.add(glow);
      lights.push({ x: p.x, y: OH - p.y, c: "#" + col.toString(16).padStart(6, "0") });
    }
  }

  renderer.render(scene, camera);

  return {
    lights,
    destroy() {
      canvas.removeEventListener("webglcontextlost", onLost);
      disposables.forEach((d) => d.dispose());
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
