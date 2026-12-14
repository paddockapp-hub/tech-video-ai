import { NextRequest, NextResponse } from "next/server";
import { chatJson, isLlmConfigured } from "@/lib/llm";
import { pickTopicSeed } from "@/lib/topic-pool";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";
export const maxDuration = 60;

// Lovable 앱(다른 출처)도 같은 대본 API를 쓸 수 있게 한다.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

// 로그인 없이 쓰는 무상태 대본 생성기.
// 스튜디오(/studio)의 "AI로 새 영상 만들기"가 이 엔드포인트를 먼저 부른다.
// NVIDIA_API_KEY 하나면 Vercel/로컬 어디서나 동작하고, 키가 없거나 실패하면
// 502를 돌려주어 클라이언트가 한국어 템플릿 대본으로 폴백하게 한다.
//
// 주제는 이 사이트가 원래 쓰던 대본 모델(NVIDIA_LLM_MODEL, 기본 nemotron-3-ultra)이
// 쓴다. 대신 요청마다 topic-pool 에서 다른 씨앗을 골라 넣어, 여러 사람이 같은
// 순간에 눌러도 같은 주제가 나오지 않는다.

const FIELD_HINT: Record<string, string> = {
  mech: "기계·자동차",
  aero: "항공우주",
  civil: "토목·구조",
  energy: "에너지·발전",
  mfg: "제조·소재",
  semi: "반도체·전자",
};

interface PlanAct {
  label: string;
  title: string;
  narration: string;
}

interface PlanBody {
  topic: string;
  title: string;
  acts: PlanAct[];
}

/** 이 사이트가 원래 주제·대본에 쓰던 모델 (llm.ts 기본값과 같다) */
const PRIMARY_MODEL =
  process.env.NVIDIA_STUDIO_MODEL || process.env.NVIDIA_LLM_MODEL || "nvidia/nemotron-3-ultra-550b-a55b";
/** 주 모델이 문 닫았을 때만 쓰는 빠른 대체 모델 (~8초) */
const FALLBACK_MODEL = process.env.NVIDIA_STUDIO_FALLBACK_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b";

const SYSTEM = `당신은 한국어 공학 다큐멘터리 숏츠의 대본 작가입니다.
하나의 실제 공학 사건이나 원리를 5막 구조로 씁니다.
1막 후킹: 질문이나 역설로 시작한다.
2막 한계: 운전 조건이 설계 범위를 넘는 순간을 보여준다.
3막 파손: 예상 밖의 위치에서 생긴 고장이나 미스터리를 설명한다.
4막 원인: 시험이나 실험으로 근본 원인을 밝힌다.
5막 해결: 더 강한 재료가 아니라 형상과 하중 분배로 해결한다.
규칙:
- 모든 문장은 다큐 나레이션 말투(~입니다, ~합니다)로 쓴다.
- 각 막 narration은 45~70자, 정확히 두 문장으로 쓴다.
- 숫자와 단위를 최소 하나 넣는다(예: 8.5MPa, 12만 회, 480도).
- 소재, 형상, 하중, 응력 같은 구체적인 공학 용어를 쓴다.
- 제목은 26자 이내, 라벨은 12자 이내.
- 요청에 적힌 주제 하나에서 벗어나지 않는다. topic 필드는 쓰지 않는다.
- JSON만 출력한다. 설명 문장이나 코드펜스를 붙이지 않는다.
형식: {"title":"...","acts":[{"label":"후킹","title":"...","narration":"..."}, ... 정확히 5개]}`;

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function normalize(raw: unknown, topic: string): PlanBody | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const actsRaw = Array.isArray(obj.acts) ? obj.acts : [];
  const acts: PlanAct[] = actsRaw
    .map((act) => {
      const row = (act ?? {}) as Record<string, unknown>;
      return {
        label: cleanText(row.label, 20),
        title: cleanText(row.title, 40),
        narration: cleanText(row.narration, 240),
      };
    })
    .filter((act) => act.narration.length > 10)
    .slice(0, 5);

  // 모델이 가끔 5막 중 하나를 빠뜨린다. 4막이면 렌더링이 가능하므로 살린다.
  if (acts.length < 4) return null;

  // 주제는 서버가 고른 씨앗(또는 사용자가 쓴 주제)을 그대로 쓴다.
  // 모델이 다른 주제를 적어도 주제 표시와 모티프 선택이 흔들리지 않는다.
  const cleanTopic = topic.replace(/\s+/g, " ").trim();
  if (!cleanTopic) return null;
  const title = cleanText(obj.title, 40) || cleanTopic;

  return { topic: cleanTopic, title, acts };
}

