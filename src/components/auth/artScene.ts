/**
 * The living artwork behind the sign-in page: paper-cut layers that push in and out one by one, tri-lobed soft forms that tumble in
 * real 3D (ray-marched, lit, not a picture being stretched), and a drifting veil of smoke. Three stacked canvases:
 *   1. WebGL: the layers (a fragment shader, boundaries move with a few sines)
 *   2. 2D: the smoke ribbons and hairlines
 *   3. WebGL: the forms (signed-distance shapes marched per pixel, only where one can be)
 * Everything is drawn in "art units" (the original picture is 16/9 tall-unit wide, 1 unit high) and fitted like CSS cover.
 * startAuthArt returns a stop function; it returns null when WebGL2 is missing so the page keeps its still picture.
 */

const ART_W = 16 / 9;

/** Outline of the dark mass (x for 12 evenly spaced heights 0..1), read off the artwork. */
const SILHOUETTE = [0.36, 0.3, 0.33, 0.31, 0.235, 0.24, 0.31, 0.37, 0.47, 0.6, 0.67, 0.74];

/** Layers, back to front: a, b, wave amplitude, wave frequency | phase, wave speed, breathing amplitude, breathing speed. */
const LAYERS: Array<[number, number, number, number, number, number, number, number]> = [
  [0.0, 1.0, 0.008, 1.2, 0.1, 0.28, 0.012, 0.36],
  [0.0, 0.89, 0.02, 1.5, 0.22, 0.36, 0.018, 0.5],
  [-0.01, 0.78, 0.026, 1.1, 0.5, 0.3, 0.024, 0.42],
  [-0.025, 0.66, 0.032, 1.8, 0.8, 0.42, 0.02, 0.58],
  [-0.03, 0.54, 0.036, 1.3, 0.35, 0.34, 0.026, 0.48],
  [-0.02, 0.42, 0.044, 1.6, 0.65, 0.4, 0.03, 0.6],
];
const LAYER_GRAY = [0.035, 0.05, 0.07, 0.095, 0.125, 0.16];

/** The forms: centre x, centre y, size, depth (parallax) | lobe angle, thickness, smoothing, tip roundness | lobe length, centre radius, tip radius, tumble speed */
const BLOBS: Array<[number, number, number, number, number, number, number, number, number, number, number, number]> = [
  [0.205, 0.16, 0.074, 0.6, 1.2, 0.62, 0.3, 1.0, 0.56, 0.3, 0.28, 0.9],
  [0.136, 0.255, 0.046, 0.4, 0.3, 0.6, 0.3, 1.0, 0.52, 0.3, 0.27, 1.3],
  [0.341, 0.255, 0.062, 0.7, 2.4, 0.62, 0.3, 1.0, 0.54, 0.3, 0.28, 1.0],
  [0.145, 0.433, 0.104, 1.0, 0.6, 0.64, 0.32, 1.0, 0.6, 0.3, 0.3, 0.7],
  [0.36, 0.546, 0.054, 0.8, 1.8, 0.6, 0.3, 1.0, 0.54, 0.3, 0.27, 1.2],
  [0.112, 0.618, 0.02, 0.5, 0.0, 0.9, 0.3, 1.0, 0.05, 0.4, 0.4, 0.6],
  [0.334, 0.711, 0.128, 1.1, 2.9, 0.66, 0.34, 1.0, 0.62, 0.3, 0.3, 0.6],
  [0.575, 0.886, 0.068, 0.9, 0.9, 0.62, 0.3, 1.0, 0.56, 0.3, 0.28, 1.1],
  [0.47, 0.102, 0.03, 0.3, 2.0, 0.6, 0.3, 1.0, 0.52, 0.3, 0.27, 1.5],
];

/** The smoke's spine, in art units. */
const SMOKE_PATH: Array<[number, number]> = [
  [0.37, -0.06], [0.42, 0.07], [0.47, 0.2], [0.445, 0.3], [0.375, 0.38], [0.305, 0.45], [0.28, 0.53], [0.33, 0.61],
  [0.43, 0.68], [0.55, 0.74], [0.68, 0.82], [0.82, 0.92], [0.96, 1.03],
];

