// =============================================================================
// 공학쇼츠 렌더러 (3D 인포그래픽 다이어그램 + 연속 컷 + MP4)
// -----------------------------------------------------------------------------
// 참고 채널(잘좀바바 / 1분 똑똑)처럼 구조물 단면을 3D 느낌으로 보여주고,
// 1~2초마다 컷이 바뀌며 라벨 콜아웃·자막·나레이션이 붙는다.
// =============================================================================

import {
  DIAGRAM_STYLES,
  drawDiagram,
  pickDiagramForTopic,
  type DiagramKind,
} from "./diagram-scene";
import { splitSentences } from "./sceneMapper";
import { extractTopicTerms, resolveTopicTheme, type TopicTheme } from "./topic-theme";
import { VideoAudio, type TimelineItem } from "./videoAudio";
import { captionFade, captionPop, cutKick, snapToBeat, titleIntro, whipEase } from "./motion";
import type { MotionStage } from "./motion-stage";

export interface BrowserVideoOptions {
  title: string;
  script: string;
  category: "education" | "engineering";
  durationSec: number;
  /** 주제 매칭용 힌트(세부 분야 이름·설명 등) */
  topicHints?: string;
  onProgress?: (progress: number) => void;
}

export interface BrowserVideoResult {
  blob: Blob;
  durationSec: number;
  /** 렌더에 적용된 주제 테마 이름 (UI 표시용) */
  themeLabel: string;
}

const WIDTH = 720;
const HEIGHT = 1280;
const FPS = 30;

/** 결과 영상은 항상 15~30초 */
export const MIN_VIDEO_SECONDS = 15;
export const MAX_VIDEO_SECONDS = 30;

/** 한국어 TTS 1배속 대략 발화 속도 (공백 제외 글자/초) */
const SPEECH_CHARS_PER_SEC = 5.4;

/** 컷 하나의 평균 길이(초). 실제 공학쇼츠처럼 계속 컷이 바뀐다 */
const CUT_SECONDS = 1.35;

const FONT_STACK =
  '"Pretendard", "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", system-ui, sans-serif';

interface Shot {
  start: number;
  end: number;
  /** 자막 계산용 문장 구간 (컷보다 길다) */
  sentenceStart: number;
  sentenceEnd: number;
  text: string;
  kind: DiagramKind;
  /** 0 = 전체 뷰, 1 = 파트 확대, 2 = 로우앵글 디테일 */
  framing: number;
  seed: number;
  focusX: number;
  focusY: number;
  whip: boolean;
  /** 주제에서 뽑은 콜아웃 라벨 (빈 문자열이면 다이어그램 고유 라벨 유지) */
  labels: string[];
  /** 문장마다 바뀌는 상단 헤드라인 (수치·핵심어) */
  headline: string;
}

interface Dust {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  alpha: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function estimateSpeechSeconds(text: string): number {
  const chars = text.replace(/\s+/g, "").length;
  if (!chars) return 0;
  return chars / SPEECH_CHARS_PER_SEC + 0.45;
}

/**
 * 15~30초 창에 맞게 문장을 앞에서부터 채운다.
 * 넘치면 마지막 문장을 단어 경계에서 잘라 30초를 넘지 않게 한다.
 */
function fitSegments(sentences: string[], speechLimitSec: number): string[] {
  const picked: string[] = [];
  let spoken = 0;

  for (const raw of sentences) {
    const text = raw.trim();
    if (!text) continue;
    const est = estimateSpeechSeconds(text);

    if (spoken + est <= speechLimitSec) {
      picked.push(text);
      spoken += est;
      continue;
    }

    const remain = speechLimitSec - spoken - 0.45;
    if (remain > 1.6) {
      const maxChars = Math.floor(remain * SPEECH_CHARS_PER_SEC);
      const cut = text.slice(0, maxChars);
      const boundary = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf(","));
      const trimmed = (boundary > 8 ? cut.slice(0, boundary) : cut).replace(/[\s,·]+$/, "");
      if (trimmed.length >= 12) picked.push(trimmed);
    }
    break;
  }

