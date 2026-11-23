import { useEffect, useRef, useState } from "react";
import { TangentField } from "./TangentField";
import { prefersReducedMotion } from "./hooks";

/**
 * "Tangent field" in three dimensions — the Velocity hero.
 *
 * Velocity is a vector that always points along the tangent of the path. Here ~900 of those vectors are drawn as
 * hairlines that fan off a rising vortex path; the head is a bright point that keeps circling it, so the whole
 * field is permanently "in motion" without anything bouncing around. Around it sit three slowly counter-turning
 * instrument rings and a ground reticle so the depth reads, a cloud of drifting dust for parallax, and a
 * direction ping that expands from the head perpendicular to its heading.
 *
 * Raw WebGL, no dependencies. The static SVG artwork is the SSR / reduced-motion / no-WebGL fallback.
 */

const TAU = Math.PI * 2;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOut3 = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

type M4 = Float32Array;
function mul(a: M4, b: M4, out: M4): M4 {
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
  return out;
}
function persp(fovy: number, aspect: number, n: number, f: number, o: M4): M4 {
  const t = 1 / Math.tan(fovy / 2);
  o.fill(0);
  o[0] = t / aspect; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = (2 * f * n) / (n - f);
  return o;
}
function lookAt(ex: number, ey: number, ez: number, cx: number, cy: number, cz: number, o: M4): M4 {
  let zx = ex - cx, zy = ey - cy, zz = ez - cz;
  const zl = Math.hypot(zx, zy, zz); zx /= zl; zy /= zl; zz /= zl;
  // x = up(0,1,0) × z
  let xx = zz, xy = 0, xz = -zx;
  const xl = Math.hypot(xx, xz); xx /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
  o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
  o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
  o[12] = -(xx * ex + xy * ey + xz * ez); o[13] = -(yx * ex + yy * ey + yz * ez); o[14] = -(zx * ex + zy * ey + zz * ez); o[15] = 1;
  return o;
}
function rotX(a: number, o: M4): M4 { const c = Math.cos(a), s = Math.sin(a); o.fill(0); o[0] = 1; o[5] = c; o[6] = s; o[9] = -s; o[10] = c; o[15] = 1; return o; }
function rotY(a: number, o: M4): M4 { const c = Math.cos(a), s = Math.sin(a); o.fill(0); o[0] = c; o[2] = -s; o[5] = 1; o[8] = s; o[10] = c; o[15] = 1; return o; }
function rotZ(a: number, o: M4): M4 { const c = Math.cos(a), s = Math.sin(a); o.fill(0); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; o[10] = 1; o[15] = 1; return o; }
function scaleT(s: number, ty: number, o: M4): M4 { o.fill(0); o[0] = s; o[5] = s; o[10] = s; o[13] = ty; o[15] = 1; return o; }

const VS = `
attribute vec3 a_pos; attribute float a_a; attribute float a_s;
uniform mat4 u_mvp; uniform float u_near; uniform float u_far; uniform float u_dpr;
varying float v_a;
void main(){
  vec4 p = u_mvp * vec4(a_pos, 1.0);
  gl_Position = p;
  float f = clamp((u_far - p.w) / (u_far - u_near), 0.0, 1.0);
  v_a = a_a * (0.18 + 0.82 * f);
  gl_PointSize = a_s * u_dpr * 4.6 / max(p.w, 0.5);
}`;
const FS = `
precision mediump float;
uniform vec3 u_col; uniform float u_mode; uniform float u_gain; uniform float u_vig; uniform vec2 u_res;
varying float v_a;
void main(){
  float a = v_a;
  if (u_mode > 0.5) {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0) discard;
    a *= pow(1.0 - r, u_mode > 1.5 ? 0.7 : 2.2);
  }
  vec2 uv = gl_FragCoord.xy / u_res;
  a *= mix(1.0 - u_vig, 1.0, smoothstep(0.06, 0.42, distance(uv, vec2(0.5))));
  a *= u_gain;
  gl_FragColor = vec4(u_col * a, a);
}`;