const VERT = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const LAYER_FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec4 uView;
uniform float uT;
uniform vec2 uPar;
uniform float uSil[12];
uniform vec4 uLP[6];
uniform vec4 uLQ[6];
uniform float uGray[6];
out vec4 o;
float S(float y){
  float f = clamp(y, 0.0, 1.0) * 11.0; int i = int(floor(f)); float t = f - float(i);
  int i0 = max(i - 1, 0); int i2 = min(i + 1, 11); int i3 = min(i + 2, 11);
  float p0 = uSil[i0]; float p1 = uSil[i]; float p2 = uSil[i2]; float p3 = uSil[i3];
  return 0.5 * ((2.0 * p1) + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t * t + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t * t * t);
}
float bound(int k, float y){
  vec4 p = uLP[k]; vec4 q = uLQ[k];
  float base = p.x + p.y * S(y);
  float w = p.z * (sin(6.2832 * (p.w * y + q.x) + q.y * uT) + 0.45 * sin(6.2832 * (p.w * 2.3 * y + q.x * 1.7) - 0.8 * q.y * uT));
  float br = q.z * sin(q.w * uT + q.x * 6.0);
  return base + w + br;
}
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 uv = vec2(gl_FragCoord.x / uRes.x, 1.0 - gl_FragCoord.y / uRes.y);
  vec2 a = uView.xy + uv * uView.zw;
  float aa = uView.z / uRes.x * 1.25;
  vec3 col = vec3(0.996);
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    float d = bound(k, a.y) - a.x - uPar.x * (0.003 + 0.004 * fk);
    float shadowStrength = k == 0 ? 0.11 : 0.52;
    float shadowReach = k == 0 ? 0.075 : 0.032;
    float outside = 1.0 - smoothstep(-aa, aa, d);
    col *= 1.0 - shadowStrength * exp(min(d, 0.0) / shadowReach) * outside;
    float inside = smoothstep(-aa, aa, d);
    float g = uGray[k] * (0.8 + 0.4 * smoothstep(0.0, 0.35, d)) + 0.012 * sin(a.y * 3.0 + fk);
    g += 0.055 * exp(-max(d, 0.0) / 0.0045) * (0.4 + 0.6 * fk / 5.0);
    col = mix(col, vec3(g), inside);
  }
  col += (hash(gl_FragCoord.xy) - 0.5) / 160.0;
  o = vec4(col, 1.0);
}`;

const BLOB_FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec4 uView;
uniform vec2 uPar;
uniform vec4 uB[9];
uniform vec4 uQ[9];
uniform vec4 uS[9];
uniform mat3 uRot[9];
out vec4 o;

float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float sdRoundCone(vec3 p, vec3 a, vec3 b, float r1, float r2){
  vec3 ba = b - a; float l2 = dot(ba, ba); float rr = r1 - r2; float a2 = l2 - rr * rr; float il2 = 1.0 / l2;
  vec3 pa = p - a; float y = dot(pa, ba); float z = y - l2; vec3 xv = pa * l2 - ba * y; float x2 = dot(xv, xv);
  float y2 = y * y * l2; float z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
float map(vec3 p, vec4 q, vec4 s){
  p.z /= q.y;
  float d = 1e5;
  for (int j = 0; j < 3; j++) {
    float ang = q.x + float(j) * 2.0944;
    vec3 b = vec3(cos(ang), sin(ang), 0.0) * max(s.x, 0.001);
    d = smin(d, sdRoundCone(p, vec3(0.0), b, s.y, s.z * q.w), q.z);
  }
  return d * q.y;
}
vec3 normalAt(vec3 p, vec4 q, vec4 s){
  const vec2 e = vec2(1.0, -1.0) * 0.0035;
  return normalize(e.xyy * map(p + e.xyy, q, s) + e.yyx * map(p + e.yyx, q, s) + e.yxy * map(p + e.yxy, q, s) + e.xxx * map(p + e.xxx, q, s));
}
void main(){
  vec2 uv = vec2(gl_FragCoord.x / uRes.x, 1.0 - gl_FragCoord.y / uRes.y);
  vec2 a = uView.xy + uv * uView.zw;
  float pxArt = uView.z / uRes.x;
  vec3 best = vec3(0.0); float bestA = 0.0; float bestZ = -1e5; float shadow = 0.0;
  for (int i = 0; i < 9; i++) {
    vec4 b = uB[i];
    vec2 c = b.xy + uPar * b.w * 0.011;
    float R = b.z;
    vec2 d2 = vec2(a.x - c.x, -(a.y - c.y)) / R;
    vec2 sh = d2 - vec2(0.2, -0.3);
    shadow = max(shadow, 0.34 * (1.0 - smoothstep(0.15, 1.45, length(sh * vec2(1.0, 1.15)))));
    if (dot(d2, d2) > 1.7 * 1.7) continue;
    mat3 Rm = uRot[i];
    vec3 ro = vec3(d2, 3.0);
    float t = 0.0; float dmin = 1e5; bool hit = false; vec3 p = ro;
    for (int s2 = 0; s2 < 56; s2++) {
      p = ro + vec3(0.0, 0.0, -t);
      float dd = map(transpose(Rm) * p, uQ[i], uS[i]);
      dmin = min(dmin, dd);
      if (dd < 0.0015) { hit = true; break; }
      t += dd * 0.9;
      if (t > 6.0) break;
    }
    float pxL = pxArt / R;
    float cover = hit ? 1.0 : 1.0 - smoothstep(0.0, pxL * 1.3, dmin);
    if (cover < 0.01) continue;
    float zHit = hit ? p.z + b.w * 0.3 : -1e4;
    if (zHit < bestZ && hit) continue;
    vec3 col;
    if (hit) {
      vec3 pl = transpose(Rm) * p;
      vec3 n = Rm * normalAt(pl, uQ[i], uS[i]);
      vec3 L1 = normalize(vec3(-0.5, 0.72, 0.62));
      vec3 L2 = normalize(vec3(0.75, -0.2, 0.45));
      float wrap = 0.5 + 0.5 * dot(n, L1);
      float diff = pow(wrap, 2.3);
      float side = pow(max(dot(n, L2), 0.0), 1.6);
      vec3 V = vec3(0.0, 0.0, 1.0);
      float spec = pow(max(dot(reflect(-L1, n), V), 0.0), 26.0);
      float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
      float sky = 0.5 + 0.5 * n.y;
      float g = 0.028 + 0.17 * diff + 0.05 * side + 0.06 * sky;
      g += 0.17 * spec + 0.075 * fres * (0.4 + 0.6 * sky);
      col = vec3(g) + vec3(-0.004, 0.0, 0.01) * (diff + side);
    } else {
      col = vec3(0.05);
    }
    if (hit || bestZ < -1e3) {
      best = col; bestA = max(bestA, cover); bestZ = hit ? zHit : bestZ;
    }
  }
  float aOut = bestA + shadow * (1.0 - bestA);
  o = vec4(best * bestA, aOut);
}`;

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
  return s;
}
function program(gl: WebGL2RenderingContext, frag: string) {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
  return p;
}
function quad(gl: WebGL2RenderingContext, p: WebGLProgram) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(p, "aPos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  return vao;
}

