/** A flat card over the whole picture, whatever the camera is doing. */
export const FULL = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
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
