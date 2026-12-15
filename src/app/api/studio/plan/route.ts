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
//
// 주제 선택은 이 사이트가 원래 쓰던 방식(script-generator-llm.ts)과 같다.
// 고정 목록을 쓰지 않고, 이 사이트의 대본 모델(NVIDIA_LLM_MODEL, 기본 nemotron-3-ultra)이
// 분야 설명을 읽고 새 주제를 직접 고른다. 매 요청마다 다른 탐색 방향과 최근 주제
// 목록(avoid)을 넘겨, 여러 사람이 같은 순간에 눌러도 주제가 겹치지 않게 한다.

const FIELD_INFO: Record<string, { name: string; description: string }> = {
  mech: {
    name: "기계·자동차",
    description: "4행정 엔진, 터보차저, 변속기, 차동장치, 브레이크·서스펜션, 베어링, 유공압, 정밀 감속기",
  },
  aero: {
    name: "항공우주",
    description: "제트 엔진(터보팬), 로켓 노즐, 날개·양력, 추진제, 재진입 열차폐, 위성 자세제어",
  },
  civil: {
    name: "토목·구조",
    description: "교량(현수교·사장교·아치교), 터널, 댐, 지반·기초, 고층 빌딩 구조, 내진 설계",
  },
  energy: {
    name: "에너지·발전",
    description: "배터리, 연료전지, 태양광, 원자로, 증기·가스터빈, 전력망, 송전, 수소 생산",
  },
  mfg: {
    name: "제조·소재",
    description: "주조, 단조, 용접, 열처리, 프레스 성형, 절삭·연삭, 적층 제조, 복합재, 표면 처리",
  },
  semi: {
    name: "반도체·전자",
    description: "MOSFET·트랜지스터, EUV 노광, 식각·증착, 패키징, HBM, 전력 반도체, 회로·전원 설계",
  },
  any: {
    name: "공학 전반",
    description: "기계, 항공우주, 토목, 에너지, 제조, 반도체를 가리지 않고 폭넓게",
  },
};

// 매 요청마다 다른 "탐색 방향"을 하나 골라, 같은 분야에서도 다른 결의 주제가 나오게 한다.
// 주제 목록이 아니라 관점 지시문이므로, 모델이 매번 새로운 주제를 만들 수 있다.
const ANGLES = [
  "실제 사고나 고장 사례 하나에서 출발한다",
  "설계 한계를 정하는 숫자 하나에서 출발한다",
  "일상 제품 속에 숨은 부품 하나에서 출발한다",
  "제조 공정의 미세한 결함 하나에서 출발한다",
  "오래된 설계가 최근에 바뀐 이유에서 출발한다",
  "현장 엔지니어가 자주 겪는 문제 하나에서 출발한다",
  "두 재료가 맞닿는 경계에서 생기는 현상에서 출발한다",
  "극한 조건(고온·고압·초저온·진공)의 거동에서 출발한다",
  "측정·검사 장비의 한계에서 출발한다",
  "정비·점검 중에 발견되는 현상에서 출발한다",
  "에너지가 새는 지점에서 출발한다",
  "소음이나 진동으로 드러나는 원인에서 출발한다",
  "수명을 결정하는 반복 하중에서 출발한다",
  "형상 하나가 바꾸는 유동이나 응력에서 출발한다",
  "인증 시험에서 떨어진 사례에서 출발한다",
  "고장 진단 신호를 읽는 원리에서 출발한다",
  "규모가 커질 때 갑자기 달라지는 현상에서 출발한다",
  "값싼 재료로 같은 성능을 내는 방법에서 출발한다",
];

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

/** 주 모델: 5~7초에 5막을 안정적으로 쓴다 (ultra-550b는 60초 넘게 걸려 502 원인이 됨) */
const PRIMARY_MODEL =
  process.env.NVIDIA_STUDIO_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b";
/** 주 모델이 형식을 어기거나 주제가 겹치면 새 탐색 방향으로 한 번 더 시도한다 */
const FALLBACK_MODEL = process.env.NVIDIA_STUDIO_FALLBACK_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b";

const SYSTEM = `당신은 한국어 공학 다큐멘터리 숏츠의 수석 작가입니다.
이번 요청의 분야에서 새 주제를 하나 직접 고르고, 그 주제로 5막 대본을 씁니다.

[주제 규칙]
1. topic은 당신이 고르는 좁고 구체적인 실제 공학 주제다. 특정 부품·공정·현상·수치 이름이 반드시 들어가야 한다.
2. 분야 전체를 훑는 넓은 주제(예: "반도체의 원리", "피로 균열")는 금지한다.
3. 사용자가 이미 다룬 주제로 주어지면 절대 반복하지 않는다.
4. topic은 30자 이내의 명사구로 쓴다. 번호·따옴표·이모지·분야 이름을 붙이지 않는다.
5. 주제가 정해지면 대본 전체가 그 주제 하나에서 벗어나지 않는다.

[대본 규칙]
6. 1막 후킹: 질문이나 역설로 시작한다.
7. 2막 한계: 운전 조건이 설계 범위를 넘는 순간을 보여준다.
8. 3막 파손: 예상 밖의 위치에서 생긴 고장이나 미스터리를 설명한다.
9. 4막 원인: 시험이나 실험으로 근본 원인을 밝힌다.
10. 5막 해결: 더 강한 재료가 아니라 형상과 하중 분배로 해결한다.
11. 모든 문장은 다큐 나레이션 말투(~입니다, ~합니다)로 쓴다.
12. 각 막 narration은 45~70자, 정확히 두 문장으로 쓴다.
13. 숫자와 단위를 최소 하나 넣는다(예: 8.5MPa, 12만 회, 480도).
14. 소재, 형상, 하중, 응력 같은 구체적인 공학 용어를 쓴다.
15. 제목(title)은 26자 이내, 막 라벨(label)은 12자 이내다.
16. acts는 정확히 5개다. 막을 빠뜨리지 않는다.
17. JSON만 출력한다. 설명 문장이나 코드펜스를 붙이지 않는다.

형식: {"topic":"...","title":"...","acts":[{"label":"후킹","title":"...","narration":"..."}, ... 정확히 5개]}`;

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function topicKey(value: string): string {
  return value.replace(/\s+/g, "").toLowerCase();
}