/** Rotation about x, y then z as a column-major mat3. */
function rot(rx: number, ry: number, rz: number): Float32Array {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  // R = Rz * Ry * Rx
  const m00 = cz * cy, m01 = cz * sy * sx - sz * cx, m02 = cz * sy * cx + sz * sx;
  const m10 = sz * cy, m11 = sz * sy * sx + cz * cx, m12 = sz * sy * cx - cz * sx;
  const m20 = -sy, m21 = cy * sx, m22 = cy * cx;
  return new Float32Array([m00, m10, m20, m01, m11, m21, m02, m12, m22]);
}

/** Catmull-Rom through the smoke's spine, with a normal at every sample. */
function buildSpine(n: number) {
  const P = SMOKE_PATH;
  const pts: Array<[number, number]> = [];
  const segs = P.length - 1;
  for (let i = 0; i < n; i++) {
    const f = (i / (n - 1)) * segs;
    const k = Math.min(segs - 1, Math.floor(f));
    const t = f - k;
    const p0 = P[Math.max(k - 1, 0)], p1 = P[k], p2 = P[k + 1], p3 = P[Math.min(k + 2, P.length - 1)];
    const c = (a: number, b: number, cc: number, d: number) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t * t + (-a + 3 * b - 3 * cc + d) * t * t * t);
    pts.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])]);
  }
  const nor = pts.map((p, i) => {
    const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, n - 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l] as [number, number];
  });
  return { pts, nor };
}

