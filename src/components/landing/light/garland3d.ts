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
export type Garland3D = {
  destroy(): void;
  /** Fades out, then removes itself: used when a newer garland has taken over. */
  retire(): void;
  lights: { x: number; y: number; c: string }[];
};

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
  pieces: { id: number; a: number; b: number; rev: boolean }[];
  OW: number;
  OH: number;
  dpr: number;
  narrow: boolean;
  onLost?: () => void;
}): Promise<Garland3D> {
  const THREE = await import("three");
  const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
  const { host, route, pieces, OW, OH, dpr, narrow } = opts;
  let R = rng(2024); // re-seeded for every piece and every kind of decoration, so a piece never depends on the others

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  // a fixed pixel size (not 100%), so an old garland keeps its shape while a new one is being built beside it
  canvas.style.cssText = `position:absolute;left:0;top:0;width:${OW}px;height:${OH}px;display:block;pointer-events:none;opacity:0;transition:opacity .35s ease;filter:drop-shadow(0 7px 8px rgba(40,50,110,.3))`;
  host.insertBefore(canvas, host.firstChild);
  void canvas.offsetWidth; // lets the browser see opacity 0 first, so the fade-in really animates

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  if (!renderer.getContext()) {
    canvas.remove();
    throw new Error("garland3d: no WebGL");
  }
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(dpr);
  renderer.setSize(OW, OH, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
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
  scene.environmentIntensity = 0.3;

  // pixel-exact at the plane of the card, with a touch of perspective for depth
  const D = 1500;
  const camera = new THREE.PerspectiveCamera((2 * Math.atan(OH / 2 / D) * 180) / Math.PI, OW / OH, 10, 4000);
  camera.position.set(OW / 2, OH / 2, D);
  camera.lookAt(OW / 2, OH / 2, 0);

  // lights: soft key from the upper left, a cool fill from the right, sky/ground ambient
  const key = new THREE.DirectionalLight(0xfff8ee, 2.15);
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
  const fill = new THREE.DirectionalLight(0xbcd2ff, 0.35);
  fill.position.set(OW / 2 + 500, OH / 2 - 200, 700);
  scene.add(fill);
  scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x08130d, 0.28));

  const disposables: { dispose(): void }[] = [];
  const track = <X extends { dispose(): void }>(x: X): X => (disposables.push(x), x);

  // ---------- geometry along the route ----------
  const N = route.length;
  type Piece = (typeof pieces)[number];
  // k counts from the start of a piece (the top, for the two sides), i is the index into the route
  const idxOf = (pc: Piece, k: number) => (pc.rev ? pc.b - 1 - k : pc.a + k);
  const lenOf = (pc: Piece) => pc.b - pc.a;
  const seedFor = (kind: number, pc: Piece) => kind * 1000 + pc.id * 37 + 11;
  const isCorner = (pc: Piece) => pc.id % 2 === 0;
  // a gentle in-and-out wobble, measured along each piece from its own start
  const zs = new Float32Array(N);
  for (const pc of pieces) for (let k = 0; k < lenOf(pc); k++) zs[idxOf(pc, k)] = 3.5 * Math.sin(k / 60 + pc.id * 1.7) + 2 * Math.sin(k / 23 + 1 + pc.id);
  const P = (i: number) => new THREE.Vector3(route[i].x, OH - route[i].y, zs[i]);
  const Tg = (i: number) => new THREE.Vector3(route[i].tx, -route[i].ty, 0).normalize();
  const UP = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);

  // dark core, so nothing shows through the needles
  {
    const pts: T.Vector3[] = [];
    for (let i = 0; i < N; i += 6) pts.push(P(i));
    const curve = new THREE.CatmullRomCurve3(pts, true, "catmullrom", 0.2);
    const tube = track(new THREE.TubeGeometry(curve, Math.min(900, pts.length * 2), 5, 8, true));
    const mat = track(new THREE.MeshStandardMaterial({ color: 0x07110a, roughness: 1 }));
    const mesh = new THREE.Mesh(tube, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // needles: each sprig carries rosettes, a burst of straight needles fanning out from one point (like the photo)
  const needles: { m: T.Matrix4; c: T.Color }[] = [];
  const stems: T.Matrix4[] = [];
  // colour ramp measured from the reference: most needles are almost black, only a few catch a sage-green light
  const ramp = [
    [0.0, new THREE.Color(0x010803)],
    [0.3, new THREE.Color(0x06200d)],
    [0.55, new THREE.Color(0x0d3a1a)],
    [0.8, new THREE.Color(0x1f5236)],
    [1.0, new THREE.Color(0x4c7a58)],
  ] as const;
  const rampColor = (x: number, out: T.Color) => {
    const v = Math.min(1, Math.max(0, x));
    for (let i = 1; i < ramp.length; i++) {
      if (v <= ramp[i][0]) return out.copy(ramp[i - 1][1]).lerp(ramp[i][1], (v - ramp[i - 1][0]) / (ramp[i][0] - ramp[i - 1][0]));
    }
    return out.copy(ramp[ramp.length - 1][1]);
  };
  const frost = new THREE.Color(0x9db8a6);
  const tmpC = new THREE.Color();
  const REACH = 21; // how far the foliage reaches from the centre line
  const STEP = narrow ? 5.4 : 3.7;
  for (const pc of pieces) {
  R = rng(seedFor(1, pc));
  for (let f = 0; f < lenOf(pc); f += STEP) {
    const i = idxOf(pc, Math.floor(f));
    const p = P(i);
    const t = Tg(i);
    const n1 = new THREE.Vector3(-t.y, t.x, 0);
    // short filler rosettes around the centre line, so the dark core never shows
    for (let k = 0; k < 1; k++) {
      const fd = n1.clone().multiplyScalar((R() - 0.5) * 1.4).addScaledVector(Z, R() < 0.5 ? 1 : -1).addScaledVector(t, (R() - 0.5) * 0.8).normalize();
      const fc = p.clone().addScaledVector(fd, 2 + R() * 4);
      const fu = new THREE.Vector3().crossVectors(fd, UP).normalize();
      const fv = new THREE.Vector3().crossVectors(fd, fu);
      let th = R() * 6.283;
      for (let m = 0; m < 10; m++) {
        th += 0.628 + (R() - 0.5) * 0.4;
        const a0 = 0.7 + R() * 0.7;
        const nd = fd.clone().multiplyScalar(Math.cos(a0)).addScaledVector(fu, Math.cos(th) * Math.sin(a0)).addScaledVector(fv, Math.sin(th) * Math.sin(a0)).normalize();
        rampColor(0.1 + R() * 0.3, tmpC);
        needles.push({ m: new THREE.Matrix4().compose(fc, new THREE.Quaternion().setFromUnitVectors(UP, nd), new THREE.Vector3(1, 8 + R() * 4, 1)), c: tmpC.clone() });
      }
    }
    for (let b = 0; b < 2; b++) {
      const phi = R() * Math.PI * 2;
      const dir = n1.clone().multiplyScalar(Math.cos(phi)).addScaledVector(Z, Math.sin(phi) * 0.95).multiplyScalar(0.95);
      dir.addScaledVector(t, (R() - 0.5) * 1.1);
      dir.y -= 0.12;
      dir.normalize();
      const L = 11 + R() * 10;
      stems.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(UP, dir), new THREE.Vector3(1, L, 1)));
      const u = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : UP).normalize();
      const v = new THREE.Vector3().crossVectors(dir, u);
      const nodes = Math.max(3, Math.round(L / 3.8));
      for (let j = 0; j < nodes; j++) {
        const s = (j + 0.75) / nodes;
        const last = j === nodes - 1;
        const c = p.clone().addScaledVector(dir, L * s);
        const count = last ? 14 : 8 + Math.floor(R() * 4);
        let theta = R() * 6.283;
        for (let m = 0; m < count; m++) {
          theta += 6.283 / count + (R() - 0.5) * 0.55;
          const a0 = last ? 0.1 + R() * 1.35 : 0.5 + R() * 0.8; // angle away from the sprig axis
          const nd = dir.clone().multiplyScalar(Math.cos(a0)).addScaledVector(u, Math.cos(theta) * Math.sin(a0)).addScaledVector(v, Math.sin(theta) * Math.sin(a0)).normalize();
          const len = (12.5 - 2.5 * s) * (0.72 + R() * 0.5);
          // inside the garland it is dark, the tips that reach outward catch the light
          const tipDist = c.clone().addScaledVector(nd, len).distanceTo(p) / REACH;
          const lit = Math.min(1, Math.max(0, tipDist));
          const x = 0.02 + 0.92 * Math.pow(lit, 1.75) * (0.45 + 0.6 * R());
          rampColor(x, tmpC);
          tmpC.offsetHSL((R() - 0.5) * 0.02, (R() - 0.5) * 0.08, 0);
          if (lit > 0.75 && R() < 0.05) tmpC.lerp(frost, 0.5);
          needles.push({ m: new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromUnitVectors(UP, nd), new THREE.Vector3(1, len, 1)), c: tmpC.clone() });
        }
      }
    }
  }
  }
  {
    const g = track(new THREE.ConeGeometry(0.8, 1, 5, 1, true));
    g.translate(0, 0.5, 0);
    const mat = track(new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.35 }));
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
    const sMat = track(new THREE.MeshStandardMaterial({ color: 0x1b1409, roughness: 0.95 }));
    const sMesh = new THREE.InstancedMesh(sg, sMat, stems.length);
    stems.forEach((m, i) => sMesh.setMatrixAt(i, m));
    sMesh.receiveShadow = true;
    scene.add(sMesh);
  }

  // keep ornaments off the very same spots
  const used = new Map<number, number[]>(); // per piece, in k
  const free = (pc: Piece, k: number, gap: number) => (used.get(pc.id) ?? []).every((u) => Math.abs(u - k) > gap);
  const take = (pc: Piece, k: number) => used.set(pc.id, [...(used.get(pc.id) ?? []), k]);
  // a point on the garland, pushed toward the viewer so ornaments sit on top of the foliage
  const onTop = (i: number, spread: number, front: number) => {
    const t = Tg(i);
    const n1 = new THREE.Vector3(-t.y, t.x, 0);
    return P(i).addScaledVector(n1, (R() - 0.5) * spread).add(new THREE.Vector3(0, 0, front));
  };

  // ---------- baubles ----------
  // a black bauble with silver bands, as in the photo
  const stripeCv = document.createElement("canvas");
  stripeCv.width = 8;
  stripeCv.height = 256;
  {
    const g2 = stripeCv.getContext("2d");
    if (g2) {
      g2.fillStyle = "#101114";
      g2.fillRect(0, 0, 8, 256);
      g2.fillStyle = "#b9bcc4";
      for (const y of [66, 100, 134, 168]) g2.fillRect(0, y, 8, 11);
    }
  }
  const stripeTex = track(new THREE.CanvasTexture(stripeCv));
  stripeTex.colorSpace = THREE.SRGBColorSpace;
  const physical = (o: T.MeshPhysicalMaterialParameters) =>
    track(new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.5, ...o }));
  const ballMats = [
    physical({ color: 0xb30d0d, metalness: 0.12, roughness: 0.2 }), // crimson, glossy
    physical({ color: 0xc29a45, metalness: 0.85, roughness: 0.3 }), // antique gold
    physical({ color: 0xb4b7bc, metalness: 0.95, roughness: 0.16 }), // silver
    physical({ map: stripeTex, metalness: 0.55, roughness: 0.22 }), // black with silver bands
    physical({ color: 0xb30d0d, metalness: 0.12, roughness: 0.2 }),
    physical({ color: 0xb4b7bc, metalness: 0.95, roughness: 0.16 }),
    physical({ color: 0xc29a45, metalness: 0.85, roughness: 0.3 }),
  ];
  const capMat = track(new THREE.MeshStandardMaterial({ color: 0xb59650, metalness: 1, roughness: 0.3 }));
  const ballGeo = track(new THREE.SphereGeometry(1, 40, 28));
  const capGeo = track(new THREE.CylinderGeometry(0.34, 0.4, 0.36, 14));
  const loopGeo = track(new THREE.TorusGeometry(0.2, 0.05, 8, 18));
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
  for (const pc of pieces) {
    R = rng(seedFor(2, pc));
    const len = lenOf(pc);
    let ci = pc.id * 3; // colours go round the set, starting at a different place on every piece
    if (isCorner(pc)) {
      // a bigger cluster where the swags meet
      const k = Math.floor(len / 2);
      take(pc, k);
      const base = P(idxOf(pc, k));
      addBall(base.clone().add(new THREE.Vector3(-5, 5, 12)), 13.5, ci++);
      addBall(base.clone().add(new THREE.Vector3(13, -6, 9)), 10, ci++);
      addBall(base.clone().add(new THREE.Vector3(-4, -13, 6)), 8.2, ci++);
      continue;
    }
    for (let k = 20; k < len - 20; k += 46 + Math.floor(R() * 30)) {
      if (!free(pc, k, 44)) continue;
      take(pc, k);
      addBall(onTop(idxOf(pc, k), 12, 9 + R() * 7), 8.6 + R() * 5.2, ci++);
    }
  }

  // ---------- pine cones ----------
  {
    const g = track(new THREE.ConeGeometry(2.3, 3.4, 5));
    g.translate(0, 1.7, 0);
    const mat = track(new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0 }));
    const items: { m: T.Matrix4; c: T.Color }[] = [];
    const brown = new THREE.Color(0x82593a);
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
          const col = brown.clone().offsetHSL((R() - 0.5) * 0.02, (R() - 0.5) * 0.1, (R() - 0.5) * 0.1 + (s > 0.5 ? 0.05 : -0.04));
          items.push({ m: new THREE.Matrix4().compose(pos, q, new THREE.Vector3(sc, sc, sc)), c: col });
        }
      }
    };
    for (const pc of pieces) {
      R = rng(seedFor(3, pc));
      const len = lenOf(pc);
      if (isCorner(pc)) {
        place(idxOf(pc, Math.min(len - 1, Math.floor(len / 2) + 26)));
        continue;
      }
      for (let k = 60; k < len - 40; k += 115 + Math.floor(R() * 80)) {
        if (!free(pc, k, 34)) continue;
        take(pc, k);
        place(idxOf(pc, k));
      }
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
    for (const pc of pieces) {
      R = rng(seedFor(4, pc));
      for (let k0 = 33; k0 < lenOf(pc) - 20; k0 += 70 + Math.floor(R() * 50)) {
        if (!free(pc, k0, 22)) continue;
        const c = onTop(idxOf(pc, k0), 9, 5 + R() * 5);
        const cnt = 3 + Math.floor(R() * 3);
        for (let k = 0; k < cnt; k++) spots.push(c.clone().add(new THREE.Vector3((R() - 0.5) * 8, (R() - 0.5) * 8, (R() - 0.5) * 4)));
      }
    }
    const mesh = new THREE.InstancedMesh(g, mat, spots.length);
    R = rng(4999);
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
      const r = 1 + 0.07 * Math.sin(v.x * 3.1 + 1.2) * Math.cos(v.y * 2.7) + 0.05 * Math.sin(v.z * 4.3 + 0.7);
      v.multiplyScalar(r);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    const mat = track(new THREE.MeshStandardMaterial({ color: 0xdad6cd, roughness: 1 }));
    const blobs: T.Matrix4[] = [];
    for (const pc of pieces) {
      R = rng(seedFor(5, pc));
      for (let k0 = 8; k0 < lenOf(pc); k0 += 20 + Math.floor(R() * 26)) {
        const i = idxOf(pc, k0);
        const topPiece = pc.id <= 2; // the top arcs and the top side
        const onSide = Math.abs(route[i].ty) > 0.8;
        if (!(topPiece && !onSide) && R() > 0.18) continue; // mostly on top of the top swags
        const base = P(i).add(new THREE.Vector3((R() - 0.5) * 6, 11 + R() * 6, 4 + R() * 8));
        const n = 3 + Math.floor(R() * 3);
        const big = topPiece && !onSide ? 1 : 0.6;
        for (let k = 0; k < n; k++) {
          const c = base.clone().add(new THREE.Vector3((k - n / 2) * (6.2 + R() * 3.2), (R() - 0.3) * 2.5, (R() - 0.5) * 6));
          const sc = new THREE.Vector3((7 + R() * 4.5) * big, (6 + R() * 3.4) * big, (6.4 + R() * 4) * big);
          blobs.push(new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 0.5, R() * 3, R() * 0.5)), sc));
        }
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
    for (const pc of pieces) {
    R = rng(seedFor(6, pc));
    let n = pc.id;
    let lit = 0;
    for (let k = 26; k < lenOf(pc) - 10; k += 44 + Math.floor(R() * 26)) {
      if (!free(pc, k, 14)) continue;
      const i = idxOf(pc, k);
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
      if (lit++ < 2) {
        const pl = new THREE.PointLight(col, 380, 80, 2);
        pl.position.set(p.x, p.y, p.z + 4);
        scene.add(pl);
      }
      lights.push({ x: p.x, y: OH - p.y, c: "#" + col.toString(16).padStart(6, "0") });
    }
    }
  }

  renderer.render(scene, camera);
  requestAnimationFrame(() => (canvas.style.opacity = "1"));

  let gone = false;
  const destroy = () => {
    if (gone) return;
    gone = true;
    canvas.removeEventListener("webglcontextlost", onLost);
    disposables.forEach((d) => d.dispose());
    envTex.dispose();
    pmrem.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
  return {
    lights,
    destroy,
    retire() {
      canvas.style.opacity = "0";
      window.setTimeout(destroy, 450);
    },
  };
}