  return picked.length > 0 ? picked : [sentences[0]?.trim() || "핵심 원리"];
}

function easeInOut(t: number): number {
  return t * t * (3 - 2 * t);
}

function hexToRgba(hex: string, alpha: number): string {
  const raw = hex.replace("#", "");
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// --- 텍스트 ------------------------------------------------------------------

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.length > 0 ? lines : [text];
}

/** 문장을 2~3어절 단위 자막 덩어리로 나눈다 */
function chunkPhrases(text: string, maxChars = 13): string[] {
  const clean = displayText(text);
  if (!clean) return [];

  const words = clean.split(" ");
  const chunks: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
    } else if ((current + " " + word).length > maxChars) {
      chunks.push(current);
      current = word;
    } else {
      current += " " + word;
    }
  }
  if (current) chunks.push(current);
  return chunks.length > 0 ? chunks : [clean];
}

interface ActiveChunk {
  text: string;
  /** 이 덩어리가 화면에 올라온 뒤 흐른 시간 */
  localT: number;
}

function activeChunk(text: string, localT: number, span: number): ActiveChunk {
  const chunks = chunkPhrases(text);
  if (chunks.length <= 1) return { text: chunks[0] ?? "", localT };

  const totalWeight = chunks.reduce((sum, c) => sum + c.length, 0) || 1;
  let acc = 0;
  let lastStart = 0;
  for (const chunk of chunks) {
    const duration = span * (chunk.length / totalWeight);
    if (localT < acc + duration) return { text: chunk, localT: localT - acc };
    lastStart = acc;
    acc += duration;
  }
  // 문장 구간이 끝난 뒤에도 마지막 덩어리가 다시 팝업되지 않도록 진행 시간을 유지한다
  return { text: chunks[chunks.length - 1], localT: Math.max(0, localT - lastStart) };
}

/**
 * 레퍼런스(틴글.ai) 자막 스타일: 두꺼운 검정 외곽선 위에 단색을 채운다.
 * 색은 상단 헤드라인에만 쓰고 본문 자막은 흰색으로 고정한다.
 */
function drawOutlinedText(
  ctx: CanvasRenderingContext2D,
  line: string,
  centerX: number,
  baselineY: number,
  size: number,
  fill: string
) {
  ctx.font = `800 ${size}px ${FONT_STACK}`;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;

  ctx.strokeStyle = "#000000";
  ctx.lineWidth = size * 0.3;
  ctx.strokeText(line, centerX, baselineY);

  ctx.fillStyle = fill;
  ctx.fillText(line, centerX, baselineY);
}

/** 상단 헤드라인: 문장마다 바뀌는 핵심어·수치 (수치는 더 크고 흰색) */
function drawHeadline(
  ctx: CanvasRenderingContext2D,
  text: string,
  accent: string,
  localT: number
) {
  if (!text) return;
  const isStat = /[\d$₩%]/.test(text);
  let size = isStat || text.length <= 6 ? 76 : 58;
  const maxW = WIDTH - 96;

  // 화면 폭을 넘으면 글자를 줄여 한 줄에 담는다 (좌우로 잘러나가지 않도록)
  ctx.font = `800 ${size}px ${FONT_STACK}`;
  const measured = ctx.measureText(text).width;
  if (measured > maxW) size = Math.max(30, Math.floor((size * maxW) / measured));

  const y = HEIGHT * 0.275;
  const pop = captionPop(localT / 0.22);
  const alpha = captionFade(localT / 0.18);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(WIDTH / 2, y);
  ctx.scale(pop, pop);
  ctx.translate(-WIDTH / 2, -y);
  drawOutlinedText(ctx, text, WIDTH / 2, y, size, isStat ? "#ffffff" : accent);
  ctx.restore();
}

