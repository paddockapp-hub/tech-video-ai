// =============================================================================
// three.js 3D 스테이지 (영상 배경 레이어)
// -----------------------------------------------------------------------------
// 2D 캔버스로 녹화되는 영상 뒤에 실제 WebGL 3D 레이어를 합성한다.
//  · 원근 그리드 바닥 + 안개로 깊이감
//  · 강조색 와이어프레임 코어(회전) + 글로우 + 링
//  · 3D 입자 필드(카메라 시차)
//  · GSAP 타임라인으로 프레이밍별 카메라 무빙을 결정적으로(seek) 재생
// WebGL을 못 쓰는 브라우저에서는 create()가 null을 돌려주고 2D 렌더로 폴백한다.
// =============================================================================

import * as THREE from "three";
import { gsap } from "gsap";
import { clamp01 } from "./motion";

export interface StageFrame {
  elapsed: number;
  /** 현재 컷 안에서의 경과 시간 */
  localT: number;
  /** 현재 컷의 진행률 0~1 */
  progress: number;
  /** 0 = 전체 뷰, 1 = 파트 확대, 2 = 로우앵글 */
  framing: number;
}

type Timeline = ReturnType<typeof gsap.timeline>;

interface Rig {
  values: { camX: number; camY: number; camZ: number; roll: number; scale: number };
  tl: Timeline;
  baseY: number;
}

export class MotionStage {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private core = new THREE.Group();
  private grid = new THREE.Group();
  private particles: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private particleData: Float32Array;
  private glow: THREE.Sprite;
  private wireMat: THREE.LineBasicMaterial;
  private ringMat: THREE.MeshBasicMaterial;
  private innerMat: THREE.MeshBasicMaterial;
  private gridMats: THREE.LineBasicMaterial[] = [];
  private glowTex: THREE.CanvasTexture;
  private rigs: Rig[] = [];
  private accent = new THREE.Color("#38bdf8");

  private constructor(width: number, height: number, accent: string) {
    this.accent.set(accent);

    this.canvas = document.createElement("canvas");
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(1);
    // 깊이 레이어는 절반 해상도로 그린다 (녹화 프레임 예산 확보 + 부드러운 보케 느낌)
    this.renderer.setSize(Math.round(width * 0.5), Math.round(height * 0.5), false);
    this.renderer.setClearColor(0x000000, 0);

    this.scene.fog = new THREE.FogExp2(0x020509, 0.028);

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 220);
    this.camera.position.set(0, 3.6, 14);

    // --- 바닥 그리드 (원근감의 핵심) ---
    const gridA = new THREE.GridHelper(90, 46, this.accent, this.accent);
    const gridB = new THREE.GridHelper(90, 92, this.accent, this.accent);
    for (const [helper, opacity] of [
      [gridA, 0.3],
      [gridB, 0.1],
    ] as const) {
      const mat = helper.material as THREE.LineBasicMaterial;
      mat.transparent = true;
      mat.opacity = opacity;
      mat.depthWrite = false;
      this.gridMats.push(mat);
      helper.position.y = 0;
      this.grid.add(helper);
    }
    this.grid.position.y = -7.2;
    this.scene.add(this.grid);

    // --- 코어 오브젝트 ---
    this.wireMat = new THREE.LineBasicMaterial({
      color: this.accent,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(3.6, 1)),
      this.wireMat
    );
    this.core.add(wire);

