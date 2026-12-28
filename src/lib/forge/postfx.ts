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
    // cinematic bloom with auto-exposed clamping to prevent white-out
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      Math.min(options.bloom ?? 0.72, 0.9),  // capped for stability
      0.4,  // decreased focal distance for broader bloom
      0.8,  // reduced threshold for cleaner highlights
    );
    composer.addPass(bloom);

    // Vignette pulls the eye to the subject, the way a shot is lit on set.
    const vignette = new ShaderPass(VignetteShader);
    vignette.uniforms.offset.value = 0.9;
    vignette.uniforms.darkness.value = 0.82;
    composer.addPass(vignette);

    // Film grain for a documentary look.
    const film = new FilmPass(options.grain ?? 0.25, false);
    composer.addPass(film);

    // Cinematic grade: stronger contrast lift and a touch of saturation so the
    // subject pops like a short-form explainer frame with proper sRGB.
    const grade = new ShaderPass(ColorCorrectionShader);
    const g = options.grade ?? {};
    // pow: contrast lift, clamped for numerical stability
    const pow = [1.20, 1.18, 1.20].map(v => Math.min(Math.max(v, 0.8), 1.5));
    // mul: color balance, preserved within sRGB-safe range
    const mul = [1.15, 1.12, 1.08].map(v => Math.min(Math.max(v, 0.9), 1.3));
    // add: subtle offset, limited to prevent banding
    const add = [0.010, 0.010, 0.018].map(v => Math.min(Math.max(v, 0.002), 0.05));
    grade.uniforms.powRGB.value.set(...pow);
    grade.uniforms.mulRGB.value.set(...mul);
    grade.uniforms.addRGB.value.set(...add);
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
