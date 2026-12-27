/** The door in the mark: shows the other half of the film, drawn small and far inside it until we are through. */
export const DOOR_VERTEX = /* glsl */ `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const DOOR_FRAGMENT = /* glsl */ `
uniform sampler2D uInside;
uniform vec2 uRes;
uniform float uZoom;
void main() {
  vec2 uv = (gl_FragCoord.xy / uRes - 0.5) / uZoom + 0.5;
  gl_FragColor = vec4(texture2D(uInside, clamp(uv, 0.0, 1.0)).rgb, 1.0);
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
