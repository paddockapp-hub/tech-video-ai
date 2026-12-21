// =============================================================================
// 내장 LLM 클라이언트 (NVIDIA NIM · OpenAI 호환 Chat Completions)
// -----------------------------------------------------------------------------
// 주제 생성과 대본 작성을 담당하는 생성형 모델 호출부.
//  · NVIDIA_API_KEY 하나로 동작한다 (TTS와 같은 키를 쓴다)
//  · 기본 모델은 nemotron-3-ultra. 추론(reasoning) 토큰이 켜져 있으면 응답이
//    40초 이상 걸리므로 chat_template_kwargs 로 thinking 을 끈 채 호출한다.
//  · 모델/엔드포인트는 환경변수로 교체 가능 (NVIDIA_LLM_MODEL, NVIDIA_LLM_ENDPOINT)
// =============================================================================

import { logger } from "@/lib/logger";

const DEFAULT_ENDPOINT = "https://integrate.api.nvidia.com/v1/chat/completions";
const DEFAULT_MODEL = "nvidia/nemotron-3-ultra-550b-a55b";

export function isLlmConfigured(): boolean {
  return Boolean(process.env.NVIDIA_API_KEY);
}

export interface ChatOptions {
  system: string;
  user: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  /** Overrides NVIDIA_LLM_MODEL for this call (a faster model for short jobs). */
  model?: string;
  /** 총 시도 횟수 (기본 2 = 원래 요청 + 1회 재시도). 시간 예산이 빠듯하면 1로 준다. */
  attempts?: number;
}

/**
 * 모델이 자주 틀리는 부분만 고친다.
 *  · `"narration:" "..."` 처럼 따옴표를 키 안쪽에 넣은 경우
 *  · 마지막 쉼표(`[1,2,]`), 줄바꿈이 섞인 키
 */
function repairJson(text: string): string {
  return text
    .replace(/\u201c|\u201d/g, '"')
    .replace(/\u2018|\u2019/g, "'")
    // 전각 콜론·쉼표
    .replace(/\uFF1A/g, ":")
    .replace(/\uFF0C/g, ",")
    // `"narration:" "..."` → `"narration": "..."`
    .replace(/"([A-Za-z_][\w-]*):"\s*(?=")/g, '"$1": ')
    // `"narration: "..."` → `"narration": "..."`
    .replace(/"([A-Za-z_][\w-]*):\s*(?=")/g, '"$1": ')
    // 키와 값 사이 콜론이 빠진 경우: `"label" "후킹"` → `"label": "후킹"`
    .replace(/"([A-Za-z_][\w-]*)"\s+(?=\s*["\[{])/g, '"$1": ')
    // 모델이 막 사이 `},{`를 빠뜨리고 같은 객체에 `"label"`을 다시 쓴 경우
    .replace(/,(?="label"\s*:)/g, "},{")
    // `"nar론":` 처럼 키 이름을 잘못 쓴 경우
    .replace(/"nar(?!ration)[^"]*"\s*:/g, '"narration":')
    .replace(/,\s*([}\]])/g, "$1");
}

/**
 * 출력 토큰 상한에 걸려 JSON이 중간에 잘린 경우, 완성된 막 객체만 꺼내 쓴다.
 * (topic/title + "label"·"title"·"narration"이 모두 닫힌 객체만 수집한다)
 */
function salvageTruncatedJson(body: string): unknown {
  const text = repairJson(body);
  const actsStart = text.indexOf('"acts"');
  if (actsStart === -1) return null;
  const header = text.slice(0, actsStart);
  const topic = header.match(/"topic"\s*:\s*"([^"]*)"/)?.[1];
  const title = header.match(/"title"\s*:\s*"([^"]*)"/)?.[1];
  const acts: { label: string; title: string; narration: string }[] = [];
  const actRe =
    /\{\s*"label"\s*:\s*"([^"]*)"\s*,\s*"title"\s*:\s*"([^"]*)"\s*,\s*"narration"\s*:\s*"([^"]*)"\s*\}/g;
  let m: RegExpExecArray | null;
  while ((m = actRe.exec(text)) !== null) {
    acts.push({ label: m[1], title: m[2], narration: m[3] });
  }
  if (acts.length === 0) return null;
  return { topic, title, acts };
}

