import { getSubcategoryById } from "./categories";

export interface ScriptGenerationRequest {
  category: string;
  subcategory: string;
  customTopic?: string;
  targetDurationSec?: number; // 15~30 (권장 22)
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

  let sentences: string[] = [];

  // 15~30초 숏츠: 훅 + 3문장 (약 20~25초 분량)
  if (isEngineering) {
    sentences = [
      `${hook}`,
      `${topic}, 겉으로는 단순해 보이지만 내부는 정밀한 부품의 연속입니다.`,
      `동력이 들어오면 축과 기어가 맞물려 힘을 정확하게 전달합니다.`,
      `마찰열은 냉각 채널로 빠져나가, 작은 힘으로 거대한 하중을 제어합니다.`,
    ];
  } else {
    sentences = [
      `${hook}`,
      `${topic}, 공식만 외우면 절대 보이지 않는 핵심이 있습니다.`,
      `변화율을 그래프로 그리면 두 변수의 관계가 한눈에 드러납니다.`,
      `기울기가 0이 되는 지점, 그곳이 문제가 노리는 균형 상태입니다.`,
    ];
  }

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