function drawTitle(ctx: CanvasRenderingContext2D, title: string, accent: string) {
  const size = 34;
  ctx.font = `800 ${size}px ${FONT_STACK}`;
  const lines = wrapText(ctx, title, WIDTH - 110, 2);
  const lineH = size * 1.28;
  const firstBaseline = 172;

  ctx.fillStyle = accent;
  ctx.fillRect(WIDTH / 2 - 28, firstBaseline - size - 34, 56, 5);

  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  lines.forEach((line, i) => {
    const y = firstBaseline + i * lineH;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.8)";
    ctx.lineWidth = size * 0.24;
    ctx.strokeText(line, WIDTH / 2, y);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(line, WIDTH / 2, y);
  });
  ctx.textAlign = "center";
}

/** 레퍼런스처럼 구두점 없이 또렷한 자막만 남긴다 (나레이션 텍스트는 그대로 둔다) */
function displayText(text: string): string {
  return (
    text
      // 3,000 같은 자릿수 약분 쉼표는 살리고 문장 부호만 건드린다
      .replace(/(\d),(\d)/g, "$1\uE000$2")
      .replace(/["'“”‘’()\[\]]/g, "")
      .replace(/[,、]/g, " ")
      .replace(/[.·…!?]+$/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\uE000/g, ",")
  );
}

/**
 * 문장에서 상단 헤드라인으로 쓸 핵심어를 고른다.
 * 자막은 문장을 앞에서부터 읽어가므로, 헤드라인은 앞 어절을 그대로 쓰지 않고
 * 수치 → 핵심 용어 → 문장 뒤쪽 어절 순으로 골라 자막과 같은 말이 겹치지 않게 한다.
 */
function pickHeadline(text: string, terms: string[]): string {
  const stat = text.match(
    /\d[\d,.]*\s*(?:%|퍼센트|배|mm|cm|km|kg|톤|t|℃|도|초|분|시간|년|개|명|원|달러|W|kW|MW|bar|rpm|Hz|V|A)?/
  );
  if (stat) {
    const token = stat[0].replace(/\s+/g, " ").trim();
    if (token.replace(/[^\d]/g, "").length >= 2) return token;
  }

  const matched = terms
    .filter((term) => term.length > 1 && text.includes(term))
    .sort((a, b) => b.length - a.length);
  if (matched.length > 0) return matched[0];

  const words = displayText(text)
    .split(" ")
    .filter(Boolean);
  if (words.length === 0) return "";
  const tail = words.slice(-2).join(" ");
  return tail.length <= 10 ? tail : words[words.length - 1];
}

// --- 배경 / 입자 -------------------------------------------------------------

function drawBackdrop(ctx: CanvasRenderingContext2D, theme: TopicTheme, elapsed: number) {
  const accent = theme.palette.accent;
  const bg = ctx.createRadialGradient(
    WIDTH * 0.5,
    HEIGHT * 0.34,
    40,
    WIDTH * 0.5,
    HEIGHT * 0.34,
    HEIGHT * 0.95
  );
  bg.addColorStop(0, theme.palette.bgCore);
  bg.addColorStop(0.55, theme.palette.bgMid);
  bg.addColorStop(1, theme.palette.bgEdge);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // 주제 보색 블룸 (같은 구도라도 주제별 색감을 분리한다)
  const bloom = ctx.createRadialGradient(
    WIDTH * 0.82,
    HEIGHT * 0.14,
    12,
    WIDTH * 0.82,
    HEIGHT * 0.14,
    HEIGHT * 0.52
  );
  bloom.addColorStop(0, hexToRgba(theme.palette.secondary, 0.16));
  bloom.addColorStop(1, hexToRgba(theme.palette.secondary, 0));
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // 아래쪽 원근 그리드 (스튜디오 바닥 느낌)
  ctx.save();
  ctx.strokeStyle = hexToRgba(accent, theme.gridAlpha);
  ctx.lineWidth = 1.2;
  const horizon = HEIGHT * 0.62;
  for (let i = -6; i <= 6; i++) {
    ctx.beginPath();
    ctx.moveTo(WIDTH / 2 + i * 26, horizon);
    ctx.lineTo(WIDTH / 2 + i * 260, HEIGHT);
    ctx.stroke();
  }
  for (let i = 1; i <= 9; i++) {
    const y = horizon + Math.pow(i / 9, 2.1) * (HEIGHT - horizon);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WIDTH, y);
    ctx.stroke();
  }
  ctx.restore();

  // 상단 은은한 광원
  const top = ctx.createLinearGradient(0, 0, 0, HEIGHT * 0.4);
  top.addColorStop(0, hexToRgba(accent, 0.14));
  top.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, WIDTH, HEIGHT * 0.4);

  // 미세한 스캔라인 (3D 렌더 느낌)
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = "#ffffff";
  const offset = (elapsed * 40) % 6;
  for (let y = -6 + offset; y < HEIGHT; y += 6) ctx.fillRect(0, y, WIDTH, 1);
  ctx.globalAlpha = 1;
}

function createGrainPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement("canvas");
  tile.width = 256;
  tile.height = 256;
  const tctx = tile.getContext("2d");
  if (!tctx) return null;

  const imageData = tctx.createImageData(256, 256);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 90;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  tctx.putImageData(imageData, 0, 0);
  return ctx.createPattern(tile, "repeat");
}

function initDust(count = 34): Dust[] {
  const dust: Dust[] = [];
  for (let i = 0; i < count; i++) {
    dust.push({
      x: Math.random() * WIDTH,
      y: Math.random() * HEIGHT,
      r: Math.random() * 1.6 + 0.4,
      speed: Math.random() * 0.3 + 0.06,
      drift: Math.random() * Math.PI * 2,
      alpha: Math.random() * 0.22 + 0.04,
    });
  }
  return dust;
}

// --- 프레임 ------------------------------------------------------------------

function renderFrame(opts: {
  ctx: CanvasRenderingContext2D;
  shots: Shot[];
  shotIndex: number;
  title: string;
  elapsed: number;
  duration: number;
  grain: CanvasPattern | null;
  dust: Dust[];
  frame: number;
  stage: MotionStage | null;
  theme: TopicTheme;
}) {
  const { ctx, shots, shotIndex, title, elapsed, duration, grain, dust, frame, stage, theme } =
    opts;

  const shot = shots[shotIndex] ?? shots[shots.length - 1];
  const style = DIAGRAM_STYLES[shot.kind] ?? DIAGRAM_STYLES.gears;
  const accent = theme.palette.accent;
  const span = Math.max(0.35, shot.end - shot.start);
  const localT = Math.max(0, elapsed - shot.start);
  const p = clamp(localT / span, 0, 1);
  const move = easeInOut(p);

  ctx.fillStyle = "#03070e";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  drawBackdrop(ctx, theme, elapsed);

  // three.js 3D 레이어: 배경과 다이어그램 사이에 합성해 깊이감을 준다
  if (stage) {
    try {
      const layer = stage.render({ elapsed, localT, progress: p, framing: shot.framing });
      ctx.drawImage(layer, 0, 0, WIDTH, HEIGHT);
    } catch (err) {
      console.warn("[3D Stage] 프레임 렌더 실패:", err);
    }
  }

  // 컷이 바뀔 때 카메라가 받는 짧은 임팩트
  const kick = cutKick(localT);

  // 컷마다 프레이밍이 다르다: 전체 → 파트 확대 → 디테일
  const zoom =
    (shot.framing === 1 ? 1.34 - 0.12 * move : shot.framing === 2 ? 1.12 - 0.08 * move : 0.97 + 0.09 * move) +
    kick * 0.06;
  const focusX = shot.framing === 0 ? WIDTH / 2 : shot.focusX;
  const focusY = shot.framing === 0 ? HEIGHT * 0.52 : shot.focusY;
  const dir = shot.seed % 2 === 0 ? 1 : -1;

  // 휙 지나가는 컷 전환
  const whipDur = Math.min(0.2, span * 0.35);
  const whipping = shot.whip && localT < whipDur;
  const whipT = whipping ? whipEase(localT / whipDur) : 1;
  const whipShift = whipping ? dir * (1 - whipT) * WIDTH * 1.15 : 0;

  ctx.save();
  ctx.translate(WIDTH / 2 + whipShift, HEIGHT / 2);
  ctx.scale(zoom, zoom);
  if (shot.framing === 2) {
    ctx.rotate(((dir * 0.7 - move * 0.7) * Math.PI) / 180);
  }
  ctx.translate(-focusX + Math.sin(elapsed * 1.4) * 3, -focusY + Math.cos(elapsed * 1.1) * 2);
  drawDiagram(ctx, shot.kind, localT + shot.start, accent, shot.labels);
  ctx.restore();

  // 가장자리 소프트 마스크 + 비네트
  const vignette = ctx.createRadialGradient(
    WIDTH / 2,
    HEIGHT * 0.46,
    HEIGHT * 0.2,
    WIDTH / 2,
    HEIGHT * 0.46,
    HEIGHT * 0.82
  );
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, "rgba(0, 0, 0, 0.66)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // 떠다니는 입자
  for (const mote of dust) {
    mote.y -= mote.speed;
    mote.x += Math.sin(elapsed * 0.8 + mote.drift) * 0.2;
    if (mote.y < -10) {
      mote.y = HEIGHT + 10;
      mote.x = Math.random() * WIDTH;
    }
    ctx.globalAlpha = mote.alpha;
    ctx.fillStyle = "#dbeafe";
    ctx.beginPath();
    ctx.arc(mote.x, mote.y, mote.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 자막 가독성 스크림
  const topScrim = ctx.createLinearGradient(0, 0, 0, HEIGHT * 0.36);
  topScrim.addColorStop(0, "rgba(0, 0, 0, 0.72)");
  topScrim.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, WIDTH, HEIGHT * 0.36);

  const bottomScrim = ctx.createLinearGradient(0, HEIGHT * 0.52, 0, HEIGHT);
  bottomScrim.addColorStop(0, "rgba(0, 0, 0, 0)");
  bottomScrim.addColorStop(1, "rgba(0, 0, 0, 0.82)");
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, HEIGHT * 0.52, WIDTH, HEIGHT * 0.48);

  if (grain) {
    ctx.save();
    ctx.globalAlpha = theme.grainAlpha;
    ctx.globalCompositeOperation = "overlay";
    ctx.translate(-((frame * 37) % 256), -((frame * 61) % 256));
    ctx.fillStyle = grain;
    ctx.fillRect(0, 0, WIDTH + 256, HEIGHT + 256);
    ctx.restore();
  }

  // 타이틀 인트로: 2초만 상단에 머물다 사라지고 그 자리를 헤드라인이 이어받는다
  const intro = titleIntro(elapsed / 0.9);
  const titleOut = clamp((2.2 - elapsed) / 0.4, 0, 1);
  if (intro * titleOut > 0.004) {
    ctx.save();
    ctx.globalAlpha = intro * titleOut;
    ctx.translate(0, (1 - intro) * -34 - (1 - titleOut) * 16);
    drawTitle(ctx, title, accent);
    ctx.restore();
  }

  // 상단 헤드라인 (문장마다 바뀌는 핵심어·수치)
  const beatT = Math.max(0, elapsed - shot.sentenceStart);
  drawHeadline(ctx, shot.headline, accent, beatT);

  // 본문 자막: 두어 마디씩 끊어 화면 중앙에 크게 (컷이 바뀌어도 문장 흐름은 유지)
  const sentenceSpan = Math.max(0.5, shot.sentenceEnd - shot.sentenceStart);
  const chunk = activeChunk(shot.text, Math.max(0, elapsed - shot.sentenceStart), sentenceSpan);
  const captionSize = 56;
  ctx.font = `800 ${captionSize}px ${FONT_STACK}`;
  const captionLines = wrapText(ctx, chunk.text, WIDTH - 120, 2);
  const lineH = captionSize * 1.24;
  const centerY = HEIGHT * 0.62;
  const firstBaseline = centerY - ((captionLines.length - 1) * lineH) / 2;

  // 덩어리가 바뀔 때 툭 튀어오르는 팝 애니메이션
  const pop = captionPop(chunk.localT / Math.min(0.3, sentenceSpan * 0.4));
  const captionAlpha = captionFade(chunk.localT / 0.16);
  ctx.save();
  ctx.globalAlpha = captionAlpha;
  ctx.translate(WIDTH / 2, centerY);
  ctx.scale(pop, pop);
  ctx.translate(-WIDTH / 2, -centerY);
  captionLines.forEach((line, i) => {
    drawOutlinedText(ctx, line, WIDTH / 2, firstBaseline + i * lineH, captionSize, "#ffffff");
  });
  ctx.restore();

  // 인트로/아웃트로 페이드
  const fade = Math.min(clamp(elapsed / 0.6, 0, 1), clamp((duration - elapsed) / 0.8, 0, 1));
  const blackAlpha = 1 - fade;
  if (blackAlpha > 0.001) {
    ctx.fillStyle = `rgba(0, 0, 0, ${blackAlpha})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }
}

// --- 오디오 폴백 -------------------------------------------------------------

function createAmbientAudioStream(audioCtx: AudioContext, durationSec: number): MediaStream {
  const dest = audioCtx.createMediaStreamDestination();

  const filter = audioCtx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 900;
  filter.Q.value = 0.6;
  filter.connect(dest);

  const master = audioCtx.createGain();
  master.gain.setValueAtTime(0, audioCtx.currentTime);
  master.gain.linearRampToValueAtTime(0.16, audioCtx.currentTime + 1.6);
  master.gain.setTargetAtTime(0, audioCtx.currentTime + Math.max(2, durationSec - 1.6), 0.6);
  master.connect(filter);

  [55, 82.5].forEach((freq, i) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.value = i === 0 ? 0.5 : 0.22;
    osc.connect(gain);
    gain.connect(master);
    osc.start();
    osc.stop(audioCtx.currentTime + durationSec);
  });

  const pad = audioCtx.createOscillator();
  const padGain = audioCtx.createGain();
  const lfo = audioCtx.createOscillator();
  const lfoGain = audioCtx.createGain();
  pad.type = "triangle";
  pad.frequency.value = 220;
  padGain.gain.value = 0.18;
  lfo.frequency.value = 0.16;
  lfoGain.gain.value = 0.08;
  lfo.connect(lfoGain);
  lfoGain.connect(padGain.gain);
  pad.connect(padGain);
  padGain.connect(master);
  pad.start();
  lfo.start();
  pad.stop(audioCtx.currentTime + durationSec);
  lfo.stop(audioCtx.currentTime + durationSec);

  return dest.stream;
}

// --- 메인 렌더 ---------------------------------------------------------------

export async function renderBrowserVideo({
  title,
  script,
  category,
  durationSec,
  topicHints,
  onProgress,
}: BrowserVideoOptions): Promise<BrowserVideoResult> {
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") {
    throw new Error(
      "이 브라우저는 영상 녹화를 지원하지 않습니다. Chrome 또는 Edge 브라우저를 사용해주세요."
    );
  }

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx || typeof canvas.captureStream !== "function") {
    throw new Error("영상 캔버스를 초기화할 수 없습니다.");
  }

  // MP4 우선 (Chrome 130+/Safari), 미지원 브라우저만 WebM 폴백
  const mimeType =
    [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4;codecs=avc1",
      "video/mp4",
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ].find((type) => MediaRecorder.isTypeSupported(type)) || "video/webm";

  const sentences = splitSentences(script);
  // 15~30초: 앞 문장부터 채우고, 30초를 넘길 문장은 단어 경계에서 자른다
  const segments = fitSegments(
    sentences.length > 0 ? sentences : [title],
    MAX_VIDEO_SECONDS - 4
  );

  // 영상 전체가 같은 주제의 다이어그램·팔레트로 이어진다 (책임: 제목 > 세부 분야 > 문장)
  const hints = `${title} ${topicHints ?? ""}`.trim();
  const theme = resolveTopicTheme(hints, segments.join(" "), category);
  const primaryKind: DiagramKind = theme.kind ?? pickDiagramForTopic(hints, segments.join(" "));
  // 대본에서 뽑은 수치·전문 용어를 콜아웃과 자막 하이라이트로 재사용한다
  const terms = extractTopicTerms(`${title} ${segments.join(" ")}`);
  const labelsFor = (index: number): string[] => {
    if (terms.length === 0) return [];
    // 0번 슬롯은 다이어그램 고유 부품명을 유지하고, 나머지는 컷마다 다른 주제 용어를 쓴다
    return ["", ...Array.from({ length: 3 }, (_, k) => terms[(index + k) % terms.length])];
  };

  // --- three.js 3D 스테이지 (동적 로드, 실패하면 2D만으로 렌더) ---
  let stage: MotionStage | null = null;
  try {
    const { MotionStage: Stage } = await import("./motion-stage");
    stage = Stage.create(WIDTH, HEIGHT, theme.palette.accent);
  } catch (err) {
    console.warn("[3D Stage] 사용할 수 없어 2D 렌더로 진행합니다:", err);
  }

  // --- 나레이션 + BGM ---
  let audioEngine: VideoAudio | null = null;
  let timeline: TimelineItem[] = [];
  let duration = clamp(Math.round(durationSec), MIN_VIDEO_SECONDS, MAX_VIDEO_SECONDS);
  let ttsOk = false;

  try {
    audioEngine = new VideoAudio();
    timeline = await audioEngine.prepare(segments);
    duration = clamp(Math.ceil(audioEngine.total + 0.6), MIN_VIDEO_SECONDS, MAX_VIDEO_SECONDS);
    // BGM이 영상 끝까지 이어지도록 길이를 맞춘다
    audioEngine.setDuration(duration);
    ttsOk = true;
  } catch (ttsErr) {
    console.warn("[TTS] TTS 실패, 앰비언트 사운드만 사용합니다:", ttsErr);
    duration = clamp(
      Math.ceil(segments.reduce((sum, s) => sum + estimateSpeechSeconds(s), 0) + 1.5),
      MIN_VIDEO_SECONDS,
      MAX_VIDEO_SECONDS
    );
    if (audioEngine) {
      try {
        audioEngine.close();
      } catch {}
      audioEngine = null;
    }
  }

  // --- 컷 단위 장면 타임라인 ---
  const shots: Shot[] = [];
  let cutSeq = 0;

  const pushCuts = (from: number, to: number, text: string) => {
    const kind = primaryKind;
    const style = DIAGRAM_STYLES[kind];
    const headline = pickHeadline(text, terms);
    const len = Math.max(0.55, to - from);
    // 컷 개수를 BGM 비트(96BPM) 배수에 맞춰 끊는다 — huashu-motion의 비트 그리드 방식
    const cuts = Math.max(1, Math.round(len / snapToBeat(CUT_SECONDS)));

    for (let c = 0; c < cuts; c++) {
      const start = from + (len * c) / cuts;
      const end = c === cuts - 1 ? to : from + (len * (c + 1)) / cuts;
      shots.push({
        start,
        end,
        sentenceStart: from,
        sentenceEnd: to,
        text,
        kind,
        framing: cutSeq % 3,
        seed: cutSeq * 7 + 3,
        focusX: style.focus[0] + ((cutSeq % 2 === 0 ? 1 : -1) * 40),
        focusY: style.focus[1] + ((cutSeq % 3) - 1) * 30,
        whip: cutSeq > 0 && cutSeq % 4 === 3,
        labels: labelsFor(cutSeq),
        headline,
      });
      cutSeq += 1;
    }
  };

  if (timeline.length > 0) {
    timeline.forEach((item) => pushCuts(item.start, item.end, item.text));
  } else {
    const step = duration / segments.length;
    segments.forEach((text, i) => pushCuts(step * i, step * (i + 1), text));
  }

  for (let i = 0; i < shots.length - 1; i++) {
    if (shots[i].end < shots[i + 1].start) shots[i].end = shots[i + 1].start;
  }
  if (shots.length > 0) {
    shots[0].start = 0;
    shots[shots.length - 1].end = duration;
  }

  // --- 스트림 ---
  const videoStream = canvas.captureStream(FPS);
  let combinedStream: MediaStream;

  if (audioEngine && ttsOk) {
    combinedStream = new MediaStream([
      ...videoStream.getVideoTracks(),
      ...audioEngine.stream.getAudioTracks(),
    ]);
  } else {
    combinedStream = videoStream;
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass) {
        const audioCtx = new AudioContextClass();
        if (audioCtx.state === "suspended") await audioCtx.resume();
              const audioStream = createAmbientAudioStream(audioCtx, duration);
        const audioTracks = audioStream.getAudioTracks();
        if (audioTracks.length > 0) {
          combinedStream = new MediaStream([...videoStream.getVideoTracks(), ...audioTracks]);
        }
      }
    } catch (audioErr) {
      console.warn("[Audio Synth Warning] 영상만 생성합니다:", audioErr);
    }
  }

  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 8_000_000,
    audioBitsPerSecond: 128_000,
  });

  const chunks: BlobPart[] = [];
  const recordingPromise = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onerror = () => reject(new Error("영상 인코딩 중 오류가 발생했습니다."));
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  const grain = createGrainPattern(ctx);
  const dust = initDust();

  const findShotIndex = (t: number): number => {
    for (let i = shots.length - 1; i >= 0; i--) {
      if (t >= shots[i].start) return i;
    }
    return 0;
  };

  const startedAt = performance.now();
  let frame = 0;

  // 탭이 가려져도 녹화를 멈추지 않는다.
  // MediaRecorder.pause()는 그 구간을 결과 파일에서 통째로 버려 21초 대본이 8초짜리
  // 영상으로 잘려 나오기 때문에, 대신 300ms 보조 타이머가 프레임을 계속 밀어준다.
  let watchdogId = 0;

  try {
    recorder.start(400);

    if (audioEngine && ttsOk) {
      await audioEngine.start();
    }

    await new Promise<void>((resolve, reject) => {
      let lastRenderAt = 0;

      const renderNextFrame = () => {
        if (recorder.state === "inactive") {
          reject(new Error("영상 인코딩이 중단되었습니다."));
          return;
        }
        lastRenderAt = performance.now();

        const elapsed = (performance.now() - startedAt) / 1000;

        renderFrame({
          ctx,
          shots,
          shotIndex: findShotIndex(elapsed),
          title,
          elapsed,
          duration,
          grain,
          dust,
          frame,
          stage,
          theme,
        });
        frame += 1;
        onProgress?.(Math.min(1, elapsed / duration));

        if (elapsed >= duration) {
          window.clearInterval(watchdogId);
          recorder.stop();
          resolve();
        } else {
          requestAnimationFrame(renderNextFrame);
        }
      };

      // rAF가 조여드는 상황(백그라운드 탭·GPU 지연)에서도 렌더가 멈추지 않게
      // 보조 타이머로 한 번 더 밀어준다
      watchdogId = window.setInterval(() => {
        if (recorder.state !== "inactive" && performance.now() - lastRenderAt > 400) {
          renderNextFrame();
        }
      }, 300);

      requestAnimationFrame(renderNextFrame);
    });

    const blob = await recordingPromise;
    if (blob.size === 0) {
      throw new Error("생성된 영상 데이터가 비어 있습니다.");
    }
    return { blob, durationSec: duration, themeLabel: theme.label };
  } finally {
    window.clearInterval(watchdogId);
    if (recorder.state !== "inactive") recorder.stop();
    combinedStream.getTracks().forEach((t) => t.stop());
    if (audioEngine) {
      try {
        audioEngine.close();
      } catch {}
    }
    try {
      stage?.dispose();
    } catch {}
  }
}