    this.innerMat = new THREE.MeshBasicMaterial({
      color: this.accent,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.core.add(new THREE.Mesh(new THREE.SphereGeometry(1.45, 32, 32), this.innerMat));

    this.ringMat = new THREE.MeshBasicMaterial({
      color: this.accent,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(5.4, 0.035, 4, 128), this.ringMat);
    ring.rotation.x = Math.PI / 2.35;
    this.core.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.02, 4, 128), this.ringMat.clone());
    ring2.rotation.set(Math.PI / 1.9, 0.4, 0);
    this.core.add(ring2);

    this.core.position.set(0, 2.4, 0);
    this.scene.add(this.core);

    // --- 글로우 스프라이트 ---
    this.glowTex = makeGlowTexture();
    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: this.accent,
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.glow.scale.set(11, 11, 1);
    this.glow.position.set(0, 2.4, -3);
    this.scene.add(this.glow);

    // --- 입자 필드 ---
    const count = 320;
    this.particleData = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.particleData[i * 3] = (Math.random() - 0.5) * 60;
      this.particleData[i * 3 + 1] = Math.random() * 26 - 6;
      this.particleData[i * 3 + 2] = -Math.random() * 34 + 4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.particleData, 3));
    this.particles = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: 0xdbeafe,
        size: 0.17,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.scene.add(this.particles);

    this.buildRigs();
    this.renderer.render(this.scene, this.camera);
  }

  static create(width: number, height: number, accent: string): MotionStage | null {
    try {
      return new MotionStage(width, height, accent);
    } catch (err) {
      console.warn("[3D Stage] WebGL 초기화 실패, 2D 렌더로 진행합니다:", err);
      return null;
    }
  }

  /** 프레이밍별 카메라 무빙을 GSAP 타임라인으로 미리 만들어 둔다 */
  private buildRigs() {
    const build = (
      from: Partial<Rig["values"]>,
      to: Partial<Rig["values"]>,
      ease: string,
      baseY: number
    ): Rig => {
      const values = {
        camX: 0,
        camY: 3.6,
        camZ: 14,
        roll: 0,
        scale: 1,
        ...from,
      };
      const tl = gsap.timeline({ paused: true }).to(values, {
        ...to,
        duration: 1,
        ease,
        overwrite: false,
      });
      return { values, tl, baseY };
    };

    this.rigs = [
      // 전체 뷰: 천천히 다가오며 미세하게 회전
      build({ camX: -1.6, camY: 4.6, camZ: 16.5, scale: 1 }, { camX: 1.2, camY: 3.1, camZ: 12.6, scale: 1.12 }, "power2.out", 1.6),
      // 파트 확대: 코어에 더 붙는다
      build({ camX: 2.4, camY: 2.6, camZ: 10.4, scale: 1.05 }, { camX: -1.2, camY: 2.2, camZ: 7.6, scale: 1.22 }, "power3.out", 2.0),
      // 로우앵글: 바닥을 낮게 훑는다 (다이나믹한 임팩트 컷)
      build({ camX: -2.6, camY: 0.9, camZ: 11.5, roll: -0.05, scale: 1 }, { camX: 2.2, camY: 1.7, camZ: 9.2, roll: 0.05, scale: 1.16 }, "expo.out", 1.2),
    ];
  }

  private applyAccent() {
    this.wireMat.color.copy(this.accent);
    this.ringMat.color.copy(this.accent);
    this.innerMat.color.copy(this.accent);
    for (const mat of this.gridMats) mat.color.copy(this.accent);
    (this.glow.material as THREE.SpriteMaterial).color.copy(this.accent);
  }

  /** 매 프레임 호출: 장면을 그리고 결과 캔버스를 돌려준다 */
  render(frame: StageFrame): HTMLCanvasElement {
    const { values, tl, baseY } = this.rigs[Math.min(Math.max(frame.framing, 0), 2)];
    tl.progress(clamp01(frame.progress));
    const v = values;

    const wobble = Math.sin(frame.elapsed * 0.87) * 0.22;
    this.camera.position.set(v.camX + wobble, v.camY + Math.cos(frame.elapsed * 0.7) * 0.1, v.camZ);
    this.camera.lookAt(0, baseY, 0);
    this.camera.rotation.z = v.roll;

    const spin = frame.elapsed * 0.16 + frame.framing * 0.7;
    this.core.rotation.y = spin;
    this.core.rotation.x = Math.sin(spin * 0.6) * 0.16;
    this.core.scale.setScalar(v.scale);
    this.glow.scale.setScalar(10.5 + Math.sin(frame.elapsed * 1.1) * 0.9);

    // 입자: 아래로 느리게 흐르며 되돌아온다
    const data = this.particleData;
    const drift = frame.localT * 0.32;
    for (let i = 1; i < data.length; i += 3) {
      data[i] -= 0.012 + (i % 7) * 0.0012;
      if (data[i] < -6) data[i] += 26;
    }
    this.particles.rotation.y = drift * 0.02;
    this.particles.geometry.attributes.position.needsUpdate = true;

    this.renderer.render(this.scene, this.camera);
    return this.canvas;
  }

  setAccent(accent: string) {
    this.accent.set(accent);
    this.applyAccent();
  }

  dispose() {
    this.rigs.forEach((r) => r.tl.kill());
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose?.();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose?.();
    });
    this.glowTex.dispose();
    this.renderer.dispose();
  }
}

/** 부드러운 원형 글로우 텍스처를 캔버스로 만든다 */
function makeGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.28, "rgba(255,255,255,0.5)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}
