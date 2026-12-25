import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { ColorCorrectionShader } from 'three/examples/jsm/shaders/ColorCorrectionShader.js';
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js';
import { FilmPass } from 'three/examples/jsm/postprocessing/FilmPass.js';

export interface PostFx {
  composer: EffectComposer;
  setSize: (width: number, height: number) => void;
  dispose: () => void;
}

export interface PostFxOptions {
  /** HDR bloom strength on the emissive parts. */
  bloom?: number;
  /** Film grain amount, 0 = clean, 1 = heavy. */
  grain?: number;
  /** Per-channel contrast/saturation grade multiplier. */
  grade?: { pow: [number, number, number]; mul: [number, number, number]; add: [number, number, number] };
}

/**
 * Cinematic grade: HDR bloom on the emissive HUD parts, then tone mapping and
 * sRGB conversion. Returns null when the device cannot host a composer, so the
 * caller can fall back to a straight render.
 */
export function createPostFx(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number,
  options: PostFxOptions = {},
): PostFx | null {
  if (!width || !height || width < 1 || height < 1) return null;
  try {
    const composer = new EffectComposer(renderer);
    composer.setSize(width, height);
    composer.addPass(new RenderPass(scene, camera));

    // Tight bloom: only the brightest speculars and the emissive accents bleed,
    // which keeps the metal crisp instead of washing the frame out.
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      options.bloom ?? 0.7,
      0.5,
      0.82,
    );
    composer.addPass(bloom);

    // Vignette pulls the eye to the subject, the way a shot is lit on set.
    const vignette = new ShaderPass(VignetteShader);
<<<<<<< HEAD
    vignette.uniforms.offset.value = 0.9;
    vignette.uniforms.darkness.value = 0.82;
=======
    vignette.uniforms.offset.value = 0.86;
    vignette.uniforms.darkness.value = 0.78;
>>>>>>> d2b79b1 (Raise Forge video quality with stronger close-ups, bloom, grain, and soft shadows; update script plan prompt for engineering shorts mystery format)
    composer.addPass(vignette);

    // Film grain for a documentary look.
    const film = new FilmPass(options.grain ?? 0.24, false);
    composer.addPass(film);

<<<<<<< HEAD
    // Cinematic grade: stronger contrast lift and a touch of saturation so the
    // subject pops like a short-form explainer frame.
    const grade = new ShaderPass(ColorCorrectionShader);
    const g = options.grade;
    grade.uniforms.powRGB.value.set(...(g?.pow ?? [1.22, 1.2, 1.24]));
    grade.uniforms.mulRGB.value.set(...(g?.mul ?? [1.16, 1.13, 1.1]));
    grade.uniforms.addRGB.value.set(...(g?.add ?? [0.014, 0.016, 0.03]));
=======
    // Cinematic grade: stronger contrast and a cleaner neutral lift so the
    // subject pops like a polished engineering short.
    const grade = new ShaderPass(ColorCorrectionShader);
    const g = options.grade;
    grade.uniforms.powRGB.value.set(...(g?.pow ?? [1.22, 1.2, 1.22]));
    grade.uniforms.mulRGB.value.set(...(g?.mul ?? [1.14, 1.12, 1.08]));
    grade.uniforms.addRGB.value.set(...(g?.add ?? [0.012, 0.012, 0.02]));
>>>>>>> d2b79b1 (Raise Forge video quality with stronger close-ups, bloom, grain, and soft shadows; update script plan prompt for engineering shorts mystery format)
    composer.addPass(grade);

    composer.addPass(new OutputPass());

    return {
      composer,
      setSize(w: number, h: number) {
        if (!w || !h || w < 1 || h < 1) return;
        composer.setSize(w, h);
        bloom.setSize(w, h);
      },
      dispose() {
        composer.dispose();
        bloom.dispose();
        vignette.dispose();
        film.dispose();
        grade.dispose();
      },
    };
  } catch (err) {
    console.warn('FORGE: post-processing unavailable, falling back to a straight render.', err);
    return null;
  }
}
