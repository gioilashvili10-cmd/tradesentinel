/** A flat card over the whole picture, whatever the camera is doing. */
export const FULL = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export const SOLID = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** The studio wall behind the mark: a soft pool of light, so a black shape reads against it. */
export const BACKDROP = /* glsl */ `
uniform float uAspect, uLight;
uniform vec3 uUp;
varying vec2 vUv;
void main() {
  vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0) / min(uAspect, 1.0); /* a tall screen keeps its dark edges */
  float pool = exp(-dot(q, q) * 4.2);
  vec3 col = mix(vec3(0.0012, 0.0016, 0.0026), vec3(0.030, 0.040, 0.056), pool);
  vec2 g = q - vec2(0.17, -0.13);
  col += uUp * 0.052 * exp(-dot(g, g) * 13.0);
  gl_FragColor = vec4(col * uLight, 1.0);
}`;

/**
 * Inside: a passage with the mark's cross-section, its walls six candlestick charts running away from us. Drawn per
 * pixel, so it is as sharp as the screen and smears into light on its own when we fly fast.
 */
export const PASSAGE = /* glsl */ `
uniform vec2 uRes;
uniform float uOutline[72];
uniform float uTravel, uBlur, uSpeed, uRoll, uZoom, uEnd;
uniform vec3 uUp, uDown; /* the viewer's profit and loss colours */
uniform int uTaps;

const float TAU = 6.28318530718;
const vec3 PALE = vec3(0.56, 0.66, 0.84);

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float outline(float a) {
  float u = fract(a / TAU) * 72.0;
  int i = int(floor(u)) % 72;
  float f = fract(u);
  float p0 = uOutline[(i + 71) % 72], p1 = uOutline[i], p2 = uOutline[(i + 1) % 72], p3 = uOutline[(i + 2) % 72];
  return p1 + 0.5 * f * (p2 - p0 + f * (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3 + f * (3.0 * (p1 - p2) + p3 - p0)));
}

/* a price that wanders */
float price(float chart, float i) {
  float a = i * 0.23 + chart * 17.0, b = i * 0.71 + chart * 5.0;
  float wa = mix(hash(vec2(floor(a), chart)), hash(vec2(floor(a) + 1.0, chart)), smoothstep(0.0, 1.0, fract(a)));
  float wb = mix(hash(vec2(floor(b), chart + 9.0)), hash(vec2(floor(b) + 1.0, chart + 9.0)), smoothstep(0.0, 1.0, fract(b)));
  return 0.14 + 0.72 * (wa * 0.68 + wb * 0.32);
}

/* u: how far round the wall (0..1), v: how far along; au, av: a pixel's size in those */
vec3 candles(float u, float v, float au, float av) {
  float su = u * 6.0;
  float chart = mod(floor(su), 6.0), x = fract(su);
  float step_ = 0.56;
  float i = floor(v / step_), y = fract(v / step_) - 0.5;
  float open = price(chart, i), close = price(chart, i + 1.0);
  float lo = min(open, close), hi = max(open, close);
  hi = max(hi, lo + 0.035);
  float ax = au * 6.0, ay = av / step_;
  float body = (1.0 - smoothstep(0.30 - ay, 0.30 + ay, abs(y))) * smoothstep(lo - ax, lo + ax, x) * (1.0 - smoothstep(hi - ax, hi + ax, x));
  float low = lo - 0.11 * hash(vec2(chart, i)), high = hi + 0.11 * hash(vec2(i, chart));
  float wick = (1.0 - smoothstep(0.045 - ay, 0.045 + ay, abs(y))) * smoothstep(low - ax, low + ax, x) * (1.0 - smoothstep(high - ax, high + ax, x));
  /* a soft light round each body */
  float away = max(max(lo - x, x - hi), 0.0) * 9.0 + max(abs(y) - 0.30, 0.0) * 3.2;
  vec3 tint = close >= open ? uUp : uDown * 0.7;
  /* lit at the edges, deeper in the middle: coloured glass rather than a painted block */
  float edge = max(smoothstep(0.17, 0.30, abs(y)), 1.0 - smoothstep(0.0, 0.045, min(x - lo, hi - x)));
  return tint * (body * (0.62 + 0.85 * edge) + wick * (1.0 - body) * 0.9 + exp(-away * 3.0) * 0.10);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * min(uRes.x, uRes.y)) / uZoom;
  float r = max(length(p), 0.0005);
  float px = 2.0 / (min(uRes.x, uRes.y) * uZoom);
  float cw = atan(-p.y, p.x) + uRoll;
  float rr = r / outline(cw); /* distance from the middle, counted in mark radii */
  float z = 1.9 / rr; /* how far down the passage this pixel looks */
  float u = fract((cw + z * 0.11) / TAU);
  float au = px / (TAU * r), av = z / rr * px;
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); /* even noise, not sand */

  vec3 col = vec3(0.0016, 0.0034, 0.0058) * (0.6 + 0.4 * cos(cw * 3.0 + z * 0.5));
  float seen = exp(-z * 0.15) * smoothstep(0.03, 0.22, rr);

  vec3 walls = vec3(0.0);
  int taps = int(clamp(ceil(uBlur / 0.13), 1.0, float(uTaps))); /* as many as the smear needs */
  for (int k = 0; k < 14; k++) {
    if (k >= taps) break;
    float shift = taps > 1 ? ((float(k) + jitter) / float(taps) - 0.5) * uBlur : 0.0;
    walls += candles(u, z + uTravel + shift, au, max(av, 0.003));
  }
  col += walls / float(taps) * seen * (1.0 + uBlur * 0.55);

  /* hoops of light in the mark's shape, coming past */
  float n = floor((z + uTravel) / 3.6);
  float d = (fract((z + uTravel) / 3.6) - 0.5) * 3.6;
  float thick = 0.026 + av * 0.7 + uBlur * 0.022;
  float hoop = exp(-d * d / (thick * thick)) * (0.028 / thick + 0.25) + exp(-abs(d) * 5.0) * 0.09;
  col += (mod(n, 2.0) < 0.5 ? uUp * 1.5 : PALE * 0.9) * hoop * exp(-z * 0.11) * smoothstep(0.05, 0.3, rr);

  /* streaks, only while we are fast */
  float lane = floor(u * 240.0);
  float h = hash(vec2(lane, 3.0));
  if (h > 0.8) {
    float along = fract((z + uTravel * 1.35 + h * 53.0) / 9.0);
    float tail = 0.08 + 0.55 * uSpeed;
    float line = smoothstep(tail, 0.0, along) * smoothstep(0.0, 0.015, along);
    float side = 1.0 - smoothstep(0.08, 0.3 + au * 240.0, abs(fract(u * 240.0) - 0.5));
    col += (h > 0.93 ? uUp : PALE) * line * side * uSpeed * uSpeed * 2.6 * exp(-z * 0.06) * smoothstep(0.05, 0.4, rr);
  }

  /* the light at the far end */
  vec3 white = vec3(0.72, 1.0, 0.9);
  col += white * (exp(-rr * 10.0) * (0.5 + uEnd * 3.6) + exp(-rr * 3.4) * (0.015 + uEnd * 0.7));

  gl_FragColor = vec4(col, 1.0);
}`;

/** The last touches, on the finished picture: colour fringes at speed, darker corners, film grain, a flash. */
export const FINISH = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uFringe: { value: 0 }, uFlash: { value: 0 } },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uTime, uFringe, uFlash;
varying vec2 vUv;
void main() {
  vec2 q = vUv - 0.5;
  vec2 off = q * dot(q, q) * uFringe;
  vec3 col = vec3(texture2D(tDiffuse, vUv - off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + off).b);
  col *= 1.0 - smoothstep(0.18, 0.78, dot(q, q)) * 0.55;
  col += (fract(sin(dot(vUv * 913.7 + fract(uTime * 7.31), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.032;
  col += vec3(0.86, 1.0, 0.95) * uFlash * exp(-dot(q, q) * 9.0);
  gl_FragColor = vec4(col, 1.0);
}`,
};
