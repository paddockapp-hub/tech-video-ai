// =============================================================================
// LLM 대본 파이프라인 (주제 생성 + 나레이션 대본 작성)
// -----------------------------------------------------------------------------
// 사용자가 주제를 비워 두면 모델이 그 분야의 새 주제를 스스로 고르고,
// 같은 호출에서 그 주제에 맞는 9:16 숏츠 나레이션을 쓴다.
//  · 렌더러는 줄바꿈 단위로 문장을 나누고 초당 약 5.4자로 발화하므로,
//    문장 수와 글자 수를 영상 길이(15~60초)에 맞춰 프롬프트로 고정한다.
//  · 모델이 형식을 어겨도 normalize 단계에서 문장/제목을 다듬는다.
// =============================================================================

import { getSubcategoryById, type CategorySubItem } from "./categories";
import { chatJson } from "./llm";

/** 렌더러와 동일한 발화 속도 (공백 제외 글자/초) */
const SPEECH_CHARS_PER_SEC = 5.4;

export interface ScriptPlanRequest {
  category: string;
  subcategory: string;
  /** 비어 있으면 모델이 새 주제를 고른다 */
  topic?: string;
  durationSec?: number;
  /** 이미 만든 주제들 — 반복을 피하기 위해 프롬프트에 넣는다 */
  avoid?: string[];
}

export interface ScriptPlan {
  title: string;
  script: string;
  source: "llm";
}

interface RawPlan {
  title?: unknown;
  script?: unknown;
}

/** 영상 길이에 맞는 문장 수 (4~7문장, 8초당 1문장) */
function sentenceCountFor(durationSec: number): number {
  return Math.min(7, Math.max(4, Math.round(durationSec / 8)));
}

function buildSystemPrompt(durationSec: number): string {
  const count = sentenceCountFor(durationSec);
  const totalChars = Math.round(durationSec * SPEECH_CHARS_PER_SEC - 3);
  const perSentence = Math.round(totalChars / count);

  return `너는 한국어 9:16 숏츠 채널의 수석 작가다. 공학·과학 주제를 "왜 그런지"가 보이게 설명한다.

[형식 규칙]
1. script는 정확히 ${count}문장. 문장마다 줄바꿈(\\n)으로 구분한다.
2. 문장 하나는 공백 포함 38~58자로 쓴다. 20자 안팎의 짧은 경구·구호형 문장은 금지.
3. 전체 분량은 공백 제외 ${totalChars}자 이상을 반드시 채운다. 부족하면 설명을 더 써서 늘린다.
4. 한 문장 안에 주어·동작·결과가 모두 들어가야 한다. 문장은 그 자체로 완결된 정보여야 한다.
5. 문장 순서: (1) 통념을 뒤집는 훅 (2) 대상이 하는 일 (3) 원리 1단계 (4) 원리 2단계 (5) 구체적 수치나 비교 (${count}번째) 결과 한 줄.
5. 화면에 자막으로 그대로 나간다. 눈으로 읽어도 이해되는 구어체로 쓴다.

[내용 규칙]
6. 모든 문장에 그 주제 고유의 부품명·현상·수치를 넣는다. 주제만 바꿔도 성립하는 문장은 쓰지 않는다.
7. 숫자는 아라비아 숫자와 단위로 쓴다. 예: 3,000도, 0.01mm, 40:1, 200배, 15%.
8. 금지어: "중요합니다", "살펴봅니다", "알아보겠습니다", "다양합니다", "많은 도움이 됩니다", "함께 알아볼까요".
9. 존댓말로 "-습니다 / -ㅂ니다"로 끝낸다. 감탄사·이모지·해시태그 금지.
10. 사실이 불확실한 고유명사(연도·인명·기업명)는 쓰지 않는다.

[title 규칙]
11. title은 대본 내용을 그대로 담은 명사구. 20자 이내. 이모지·따옴표·번호·마크다운 금지.

[길이 예시 — 반드시 이 정도 길이로 쓴다]
"코너를 돌 때 안쪽 바퀴와 바깥 바퀴는 같은 속도로 돌 수 없습니다." (35자)
"디퍼렌셜은 베벨기어 세 개를 맞물려 입력 회전을 좌우 두 갈래로 나누는 장치입니다." (44자)
20자짜리 문장을 쓰면 안 됩니다. 위 두 문장처럼 한 호흡에 정보를 다 담습니다.

[출력]
12. 설명 없이 JSON 하나만 출력한다: {"title":"...","script":"문장1\\n문장2\\n..."}`;
}

