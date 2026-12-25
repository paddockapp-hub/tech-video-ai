// =============================================================================
// forge 스테이지 (bolt 프로젝트의 3D 영상 파이프라인 이식)
// -----------------------------------------------------------------------------
// 스튜디오 HDR 환경맵 + 실제 3D 모델 + 디오라마 세트 + GSAP 카메라 + 블룸 포스트
// 프로세싱을 그대로 가져와, 프레임마다 하나의 완성된 3D 컷을 그린다.
// =============================================================================

import * as THREE from "three";
import { buildMotif, type Scene3D } from "./models";
import { lookForTopic, type Look } from "./look";
import { buildBackdrop, type Backdrop } from "./backdrop";
import { buildStage, buildStageLights, type Stage, type StageLights } from "./stage";
import { applyStudioEnv, type StudioEnv } from "./studioEnv";
import { createPostFx, type PostFx } from "./postfx";
import { ACT_ZOOM, cameraPoseAt, portraitFov } from "./camera";
import type { CamPose } from "./types";

/** 주제 문자열로 3D 모델(모티프)을 고른다. 한국어·영어 키워드를 모두 본다. */
const MOTIF_PATTERNS: [RegExp, string][] = [
  [/(달러|지폐|은행권|화폐|위조|banknote|dollar bill|currency|cash|money|treasury|mint)/i, "bill"],
  [/(비행기|항공|제트|날개|동체|랜딩기어|착륙장치|fuselage|aircraft|airplane|jet|wing|plane|cockpit|landing gear)/i, "fuselage"],
  [/(다리|교량|현수교|사장교|아치교|케이블교|트러스교|상판|와류|교각|거더|케이블|교대|받침|bridge|truss|viaduct|span|beam|civil|suspension|cable-stayed|pier|abutment)/i, "bridge"],
  [/(열차|기차|철도|지하철|자기부상|차륜|레일|팬터그래프|train|rail|maglev|locomotive|track|pantograph|bogie)/i, "train"],
  [/(터빈|엔진|로터|블레이드|압축기|모터|기어|축|베어링|샤프트|임펠러|펌프|turbine|engine|rotor|compressor|impeller|motor|gear|bearing|shaft|pump)/i, "turbine"],
  [/(파이프|압력|탱크|보일러|밸브|용기|배관|플랜트|화학|소재|열교환기|실린더|노즐|pipe|pressure|tank|vessel|boiler|valve|plant|chemical|heat exchanger|cylinder|nozzle)/i, "pressure"],
  [/(자동차|승용차|스포츠카|차체|브레이크|서스펜션|클러치|디퍼렌셜|스티어링|car|sedan|drift|v8|hatchback|brake|suspension|clutch|steering)/i, "car"],
];

export function pickMotif(topic: string): string {
  for (const [pattern, motif] of MOTIF_PATTERNS) {
    if (pattern.test(topic)) return motif;
  }
  return "generic";
}

/** 5막 카메라 동선 — 1막은 와이드 훅, 3~4막은 결함 부위를 강하게 파고든다. */
const ACT_POSES: Record<number, { from: CamPose; to: CamPose }> = {
  1: { from: { r: 11.6, theta: -0.82, phi: 1.34 }, to: { r: 8.8, theta: 0.18, phi: 1.4 } },
  2: { from: { r: 8.8, theta: 0.18, phi: 1.4 }, to: { r: 9.2, theta: 0.98, phi: 1.44 } },
  3: { from: { r: 9.2, theta: 0.98, phi: 1.44 }, to: { r: 7.6, theta: 0.12, phi: 1.38 } },
  4: { from: { r: 7.6, theta: 0.12, phi: 1.38 }, to: { r: 6.9, theta: -0.58, phi: 1.42 } },
  5: { from: { r: 10.2, theta: -1.08, phi: 1.36 }, to: { r: 12.8, theta: -1.62, phi: 1.5 } },
};

export interface ForgeStageOptions {
  width: number;
  height: number;
  /** 주제 텍스트 — 팔레트·모델·세트가 전부 여기서 결정된다 */
  topic: string;
}

export class ForgeStage {
  readonly look: Look;
  readonly motif: string;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private baseFov: number;
  private model: Scene3D;
  private backdrop: Backdrop;
  private stageSet: Stage;
  private lights: StageLights;
  private env: StudioEnv;
  private post: PostFx | null;

  constructor({ width, height, topic }: ForgeStageOptions) {
    this.motif = pickMotif(topic);
    this.look = lookForTopic(topic, this.motif);

    this.canvasEl = document.createElement("canvas");
    this.canvasEl.width = width;
    this.canvasEl.height = height;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvasEl,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    // Same shadow filter as the MP4 renderer, so the preview matches the export.
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // A little more exposure keeps the dark metal from going muddy in the MP4.
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.look.bgBottom);
    this.scene.fog = new THREE.Fog(this.look.fog, 18, 70);

    this.model = buildMotif(this.motif, {
      accent: this.look.accent,
      alert: this.look.alert,
      variant: this.look.variant,
      paint: this.look.paint,
      topic,
    });
    this.model.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    this.scene.add(this.model.group);

    this.backdrop = buildBackdrop(this.look, this.model.floorY);
    this.scene.add(this.backdrop.group);

    this.env = applyStudioEnv(this.renderer, this.scene, this.look);
    this.stageSet = buildStage(this.look, {
      floorY: this.model.floorY,
      footprint: this.model.footprint,
    });
    this.scene.add(this.stageSet.group);
    this.lights = buildStageLights(this.look);
    this.scene.add(this.lights.group);

    this.baseFov = portraitFov(width / height);
    this.camera = new THREE.PerspectiveCamera(this.baseFov, width / height, 0.1, 100);
    this.camera.position.set(5, 3, 5);

    this.post = createPostFx(this.renderer, this.scene, this.camera, width, height, {
      bloom: this.look.bloom,
      grain: this.look.grain,
    });
  }

  private canvasEl: HTMLCanvasElement;

  /** 녹화 캔버스에 그대로 합성할 수 있도록 렌더 결과 캔버스를 돌려준다. */
  get canvas(): HTMLCanvasElement {
    return this.canvasEl;
  }

  /**
   * @param time     영상 전체 시간(초)
   * @param act      1~5 (내레이션 막)
   * @param progress 막 안에서의 진행률 0~1
   */
  render(time: number, act: number, progress: number): HTMLCanvasElement {
    const part = Math.min(Math.max(Math.round(act), 1), 5);
    const ratio = Math.min(Math.max(progress, 0), 1);

    this.model.update(part, ratio, time);

    const pose = cameraPoseAt(
      ACT_POSES[part] ?? ACT_POSES[3],
      ratio,
      time,
      this.look.orbit,
      this.model.focus[part - 1] ?? null,
      // 넓은 판형 모델(지폐)은 같은 줌이면 화면을 넘치므로 파고드는 정도를 줄인다
      (ACT_ZOOM[part] ?? 0.52) * this.look.zoom * (this.motif === "bill" ? 0.62 : 1)
    );
    this.camera.position.set(pose.x, pose.y, pose.z);
    this.camera.lookAt(pose.tx, pose.ty, pose.tz);
    this.camera.fov = this.baseFov * pose.fovScale;
    this.camera.updateProjectionMatrix();

    if (this.post) this.post.composer.render();
    else this.renderer.render(this.scene, this.camera);

    return this.canvasEl;
  }

  dispose() {
    try {
      this.post?.dispose();
    } catch {}
    try {
      this.backdrop.dispose();
      this.stageSet.dispose();
      this.lights.dispose();
      this.env.dispose();
      this.model.dispose();
    } catch {}
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
