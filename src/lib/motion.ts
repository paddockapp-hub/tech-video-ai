// =============================================================================
// 모션 타이밍 (GSAP 이징 + 비트 그리드)
// -----------------------------------------------------------------------------
// 컷을 BGM(96BPM) 비트에 맞춰 끊고, 카메라·자막·타이틀을 GSAP 이징 커브로
// 움직인다. huashu-motion이 쓰는 "비트 그리드로 컷을 잡고 모션은 이징으로
// 설계한다"는 방식(MIT)을 브라우저 렌더러에 맞게 옮긴 것.
// =============================================================================

import { gsap } from "gsap";

export const BPM = 96;
export const BEAT_SECONDS = 60 / BPM; // 0.625s — BGM 코드 루프와 동일한 격자

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

const easeCache = new Map<string, (t: number) => number>();

/** GSAP 이징 커브를 0~1 진행값에 적용 */
export function ease(name: string, t: number): number {
  let fn = easeCache.get(name);
  if (!fn) {
    fn = gsap.parseEase(name) as (t: number) => number;
    easeCache.set(name, fn);
  }
  return fn(clamp01(t));
}

/** 컷 길이를 비트 배수로 맞춘다 (최소 반 비트) */
export function snapToBeat(seconds: number): number {
  const snapped = Math.round(seconds / BEAT_SECONDS) * BEAT_SECONDS;
  return Math.max(BEAT_SECONDS / 2, snapped);
}

/** 컷 전환: 처음엔 빠르게 튀어나가고 끝에서 부드럽게 정지 */
export function whipEase(t: number): number {
  return ease("expo.out", t);
}

/** 새 자막 덩어리가 툭 튀어오르는 스케일 */
export function captionPop(t: number): number {
  return 0.82 + 0.18 * ease("back.out(2.6)", t);
}

/** 자막 덩어리 교체 시 살짝 흐려졌다 올라오는 투명도 */
export function captionFade(t: number): number {
  return 0.35 + 0.65 * ease("power2.out", t);
}

/** 타이틀 인트로: 위에서 내려와 안착 */
export function titleIntro(t: number): number {
  return ease("power4.out", t);
}

/** 컷이 바뀔 때 카메라가 받는 짧은 임팩트(감쇠) */
export function cutKick(localT: number): number {
  return Math.exp(-localT * 7) * ease("power2.out", clamp01(localT / 0.35));
}