export function startAuthArt(host: HTMLElement): (() => void) | null {
  const mk = (z: number) => {
    const c = document.createElement("canvas");
    c.style.cssText = `position:absolute;inset:0;width:100%;height:100%;display:block;z-index:${z};pointer-events:none`;
    host.appendChild(c);
    return c;
  };
  const cLayers = mk(0), cSmoke = mk(1), cBlobs = mk(2);
  const cleanupDom = () => [cLayers, cSmoke, cBlobs].forEach((c) => c.remove());
  const release = () => {
    // give the GPU contexts back right away (browsers only allow ~16 live at once)
    for (const g of [gl1, gl2]) g?.getExtension("WEBGL_lose_context")?.loseContext();
  };
  let gl1: WebGL2RenderingContext | null = null;
  let gl2: WebGL2RenderingContext | null = null;
  let pL: WebGLProgram, pB: WebGLProgram;
  try {
    gl1 = cLayers.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
    gl2 = cBlobs.getContext("webgl2", { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    if (!gl1 || !gl2) throw new Error("no webgl2");
    pL = program(gl1, LAYER_FRAG);
    pB = program(gl2, BLOB_FRAG);
  } catch (e) {
    console.warn("auth art unavailable", e);
    release();
    cleanupDom();
    return null;
  }
  const vaoL = quad(gl1, pL);
  const vaoB = quad(gl2, pB);
  const ctx2 = cSmoke.getContext("2d")!;

  const uL = (n: string) => gl1!.getUniformLocation(pL, n);
  const uB = (n: string) => gl2!.getUniformLocation(pB, n);

  // static uniforms
  gl1.useProgram(pL);
  gl1.uniform1fv(uL("uSil"), new Float32Array(SILHOUETTE));
  gl1.uniform4fv(uL("uLP"), new Float32Array(LAYERS.flatMap((l) => [l[0], l[1], l[2], l[3]])));
  gl1.uniform4fv(uL("uLQ"), new Float32Array(LAYERS.flatMap((l) => [l[4], l[5], l[6], l[7]])));
  gl1.uniform1fv(uL("uGray"), new Float32Array(LAYER_GRAY));
  gl2.useProgram(pB);
  gl2.uniform4fv(uB("uB"), new Float32Array(BLOBS.flatMap((b) => [b[0], b[1], b[2], b[3]])));
  gl2.uniform4fv(uB("uQ"), new Float32Array(BLOBS.flatMap((b) => [b[4], b[5], b[6], b[7]])));
  gl2.uniform4fv(uB("uS"), new Float32Array(BLOBS.flatMap((b) => [b[8], b[9], b[10], 1.0])));

  const spine = buildSpine(150);
  let W = 1, H = 1, dpr = 1;
  let quality = 1; // drops automatically on a slow GPU
  let view = { x: 0, y: 0, w: 1, h: 1 }; // art units visible
  let scale = 1, offX = 0, offY = 0; // css px per art unit and where art (0,0) sits
  const par = { x: 0, y: 0, tx: 0, ty: 0 };
  const reduce = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let raf = 0;
  let stopped = false;
  let started = false;

  let resizeNext = false;
  const resize = () => {
    const r = host.getBoundingClientRect();
    W = Math.max(1, r.width);
    H = Math.max(1, r.height);
    dpr = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(3.2e6 / (W * H))) * quality;
    for (const c of [cLayers, cSmoke, cBlobs]) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    }
    // like background-size: cover, anchored left (a little in from the left on narrow screens, so the forms stay in view)
    scale = Math.max(W / ART_W, H);
    const posX = W < 900 ? 0.22 : 0;
    offX = (W - ART_W * scale) * posX;
    offY = (H - scale) / 2;
    view = { x: -offX / scale, y: -offY / scale, w: W / scale, h: H / scale };
    if (reduce && started) {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    }
  };
  resize();
  const ro = new ResizeObserver(() => {
    resizeNext = true; // applied at the start of the next drawn frame
    if (reduce && started) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
  });
  ro.observe(host);

  const onMove = (e: PointerEvent) => {
    par.tx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    par.ty = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  };
  window.addEventListener("pointermove", onMove, { passive: true });

  const t0 = performance.now();
  const mats = new Float32Array(9 * 9);
  let lastFrame = 0, slowMs = 16, seen = 0;

  const drawSmoke = (t: number) => {
    const c = ctx2;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cSmoke.width, cSmoke.height);
    const k = dpr * scale;
    const ox = dpr * offX, oy = dpr * offY;
    const N = spine.pts.length;
    const at = (i: number, off: number, amp: number, freq: number, ph: number, spd: number) => {
      const s = i / (N - 1);
      const [x, y] = spine.pts[i];
      const [nx, ny] = spine.nor[i];
      const o = off + amp * Math.sin(freq * s * 6.2832 - spd * t + ph) + amp * 0.5 * Math.sin(freq * 1.9 * s * 6.2832 + spd * 0.7 * t + ph * 2);
      return [ox + (x + nx * o) * k, oy + (y + ny * o) * k, nx, ny] as const;
    };
    // translucent ribbons
    const ribbons = [
      { off: 0.0, amp: 0.014, f: 1.6, ph: 0.0, sp: 0.5, w: 0.034, a: 0.075 },
      { off: 0.012, amp: 0.018, f: 1.3, ph: 1.7, sp: 0.42, w: 0.05, a: 0.06 },
      { off: -0.014, amp: 0.012, f: 2.1, ph: 3.1, sp: 0.6, w: 0.026, a: 0.075 },
      { off: 0.03, amp: 0.02, f: 1.1, ph: 4.4, sp: 0.36, w: 0.04, a: 0.05 },
    ];
    for (const r of ribbons) {
      const L: Array<[number, number]> = [];
      const R: Array<[number, number]> = [];
      for (let i = 0; i < N; i++) {
        const [x, y, nx, ny] = at(i, r.off, r.amp, r.f, r.ph, r.sp);
        const s = i / (N - 1);
        const w = r.w * (0.35 + 0.65 * Math.abs(Math.sin(s * 5.2 + r.ph + t * 0.25))) * (s < 0.04 ? s / 0.04 : 1) * (s > 0.97 ? (1 - s) / 0.03 : 1) * k;
        L.push([x + nx * w, y + ny * w]);
        R.push([x - nx * w, y - ny * w]);
      }
      c.beginPath();
      L.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      for (let i = N - 1; i >= 0; i--) c.lineTo(R[i][0], R[i][1]);
      c.closePath();
      c.fillStyle = `rgba(120,126,136,${r.a})`;
      c.fill();
      c.lineWidth = Math.max(1, dpr);
      c.strokeStyle = `rgba(110,116,126,${r.a * 1.9})`;
      for (const edge of [L, R]) {
        c.beginPath();
        edge.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.stroke();
      }
    }
    // hairlines that fan out along the lower sweep
    const gx0 = ox + 0.25 * k, gx1 = ox + 1.4 * k;
    const grad = c.createLinearGradient(gx0, 0, gx1, 0);
    grad.addColorStop(0, "rgba(120,126,136,0)");
    grad.addColorStop(0.25, "rgba(120,126,136,0.34)");
    grad.addColorStop(1, "rgba(120,126,136,0.2)");
    c.strokeStyle = grad;
    c.lineWidth = Math.max(0.8, dpr * 0.8);
    for (let j = 0; j < 14; j++) {
      const off = 0.006 + j * 0.0105;
      c.beginPath();
      for (let i = Math.floor(N * 0.42); i < N; i++) {
        const spread = 1 + (i / N - 0.42) * 2.6;
        const [x, y] = at(i, off * spread, 0.016 + j * 0.0008, 1.5, j * 0.35, 0.45);
        i === Math.floor(N * 0.42) ? c.moveTo(x, y) : c.lineTo(x, y);
      }
      c.stroke();
    }
  };

  const frame = (now: number) => {
    if (stopped) return;
    // changing a canvas size wipes it, so do it right before drawing, never after (that showed an empty frame)
    if (resizeNext) { resizeNext = false; resize(); }
    const t = reduce ? 2.4 : (now - t0) / 1000;
    par.x += (par.tx - par.x) * 0.04;
    par.y += (par.ty - par.y) * 0.04;
    const pw = Math.round(W * dpr), ph = Math.round(H * dpr);

    gl1!.viewport(0, 0, pw, ph);
    gl1!.useProgram(pL);
    gl1!.bindVertexArray(vaoL);
    gl1!.uniform2f(uL("uRes"), pw, ph);
    gl1!.uniform4f(uL("uView"), view.x, view.y, view.w, view.h);
    gl1!.uniform1f(uL("uT"), t);
    gl1!.uniform2f(uL("uPar"), par.x, par.y);
    gl1!.drawArrays(gl1!.TRIANGLE_STRIP, 0, 4);

    drawSmoke(t);

    gl2!.viewport(0, 0, pw, ph);
    gl2!.clearColor(0, 0, 0, 0);
    gl2!.clear(gl2!.COLOR_BUFFER_BIT);
    gl2!.useProgram(pB);
    gl2!.bindVertexArray(vaoB);
    gl2!.uniform2f(uB("uRes"), pw, ph);
    gl2!.uniform4f(uB("uView"), view.x, view.y, view.w, view.h);
    gl2!.uniform2f(uB("uPar"), par.x, par.y);
    BLOBS.forEach((b, i) => {
      const sp = b[11];
      const ph0 = i * 1.7;
      // a gentle tumble in all three axes plus a slow turn, so the form keeps showing new sides and the light slides over it
      const rx = 0.55 * Math.sin(t * 0.33 * sp + ph0) + 0.12 * Math.sin(t * 0.9 + ph0);
      const ry = 0.6 * Math.sin(t * 0.27 * sp + ph0 * 1.3) + 0.1 * Math.sin(t * 0.8 + ph0 * 2);
      const rz = (i % 2 ? -1 : 1) * t * 0.11 * sp + ph0;
      mats.set(rot(rx, ry, rz), i * 9);
    });
    gl2!.uniformMatrix3fv(uB("uRot"), false, mats);
    gl2!.drawArrays(gl2!.TRIANGLE_STRIP, 0, 4);

    // frame-time watchdog: if the first second is slow, render at a lower resolution (the canvases are scaled by CSS)
    const stamp = performance.now();
    if (lastFrame && stamp - lastFrame < 250) {
      slowMs = slowMs * 0.9 + (stamp - lastFrame) * 0.1;
      if (++seen > 30 && slowMs > 26 && quality > 0.5) {
        quality = Math.max(0.5, quality * 0.75);
        slowMs = 16;
        seen = 0;
        resizeNext = true;
      }
    }
    lastFrame = stamp;

    if (!reduce) raf = requestAnimationFrame(frame);
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    stopped = true;
    cancelAnimationFrame(raf);
    cleanupDom();
  };
  cLayers.addEventListener("webglcontextlost", onLost);
  cBlobs.addEventListener("webglcontextlost", onLost);
  started = true;
  raf = requestAnimationFrame(frame);

  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    window.removeEventListener("pointermove", onMove);
    cLayers.removeEventListener("webglcontextlost", onLost);
    cBlobs.removeEventListener("webglcontextlost", onLost);
    release();
    cleanupDom();
  };
}
