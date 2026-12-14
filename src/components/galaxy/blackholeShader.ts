/* A real (if compact) black-hole ray tracer for the Galaxy page.

   For every pixel a light ray is followed BACKWARDS from the camera through the Schwarzschild geometry, by integrating the null
   geodesic equation in its own orbital plane (u = 1/r, u'' = -u + 3u², r in units of GM/c², horizon at r = 2). That gives, with no
   tricks, the things a real black hole looks like:
     - a perfectly dark, nearly circular shadow of radius 3√3 (the critical curve), normalised to 1 in image units
     - the far side of the accretion disc bent over and under the shadow, and thin, bright higher-order images (the photon ring)
       that pile up right at the critical curve
     - Doppler beaming and gravitational redshift: the side of the disc moving towards us is much brighter and hotter
   The disc is a thin, turbulent, differentially rotating slab (hot inner edge at the ISCO, r = 6). The sky behind it is NOT drawn
   here: the page's own star field is, and is bent with the same lens equation, so the ray tracer only returns the glow of the disc.

   The output is drawn additively over black, so it can be composited with `lighter` on the page's 2D canvas. */

export const BH_VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const BH_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uEps;   // observer elevation above the disc plane (radians, signed)
uniform float uU;     // half-width of the image in shadow radii
uniform float uVH;    // half-height of the image in shadow radii
uniform float uBoost; // exposure boost (flare / cursor)

const float PI = 3.14159265;
const float BCRIT = 5.196152;   // 3*sqrt(3): shadow radius in units of GM/c^2
const float RIN = 6.0;          // ISCO
const float ROUT = 27.0;
const float RS = 46.0;          // where the ray integration starts
const int NSTEP = 560;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return s;
}

// emission colour for a (Doppler- and gravity-shifted) temperature: deep red-orange -> orange -> pale yellow -> white
vec3 tcol(float T) {
  vec3 c0 = vec3(0.30, 0.035, 0.0);
  vec3 c1 = vec3(0.92, 0.26, 0.045);
  vec3 c2 = vec3(1.0, 0.56, 0.20);
  vec3 c3 = vec3(1.0, 0.80, 0.52);
  vec3 c4 = vec3(1.0, 0.94, 0.84);
  vec3 c5 = vec3(0.93, 0.96, 1.0);
  vec3 c = c0;
  c = mix(c, c1, smoothstep(0.12, 0.38, T));
  c = mix(c, c2, smoothstep(0.34, 0.62, T));
  c = mix(c, c3, smoothstep(0.58, 0.90, T));
  c = mix(c, c4, smoothstep(0.86, 1.25, T));
  c = mix(c, c5, smoothstep(1.3, 2.0, T));
  return c;
}

