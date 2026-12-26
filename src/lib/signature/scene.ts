/**
 * The central object: a particle field whose shape is computed on the GPU from the trader's genome.
 * Every position is a pure function of (genome, time), so a frame can be rendered at any instant and in any order:
 * that is what lets the video export be frame-exact instead of a screen recording.
 */
import type * as T from "three";
import type { Genome, SignatureStats } from "./data";

export const DURATION = 14;

export type SignatureScene = {
  canvas: HTMLCanvasElement;
  /** cx, cy: where the object's centre should land; radius: its size on screen; all in output pixels. */
  render(t: number): void;
  dispose(): void;
};

const smooth = (a: number, b: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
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

const COMMON = /* glsl */ `
uniform float uTime, uPix, uAlpha, uKnot, uHarm, uRing, uBorn;
uniform float uP, uQ, uM, uN, uStrands, uTwist, uCoh, uTurb, uStretch, uWarm;
uniform float uEq[64];
float eq(float x){ float f = fract(x) * 63.0; int i = int(floor(f)); int j = i < 63 ? i + 1 : 63; return mix(uEq[i], uEq[j], fract(f)); }
/* the equity curve wrapped into a ring, mirrored so the two ends meet without a step */
float eqRing(float x){ return eq(1.0 - abs(1.0 - 2.0 * fract(x))); }
`;

const VERT = /* glsl */ `
attribute vec4 aSeed;
varying vec3 vColor;
varying float vA;
${COMMON}
const float TAU = 6.28318530718;
vec3 cloud(vec4 s){ float th = acos(2.0*s.x - 1.0), ph = TAU*s.y, r = 5.0 + 9.0*s.z; return r*vec3(sin(th)*cos(ph), cos(th), sin(th)*sin(ph)); }
vec3 knot(vec4 s){
  float t = TAU*s.x + uTime*0.12;
  float r = 2.0 + 0.85*cos(uQ*t);
  vec3 c = vec3(r*cos(uP*t), 1.25*sin(uQ*t), r*sin(uP*t));
  float a = floor(s.y*9.0)/9.0*TAU + t*3.0 + uTime*0.8;
  float w = 0.34*(0.55 + 0.45*sin(t*5.0 + uTime*1.3)) + (1.0-uCoh)*0.22*s.z;
  return c + w*vec3(cos(a)*cos(uP*t), sin(a), cos(a)*sin(uP*t));
}
vec3 harmonic(vec4 s){
  float th = (floor(s.y*uStrands)/uStrands + 0.5/uStrands)*3.14159265;
  float ph = TAU*s.x + uTime*0.16;
  float r = 2.45*(1.0 + 0.3*sin(uM*th)*cos(uN*ph + uTime*0.7)) + (s.z - 0.5)*0.10*(1.6 - uCoh);
  return r*vec3(sin(th)*cos(ph), cos(th)*(0.85 + 0.5*uStretch), sin(th)*sin(ph));
}
vec3 ring(vec4 s){
  float x = s.x;
  float th = TAU*x;
  float e = eqRing(x);
  float R = 2.15 + 0.85*(e - 0.5);
  float minor = 0.34 + 0.55*e;
  float a = floor(s.y*uStrands)/uStrands*TAU + th*uTwist + uTime*0.35;
  float rr = minor*(1.0 + (s.z-0.5)*0.16*(1.7-uCoh));
  if (s.w > 0.86) rr = minor*(1.25 + 1.5*s.z);               /* a fine halo of dust */
  float c = R + rr*cos(a);
  return vec3(c*cos(th), rr*sin(a)*(0.9+0.6*uStretch) + (e-0.5)*1.5, c*sin(th));
}
float stage(float p, float d){ return smoothstep(0.0, 1.0, clamp((p - d*0.35)/0.65, 0.0, 1.0)); }
void main(){
  float k = stage(uKnot, aSeed.w), h = stage(uHarm, aSeed.z), g = stage(uRing, aSeed.y);
  vec3 p = mix(cloud(aSeed), knot(aSeed), k);
  p = mix(p, harmonic(aSeed), h);
  p = mix(p, ring(aSeed), g);
  /* while forms change the particles swirl, which reads as fluid motion */
  float swirl = (k*(1.0-k) + h*(1.0-h) + g*(1.0-g)) * 3.2 * (aSeed.z - 0.35);
  p.xz = mat2(cos(swirl), -sin(swirl), sin(swirl), cos(swirl)) * p.xz;
  float tb = uTurb*0.16 + 0.015;
  p += tb*vec3(sin(p.y*2.3 + uTime*1.1 + aSeed.x*6.0), sin(p.z*2.1 - uTime*0.9), sin(p.x*2.6 + uTime*0.8 + aSeed.y*6.0));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float spark = step(0.988, aSeed.w);
  /* never smaller than 2 px; a particle that should be smaller is dimmed by its area instead, so the preview and a
     full-size export have the same brightness */
  float size = uPix * (1.1 + 1.7*aSeed.z*aSeed.z + spark*3.2) * (11.0 / -mv.z);
  float cover = min(1.0, (size*size)/4.0);
  gl_PointSize = max(size, 2.0);
  float band = 0.5 + 0.5*sin(p.y*0.9 + atan(p.z, p.x)*1.0 + uTime*0.25);
  vec3 cyan = vec3(0.10,0.85,1.0), blue = vec3(0.12,0.32,1.0), violet = vec3(0.56,0.22,1.0);
  vec3 col = uWarm > 0.5 ? mix(violet, blue, smoothstep(0.35, 0.95, band)) : mix(blue, cyan, smoothstep(0.25, 0.85, band));
  col = mix(col, violet, smoothstep(0.75, 1.0, 1.0-band)*0.75);
  vColor = mix(col, vec3(0.9,0.96,1.0), spark);
  float depth = smoothstep(16.0, 6.0, -mv.z);
  vA = uAlpha * uBorn * (0.2 + 0.6*depth) * (1.0 + spark*0.8 + (1.0 - k)*1.6) * (aSeed.w > 0.86 && g > 0.5 ? 0.55 : 1.0) * cover * 1.25;
}
`;

const FRAG = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vA;
void main(){
  vec2 d = gl_PointCoord - 0.5;
  float r = dot(d,d)*4.0;
  if (r > 1.0) discard;
  gl_FragColor = vec4(vColor, vA*exp(-r*3.2));
}
`;

export async function createSignatureScene(opts: {
  genome: Genome;
  stats: SignatureStats;
  width: number;
  height: number;
  cx: number;
  cy: number;
  radius: number;
}): Promise<SignatureScene> {
  const THREE = await import("three");
  const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
    import("three/examples/jsm/postprocessing/EffectComposer.js"),
    import("three/examples/jsm/postprocessing/RenderPass.js"),
    import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
    import("three/examples/jsm/postprocessing/OutputPass.js"),
  ]);
  const { genome: G, stats, width, height, cx, cy, radius } = opts;
  const R = rng(G.seed);

  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x000000, 1); // true black: the form supplies all the light

  const scene = new THREE.Scene();
  const fov = 35;
  const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 100);
  // distance at which the form (ribbons included, about 4.2 units) covers `radius` output pixels
  const dist = (4.2 * (height / 2)) / (radius * Math.tan((fov * Math.PI) / 360));
  camera.setViewOffset(width, height, width / 2 - cx, height / 2 - cy, width, height);

  const uniforms = () => ({
    uTime: { value: 0 },
    uPix: { value: (radius / 470) * 2.5 },
    uAlpha: { value: 1 },
    uKnot: { value: 0 },
    uHarm: { value: 0 },
    uRing: { value: 0 },
    uBorn: { value: 0 },
    uP: { value: G.p },
    uQ: { value: G.q },
    uM: { value: G.m },
    uN: { value: G.n },
    uStrands: { value: G.strands },
    uTwist: { value: G.twist },
    uCoh: { value: G.coherence },
    uTurb: { value: G.turbulence },
    uStretch: { value: G.stretch },
    uWarm: { value: G.warmth },
    uEq: { value: G.equity },
  });

  const geo = new THREE.BufferGeometry();
  const seeds = new Float32Array(G.particles * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = R();
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(G.particles * 3), 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);

  const make = () =>
    new THREE.ShaderMaterial({ uniforms: uniforms(), vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
  const mat = make();
  const mirrorMat = make();
  mirrorMat.uniforms.uAlpha.value = 0.13;

  const group = new THREE.Group();
  group.add(new THREE.Points(geo, mat));
  scene.add(group);
  // a faint reflection underneath gives the object a floor
  const mirror = new THREE.Group();
  mirror.add(new THREE.Points(geo, mirrorMat));
  mirror.scale.y = -0.55;
  mirror.position.y = -4.1;
  scene.add(mirror);

  // ---- the trader's equity curve as a ribbon of light around the form ----
  const eqAt = (x: number) => {
    const u = 1 - Math.abs(1 - 2 * (x % 1));
    const f = u * 63;
    const i = Math.floor(f);
    return G.equity[i] + (G.equity[Math.min(63, i + 1)] - G.equity[i]) * (f - i);
  };
  const orbit = (x: number, lift: number) => {
    const th = x * Math.PI * 2;
    const e = eqAt(x);
    const c = 2.15 + 0.85 * (e - 0.5) + 0.34 + 0.55 * e + lift;
    return new THREE.Vector3(c * Math.cos(th), (e - 0.5) * 1.5, c * Math.sin(th));
  };
  const trailUniforms = { uTime: { value: 0 }, uReveal: { value: 0 }, uLevel: { value: 0 } };
  const trailMat = new THREE.ShaderMaterial({
    uniforms: trailUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    vertexShader: "attribute float aU; varying float vU; void main(){ vU = aU; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader:
      "uniform float uTime, uReveal, uLevel; varying float vU; void main(){ if (vU > uReveal) discard; float pulse = pow(fract(vU*2.0 - uTime*0.22), 14.0); gl_FragColor = vec4(mix(vec3(0.25,0.7,1.0), vec3(1.0), pulse), (0.34 + pulse*0.9)*uLevel); }",
  });
  const geoms: T.BufferGeometry[] = [geo];
  [0.28, 0.34, 0.55].forEach((lift, k) => {
    const n = 900;
    const pos = new Float32Array(n * 3);
    const u = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1);
      const v = orbit(x, lift);
      if (k === 2) v.y += 0.12 * Math.sin(x * Math.PI * 2 * G.n);
      pos.set([v.x, v.y, v.z], i * 3);
      u[i] = x;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aU", new THREE.BufferAttribute(u, 1));
    geoms.push(g);
    group.add(new THREE.Line(g, trailMat));
  });

  // ---- one node per trade (newest 600), oldest first around the ring ----
  const rs = stats.rs.slice(-600);
  // many trades: smaller, fainter nodes, so hundreds stay separate lights instead of one white glare
  const crowd = Math.min(1, Math.sqrt(90 / Math.max(1, rs.length)));
  const nodeUniforms = { uReveal: { value: 0 }, uPix: { value: (radius / 470) * 1.35 * Math.max(0.4, crowd) }, uDim: { value: Math.max(0.42, crowd) } };
  const nodeMat = new THREE.ShaderMaterial({
    uniforms: nodeUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    vertexShader:
      "attribute float aU; attribute float aR; uniform float uReveal, uPix; varying vec3 vC; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; float on = smoothstep(aU-0.02, aU+0.02, uReveal); vA = on; vC = aR >= 0.0 ? vec3(0.55,0.95,1.0) : vec3(0.72,0.42,1.0); gl_PointSize = uPix*(5.0 + 5.0*min(3.0, abs(aR)))*(11.0/-mv.z)*on; }",
    fragmentShader:
      "uniform float uDim; varying vec3 vC; varying float vA; void main(){ vec2 d = gl_PointCoord-0.5; float r = dot(d,d)*4.0; if (r>1.0) discard; float core = exp(-r*14.0); gl_FragColor = vec4(mix(vC, vec3(1.0), core*0.7), (exp(-r*3.0)*0.55 + core)*vA*uDim); }",
  });
  {
    const pos = new Float32Array(rs.length * 3);
    const u = new Float32Array(rs.length);
    rs.forEach((r, i) => {
      const x = (i + 0.5) / rs.length;
      const v = orbit(x, 0.34);
      v.y += Math.max(-1, Math.min(3, r)) * 0.13;
      pos.set([v.x, v.y, v.z], i * 3);
      u[i] = x;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aU", new THREE.BufferAttribute(u, 1));
    g.setAttribute("aR", new THREE.BufferAttribute(Float32Array.from(rs), 1));
    geoms.push(g);
    group.add(new THREE.Points(g, nodeMat));
  }

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(1);
  composer.setSize(width, height);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.8, 0.5, 0.18);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const tiltBase = 0.42 + ((G.seed >>> 4) % 100) / 700;
  return {
    canvas,
    render(t: number) {
      const born = smooth(0.05, 1.8, t);
      const knot = smooth(0.1, 2.2, t);
      const harm = smooth(2.6, 4.9, t);
      const ring = smooth(7.6, 10.6, t);
      for (const m of [mat, mirrorMat]) {
        m.uniforms.uTime.value = t;
        m.uniforms.uBorn.value = born;
        m.uniforms.uKnot.value = knot;
        m.uniforms.uHarm.value = harm;
        m.uniforms.uRing.value = ring;
      }
      trailUniforms.uTime.value = t;
      trailUniforms.uReveal.value = smooth(9.2, 11.8, t);
      trailUniforms.uLevel.value = smooth(9.2, 10.2, t);
      nodeUniforms.uReveal.value = smooth(9.6, 12.4, t) * 1.04 - 0.02;
      group.rotation.set(0, t * 0.16 + (G.seed % 628) / 100, 0);
      mirror.rotation.y = group.rotation.y;
      const lift = tiltBase + 0.16 * Math.sin(t * 0.21);
      const d = dist * (1.24 - 0.24 * smooth(0, 12, t));
      camera.position.set(0, Math.sin(lift) * d, Math.cos(lift) * d);
      camera.lookAt(0, 0, 0);
      bloom.strength = 0.62 + 0.55 * (smooth(0, 1.4, t) - smooth(2, 4, t)) + 0.16 * smooth(11, 13, t);
      composer.render();
    },
    dispose() {
      geoms.forEach((g) => g.dispose());
      mat.dispose();
      mirrorMat.dispose();
      trailMat.dispose();
      nodeMat.dispose();
      bloom.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
