/**
 * The film's pictures, each one a function of the second it is drawn at (intro.ts runs the clock). Two halves,
 * act-mark.ts (the mark, opening) and act-passage.ts (inside it); this puts whichever is on screen through the finish.
 *
 * The site does not run this: the film plays as video (public/intro/film-*), drawn from here frame by frame at 60 a
 * second (scene.ts render(t), t from 0 to T.cut + 0.22). Change something here and the videos need drawing again.
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { createOpening } from "./act-mark";
import { createPassage } from "./act-passage";
import { FINISH } from "./shaders";
import { createStage, glow } from "./studio";
import { T } from "../timing";

export function createScene(canvas: HTMLCanvasElement, accent: string) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x010203);
  const stage = createStage(renderer, glow(accent));

  // the passage as a picture, for the doorway to show before we are in it
  const through = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const passage = createPassage(stage);
  const opening = createOpening(stage, through.texture);

  // multisampled, or the thin lit edges crawl as they move
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  const main = new RenderPass(opening.scene, opening.camera);
  composer.addPass(main);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.62, 0.62, 0.78);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const finish = new ShaderPass(FINISH);
  composer.addPass(finish);

  let width = 1, height = 1;
  const size = new THREE.Vector2();
  const resize = (w: number, h: number, ratio: number) => {
    width = w;
    height = h;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
    renderer.getDrawingBufferSize(size);
    through.setSize(size.x, size.y);
    passage.resize(size.x, size.y);
    opening.resize(size.x, size.y);
  };

  /** Draws the film at second `t`. */
  const render = (t: number) => {
    const inside = t >= T.warp;
    let look;
    if (inside) look = passage.update(t);
    else {
      if (t >= T.open - 0.05) {
        passage.update(t);
        renderer.setRenderTarget(through);
        renderer.render(passage.scene, passage.camera);
        renderer.setRenderTarget(null);
      }
      look = opening.update(t);
    }
    const act = inside ? passage : opening;
    main.scene = act.scene;
    main.camera = act.camera;
    renderer.toneMappingExposure = look.exposure ?? 1;
    finish.uniforms.uTime.value = t;
    finish.uniforms.uFringe.value = look.fringe ?? 0;
    finish.uniforms.uFlash.value = inside ? 0.7 * Math.max(0, 1 - Math.abs(t - T.warp) / 0.14) : (look.flash ?? 0);
    composer.render();
  };

  return {
    resize,
    render,
    /** Spares a machine that cannot keep up: no glow, fewer samples, no extra pixels. */
    lighten() {
      bloom.enabled = false;
      passage.lighten?.();
      opening.lighten?.();
      for (const target of [composer.renderTarget1, composer.renderTarget2, through]) {
        target.samples = 0;
        target.dispose(); // made again, plain, at the next frame
      }
      resize(width, height, 1);
    },
    dispose() {
      passage.dispose?.();
      opening.dispose?.();
      stage.env.dispose();
      through.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