void main() {
  vec2 q = gl_FragCoord.xy / uRes * 2.0 - 1.0;
  float u0 = q.x * uU;
  float v0 = q.y * uVH;
  float pr = length(vec2(u0, v0));
  float b = max(pr, 1e-4) * BCRIT;

  // camera frame: disc normal N = +y, the camera sits at elevation eps above the disc plane
  float se = sin(uEps), ce = cos(uEps);
  vec3 e1 = vec3(0.0, se, ce);                  // from the hole towards the camera
  vec3 up = vec3(0.0, ce, -se);
  vec3 tt = normalize(u0 * vec3(1.0, 0.0, 0.0) + v0 * up + vec3(0.0, 0.0, 0.0) + vec3(1e-6));
  vec3 th = (u0 * vec3(1.0, 0.0, 0.0) + v0 * up) / max(pr, 1e-4); // unit vector across the image plane
  vec3 Lh = cross(e1, th);                      // orbital-plane normal of the (backward) ray
  float Lz = -b * Lh.y;                         // photon angular momentum about the disc axis (real photon travels the other way)

  float phi = asin(min(0.999, b / RS));
  float u = 1.0 / RS;
  float du = cos(phi) / b;
  vec3 acc = vec3(0.0);
  float T = 1.0;
  float spin = uTime;

  for (int i = 0; i < NSTEP; i++) {
    float r = 1.0 / u;
    if (r < 2.04) { T = 0.0; break; }           // fell through the horizon
    if (du < 0.0 && r > RS * 0.995) break;      // escaped
    // fine steps near the photon sphere, where rays wind round the hole several times; coarse steps far away
    float h = mix(0.03, 0.09, smoothstep(9.0, 42.0, r));
    h = min(h, mix(0.016, h, smoothstep(2.6, 5.4, r)));
    // position and height above the disc plane
    float cp = cos(phi), sp = sin(phi);
    vec3 pos = r * (cp * e1 + sp * th);
    float H = 0.026 * r + 0.07;
    if (r > RIN - 1.2 && r < ROUT + 2.0 && abs(pos.y) < 3.4 * H) {
      float ang = atan(pos.z, pos.x);
      float om = pow(r, -1.5);
      float ca = cos(spin * om * 6.0), sa = sin(spin * om * 6.0);
      vec2 pr2 = vec2(pos.x * ca + pos.z * sa, -pos.x * sa + pos.z * ca);   // co-rotating coordinates (shear gives the spiral structure)
      float big = fbm(pr2 * 0.34 + 3.7);
      float fine = fbm(pr2 * 1.15 + vec2(8.3, 1.9));
      float lane = 0.55 * vnoise(vec2(log(r) * 9.0, 1.7)) + 0.45 * vnoise(vec2(log(r) * 23.0, 6.1));   // concentric density lanes
      float tur = clamp(0.12 + 1.5 * big * (0.4 + 1.1 * fine), 0.0, 2.6) * (0.55 + 0.9 * lane);
      float radial = smoothstep(RIN - 0.9, RIN + 1.1, r) * (1.0 - smoothstep(ROUT - 9.0, ROUT, r));
      float vert = exp(-0.5 * (pos.y * pos.y) / (H * H * 0.5));
      float dens = radial * vert * tur;
      if (dens > 0.004) {
        float g = sqrt(max(0.02, 1.0 - 3.0 / r)) / (1.0 - om * Lz * 1.0);
        g = clamp(g, 0.25, 2.4);
        float T0 = pow(RIN / r, 0.75) * 1.35;
        float em = pow(RIN / r, 2.2) * 7.5 * (0.4 + 0.9 * tur);
        float I = em * g * g * g;
        vec3 col = tcol(T0 * g) * I;
        float ds = r * h;
        float a = 1.0 - exp(-3.2 * dens * ds / H);
        acc += T * a * col;
        T *= 1.0 - a;
        if (T < 0.02) break;
      }
    }
    // velocity-Verlet step of u'' = -u + 3u^2
    float a1 = -u + 3.0 * u * u;
    u += du * h + 0.5 * a1 * h * h;
    float a2 = -u + 3.0 * u * u;
    du += 0.5 * (a1 + a2) * h;
    phi += h;
  }

  // the photon ring: light that has circled the hole once or more piles up on the critical curve as one thin, hot thread all
  // the way round. Rays that graze it are cut short by the step budget, so its brightness (strongest on the approaching side,
  // where the Doppler boost is) is added analytically; it is stable in time, only the lighting along it changes.
  float ang = atan(v0, u0);
  float beam = 0.5 - 0.5 * cos(ang);
  float ring = exp(-pow((pr - 1.012) / 0.014, 2.0));
  acc += tcol(0.9 + 1.1 * beam) * ring * (0.35 + 1.6 * beam * beam) * 1.5;

  // exposure: soft shoulder so the hottest regions go white without clipping the whole disc
  vec3 c = vec3(1.0) - exp(-acc * 0.5 * uBoost);
  c = pow(c, vec3(0.92));
  // a little dither against banding in the dark gradients
  c += (hash(gl_FragCoord.xy + uTime) - 0.5) / 255.0;
  gl_FragColor = vec4(max(c, 0.0), 1.0);
}
`;

export interface BlackHoleGL {
  canvas: HTMLCanvasElement;
  /** eps: signed observer elevation (rad); vh: half-height of the image in shadow radii */
  render(time: number, eps: number, vh: number, boost: number): void;
  setSize(w: number, h: number): void;
  dispose(): void;
}

/** Null when WebGL (or the shader) is not available: the caller then falls back to its 2D approximation. */
export function createBlackHoleGL(width: number, height: number, halfWidth: number): BlackHoleGL | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = (canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: "high-performance" }) as WebGLRenderingContext | null) ?? null;
  } catch {
    gl = null;
  }
  if (!gl) return null;
  const G = gl;
  const mk = (type: number, src: string) => {
    const s = G.createShader(type);
    if (!s) return null;
    G.shaderSource(s, src);
    G.compileShader(s);
    if (!G.getShaderParameter(s, G.COMPILE_STATUS)) {
      console.warn("[blackhole] shader:", G.getShaderInfoLog(s));
      G.deleteShader(s);
      return null;
    }
    return s;
  };
  const vs = mk(G.VERTEX_SHADER, BH_VERT);
  const fs = mk(G.FRAGMENT_SHADER, BH_FRAG);
  const prog = vs && fs ? G.createProgram() : null;
  if (!vs || !fs || !prog) return null;
  G.attachShader(prog, vs);
  G.attachShader(prog, fs);
  G.linkProgram(prog);
  if (!G.getProgramParameter(prog, G.LINK_STATUS)) {
    console.warn("[blackhole] link:", G.getProgramInfoLog(prog));
    return null;
  }
  const buf = G.createBuffer();
  G.bindBuffer(G.ARRAY_BUFFER, buf);
  G.bufferData(G.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), G.STATIC_DRAW);
  G.useProgram(prog);
  const loc = G.getAttribLocation(prog, "aPos");
  G.enableVertexAttribArray(loc);
  G.vertexAttribPointer(loc, 2, G.FLOAT, false, 0, 0);
  const U = (n: string) => G.getUniformLocation(prog, n);
  const uRes = U("uRes"), uTime = U("uTime"), uEps = U("uEps"), uU = U("uU"), uVH = U("uVH"), uBoost = U("uBoost");
  G.disable(G.DEPTH_TEST);
  G.disable(G.BLEND);
  let lost = false;
  const onLost = (ev: Event) => { ev.preventDefault(); lost = true; };
  canvas.addEventListener("webglcontextlost", onLost);
  return {
    canvas,
    render(time, eps, vh, boost) {
      if (lost) return;
      G.viewport(0, 0, canvas.width, canvas.height);
      G.uniform2f(uRes, canvas.width, canvas.height);
      G.uniform1f(uTime, time);
      G.uniform1f(uEps, eps);
      G.uniform1f(uU, halfWidth);
      G.uniform1f(uVH, vh);
      G.uniform1f(uBoost, boost);
      G.drawArrays(G.TRIANGLES, 0, 3);
    },
    setSize(w, h) {
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    },
    dispose() {
      canvas.removeEventListener("webglcontextlost", onLost);
      try {
        G.deleteBuffer(buf);
        G.deleteProgram(prog);
        G.deleteShader(vs);
        G.deleteShader(fs);
        G.getExtension("WEBGL_lose_context")?.loseContext();
      } catch {
        /* already gone */
      }
    },
  };
}
