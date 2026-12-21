import { useEffect, useRef } from "react";

/**
 * The hero picture, alive. The still image (public/landing/realm-bg-{2k,4k,8k}.webp) is the texture of a small WebGL fragment shader:
 *  - a slow, liquid ripple runs through it (strongest in the dark waves at the bottom, gentle in the blobs and thin contour
 *    lines), so the whole scene breathes like soft rubber;
 *  - a faint band of light travels across the dark waves;
 *  - the picture slowly "breathes" (a few percent of zoom) and leans a little towards the pointer (parallax);
 *  - a touch of dither so the smooth grey gradients never band.
 * The CSS background of the panel is the same image, so nothing is missing before the first frame or when WebGL is not
 * available. Costs almost nothing: one texture, one quad; it pauses when the panel is off screen or the tab is hidden, and it
 * draws a single still frame for people who asked for reduced motion or the performance mode.
 */

// Two sizes of the same picture: the texture is chosen by how many pixels the canvas really has, so it is never shrunk by much
// (thin contour lines would shimmer) and never bigger than needed.
const SRC_2K = "/landing/realm-bg-2k.webp"; // 2560 x 1440
const SRC_4K = "/landing/realm-bg-4k.webp"; // 3840 x 2160
const SRC_8K = "/landing/realm-bg-8k.webp"; // 7680 x 4320 (only for 5K+ displays)

const VERT = `attribute vec2 p; varying vec2 v; void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `
precision highp float;
varying vec2 v;
uniform sampler2D tex;
uniform vec2 res;
uniform vec2 img;
uniform vec2 focus;
uniform vec2 mouse;
uniform float t;

void main() {
  // "cover" fit: the part of the picture that is visible, positioned by the focus point
  float ra = res.x / res.y, ia = img.x / img.y;
  vec2 s = ra > ia ? vec2(1.0, ia / ra) : vec2(ra / ia, 1.0);
  vec2 c = vec2(0.5) + (focus - 0.5) * (1.0 - s);
  vec2 uv = (v - 0.5) * s + c;

  // slow breathing zoom + a lean towards the pointer
  float z = 1.0 - 0.022 * (0.5 + 0.5 * sin(t * 0.13)) - 0.012;
  uv = (uv - c) * z + c + mouse * vec2(0.010, 0.007);

  // liquid ripple: two crossing, domain-warped sine fields; the dark waves (low in the picture) move the most
  float low = smoothstep(0.66, 0.08, uv.y);
  float w1 = sin(uv.x * 6.5 + t * 0.52 + sin(uv.y * 4.0 + t * 0.31) * 1.7);
  float w2 = sin(uv.y * 8.5 - t * 0.44 + sin(uv.x * 3.2 - t * 0.27) * 1.5);
  vec2 d = vec2(w2, w1) * (0.0035 + 0.0085 * low);
  vec3 col = texture2D(tex, clamp(uv + d, 0.001, 0.999)).rgb;

  // a soft band of light drifting over the dark parts
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float band = 0.5 + 0.5 * sin((uv.x * 1.3 - uv.y * 2.6) * 5.2 - t * 0.5);
  band = pow(band, 5.0);
  col += (1.0 - smoothstep(0.0, 0.5, lum)) * band * 0.055;

  // dither
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

export function HeroBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" }) as WebGLRenderingContext | null;
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const U = (n: string) => gl.getUniformLocation(prog, n);
    const uRes = U("res"), uImg = U("img"), uFocus = U("focus"), uMouse = U("mouse"), uT = U("t");

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const still = () => mq.matches || document.documentElement.classList.contains("perf-lite");

    let alive = true;
    let ready = false;
    let visible = true;
    let raf = 0;
    let t0 = performance.now();
    let last = 0;
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    let imgW = 1344, imgH = 756;

    const deviceW = Math.max(window.screen.width, window.innerWidth) * Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      // full device resolution (up to 2x), but never more than ~8 megapixels
      let dpr = Math.min(window.devicePixelRatio || 1, 2);
      const px = r.width * r.height * dpr * dpr;
      const budget = deviceW > 4400 ? 33e6 : 8.3e6; // 5K+ screens get the full-resolution canvas
      if (px > budget) dpr *= Math.sqrt(budget / px);
      const w = Math.max(2, Math.round(r.width * dpr));
      const h = Math.max(2, Math.round(r.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      // portrait panels show the clear middle strip (white for the headline, the first waves below), wide ones the middle
      gl.uniform2f(uFocus, 0.5, 0.35);
    };

    const draw = (now: number) => {
      mouse.x += (mouse.tx - mouse.x) * 0.04;
      mouse.y += (mouse.ty - mouse.y) * 0.04;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform2f(uImg, imgW, imgH);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform1f(uT, still() ? 0 : (now - t0) / 1000);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const loop = (now: number) => {
      raf = 0;
      if (!alive || !ready) return;
      if (visible && !document.hidden && !still()) {
        // ~45 fps is plenty for motion this slow
        if (now - last > 21) {
          last = now;
          draw(now);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    const kick = () => {
      if (!raf && alive && ready) raf = requestAnimationFrame(loop);
    };

    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      if (!alive) return;
      imgW = image.naturalWidth;
      imgH = image.naturalHeight;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(U("tex"), 0);
      ready = true;
      t0 = performance.now();
      resize();
      draw(t0);
      canvas.classList.add("is-on");
      kick();
    };
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    image.src = deviceW > 4400 && maxTex >= 8192 ? SRC_8K : deviceW > 2300 && maxTex >= 4096 ? SRC_4K : SRC_2K;

    const onResize = () => {
      if (!ready) return;
      resize();
      draw(performance.now());
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(canvas);

    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
      if (visible) kick();
    });
    io.observe(canvas);

    const onVis = () => {
      if (!document.hidden) kick();
    };
    document.addEventListener("visibilitychange", onVis);

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      mouse.tx = (e.clientX / window.innerWidth - 0.5) * 2;
      mouse.ty = -(e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const onLost = (e: Event) => {
      e.preventDefault();
      canvas.classList.remove("is-on"); // the CSS background (same picture) shows through
      alive = false;
    };
    canvas.addEventListener("webglcontextlost", onLost);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("webglcontextlost", onLost);
    };
  }, []);

  return <canvas ref={ref} className="es-hero-canvas" aria-hidden />;
}