function normalize(raw: unknown, fallbackTopic: string): PlanBody | null {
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

  const title = cleanText(obj.title, 40);
  const topic = cleanText(obj.topic, 60) || title || fallbackTopic;
  if (!topic) return null;

  return { topic, title: title || topic, acts };
}

/** 이미 다룬 주제와 겹치는지 본다 (문자열 포함 관계까지) */
function repeats(topic: string, avoid: string[]): boolean {
  const t = topicKey(topic);
  return avoid.some((a) => {
    const k = topicKey(a);
    return k.length > 0 && (k === t || k.includes(t) || t.includes(k));
  });
}

function buildUser(fieldKey: string, angle: string, avoid: string[]): string {
  const info = FIELD_INFO[fieldKey] ?? FIELD_INFO.any;
  const lines = [
    `분야: ${info.name}`,
    `분야 설명: ${info.description}`,
    `길이: 55초, 5막`,
    `탐색 방향: ${angle}`,
    "",
    "주제: 아직 없음. 위 분야에서 시청자가 \"왜 그런지 몰랐던\" 구체적인 주제를 하나 새로 골라 topic에 적고, 그 주제로 5막 대본을 써라.",
  ];
  if (avoid.length > 0) {
    lines.push("");
    lines.push(`이미 다룬 주제이므로 절대 반복하지 마라: ${avoid.join(" / ")}`);
  }
  return lines.join("\n");
}

function randomAngle(): string {
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return ANGLES[buf[0] % ANGLES.length];
  }
  return ANGLES[Math.floor(Math.random() * ANGLES.length)];
}

export async function POST(req: NextRequest) {
  if (!isLlmConfigured()) {
    return NextResponse.json({ error: "LLM 설정 없음" }, { status: 503, headers: CORS });
  }

  const body: Record<string, unknown> = await req.json().catch(() => ({}));
  const field = typeof body.field === "string" ? body.field : "";
  const asked = typeof body.seed === "string" ? body.seed.slice(0, 80).trim() : "";
  const rawAvoid: unknown[] = Array.isArray(body.avoid) ? body.avoid : [];
  const avoid = rawAvoid
    .filter((t): t is string => typeof t === "string")
    .map((t) => t.replace(/\s+/g, " ").trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 24);

  // 시도할 때마다 탐색 방향을 새로 뽑아 주제가 겹치지 않게 한다
  const buildPrompt = () =>
    asked
      ? `${buildUser(field, randomAngle(), [])}\n\n대신 이 주제로 써라: ${asked}`
      : buildUser(field, randomAngle(), avoid);

  const ask = (model: string, prompt: string, timeoutMs: number, maxTokens: number) =>
    chatJson<unknown>({
      system: SYSTEM,
      user: prompt,
      temperature: 0.85 + Math.random() * 0.15,
      maxTokens,
      timeoutMs,
      attempts: 1,
      model,
    });

  try {
    let plan: PlanBody | null = null;

    try {
      // 모델이 분야 설명을 읽고 주제를 직접 고르고 5막을 쓴다
      const raw = await ask(PRIMARY_MODEL, buildPrompt(), 25_000, 1600);
      const picked = normalize(raw, asked);
      if (picked && (asked !== "" || !repeats(picked.topic, avoid))) {
        plan = picked;
      } else if (picked) {
        logger.warn("[StudioPlan] 주제 반복 감지: " + picked.topic);
      }
    } catch (primaryError) {
      const primaryReason = primaryError instanceof Error ? primaryError.message : "알 수 없는 오류";
      logger.warn("[StudioPlan] 주 모델 실패, 대체 모델로 재시도: " + primaryReason, primaryError);
    }

    // 주 모델이 없거나 형식을 어겼거나 주제가 겹쳤으면 빠른 모델로 한 번 더 시도한다
    if (!plan) {
      try {
        const raw = await ask(FALLBACK_MODEL, buildPrompt(), 14_000, 1400);
        const picked = normalize(raw, asked);
        if (picked && (asked !== "" || !repeats(picked.topic, avoid))) plan = picked;
      } catch (fallbackError) {
        const reason = fallbackError instanceof Error ? fallbackError.message : "알 수 없는 오류";
        logger.warn("[StudioPlan] 대체 모델 실패: " + reason, fallbackError);
      }
    }

    if (!plan) {
      return NextResponse.json({ error: "대본 생성 실패" }, { status: 502, headers: CORS });
    }
    return NextResponse.json({ ok: true, plan }, { headers: CORS });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "알 수 없는 오류";
    logger.warn("[StudioPlan] LLM 실패: " + reason, error);
    return NextResponse.json({ error: "대본 생성 실패" }, { status: 502, headers: CORS });
  }
}