/** 응답 텍스트에서 첫 JSON 객체만 뽑아낸다 (코드펜스·설명 문장·따옴표 오타 허용) */
export function extractJson(raw: string): unknown {
  const cleaned = raw.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  if (start === -1) throw new Error("LLM 응답에 JSON이 없습니다");
  const end = cleaned.lastIndexOf("}");
  // 잘린 응답은 마지막 } 뒤가 없어 end <= start가 될 수 있으니 끝까지 잘라 쓴다
  const body = end > start ? cleaned.slice(start, end + 1) : cleaned.slice(start);
  try {
    return JSON.parse(body);
  } catch {
    try {
      return JSON.parse(repairJson(body));
    } catch {
      const salvaged = salvageTruncatedJson(body);
      if (salvaged) {
        logger.warn("[LLM] 잘린 JSON에서 완성된 부분만 복구");
        return salvaged;
      }
      logger.warn("[LLM] JSON 파싱 실패 원문: " + body.slice(0, 500));
      throw new Error("LLM 응답 JSON 형식 오류");
    }
  }
}

interface ChatMessage {
  content?: string | null;
}

interface ChatChoice {
  message?: ChatMessage;
  finish_reason?: string;
}

interface ChatCompletion {
  choices?: ChatChoice[];
}

/**
 * 시스템/유저 프롬프트로 JSON을 받아온다.
 * 일시적 혼잡(429/5xx)·네트워크 오류는 한 번 재시도하고, 그 뒤에는 예외를 던진다.
 */
export async function chatJson<T>(opts: ChatOptions): Promise<T> {
  const key = process.env.NVIDIA_API_KEY;
  if (!key) throw new Error("LLM 설정 없음 (NVIDIA_API_KEY)");

  const endpoint = process.env.NVIDIA_LLM_ENDPOINT || DEFAULT_ENDPOINT;
  const model = opts.model || process.env.NVIDIA_LLM_MODEL || DEFAULT_MODEL;
  const timeoutMs = opts.timeoutMs ?? 45_000;

  const body = JSON.stringify({
    model,
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: opts.user },
    ],
    temperature: opts.temperature ?? 0.8,
    max_tokens: opts.maxTokens ?? 1200,
    // 추론 토큰을 끄면 같은 모델이 40초대 → 4초대로 응답한다
    chat_template_kwargs: { enable_thinking: false },
  });

  let lastError = "LLM 호출 실패";
  const attempts = Math.max(1, opts.attempts ?? 2);

  for (let attempt = 0; attempt < attempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body,
        signal: controller.signal,
      });

      if (res.ok) {
        const data = (await res.json()) as ChatCompletion;
        const content = data.choices?.[0]?.message?.content;
        if (!content) throw new Error("LLM이 빈 응답을 보냈습니다");
        return extractJson(content) as T;
      }

      const detail = await res.text().catch(() => "");
      lastError = `LLM 오류 ${res.status}`;
      logger.warn("[LLM] NVIDIA 오류 " + res.status + " " + detail.slice(0, 200));
      // 일시적 혼잡이 아니면 재시도하지 않는다
      if (res.status !== 429 && res.status < 500) break;
    } catch (error) {
      lastError = error instanceof Error ? error.message : "LLM 연결 실패";
      // 시간 초과는 다시 걸어도 같은 시간만 쓰므로 재시도하지 않는다 (429만 짧게 재시도)
      if (error instanceof Error && (error.name === "AbortError" || /aborted/i.test(error.message))) break;
    } finally {
      clearTimeout(timer);
    }
    if (attempt < attempts - 1) await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
  }

  throw new Error(lastError);
}