function buildUserPrompt(req: ScriptPlanRequest, sub: CategorySubItem | undefined, durationSec: number): string {
  const requested = req.topic?.trim();
  const avoid = (req.avoid ?? []).filter(Boolean).slice(0, 8);

  const lines = [
    `분야: ${sub?.name ?? req.subcategory}`,
    sub?.description ? `분야 설명: ${sub.description}` : "",
    sub?.targetAudience ? `시청자: ${sub.targetAudience}` : "",
    sub?.visualStyleGuide ? `화면 스타일: ${sub.visualStyleGuide}` : "",
    `길이: 약 ${durationSec}초`,
    "",
  ].filter(Boolean);

  if (requested) {
    lines.push(`주제: ${requested}`);
    lines.push("위 주제로 title과 script를 만들어라.");
  } else {
    lines.push(
      "주제: (아직 없음) 이 분야에서 시청자가 \"왜 그런지 몰랐던\" 구체적인 주제를 하나 새로 골라라."
    );
    lines.push(
      "부품·공정·수치가 드러나는 좁고 구체적인 주제여야 한다. 분야 전체를 훑는 넓은 주제는 금지."
    );
    if (avoid.length > 0) {
      lines.push("");
      lines.push(`이미 다룬 주제이므로 절대 반복하지 마라: ${avoid.join(" / ")}`);
    }
    lines.push("");
    lines.push("고른 주제로 title과 script를 만들어라.");
  }

  return lines.join("\n");
}

/** 제목 정리: 마크다운·이모지·따옴표·끝 구두점 제거 */
export function normalizeTitle(raw: string, fallback: string): string {
  const cleaned = String(raw ?? "")
    .replace(/```/g, "")
    .replace(/[*_`#]/g, "")
    .replace(/[\uD83C-\uDBFF][\uDC00-\uDFFF]/g, "")
    .replace(/[\u2600-\u27BF]/g, "")
    .replace(/[\uFE0F\u200D]/g, "")
    .replace(/^[\s"'“”‘’「」『』]+|[\s"'“”‘’「」『』]+$/g, "")
    .replace(/\s+/g, " ")
    .replace(/[.:;,!?]+$/g, "")
    .trim();

  if (!cleaned) return fallback;
  return cleaned.length > 40 ? cleaned.slice(0, 40).trim() : cleaned;
}

/** 문장 하나 정리: 목록 기호·인용부호 제거, 종결부호 보정, 과도한 길이 축약 */
function normalizeSentence(raw: string): string {
  let line = raw
    .replace(/^\s*(?:[-•·*●]|\d+[.)]|[①-⑳])\s*/, "")
    .replace(/[*_`]/g, "")
    .replace(/^[\s"'“”‘’「」]+|[\s"'“”‘’「」]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!line) return "";

  // 문장이 65자를 넘으면 어절 경계에서 자른다 (자막 한 줄 길이 유지)
  if (line.length > 65) {
    const cut = line.lastIndexOf(" ", 65);
    line = (cut > 30 ? line.slice(0, cut) : line.slice(0, 65)).trim();
  }

  if (!/[.!?]$/.test(line)) line += ".";
  return line;
}

/** 모델이 한 덩어리로 보냈을 때 문장 단위로 쪼갠다 */
function splitIntoSentences(text: string): string[] {
  const byLine = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parts = byLine.length >= 3 ? byLine : text.split(/(?<=[.!?])\s+/);

  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const sentence = normalizeSentence(part);
    if (!sentence || sentence.replace(/\s/g, "").length < 12) continue;
    const key = sentence.replace(/\s/g, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(sentence);
  }
  return out;
}

/** 모델 응답을 렌더러가 바로 쓸 수 있는 { title, script } 로 정리한다 */
export function normalizePlan(raw: RawPlan, req: ScriptPlanRequest, durationSec: number): ScriptPlan {
  const sub = getSubcategoryById(req.category, req.subcategory);
  const fallbackTitle = req.topic?.trim() || sub?.sampleTopics[0] || "핵심 원리";

  const title = normalizeTitle(typeof raw.title === "string" ? raw.title : "", fallbackTitle);
  const sentences = splitIntoSentences(typeof raw.script === "string" ? raw.script : "");

  if (sentences.length < 3) {
    throw new Error("LLM 대본 문장이 부족합니다");
  }

  // 길이에 맞춰 문장 수를 7개까지만 쓰고(넘치면 잘라낸다) 60초를 넘기지 않는다
  const maxCount = sentenceCountFor(durationSec) + 1;
  const picked: string[] = [];
  let chars = 0;
  const charLimit = durationSec * SPEECH_CHARS_PER_SEC - 3;

  for (const sentence of sentences.slice(0, maxCount)) {
    const next = chars + sentence.replace(/\s/g, "").length;
    if (picked.length >= 3 && next > charLimit) break;
    picked.push(sentence);
    chars = next;
  }

  return { title, script: picked.join("\n"), source: "llm" };
}

/** 주제(선택) + 대본을 LLM으로 생성한다. 실패하면 예외를 던져 호출부가 폴백한다. */
export async function generateScriptPlan(req: ScriptPlanRequest): Promise<ScriptPlan> {
  const durationSec = Math.min(60, Math.max(15, Math.round(req.durationSec ?? 45)));
  const sub = getSubcategoryById(req.category, req.subcategory);

  const raw = await chatJson<RawPlan>({
    system: buildSystemPrompt(durationSec),
    user: buildUserPrompt(req, sub, durationSec),
    temperature: 0.85,
    maxTokens: 1400,
  });

  return normalizePlan(raw, req, durationSec);
}