/* ---------- static geometry (5 floats per vertex: x y z alpha size) ---------- */
function buildRing(): Float32Array {
  const v: number[] = [];
  const SEG = 220;
  for (let i = 0; i < SEG; i++) {
    const a0 = (i / SEG) * TAU, a1 = ((i + 1) / SEG) * TAU;
    v.push(Math.cos(a0), 0, Math.sin(a0), 0.4, 0, Math.cos(a1), 0, Math.sin(a1), 0.4, 0);
  }
  const T = 240;
  for (let i = 0; i < T; i++) {
    const a = (i / T) * TAU, major = i % 20 === 0, mid = i % 5 === 0;
    const len = major ? 0.055 : mid ? 0.03 : 0.015, al = major ? 1 : mid ? 0.65 : 0.38;
    const c = Math.cos(a), s = Math.sin(a);
    v.push(c, 0, s, al, 0, c * (1 - len), 0, s * (1 - len), al, 0);
  }
  return new Float32Array(v);
}
function buildGrid(): Float32Array {
  const v: number[] = [];
  for (const R of [0.45, 0.9, 1.35, 1.8, 2.25, 2.7]) {
    const SEG = 140;
    for (let i = 0; i < SEG; i++) {
      const a0 = (i / SEG) * TAU, a1 = ((i + 1) / SEG) * TAU;
      v.push(R * Math.cos(a0), 0, R * Math.sin(a0), 0.55, 0, R * Math.cos(a1), 0, R * Math.sin(a1), 0.55, 0);
    }
  }
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU, long = i % 12 === 0;
    const c = Math.cos(a), s = Math.sin(a);
    v.push(0.45 * c, 0, 0.45 * s, long ? 1 : 0.45, 0, 2.7 * c, 0, 2.7 * s, 0, 0);
  }
  return new Float32Array(v);
}

/* ---------- the path every vector sits on ---------- */
const SPAN = TAU * 2.25;
const Y0 = -0.5;
function path(u: number, t: number, head: number, out: number[]) {
  const ang = head - u * SPAN;
  const breath = 1 + 0.03 * Math.sin(t * 0.35); // the whole vortex slowly inhales and exhales
  const r = (1.62 - 0.8 * Math.pow(u, 0.85) + 0.028 * Math.sin(u * 21 + t * 0.2)) * breath;
  out[0] = r * Math.cos(ang);
  out[1] = Y0 + 1.5 * Math.pow(u, 1.1) * (2 - breath) + 0.03 * Math.sin(u * 17 - t * 0.15);
  out[2] = r * Math.sin(ang);
}

