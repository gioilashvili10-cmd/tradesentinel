import { useEffect, useRef, useState } from "react";

/**
 * Slow monochrome "liquid smoke" background, drawn by a tiny WebGL fragment shader (domain-warped noise).
 * - renders at reduced resolution (it is blurry by design), capped at 30 fps
 * - pauses when off-screen / tab hidden, draws a single still frame for reduced-motion or perf-lite mode
 * - falls back to a pure-CSS gradient when WebGL is unavailable
 */
const VERT = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_seed;
uniform float u_calm;
uniform float u_dim;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 4; i++){ v += a * noise(p); p = m * p; a *= 0.5; }
  return v;
}
void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y * 1.35);
  p += u_mouse * 0.06;
  float t = u_time * 0.045 + u_seed;

  vec2 q = vec2(fbm(p * 1.0 + vec2(0.0, t)), fbm(p * 1.0 + vec2(5.2, 1.3) - t));
  vec2 r = vec2(fbm(p * 1.15 + 3.0 * q + vec2(1.7, 9.2) + t * 1.4),
                fbm(p * 1.15 + 3.0 * q + vec2(8.3, 2.8) - t * 1.1));
  float f = fbm(p * 0.85 + 3.2 * r);

  // soft directional light so the folds look like silk / smoke
  float e = 0.012;
  float fx = fbm((p + vec2(e, 0.0)) * 0.85 + 3.2 * r) - f;
  float fy = fbm((p + vec2(0.0, e)) * 0.85 + 3.2 * r) - f;
  float lit = clamp(0.5 + (fx * -0.7 + fy * 0.7) * 16.0, 0.0, 1.0);

  float body = smoothstep(0.22, 0.58, f);
  float v = body * (0.42 + 0.78 * lit);
  v = pow(v, 0.9) * 2.3;

  // composition: brighter on the left, quiet dark pocket behind the headline, dark floor
  float left = smoothstep(0.85, -0.25, uv.x);
  v *= 0.7 + 0.9 * left;
  float asp = u_res.x / u_res.y;
  float wide = smoothstep(0.6, 1.3, asp);
  vec2 c = (uv - vec2(0.5, 0.52)) * vec2(mix(0.75, 1.25, wide), 1.55);
  v *= 1.0 - u_calm * 0.82 * exp(-dot(c, c) * 3.1);
  v *= smoothstep(0.0, 0.55, uv.y) * 0.85 + 0.15;           // fade to black at the bottom
  v *= 0.55 + 0.45 * smoothstep(1.15, 0.2, length(uv - 0.5)); // vignette

  v *= mix(0.62, 1.0, wide); // portrait screens: keep it calmer behind the text

  float grain = (hash(gl_FragCoord.xy + fract(u_time) * 100.0) - 0.5) * 0.028;
  float g = clamp(v * u_dim + grain, 0.0, 1.0);
  gl_FragColor = vec4(vec3(g), 1.0);
}`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.warn(gl.getShaderInfoLog(s));
    gl.deleteShader(s);
    return null;
  }
  return s;
}

export function SmokeBackground({ seed = 0, calm = 1, dim = 1, className = "" }: { seed?: number; calm?: number; dim?: number; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power", preserveDrawingBuffer: false }) as WebGLRenderingContext | null;
    if (!gl) return;
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(prog, "u_res");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");
    gl.uniform1f(gl.getUniformLocation(prog, "u_seed"), seed);
    gl.uniform1f(gl.getUniformLocation(prog, "u_calm"), calm);
    gl.uniform1f(gl.getUniformLocation(prog, "u_dim"), dim);

    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("perf-lite");
    let raf = 0;
    let visible = true;
    let last = 0;
    let t0 = performance.now() - 14000; // start mid-flow, not at the noise origin
    let mx = 0, my = 0, tx = 0, ty = 0;

    const resize = () => {
      const q = 0.55; // render scale — the picture is soft anyway
      const dpr = Math.min(window.devicePixelRatio || 1, 2) * q;
      const w = Math.max(2, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(2, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    const draw = (now: number) => {
      resize();
      mx += (tx - mx) * 0.05;
      my += (ty - my) * 0.05;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, (now - t0) / 1000);
      gl.uniform2f(uMouse, mx, my);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden) return;
      if (now - last < 33) return; // ~30 fps
      last = now;
      draw(now);
    };

    draw(performance.now());
    setReady(true);
    if (!reduce) raf = requestAnimationFrame(loop);

    const io = new IntersectionObserver((es) => { visible = es[0]?.isIntersecting ?? true; }, { threshold: 0 });
    io.observe(canvas);
    const onMove = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth - 0.5) * 2;
      ty = (0.5 - e.clientY / window.innerHeight) * 2;
    };
    const onResize = () => { if (reduce) draw(performance.now()); };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("resize", onResize);
    const onLost = (e: Event) => e.preventDefault();
    canvas.addEventListener("webglcontextlost", onLost);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("resize", onResize);
      canvas.removeEventListener("webglcontextlost", onLost);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [seed, calm, dim]);

  return (
    <div aria-hidden className={`lp-smoke ${className}`}>
      <div className="lp-smoke-fallback" />
      <canvas ref={canvasRef} className={`lp-smoke-canvas ${ready ? "is-on" : ""}`} />
    </div>
  );
}
