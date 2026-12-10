import { NextRequest, NextResponse } from "next/server";
import { chatJson, isLlmConfigured } from "@/lib/llm";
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
- JSON만 출력한다. 설명 문장이나 코드펜스를 붙이지 않는다.
형식: {"topic":"...","title":"...","acts":[{"label":"후킹","title":"...","narration":"..."}, ... 5개]}`;

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function normalize(raw: unknown): PlanBody | null {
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

  if (acts.length < 5) return null;

  const topic = cleanText(obj.topic, 60) || cleanText(obj.title, 40);
  const title = cleanText(obj.title, 40) || topic;
  if (!topic) return null;

  return { topic, title, acts };
}

export async function POST(req: NextRequest) {
  if (!isLlmConfigured()) {
    return NextResponse.json({ error: "LLM 설정 없음" }, { status: 503, headers: CORS });
  }

  const body = await req.json().catch(() => ({}));
  const field = typeof body.field === "string" ? body.field : "";
  const seed = typeof body.seed === "string" ? body.seed.slice(0, 80).trim() : "";

  const fieldName = FIELD_HINT[field] ?? "공학 전반";
  const user = seed
    ? `분야: ${fieldName}\n주제: ${seed}\n이 주제로 5막 대본을 써 주세요.`
    : `분야: ${fieldName}\n아직 다루지 않은 흥미로운 실제 공학 주제를 하나 골라 5막 대본을 써 주세요.`;

  try {
    const raw = await chatJson<unknown>({
      system: SYSTEM,
      user,
      temperature: 0.85,
      maxTokens: 700,
      timeoutMs: 25_000,
      // The 550B default needs ~90s per plan; this model answers in ~7s, which
      // keeps the route inside the 60s Vercel limit.
      model: process.env.NVIDIA_STUDIO_MODEL || "nvidia/nemotron-3.5-bolt-e4b",
    });
    const plan = normalize(raw);
    if (!plan) {
      return NextResponse.json({ error: "대본 형식이 올바르지 않습니다" }, { status: 502, headers: CORS });
    }
    return NextResponse.json({ ok: true, plan }, { headers: CORS });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "알 수 없는 오류";
    logger.warn("[StudioPlan] LLM 실패: " + reason, error);
    return NextResponse.json({ error: "대본 생성 실패" }, { status: 502, headers: CORS });
  }
}
