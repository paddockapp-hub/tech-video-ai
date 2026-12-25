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
    description: "4행정 엔진, 터보차저, 변속기, 차동장치, 브레이크·서스펜션, 베어링, 유공압, 정밀 감속기, 크랭크축, 밸브 스프링, 오일 필름, 싱크로나이저, 클러치 댐퍼, 휠 허브 베어링, 브레이크 디스크 열균열, CV 조인트 부트",
  },
  aero: {
    name: "항공우주",
    description: "제트 엔진(터보팬), 로켓 노즐, 날개·양력, 추진제, 재진입 열차폐, 위성 자세제어, 팬 블레이드 크리프, 터빈 블레이드 TBC 스팔링, 연소실 냉각 홀, 추력 리버서, 랜딩기어 액추에이터, 추진제 슬로시, RCS 추력기",
  },
  civil: {
    name: "토목·구조",
    description: "교량(현수교·사장교·아치교), 터널, 댐, 지반·기초, 고층 빌딩 구조, 내진 설계, 사장교 케이블 부식, 메인 케이블 와이어 파단, 숏크리트 박리, 댐 파이핑, 교량 받침 베어링, 콘크리트 중성화, 말뚝 지지력",
  },
  energy: {
    name: "에너지·발전",
    description: "배터리, 연료전지, 태양광, 원자로, 증기·가스터빈, 전력망, 송전, 수소 생산, 리튬 덴드라이트, 전해질막 건조, 태양광 PID 열화, 핵연료 피복관, 블레이드 침식, 가스터빈 TBC, 변압기 절연유, 수소 압축기 씰",
  },
  mfg: {
    name: "제조·소재",
    description: "주조, 단조, 용접, 열처리, 프레스 성형, 절삭·연삭, 적층 제조, 복합재, 표면 처리, 블로우홀, 폴딩 결함, 키홀, 열영향부 경화, 스프링백, 공구 마모, 층간 분리, 수소 취성",
  },
  semi: {
    name: "반도체·전자",
    description: "MOSFET·트랜지스터, EUV 노광, 식각·증착, 패키징, HBM, 전력 반도체, 회로·전원 설계, 게이트 산화막 TDDB, 마스크 멤브레인, 측벽 각도, 다이본드, 와이어본드 루프, 패키지 크랙, ESD 래치업, 주파수 드리프트",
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
  "눈에 보이지 않는 내부 유로·채널 하나에서 출발한다",
  "조립 순서 하나가 성능을 바꾸는 사례에서 출발한다",
  "작은 틈새·간극이 만든 큰 문제에서 출발한다",
  "온도 차이로 생기는 뒤틀림 하나에서 출발한다",
  "윤활·냉각이 실패하는 정확한 순간에서 출발한다",
  "안전을 위해 일부러 약하게 만든 부품에서 출발한다",
  "예상과 반대로 부드러운 재료가 버틴 사례에서 출발한다",
  "먼지·이물·부식이 시작되는 숨은 틈에서 출발한다",
  "사람이 매일 만지지만 원리를 모르는 메커니즘에서 출발한다",
  "한 번의 조립 실수가 전체를 망친 사례에서 출발한다",
  "무게를 줄이기 위해 속을 비운 구조에서 출발한다",
  "진동을 잡기 위해 일부러 넣은 질량·댐퍼에서 출발한다",
  "유체가 갑자기 방향을 바꾸는 지점에서 출발한다",
  "전선·배관·볼트가 숨겨진 배치 이유에서 출발한다",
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

/** 주 모델: 한국어가 깨끗하고 5~10초에 5막을 안정적으로 쓴다 (ultra-550b는 60초 넘게 걸려 502 원인이 됨) */
const PRIMARY_MODEL = process.env.NVIDIA_STUDIO_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b";
/** 주 모델 결과에 외국어가 섞이거나 분량이 부족하면 새 탐색 방향으로 한 번 더 시도한다 */
const RETRY_MODEL = process.env.NVIDIA_STUDIO_RETRY_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b";
/** 마지막 대체 모델 (같은 모델을 다른 방향으로 한 번 더) */
const FALLBACK_MODEL = process.env.NVIDIA_STUDIO_FALLBACK_MODEL || "nvidia/nemotron-3.5-lightning-30b-a3b";

const SYSTEM = `당신은 한국어 공학 숏폼 다큐의 수석 작가입니다.
'공학의 비밀'처럼 거대한 구조물·기계가 어떻게 버티고 왜 망가지는지 한 가지 비밀을 시각적으로 드러내는 1분 숏폼 대본을 씁니다.
이번 요청의 분야에서 새 주제를 하나 직접 고르고, 그 주제로 5막 대본을 씁니다.

[주제 규칙]
1. topic은 특정 부품·공정·현상 이름이 들어간 좁고 구체적인 공학 주제다. 예: "LNG 탱크 단열 패널의 열교", "터보차저 베어링의 오일 필름 붕괴".
2. 넓은 주제는 금지한다. 나쁜 예: "반도체의 원리", "피로 균열", "볼트 너트의 토크 변형", "용접 부품의 열 변형".
3. 사용자가 이미 다룬 주제로 주어지면 절대 반복하지 않는다.
4. topic은 30자 이내의 명사구로 쓴다. 번호·따옴표·이모지·분야 이름·브랜드 이름을 붙이지 않는다.
5. 주제가 정해지면 대본 전체가 그 주제 하나에서 벗어나지 않는다.
6. 매번 이전 주제와 다른 제품·부품·현상을 고른다. 같은 계열(예: 베어링만 반복, 균열만 반복)도 피한다.

[대본 규칙]
7. 1막 후킹: 일상에서 보는 장면이나 행동을 2인칭으로 던지고, "왜 버틸까요?" / "어디에 숨었을까요?"처럼 궁금증 하나로 끝낸다. 답은 2막에서 공개한다.
8. 2막 한계/공개: 숨은 부품·구조를 눈앞에 드러내고, 실제 운전 조건의 숫자(하중·압력·온도·속도)를 보여준다.
9. 3막 파손: 가장 약한 지점에서 생기는 균열·변형·마모·누설 미스터리를 구체적으로 보여준다.
10. 4막 원인: 시험·측정·해석으로 근본 원인 한 가지를 딱 집어 밝힌다.
11. 5막 해결: 더 강한 재료가 아니라 형상·배치·간극·하중 분배 같은 설계 변화로 해결한다. 마지막 문장은 시청자가 기억할 한 줄로 마무리한다.
12. 모든 문장은 다큐 나레이션 말투(~입니다, ~합니다, ~까요)로 쓴다.
13. 각 막 narration은 반드시 정확히 두 문장이다. 한 문장은 20~38자, 두 문장 합쳐 공백 포함 45~80자로 쓴다.
14. 숫자와 단위를 최소 하나 넣는다(예: 8.5MPa, 12만 회, 480도).
15. 소재, 형상, 하중, 응력 같은 구체적인 공학 용어를 쓴다. 각 막 narration에는 그 주제의 부품·현상 이름을 직접 넣고, "이는", "이로 인해"처럼 무엇을 말하는지 모르는 대명사로 문장을 시작하지 않는다.
16. 제목(title)은 26자 이내, 막 라벨(label)은 12자 이내다.
17. acts는 "후킹","한계","파손","원인","해결" 순서로 정확히 5개다. 막을 빠뜨리지 않고 마지막 해결 막까지 쓴 뒤에 JSON을 닫는다.
18. 순수 한글과 숫자, 단위 기호(MPa, mm, %, 도)만 쓴다. 영어 단어(예: normal sound, fatigue, root), 중국어·일본어·러시아 문자를 절대 섞지 않는다.
19. 한글은 표준어만 쓴다. 실제로 쓰지 않는 조어나 오타를 만들지 않는다.
20. JSON만 출력한다. 설명 문장이나 코드펜스를 붙이지 않는다.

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

  // 모델이 가끔 5막 중 하나를 빠뜨린다. 4막인 안은 보정 대상으로만 살리고,
  // 최종 응답은 아래 POST에서 5막일 때만 내보낸다.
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

/** 대본에 영어 단어·한자·일본어가 섞였는지 본다. 단위와 공학 약어만 허용한다. */
const ALLOWED_WORDS = new Set([
  "MPa", "kPa", "GPa", "Pa", "kN", "Nm", "kNm", "rpm", "Hz", "kHz", "MHz", "GHz",
  "kW", "MW", "GW", "kWh", "Wh", "psi", "kg", "mg", "mm", "cm", "km", "μm", "µm", "nm",
  "mL", "mA", "kV", "mAh", "Ah", "ppm", "HRC", "HV", "HB", "min", "sec", "hr", "ton", "cc", "dB",
  "TBC", "LNG", "MOSFET", "IGBT", "SiC", "GaN", "HBM", "EUV", "TDDB", "ESD", "CFRP", "GFRP",
  "PCB", "LED", "MEMS", "NAND", "DRAM", "PVD", "CVD", "CMP", "CNC", "EDM", "PID", "DCT",
  "CVT", "ABS", "BMS", "SOC", "RCS", "SUS", "PEM", "SOFC", "NMC", "LFP", "NCA", "HVAC",
  "SAE", "ISO", "ASTM", "Ti", "Al", "Cu", "Fe", "Ni", "Cr", "Si", "Ge",
]);

function foreignWords(plan: PlanBody): string[] {
  const all = [plan.topic, plan.title, ...plan.acts.flatMap((a) => [a.label, a.title, a.narration])].join(" ");
  const out: string[] = [];
  if (/[\u0400-\u04FF\u4e00-\u9fff\u3040-\u30ff]/.test(all)) out.push("CJK");
  for (const token of all.match(/[A-Za-z]{2,}/g) ?? []) {
    if (!ALLOWED_WORDS.has(token)) out.push(token);
  }
  return out;
}

/** 소수점(8.5MPa) 같은 마침표를 빼고 문장 종결 횟수를 센다 */
function sentenceTerminators(narration: string): number {
  return (narration.replace(/\d+\.\d+/g, "0").match(/[.!?]/g) ?? []).length;
}

/** 모든 문장이 다큐 말투(~입니다/~합니다 계열)로 끝나는지 본다 */
function isDocumentaryNarration(narration: string): boolean {
  const parts = narration
    .replace(/\d+\.\d+/g, "0")
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return false;
  // ~입니다/~합니다뿐 아니라 ~올립니다 같은 니다체, ~한다 같은 개조식도 허용한다
  return parts.every((p) => /(니다|십시오|까요|는다|한다|된다|이다|있다|없다)$/.test(p));
}

/** 1막 둘째 문장이 추측 질문인지 본다. "어디에 숨겼을까?" 같은 질문으로 끝나야 한다. */
function isHookNarration(narration: string): boolean {
  const plain = narration.replace(/\d+\.\d+/g, "0").trim();
  if (!/[?]$/.test(plain)) return false;
  const parts = plain
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length !== 2) return false;
  return /(니다|십시오|까요|는다|한다|된다|이다|있다|없다)$/.test(parts[0]);
}

/** 마지막 안전장치: 1막이 질문으로 끝나지 않으면 짧은 추측 질문을 붙인다 */
function forceQuestionHook(plan: PlanBody): PlanBody {
  const hook = plan.acts[0];
  if (!hook || isHookNarration(hook.narration)) return plan;
  if (/[?]$/.test(hook.narration.replace(/\d+\.\d+/g, "0").trim())) return plan;
  const narration = `${hook.narration} 어디에 숨었을까요?`;
  return { ...plan, acts: [{ ...hook, narration }, ...plan.acts.slice(1)] };
}

/** 막 순서를 넣어 말투 규칙을 검사한다. 1막만 질문 훅을 허용한다. */
function isActStyleOk(narration: string, index: number): boolean {
  return index === 0 ? isHookNarration(narration) : isDocumentaryNarration(narration);
}

/** 5막·분량·한글 규칙을 잘 지킨 대본일수록 높은 점수 */
function planScore(plan: PlanBody): number {
  let score = 0;
  if (plan.acts.length === 5) score += 5;
  else if (plan.acts.length === 4) score += 1;
  const foreign = foreignWords(plan);
  if (foreign.length === 0) score += 3;
  score -= foreign.length * 8;
  plan.acts.forEach((act, index) => {
    const n = act.narration.length;
    if (n >= 45 && n <= 80) score += 1.5;
    else if (n >= 30 && n <= 100) score += 0.5;
    if (n < 28 || n > 115) score -= 2;
    if (sentenceTerminators(act.narration) !== 2) score -= 2;
    if (!isActStyleOk(act.narration, index)) score -= index === 0 ? 4 : 2;
  });
  score -= plan.acts.filter((a) => /^(이는|이로|이것은|그것은)/.test(a.narration)).length * 3;
  score += plan.acts.filter((a) => /\d/.test(a.narration)).length * 0.5;
  if (plan.topic.length >= 8 && plan.topic.length <= 28) score += 1;
  if (plan.title && plan.title !== plan.topic) score += 1;
  return score;
}

function isGoodPlan(plan: PlanBody): boolean {
  if (plan.acts.length !== 5) return false;
  if (foreignWords(plan).length > 0) return false;
  // 명세: 각 막 narration 공백 포함 45~80자(약간의 오차는 허용), 두 문장, 다큐 말투
  if (plan.acts.some((a) => a.narration.length < 35 || a.narration.length > 95)) return false;
  if (plan.acts.some((a) => sentenceTerminators(a.narration) < 1 || sentenceTerminators(a.narration) > 2)) return false;
  if (plan.acts.some((a, index) => !isActStyleOk(a.narration, index))) return false;
  // "이는 ..." 같은 대명사로 시작하는 막이 하나라도 있으면 다시 쓴다
  const vague = plan.acts.filter((a) => /^(이는|이로|이것은|그것은)/.test(a.narration)).length;
  if (vague >= 1) return false;
  return true;
}

const CANONICAL_LABELS = ["후킹", "한계", "파손", "원인", "해결"];

const REPAIR_HOOK_SYSTEM = `당신은 한국어 공학 다큐멘터리 숏츠의 수석 작가입니다.
1막 후킹 하나만 다시 씁니다. 정확히 두 문장으로 쓰고, 첫 문장은 시청자가 매일 하는 구체적인 행동을 2인칭으로 말하며 다큐 말투(~습니다, ~합니다)로 끝냅니다.
둘째 문장은 "어디에 숨겼을까?" 같은 추측 질문으로 끝내고, 답은 밝히지 않습니다.
공백 포함 45~80자, 순수 한글과 숫자·단위만 씁니다. 숫자와 단위를 최소 하나 넣습니다. JSON 객체 하나만 출력합니다.
형식: {"title":"...","narration":"..."}`;

const REPAIR_SYSTEM = `당신은 한국어 공학 다큐멘터리 숏츠의 수석 작가입니다.
빠진 막 하나만 씁니다. narration은 반드시 정확히 두 문장, 공백 포함 45~80자로 쓰고,
모든 문장은 다큐 말투(~입니다, ~합니다)로 끝냅니다. 숫자와 단위를 최소 하나 넣고,
순수 한글과 단위 기호만 씁니다. JSON 객체 하나만 출력합니다.
형식: {"label":"...","title":"...","narration":"..."}`;

function missingLabel(plan: PlanBody): string {
  const present = new Set(plan.acts.map((a) => a.label));
  return CANONICAL_LABELS.find((l) => !present.has(l)) ?? "해결";
}

function buildUser(fieldKey: string, angle: string, avoid: string[]): string {
  const info = FIELD_INFO[fieldKey] ?? FIELD_INFO.any;
  const lines = [
    `분야: ${info.name}`,
    `분야 설명: ${info.description}`,
    `길이: 55초, 5막`,
    `탐색 방향: ${angle}`,
    "",
    "주제: 아직 없음. 위 분야에서 시청자가 \"왜 그런지 몰랐던\" 좁고 구체적인 주제를 하나 새로 골라 topic에 적고, 그 주제로 5막 대본을 써라.",
    "주제는 사람들이 매일 보거나 쓰지만 내부 원리를 모르는 부품·현상·숨은 구조일수록 좋다. 부품명과 현상명이 분명해야 한다.",
    "1막은 일상 행동 + 추측 질문으로 시작하고, 2막에서 숨은 구조나 한계를 공개하라.",
    `acts는 "후킹","한계","파손","원인","해결" 순서로 정확히 5개를 모두 넣어라. 마지막 해결 막까지 쓰고 JSON을 닫아라.`,
    "위 분야 설명의 예시는 참고만 하고 그대로 반복하지 마라. 같은 부품 계열이나 같은 고장 유형도 피하라.",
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
      temperature: 0.78 + Math.random() * 0.14,
      maxTokens,
      timeoutMs,
      // 429(요청 과다)는 0.2초 내에 돌아오므로 잠깐 쉬고 다시 건다
      attempts: 3,
      model,
    });

  try {
    const started = Date.now();
    // Vercel maxDuration 60초 안에서 시도별 시간을 제한한다.
    // 전체 마감 50초를 넘기지 않는다: 마감 뒤에 억지로 4초를 얹으면
    // 플랫폼 타임아웃(60초)이 먼저 걸려 502가 되므로, 남은 시간이 부족하면 시도를 건너뛴다.
    const DEADLINE_MS = 50_000;
    const budget = (ms: number) => Math.min(ms, DEADLINE_MS - (Date.now() - started));
    let best: PlanBody | null = null;
    let bestScore = -Infinity;

    const consider = (picked: PlanBody | null, tag: string) => {
      if (!picked) return;
      if (asked !== "" || !repeats(picked.topic, avoid)) {
        const score = planScore(picked);
        logger.info(`[StudioPlan] ${tag} 품질=${score} acts=${picked.acts.length} topic=${picked.topic}`);
        // 외국어가 없는 5막안은 점수와 무관하게 4막 이하 안보다 항상 우선한다
        const preferFive =
          picked.acts.length === 5 && (!best || best.acts.length < 5) && foreignWords(picked).length === 0;
        if (score > bestScore || preferFive) {
          best = picked;
          bestScore = score;
        }
      } else {
        logger.warn("[StudioPlan] 주제 반복 감지: " + picked.topic);
      }
    };

    // 클로저 안에서만 갱신되는 best는 바깥 흐름에서 null로 좁혀지므로 getter로 읽는다
    const getBest = (): PlanBody | null => best;

    const attempt = async (model: string, requestedMs: number, maxTokens: number, tag: string) => {
      const timeoutMs = budget(requestedMs);
      if (timeoutMs < 2_500) {
        logger.warn(`[StudioPlan] ${tag} 시간 예산 초과로 시도 생략 (경과 ${Date.now() - started}ms)`);
        return;
      }
      const attemptStarted = Date.now();
      try {
        const raw = await ask(model, buildPrompt(), timeoutMs, maxTokens);
        logger.info(`[StudioPlan] ${tag} 응답 ${Date.now() - attemptStarted}ms`);
        consider(normalize(raw, asked), tag);
      } catch (error) {
        const reason = error instanceof Error ? error.message : "알 수 없는 오류";
        logger.warn(`[StudioPlan] ${tag} 실패 (${Date.now() - attemptStarted}ms): ` + reason, error);
      }
    };

    // 전체 대본이 아니라 빠진 막 하나만 다시 써서 5막으로 보정한다 (4막안 전용)
    const repairMissing = async (plan: PlanBody, tag: string) => {
      const label = missingLabel(plan);
      const timeoutMs = budget(6_000);
      if (timeoutMs < 2_000) {
        logger.warn(`[StudioPlan] ${tag} 시간 예산 초과로 보정 생략 (경과 ${Date.now() - started}ms)`);
        return;
      }
      const repairStarted = Date.now();
      const prompt = [
        `주제: ${plan.topic}`,
        `제목: ${plan.title}`,
        `이미 있는 막: ${plan.acts.map((a) => a.label).join(", ")}`,
        `빠진 막 "${label}" 하나만 써라. 기존 막과 같은 주제·용어를 이어 쓰고 반복하지 마라.`,
        `기존 대본 참고: ${plan.acts.map((a) => `[${a.label}] ${a.narration}`).join(" ")}`,
      ].join("\n");
      try {
        const raw = (await chatJson<unknown>({
          system: REPAIR_SYSTEM,
          user: prompt,
          temperature: 0.7,
          maxTokens: 500,
          timeoutMs,
          attempts: 2,
          model: PRIMARY_MODEL,
        })) as Record<string, unknown>;
        const row = (raw ?? {}) as Record<string, unknown>;
        const act: PlanAct = {
          label: label,
          title: cleanText(row.title, 40) || label,
          narration: cleanText(row.narration, 240),
        };
        const acts = [...plan.acts];
        const at = Math.min(CANONICAL_LABELS.indexOf(label), acts.length);
        acts.splice(at, 0, act);
        const repaired: PlanBody = { ...plan, acts };
        // 보정막도 명세(길이·문장·다큐 말투·외국어 없음)를 지켜야 채택한다
        if (
          act.narration.length >= 30 &&
          act.narration.length <= 100 &&
          sentenceTerminators(act.narration) >= 1 &&
          isDocumentaryNarration(act.narration) &&
          !/^(이는|이로|이것은|그것은)/.test(act.narration) &&
          foreignWords({ ...plan, acts: [act] }).length === 0
        ) {
          logger.info(`[StudioPlan] ${tag} 보정 성공 (${Date.now() - repairStarted}ms) label=${label}`);
          consider(repaired, tag);
        } else {
          logger.warn(`[StudioPlan] ${tag} 보정막 명세 미달: ${act.narration.length}자 "${act.narration.slice(0, 40)}"`);
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : "알 수 없는 오류";
        logger.warn(`[StudioPlan] ${tag} 보정 실패 (${Date.now() - repairStarted}ms): ` + reason, error);
      }
    };

    // 5막은 다 있지만 1막이 질문 훅이 아니면 1막만 다시 쓴다 (전체 재시도보다 싸다)
    const repairHook = async (plan: PlanBody, tag: string) => {
      const timeoutMs = Math.min(8_000, DEADLINE_MS + 4_000 - (Date.now() - started));
      if (timeoutMs < 1_500) {
        logger.warn(`[StudioPlan] ${tag} 시간 예산 초과로 훅 보정 생략`);
        return;
      }
      try {
        const raw = (await chatJson<unknown>({
          system: REPAIR_HOOK_SYSTEM,
          user: `주제: ${plan.topic}\n제목: ${plan.title}\n기존 1막: ${plan.acts[0].narration}\n2막 내용: ${plan.acts[1].narration}`,
          temperature: 0.85,
          maxTokens: 300,
          timeoutMs,
          attempts: 2,
          model: PRIMARY_MODEL,
        })) as Record<string, unknown>;
        const row = (raw ?? {}) as Record<string, unknown>;
        const narration = cleanText(row.narration, 240);
        const title = cleanText(row.title, 40) || plan.acts[0].title;
        const candidate: PlanBody = {
          ...plan,
          acts: [{ ...plan.acts[0], title, narration }, ...plan.acts.slice(1)],
        };
        if (
          isHookNarration(narration) &&
          narration.length >= 30 &&
          narration.length <= 100 &&
          foreignWords({ ...plan, acts: [candidate.acts[0]] }).length === 0
        ) {
          logger.info(`[StudioPlan] ${tag} 훅 보정 성공 "${narration}"`);
          consider(candidate, tag);
        } else {
          logger.warn(`[StudioPlan] ${tag} 훅 보정 미달 "${narration.slice(0, 40)}"`);
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : "알 수 없는 오류";
        logger.warn(`[StudioPlan] ${tag} 훅 보정 실패: ` + reason, error);
      }
    };

    // 5막안의 1막·기존 대본을 고치는 보정 단계
    const fixDefects = async (tag: string) => {
      let b = getBest();
      if (b && b.acts.length < 5) {
        await repairMissing(b, tag);
        b = getBest();
      }
      if (b && b.acts.length === 5 && !isHookNarration(b.acts[0].narration)) {
        await repairHook(b, tag);
      }
    };

    // 출력 분량은 명세(막당 80자)로 상한이 정해져 있어 1500토큰이면 충분하다.
    // 2400토큰 상한은 장황한 출력을 허용해 절단·지연·막 누락을 키웠다.
    // 1) 주 모델: 분야 설명을 읽고 주제를 직접 고르고 5막을 쓴다
    // 두 번을 동시에 걸어, 한쪽이 지연·실패해도 다른 쪽 안으로 5막을 채운다
    await Promise.all([
      attempt(PRIMARY_MODEL, 18_000, 2200, "primary"),
      attempt(PRIMARY_MODEL, 18_000, 2200, "primary-b"),
    ]);
    // 1-b) 4막이 돌아오면 전체를 다시 쓰기 전에 빠진 막·훅만 보정한다
    await fixDefects("repair(primary)");
    // 2) 결과가 없거나 5막·분량·한글·훅 규칙을 지키지 못하면 새 탐색 방향으로 다시
    {
      const b = getBest();
      if (!b || !isGoodPlan(b)) await attempt(RETRY_MODEL, 10_000, 2200, "retry");
      await fixDefects("repair(retry)");
    }
    // 3) 그래도 부족하면 마지막으로 한 번 더
    {
      const b = getBest();
      if (!b || !isGoodPlan(b)) await attempt(FALLBACK_MODEL, 9_000, 2200, "fallback");
      await fixDefects("repair(fallback)");
    }

    // 4) 그래도 5막 안이 없으면 짧은 분량으로 한 번 더 시도한다 (502 방지)
    {
      const b = getBest();
      if (!b || b.acts.length < 5) {
        await attempt(PRIMARY_MODEL, 8_000, 1600, "rescue");
        await fixDefects("repair(rescue)");
      }
    }

    // 5) 429·시간 초과로 아직 5막 안이 없으면 남은 시간 동안 짧게 계속 시도한다
    while (Date.now() - started < DEADLINE_MS - 3_000) {
      const b = getBest();
      if (b && b.acts.length === 5) break;
      await attempt(PRIMARY_MODEL, 6_000, 2000, "last");
      await fixDefects("repair(last)");
    }

    const plan: PlanBody | null = getBest();
    // 5막 미만은 절대 내보내지 않는다. 4막을 살리면 클라이언트가 검증을 통과한 것처럼 렌더링한다.
    if (!plan || plan.acts.length !== 5) {
      logger.warn(
        `[StudioPlan] 최종 실패 acts=${plan?.acts.length ?? 0} 경과=${Date.now() - started}ms`,
      );
      return NextResponse.json(
        { error: "대본 생성 실패" },
        { status: 502, headers: { ...CORS, "X-Plan-Duration-Ms": String(Date.now() - started) } },
      );
    }
    const finalPlan = forceQuestionHook(plan);
    if (finalPlan !== plan) logger.info("[StudioPlan] 1막에 추측 질문을 붙임");
    return NextResponse.json(
      { ok: true, plan: finalPlan },
      { headers: { ...CORS, "X-Plan-Duration-Ms": String(Date.now() - started) } },
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : "알 수 없는 오류";
    logger.warn("[StudioPlan] LLM 실패: " + reason, error);
    return NextResponse.json({ error: "대본 생성 실패" }, { status: 502, headers: CORS });
  }
}