export function TangentField3D({ className }: { className?: string }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const hdgRef = useRef<HTMLElement>(null);
  const spdRef = useRef<HTMLElement>(null);
  const [ready, setReady] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const canvas = cv.current;
    if (!canvas || prefersReducedMotion()) return;
    const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    if (!gl) return;

    /* ----- program ----- */
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader");
      return s;
    };
    let prog: WebGLProgram;
    try {
      prog = gl.createProgram()!;
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(prog, 0, "a_pos"); gl.bindAttribLocation(prog, 1, "a_a"); gl.bindAttribLocation(prog, 2, "a_s");
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("link");
    } catch { return; }
    gl.useProgram(prog);
    const U = (n: string) => gl.getUniformLocation(prog, n);
    const uMvp = U("u_mvp"), uNear = U("u_near"), uFar = U("u_far"), uDpr = U("u_dpr"), uCol = U("u_col"),
      uMode = U("u_mode"), uGain = U("u_gain"), uVig = U("u_vig"), uRes = U("u_res");
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.DEPTH_TEST);

    const small = window.innerWidth < 700;
    const N = small ? 560 : 920;
    const D = small ? 380 : 720;

    const mkBuf = (data: Float32Array | null, usage: number, size = 0) => {
      const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b);
      if (data) gl.bufferData(gl.ARRAY_BUFFER, data, usage); else gl.bufferData(gl.ARRAY_BUFFER, size, usage);
      return b;
    };
    const ringData = buildRing(), gridData = buildGrid();
    const ringBuf = mkBuf(ringData, gl.STATIC_DRAW), gridBuf = mkBuf(gridData, gl.STATIC_DRAW);

    const fieldData = new Float32Array(N * 2 * 5);
    const fieldBuf = mkBuf(null, gl.DYNAMIC_DRAW, fieldData.byteLength);
    const dustData = new Float32Array(D * 5);
    const dustBuf = mkBuf(null, gl.DYNAMIC_DRAW, dustData.byteLength);
    const PING_SEG = 72, PINGS = 3;
    const extraLineVerts = 2 + 2 * 36 + PINGS * PING_SEG * 2; // stem + ground ring + pings
    const extraData = new Float32Array(extraLineVerts * 5);
    const extraBuf = mkBuf(null, gl.DYNAMIC_DRAW, extraData.byteLength);
    const COMET = 40;
    const headPts = new Float32Array((4 + COMET) * 5);
    const headBuf = mkBuf(null, gl.DYNAMIC_DRAW, headPts.byteLength);

    // dust: cylindrical coords
    const dust = Array.from({ length: D }, () => ({
      r: 0.55 + Math.random() * 2.3, th: Math.random() * TAU, y: -0.8 + Math.random() * 2.5,
      ph: Math.random() * TAU, sz: 2 + Math.random() * 3.2, sp: 0.6 + Math.random() * 0.8,
    }));

    const bindAttr = (b: WebGLBuffer) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
      gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 12);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 20, 16);
    };
    const draw = (b: WebGLBuffer, mode: number, count: number, mvp: M4, col: [number, number, number], gain: number, pm: number, vig: number, upload?: Float32Array) => {
      bindAttr(b);
      if (upload) gl.bufferSubData(gl.ARRAY_BUFFER, 0, upload);
      gl.uniformMatrix4fv(uMvp, false, mvp);
      gl.uniform3f(uCol, col[0], col[1], col[2]);
      gl.uniform1f(uGain, gain); gl.uniform1f(uMode, pm); gl.uniform1f(uVig, vig);
      gl.drawArrays(mode, 0, count);
    };

    /* ----- state ----- */
    const P = new Float32Array(16), V = new Float32Array(16), VP = new Float32Array(16);
    const M1 = new Float32Array(16), M2 = new Float32Array(16), M3 = new Float32Array(16), M4_ = new Float32Array(16), MVP = new Float32Array(16);
    const pa = [0, 0, 0], pb = [0, 0, 0];
    const coarse = window.matchMedia?.("(hover: none)").matches ?? false;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = 1, H = 1, aspect = 1;
    let t = 0, head = 0, last = 0, introT = 0;
    let px = 0, py = 0, tx = 0, ty = 0;
    let raf = 0, visible = true, running = false, shown = false;
    let slow = 0, frames = 0, hudAt = 0;

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width * dpr)); H = Math.max(1, Math.round(r.height * dpr));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      gl.viewport(0, 0, W, H);
      aspect = W / H;
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(canvas);

    const onMove = (e: PointerEvent) => { tx = (e.clientX / window.innerWidth) * 2 - 1; ty = (e.clientY / window.innerHeight) * 2 - 1; };
    if (!coarse) window.addEventListener("pointermove", onMove, { passive: true });

    const RING = [
      { s: 2.05, tiltX: 0, tiltZ: 0, y: -0.05, rate: 0.011, gain: 0.34 },
      { s: 2.3, tiltX: 1.18, tiltZ: 0.25, y: 0.15, rate: -0.009, gain: 0.27 },
      { s: 2.55, tiltX: -0.42, tiltZ: -0.66, y: 0.0, rate: 0.006, gain: 0.22 },
    ];
    const COOL: [number, number, number] = [0.82, 0.88, 1.0];
    const WHITE: [number, number, number] = [1, 0.99, 0.97];
    const WARM: [number, number, number] = [1, 0.93, 0.8];

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now;
      // adaptive resolution: if we keep missing frames, drop to 1x once
      frames++;
      if (dt > 0.034) slow++;
      if (frames === 90) { if (slow > 36 && dpr > 1) { dpr = 1; resize(); } frames = 0; slow = 0; }

      t += dt; introT = Math.min(1, introT + dt / 5.5);
      const omega = 0.2 + 0.045 * Math.sin(t * 0.21);
      head += omega * dt;
      const k = 1 - Math.pow(0.001, dt / 2.4);
      px += (tx - px) * k; py += (ty - py) * k;
      const sy = Math.min(window.scrollY, window.innerHeight * 1.2);

      // camera
      const yaw = 0.42 + t * 0.016 + px * 0.22 + sy * 0.0014;
      const pitch = 0.5 - py * 0.07 - sy * 0.0003;
      const fov = (34 * Math.PI) / 180;
      const dist = Math.min(9.5, Math.max(5.2, 1.9 / (aspect * Math.tan(fov / 2)))) + sy * 0.0018 + Math.sin(t * 0.2) * 0.06;
      const cy = -0.02;
      lookAt(Math.sin(yaw) * Math.cos(pitch) * dist, cy + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist, 0, cy, 0, V);
      persp(fov, aspect, 0.5, 30, P);
      mul(P, V, VP);

      gl.uniform1f(uNear, dist - 2.4); gl.uniform1f(uFar, dist + 2.8);
      gl.uniform1f(uDpr, dpr); gl.uniform2f(uRes, W, H);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);

      const fade = 1 - smooth(0.2, 0.95, sy / (window.innerHeight || 1)) ;
      const lim = easeOut3(introT) * 1.14;

      /* ground reticle */
      mul(VP, scaleT(1, -0.85, M1), MVP);
      draw(gridBuf, gl.LINES, gridData.length / 5, MVP, COOL, 0.14 * fade, 0, 0.5);

      /* instrument rings */
      for (const rg of RING) {
        rotX(rg.tiltX, M1); rotZ(rg.tiltZ, M2); mul(M1, M2, M3);
        rotY(t * rg.rate * TAU, M1); mul(M3, M1, M2);
        scaleT(rg.s, rg.y, M1); mul(M2, M1, M4_);
        // the y offset is a world-space translation, so set it after the rotation*scale product
        M4_[13] = rg.y; M4_[12] = 0; M4_[14] = 0;
        mul(VP, M4_, MVP);
        draw(ringBuf, gl.LINES, ringData.length / 5, MVP, COOL, rg.gain * fade * smooth(0, 0.5, introT), 0, 0.55);
      }

      /* the tangent vectors */
      for (let i = 0; i < N; i++) {
        const u = Math.pow((i + 0.5) / N, 1.32);
        path(u, t, head, pa);
        path(Math.max(0, u - 0.004), t, head, pb);
        let dx = pb[0] - pa[0], dy = pb[1] - pa[1], dz = pb[2] - pa[2];
        const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
        const len = (0.09 + 0.78 * Math.pow(1 - u, 1.25)) * (0.9 + 0.1 * Math.sin(u * 9 - t * 0.45));
        const wave = 0.84 + 0.16 * Math.sin(u * 20 - t * 0.55);
        const a0 = (0.13 + 0.36 * Math.pow(1 - u, 1.1)) * wave * smooth(lim, lim - 0.14, u);
        const o = i * 10;
        fieldData[o] = pa[0]; fieldData[o + 1] = pa[1]; fieldData[o + 2] = pa[2]; fieldData[o + 3] = a0; fieldData[o + 4] = 0;
        fieldData[o + 5] = pa[0] + dx * len; fieldData[o + 6] = pa[1] + dy * len; fieldData[o + 7] = pa[2] + dz * len; fieldData[o + 8] = 0; fieldData[o + 9] = 0;
      }
      draw(fieldBuf, gl.LINES, N * 2, VP, WHITE, 1.05 * fade, 0, 0.62, fieldData);

      /* dust */
      for (let i = 0; i < D; i++) {
        const d = dust[i];
        d.th += (omega * 0.3 * dt) / (0.6 + d.r * 0.5) * d.sp;
        d.y += 0.01 * dt * d.sp; if (d.y > 1.75) d.y = -0.8;
        const o = i * 5;
        dustData[o] = d.r * Math.cos(d.th); dustData[o + 1] = d.y; dustData[o + 2] = d.r * Math.sin(d.th);
        const edge = smooth(-0.8, -0.5, d.y) * (1 - smooth(1.3, 1.75, d.y));
        dustData[o + 3] = (0.38 + 0.3 * Math.sin(d.ph + t * 0.35 * d.sp)) * edge * smooth(0, 0.7, introT);
        dustData[o + 4] = d.sz;
      }
      draw(dustBuf, gl.POINTS, D, VP, COOL, 0.8 * fade, 1, 0.6, dustData);

      /* head: tangent + basis for the direction ping */
      path(0, t, head, pa); path(0.003, t, head, pb);
      let hx = pa[0] - pb[0], hy = pa[1] - pb[1], hz = pa[2] - pb[2];
      const hl = Math.hypot(hx, hy, hz) || 1; hx /= hl; hy /= hl; hz /= hl;
      // e1 = T × up, e2 = T × e1
      let e1x = -hz, e1y = 0, e1z = hx; const e1l = Math.hypot(e1x, e1z) || 1; e1x /= e1l; e1z /= e1l;
      const e2x = hy * e1z - hz * e1y, e2y = hz * e1x - hx * e1z, e2z = hx * e1y - hy * e1x;

      let w = 0;
      const put = (x: number, y: number, z: number, a: number) => { extraData[w++] = x; extraData[w++] = y; extraData[w++] = z; extraData[w++] = a; extraData[w++] = 0; };
      const GY = -0.85;
      const introHead = smooth(0, 0.25, introT);
      // stem to the ground
      put(pa[0], pa[1], pa[2], 0.55 * introHead); put(pa[0], GY, pa[2], 0);
      // ground ring under the head
      for (let i = 0; i < 36; i++) {
        const a0 = (i / 36) * TAU, a1 = ((i + 1) / 36) * TAU;
        put(pa[0] + 0.11 * Math.cos(a0), GY, pa[2] + 0.11 * Math.sin(a0), 0.7 * introHead);
        put(pa[0] + 0.11 * Math.cos(a1), GY, pa[2] + 0.11 * Math.sin(a1), 0.7 * introHead);
      }
      // direction pings
      for (let p = 0; p < PINGS; p++) {
        const ph = (t / 9 + p / PINGS) % 1;
        const R = 0.05 + 0.8 * easeOut3(ph), al = 0.4 * Math.pow(1 - ph, 1.8) * smooth(0.3, 1.2, introT);
        for (let i = 0; i < PING_SEG; i++) {
          const a0 = (i / PING_SEG) * TAU, a1 = ((i + 1) / PING_SEG) * TAU;
          const c0 = Math.cos(a0) * R, s0 = Math.sin(a0) * R, c1 = Math.cos(a1) * R, s1 = Math.sin(a1) * R;
          put(pa[0] + e1x * c0 + e2x * s0, pa[1] + e1y * c0 + e2y * s0, pa[2] + e1z * c0 + e2z * s0, al);
          put(pa[0] + e1x * c1 + e2x * s1, pa[1] + e1y * c1 + e2y * s1, pa[2] + e1z * c1 + e2z * s1, al);
        }
      }
      draw(extraBuf, gl.LINES, extraLineVerts, VP, WARM, 0.9 * fade, 0, 0, extraData);

      /* head glow + comet */
      let q = 0;
      const hp = (x: number, y: number, z: number, a: number, s: number) => { headPts[q++] = x; headPts[q++] = y; headPts[q++] = z; headPts[q++] = a; headPts[q++] = s; };
      hp(pa[0], pa[1], pa[2], 0.1 * introHead, 230);
      hp(pa[0], pa[1], pa[2], 0.26 * introHead, 76);
      hp(pa[0], GY, pa[2], 0.4 * introHead, 40);
      hp(pa[0], pa[1], pa[2], 1 * introHead, 9);
      for (let i = 0; i < COMET; i++) {
        const u = (i / COMET) * 0.1;
        path(u, t, head, pb);
        hp(pb[0], pb[1], pb[2], 0.3 * Math.pow(1 - i / COMET, 1.6) * introHead, 3.2);
      }
      bindAttr(headBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, headPts);
      gl.uniform3f(uCol, WARM[0], WARM[1], WARM[2]); gl.uniformMatrix4fv(uMvp, false, VP); gl.uniform1f(uVig, 0.0); gl.uniform1f(uGain, fade);
      gl.uniform1f(uMode, 1); gl.drawArrays(gl.POINTS, 0, 3);
      gl.uniform1f(uMode, 2); gl.drawArrays(gl.POINTS, 3, 1);
      gl.uniform1f(uMode, 1); gl.drawArrays(gl.POINTS, 4, COMET);

      if (!shown) { shown = true; setReady(true); }

      // live readouts (speed and heading of the head)
      if (now - hudAt > 140) {
        hudAt = now;
        const heading = ((Math.atan2(hx, -hz) * 180) / Math.PI + 360) % 360;
        if (hdgRef.current) hdgRef.current.textContent = `${String(Math.round(heading) % 360).padStart(3, "0")}°`;
        if (spdRef.current) spdRef.current.textContent = (omega / 0.2).toFixed(2);
      }
    };

    const start = () => { if (running || !visible || document.hidden) return; running = true; last = 0; raf = requestAnimationFrame(frame); };
    const stop = () => { running = false; cancelAnimationFrame(raf); };
    const io = new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting); visible ? start() : stop(); }, { threshold: 0 });
    io.observe(canvas);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);
    const onLost = (e: Event) => { e.preventDefault(); stop(); setReady(false); setGone(false); };
    canvas.addEventListener("webglcontextlost", onLost);
    start();

    return () => {
      stop(); io.disconnect(); ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("webglcontextlost", onLost);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, []);

  // once the WebGL scene is on screen, retire the static artwork
  useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(() => setGone(true), 1600);
    return () => window.clearTimeout(id);
  }, [ready]);

  return (
    <>
      {!gone && <TangentField className={`${className ?? ""} lp-hero-art--fb${ready ? " is-out" : ""}`} />}
      <canvas ref={cv} className={`lp-gl${ready ? " is-on" : ""}`} aria-hidden />
      <div className={`lp-hud lp-mono${ready ? " is-on" : ""}`} aria-hidden>
        <span>Heading <b ref={hdgRef}>000°</b></span>
        <span>Speed <b ref={spdRef}>1.00</b></span>
      </div>
    </>
  );
}
