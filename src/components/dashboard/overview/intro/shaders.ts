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
 * Inside the mark: its own shape in soft matte black, one opening behind another, turning as they recede towards a
 * light. Drawn per pixel, so it is as sharp as the screen.
 */
export const PASSAGE = /* glsl */ `
uniform vec2 uRes;
uniform float uOutline[72];
uniform float uTravel, uBlur, uRoll, uZoom, uEnd;
uniform vec3 uUp; /* the viewer's accent: their profit colour */
uniform int uTaps;

const float TAU = 6.28318530718;
const float SPACING = 1.2;
const float FOCAL = 1.9;
const vec3 WHITE = vec3(0.78, 0.9, 0.95);

float outline(float a) {
  float u = fract(a / TAU) * 72.0;
  int i = int(floor(u)) % 72;
  float f = fract(u);
  float p0 = uOutline[(i + 71) % 72], p1 = uOutline[i], p2 = uOutline[(i + 1) % 72], p3 = uOutline[(i + 2) % 72];
  return p1 + 0.5 * f * (p2 - p0 + f * (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3 + f * (3.0 * (p1 - p2) + p3 - p0)));
}

/* one opening's rounded lip; d: how far out from its edge, n: which one, z: how far off */
vec3 lip(float d, vec2 dir, float n, float z) {
  float s = clamp(d / 0.42, 0.0, 1.0);
  float nr = -(1.0 - s) * 0.985; /* at the edge it turns in towards the middle, further out it faces us */
  vec3 normal = vec3(dir * nr, sqrt(1.0 - nr * nr));
  vec3 key = normalize(vec3(-0.45, 0.78, 1.44)), side = normalize(vec3(0.72, -0.62, 0.62));

  vec3 col = vec3(0.0016, 0.002, 0.0027);
  col += vec3(0.070, 0.078, 0.094) * pow(max(dot(normal, key), 0.0), 9.0); /* the broad soft sheen of the artwork */
  col += uUp * 0.13 * pow(max(dot(normal, side), 0.0), 9.0);
  col *= 1.0 - 0.65 * smoothstep(0.42, 1.3, d);
  /* the light from the far end catching the very edge */
  float edge = exp(-d * 46.0) * 1.25 + exp(-d * 10.0) * 0.13;
  col += mix(WHITE, uUp * 1.25, mod(n, 4.0) < 0.5 ? 0.9 : 0.08) * edge * (0.13 + 0.42 * smoothstep(1.5, 13.0, z));
  return mix(col, vec3(0.034, 0.056, 0.058) * (1.0 + uEnd * 3.0), 1.0 - exp(-z * 0.04));
}

/* the nearest opening this pixel falls outside of is what it sees */
vec3 openings(float r, vec2 dir, float angle, float travel, float px) {
  vec3 sum = vec3(0.0);
  float got = 0.0, shade = 1.0;
  float first = floor(travel / SPACING), along = fract(travel / SPACING);
  for (int k = 1; k <= 26; k++) {
    float z = (float(k) - along) * SPACING;
    float n = first + float(k);
    float rr = r * z / (FOCAL * outline(angle + n * 0.15));
    float aa = px / r * rr;
    float cover = smoothstep(1.0 - aa, 1.0 + aa, rr);
    if (cover > 0.0) {
      sum += (1.0 - got) * cover * lip(rr - 1.0, dir, n, z) * shade;
      got += (1.0 - got) * cover;
      if (got > 0.995) break;
    }
    shade = mix(0.16, 1.0, smoothstep(0.0, 0.42, 1.0 - rr)); /* the next one lies in this one's shadow */
  }
  return sum + (1.0 - got) * WHITE * (0.22 + uEnd * 2.6);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * min(uRes.x, uRes.y)) / uZoom;
  float r = max(length(p), 0.0005);
  float px = 2.0 / (min(uRes.x, uRes.y) * uZoom);
  float angle = atan(-p.y, p.x) + uRoll;
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));

  vec3 col = vec3(0.0);
  int taps = int(clamp(ceil(uBlur / 0.055), 1.0, float(uTaps))); /* as many as the smear needs */
  for (int k = 0; k < 8; k++) {
    if (k >= taps) break;
    float shift = taps > 1 ? ((float(k) + jitter) / float(taps) - 0.5) * uBlur : 0.0;
    col += openings(r, p / r, angle, uTravel + shift, px);
  }
  col /= float(taps);

  col += WHITE * (exp(-r * 11.0) * (0.3 + uEnd * 3.4) + exp(-r * 3.6) * (0.006 + uEnd * 0.45));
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
