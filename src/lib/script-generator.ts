import { getSubcategoryById } from "./categories";

export interface ScriptGenerationRequest {
  category: string;
  subcategory: string;
  customTopic?: string;
  targetDurationSec?: number; // 15~60 (권장 22)
}

export interface GeneratedScriptResult {
  title: string;
  hook: string;
  narrationScript: string;
  visualPlan: {
    secondRange: string;
    narrationPart: string;
    visualDescription: string;
    infographicElements: string;
  }[];
  wordCount: number;
  estimatedDurationSec: number;
}

export function generateScriptTemplate(
  req: ScriptGenerationRequest
): GeneratedScriptResult {
  const sub = getSubcategoryById(req.category, req.subcategory);
  const topic = req.customTopic || sub?.sampleTopics[0] || "핵심 작동 원리";
  const duration = req.targetDurationSec || 22;

  const hook =
    sub?.recommendedHooks[Math.floor(Math.random() * sub.recommendedHooks.length)] ||
    `${topic}, 과연 어떤 원리로 작동하는 걸까요?`;

  // 공학 카테고리일 때와 교육 카테고리일 때의 차별화 템플릿
  const isEngineering = req.category === "engineering";

  // 문장 수를 길이에 맞춰 늘린다 (22초≈4문장, 60초≈7문장)
  const sentenceCount = Math.min(7, Math.max(3, Math.round(duration / 8)));

  // 훅 → 정의 → 준비 → 공정 → 검증 → 마무리 순서로 이어지는 한 줄기 대본.
  // 특정 원리를 단정하지 않고 과정 구조로 설명해, 어떤 주제에도 어색하지 않다.
  const engineering = [
    `${topic}, 겉으로 보이는 결과는 한 번에 만들어지지 않습니다.`,
    `먼저 재료를 고릅니다. 같은 재료라도 두께와 순도에 따라 결과가 달라집니다.`,
    `다음은 형태를 잡는 단계입니다. 오차를 줄이는 정밀 가공이 품질을 결정합니다.`,
    `이어서 기능을 더합니다. 표면과 내부를 각각 다르게 처리해야 역할이 살아납니다.`,
    `마지막은 검사입니다. 기준을 통과하지 못한 것은 다시 앞 단계로 돌아갑니다.`,
    `이 과정이 한 번에 맞아떨어질 때, 우리가 아는 완성품이 됩니다.`,
  ];
  const education = [
    `${topic}, 공식만 외우면 왜 그런지가 보이지 않습니다.`,
    `먼저 조건을 정리합니다. 무엇이 변하고 무엇이 고정인지 나누는 것이 출발점입니다.`,
    `다음은 관계를 식으로 세우는 단계입니다. 두 값이 어떻게 함께 움직이는지 확인합니다.`,
    `그래프에서 기울기와 균형점을 찾으면, 답이 어디 있는지 보입니다.`,
    `정리한 조건을 다시 대입해, 결과가 왜 그렇게 나오는지 확인합니다.`,
    `이 순서를 한 번만 따라가면 어떤 문제에도 같은 방식으로 답할 수 있습니다.`,
  ];

  const body = isEngineering ? engineering : education;
  const sentences = [hook, ...body.slice(0, Math.max(2, sentenceCount - 1))];

  const narrationScript = sentences.join("\n");
  const stepCount = sentences.length;
  const secPerStep = Math.round(duration / stepCount);

  const visualPlan = sentences.map((st, i) => {
    const startSec = i * secPerStep;
    const endSec = Math.min(duration, (i + 1) * secPerStep);
    return {
      secondRange: `${startSec}s ~ ${endSec}s`,
      narrationPart: st,
      visualDescription: isEngineering
        ? `[클립 ${i + 1}] 3D 금속 메커니즘 분해도, 내부 단면 투시 (Cutaway), 작동 축 회전`
        : `[클립 ${i + 1}] 다크 배경의 네온 그래프 시각화, 핵심 수식 및 좌표계 강조 애니메이션`,
      infographicElements: isEngineering
        ? "유체 흐름 화살표(파란색/빨간색 벡터), 압력 게이지, 치수선 콜아웃"
        : "주요 등식 하이라이트 박스, 변화량(Δ) 화살표, 1등급 체크 포인트 뱃지",
    };
  });

  return {
    title: topic,
    hook,
    narrationScript,
    visualPlan,
    wordCount: narrationScript.replace(/\s+/g, "").length,
    estimatedDurationSec: duration,
  };
}