export async function POST(req: NextRequest) {
  if (!isLlmConfigured()) {
    return NextResponse.json({ error: "LLM 설정 없음" }, { status: 503, headers: CORS });
  }

  const body: Record<string, unknown> = await req.json().catch(() => ({}));
  const field = typeof body.field === "string" ? body.field : "";
  const seed = typeof body.seed === "string" ? body.seed.slice(0, 80).trim() : "";
  const rawAvoid: unknown[] = Array.isArray(body.avoid) ? body.avoid : [];
  const avoid = rawAvoid
    .filter((t): t is string => typeof t === "string")
    .map((t) => t.replace(/\s+/g, " ").trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 12);

  // 주제 엔트로피: 요청마다 서버가 다른 씨앗을 고른다 (최근 주제는 건너뛴다)
  const topic = seed || pickTopicSeed(field, avoid);
  const fieldName = FIELD_HINT[field] ?? "공학 전반";
  const avoidLine = avoid.length > 0 ? `\n이미 다룬 주제이므로 반복하지 마세요: ${avoid.join(" / ")}` : "";
  // 씨앗 주제를 모델이 다른 주제로 바꾸지 않게 못박는다
  // 씨앗 주제를 모델이 다른 주제로 바꾸지 않게 못박는다
  const user = `분야: ${fieldName}\n주제: ${topic}\n반드시 이 주제 하나만 다룹니다. 주제를 다른 것으로 바꾸거나 분야 전체로 넓히지 마세요.\n이 주제로 5막 대본을 써 주세요.${avoidLine}`;

  const ask = (model: string, timeoutMs: number, maxTokens: number) =>
    chatJson<unknown>({
      system: SYSTEM,
      user,
      temperature: 0.75 + Math.random() * 0.2,
      maxTokens,
      timeoutMs,
      attempts: 1,
      model,
    });

  try {
    let raw: unknown = null;
    let plan: PlanBody | null = null;

    try {
      // 이 사이트가 원래 쓰던 대본 모델로 5막을 쓴다
      raw = await ask(PRIMARY_MODEL, 40_000, 2000);
      plan = normalize(raw, topic);
    } catch (primaryError) {
      const primaryReason = primaryError instanceof Error ? primaryError.message : "알 수 없는 오류";
      logger.warn("[StudioPlan] 주 모델 실패, 대체 모델로 재시도: " + primaryReason, primaryError);
    }

    // 주 모델이 없거나 형식을 어겼으면 빠른 모델로 한 번 더 시도한다
    if (!plan) {
      raw = await ask(FALLBACK_MODEL, 14_000, 1400);
      plan = normalize(raw, topic);
    }

    if (!plan) {
      const preview = JSON.stringify(raw).slice(0, 240);
      logger.warn("[StudioPlan] 형식 오류: " + preview);
      return NextResponse.json({ error: "대본 형식이 올바르지 않습니다" }, { status: 502, headers: CORS });
    }
    return NextResponse.json({ ok: true, plan }, { headers: CORS });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "알 수 없는 오류";
    logger.warn("[StudioPlan] LLM 실패: " + reason, error);
    return NextResponse.json({ error: "대본 생성 실패" }, { status: 502, headers: CORS });
  }
}
