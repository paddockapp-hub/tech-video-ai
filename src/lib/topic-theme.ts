// =============================================================================
// 주제 맞춤 테마 (팔레트 · 다이어그램 · 콜아웃 라벨 · 자막 하이라이트)
// -----------------------------------------------------------------------------
// 같은 렌더 파이프라인으로도 주제마다 다른 색보정과 라벨이 나오게 만든다.
//  · 팔레트: 주제 계열별 배경 그라디언트 + 강조색 (릴스처럼 주제별 색감 고정)
//  · 라벨: 대본에서 뽑은 수치·전문 용어를 콜아웃/자막에 그대로 재사용
//  · 다이어그램: 테마가 명확한 경우 장면 종류를 고정해 주제와 어긋나지 않게 한다
// =============================================================================

import type { DiagramKind } from "./diagram-scene";

export interface TopicPalette {
  /** 배경 중심(가장 밝은) 색 */
  bgCore: string;
  bgMid: string;
  bgEdge: string;
  accent: string;
  secondary: string;
}

export interface TopicTheme {
  id: string;
  /** 화면 좌상단 주제 칩에 쓰는 이름 */
  label: string;
  palette: TopicPalette;
  /** 테마가 다이어그램을 고정하는 경우 (없으면 키워드 규칙을 따른다) */
  kind?: DiagramKind;
  gridAlpha: number;
  grainAlpha: number;
}

const DEFAULT_THEME: TopicTheme = {
  id: "core",
  label: "핵심 원리",
  palette: {
    bgCore: "rgba(16, 38, 66, 1)",
    bgMid: "rgba(7, 18, 33, 1)",
    bgEdge: "rgba(3, 8, 16, 1)",
    accent: "#38bdf8",
    secondary: "#7dd3fc",
  },
  gridAlpha: 0.14,
  grainAlpha: 0.055,
};

/** 위에서부터 먼저 매칭되는 주제가 이긴다 (좁고 명확한 주제 → 넓은 주제 순서) */
const THEME_RULES: { re: RegExp; theme: TopicTheme }[] = [
  {
    re: /로켓|노즐|추력|발사체|위성|우주|제트|터빈|항공|비행기|날개|양력|초음속|충격파|풍동/i,
    theme: {
      id: "aerospace",
      label: "항공우주",
      kind: "rocket",
      palette: {
        bgCore: "rgba(42, 20, 32, 1)",
        bgMid: "rgba(15, 8, 14, 1)",
        bgEdge: "rgba(4, 2, 5, 1)",
        accent: "#fb7185",
        secondary: "#fda4af",
      },
      gridAlpha: 0.14,
      grainAlpha: 0.06,
    },
  },
  {
    re: /로봇|관절|역기구학|서보|자율주행|메카트로닉스|액추에이터/i,
    theme: {
      id: "robotics",
      label: "로봇·제어",
      kind: "gears",
      palette: {
        bgCore: "rgba(18, 40, 46, 1)",
        bgMid: "rgba(7, 18, 21, 1)",
        bgEdge: "rgba(2, 6, 8, 1)",
        accent: "#22d3ee",
        secondary: "#67e8f9",
      },
      gridAlpha: 0.16,
      grainAlpha: 0.05,
    },
  },
  {
    re: /엔진|피스톤|실린더|크랭크|흡기|배기|연소|터보|가솔린|디젤|변속|클러치|기어|감속|구동|베어링|펌프|자동차|차동|디퍼렌셜|브레이크|서스펜션|기계/i,
    theme: {
      id: "machinery",
      label: "기계·자동차",
      palette: {
        bgCore: "rgba(42, 32, 16, 1)",
        bgMid: "rgba(17, 12, 7, 1)",
        bgEdge: "rgba(5, 4, 2, 1)",
        accent: "#f59e0b",
        secondary: "#fcd34d",
      },
      gridAlpha: 0.14,
      grainAlpha: 0.055,
    },
  },
  {
    re: /회로|MOSFET|변압기|인버터|전류|저항|전압|무선\s?충전|전자기|패러데이|모터|PN\s?접합|커패시터|정류|반도체\s?소자/i,
    theme: {
      id: "electronics",
      label: "전기전자",
      kind: "circuit",
      palette: {
        bgCore: "rgba(38, 18, 44, 1)",
        bgMid: "rgba(14, 7, 17, 1)",
        bgEdge: "rgba(4, 2, 5, 1)",
        accent: "#f472b6",
        secondary: "#fbcfe8",
      },
      gridAlpha: 0.15,
      grainAlpha: 0.055,
    },
  },
  {
    re: /배터리|전기차|리튬|전해질|태양광|발전|연료전지|수소|에너지\s?저장|전력망|충전\s?속도/i,
    theme: {
      id: "energy",
      label: "배터리·에너지",
      kind: "energy",
      palette: {
        bgCore: "rgba(28, 38, 14, 1)",
        bgMid: "rgba(11, 15, 6, 1)",
        bgEdge: "rgba(3, 4, 2, 1)",
        accent: "#a3e635",
        secondary: "#d9f99d",
      },
      gridAlpha: 0.14,
      grainAlpha: 0.055,
    },
  },
  {
    re: /AI|인공지능|신경망|트랜스포머|어텐션|알고리즘|해시|GPU|CPU|반도체|웨이퍼|트랜지스터|소프트웨어|컴퓨터|쿠버네티스|딥러닝|LLM|데이터베이스|메모리/i,
    theme: {
      id: "silicon",
      label: "반도체·AI",
      kind: "chip",
      palette: {
        bgCore: "rgba(10, 40, 34, 1)",
        bgMid: "rgba(4, 15, 13, 1)",
        bgEdge: "rgba(1, 5, 4, 1)",
        accent: "#34d399",
        secondary: "#6ee7b7",
      },
      gridAlpha: 0.16,
      grainAlpha: 0.05,
    },
  },
  {
    re: /분자|원자|화학|결합|DNA|유전자|세포|단백질|효소|바이러스|미생물|CRISPR|ATP|면역|호르몬|산화|환원|촉매/i,
    theme: {
      id: "biochem",
      label: "화학·생명",
      kind: "atom",
      palette: {
        bgCore: "rgba(10, 40, 40, 1)",
        bgMid: "rgba(4, 15, 16, 1)",
        bgEdge: "rgba(1, 5, 6, 1)",
        accent: "#2dd4bf",
        secondary: "#99f6e4",
      },
      gridAlpha: 0.15,
      grainAlpha: 0.055,
    },
  },
  {
    re: /수학|미적분|함수|그래프|방정식|확률|통계|벡터|행렬|기하|오일러|수능|비례|변화율|정규분포|선형대수/i,
    theme: {
      id: "math",
      label: "수학",
      kind: "graph",
      palette: {
        bgCore: "rgba(16, 28, 58, 1)",
        bgMid: "rgba(6, 11, 25, 1)",
        bgEdge: "rgba(2, 3, 9, 1)",
        accent: "#60a5fa",
        secondary: "#bfdbfe",
      },
      gridAlpha: 0.18,
      grainAlpha: 0.045,
    },
  },
  {
    re: /물리|양자|상대성|중력|파동|열역학|운동량|베르누이|전자기학|광학|핵분열|핵융합|엔트로피/i,
    theme: {
      id: "physics",
      label: "물리",
      kind: "graph",
      palette: {
        bgCore: "rgba(18, 24, 58, 1)",
        bgMid: "rgba(7, 9, 25, 1)",
        bgEdge: "rgba(2, 3, 9, 1)",
        accent: "#818cf8",
        secondary: "#c7d2fe",
      },
      gridAlpha: 0.17,
      grainAlpha: 0.05,
    },
  },
  {
    re: /터널|해저|지하철|굴착|TBM|침매|배수|하수|수로|다리|교량|브릿지|현수교|사장교|교각|고가도로|댐|마천루|빌딩|건축|구조물/i,
    theme: {
      id: "civil",
      label: "토목·건축",
      palette: {
        bgCore: "rgba(12, 32, 50, 1)",
        bgMid: "rgba(5, 13, 21, 1)",
        bgEdge: "rgba(1, 4, 8, 1)",
        accent: "#22d3ee",
        secondary: "#a5f3fc",
      },
      gridAlpha: 0.15,
      grainAlpha: 0.055,
    },
  },
  {
    re: /경제|금리|환율|인플레이션|주가|채권|투자|무역|세금|부동산|역사|전쟁|정치|사회|법률|헌법/i,
    theme: {
      id: "economy",
      label: "경제·사회",
      kind: "graph",
      palette: {
        bgCore: "rgba(40, 30, 15, 1)",
        bgMid: "rgba(16, 12, 7, 1)",
        bgEdge: "rgba(5, 3, 2, 1)",
        accent: "#fbbf24",
        secondary: "#fde68a",
      },
      gridAlpha: 0.13,
      grainAlpha: 0.06,
    },
  },
];

/** 제목·세부 분야 힌트를 먼저 보고, 없으면 대본에서 주제를 판별한다 */
export function resolveTopicTheme(
  hints: string,
  fallback = "",
  category?: "education" | "engineering"
): TopicTheme {
  for (const rule of THEME_RULES) {
    if (rule.re.test(hints) || rule.re.test(fallback)) return rule.theme;
  }
  if (category === "education") return { ...DEFAULT_THEME, label: "심화 개념" };
  return DEFAULT_THEME;
}

// --- 대본에서 뽑는 주제 용어 -------------------------------------------------

/** 콜아웃/자막에 바로 쓸 수 있는 전문 용어 사전 (짧은 라벨 위주) */
const LEXICON = [
  "어텐션", "트랜스포머", "신경망", "역전파", "임베딩", "가중치", "파라미터",
  "피스톤", "크랭크축", "실린더", "연소실", "흡기", "배기", "밸브", "터보차저",
  "인터쿨러", "변속기", "토크컨버터", "디퍼렌셜", "클러치", "감속기", "베어링",
  "유압", "서스펜션", "브레이크", "양력", "받음각", "항력", "추력", "노즐",
  "연소", "터빈", "압축기", "충격파", "산화제", "궤도", "중력", "전자기장",
  "전류", "전압", "저항", "커패시터", "인덕터", "트랜지스터", "게이트", "반도체",
  "웨이퍼", "노광", "배터리", "양극", "음극", "전해질", "분리막", "리튬이온",
  "충전", "방전", "광자", "PN접합", "양자", "중첩", "얽힘", "터널링", "파동함수",
  "엔트로피", "열효율", "압축비", "점화", "마찰", "관성", "토크", "운동량",
  "가속도", "베르누이", "도플러", "굴절", "회절", "분자", "원자", "이온",
  "화학결합", "촉매", "효소", "단백질", "유전자", "세포", "미토콘드리아",
  "면역", "항체", "바이러스", "미적분", "도함수", "적분", "극한", "벡터",
  "행렬", "고유값", "확률", "정규분포", "기댓값", "복소수", "오일러", "금리",
  "환율", "인플레이션", "채권", "주가", "유동성", "수요", "공급", "관세",
  "터널", "지하철", "굴착", "침매", "지층", "지하수", "배수", "교량", "주탑",
  "케이블", "교각", "사장교", "현수교", "응력", "하중", "진동", "공진", "피로",
  "로봇", "관절", "역기구학", "센서", "자이로", "모터", "감속비", "백래시",
];

const NUMBER_WITH_UNIT =
  /\d[\d,.]*\s?(?:%|배|초|번|개|년|억|만|조|톤|mm|cm|km|m|nm|도|℃|°C|Hz|kHz|MHz|GHz|kW|W|kV|V|mA|A|rpm)/g;

/**
 * 제목+대본에서 화면에 띄울 만한 용어를 뽑는다.
 * 숫자+단위(가장 시선을 끄는 정보)를 먼저, 그다음 사전에 있는 전문 용어 순서.
 */
export function extractTopicTerms(text: string, limit = 8): string[] {
  const clean = text.replace(/\s+/g, " ");
  const out: string[] = [];
  const seen = new Set<string>();

  const push = (raw: string) => {
    const value = raw.trim();
    if (!value || value.length > 14 || out.length >= limit) return;
    const key = value.replace(/\s/g, "");
    if (seen.has(key)) return;
    seen.add(key);
    out.push(value);
  };

  const numbers = clean.match(NUMBER_WITH_UNIT) ?? [];
  // 긴 숫자(구체적인 수치)를 우선 노출한다
  numbers.sort((a, b) => b.length - a.length).forEach(push);
  for (const word of LEXICON) {
    if (out.length >= limit) break;
    if (clean.includes(word)) push(word);
  }
  return out;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 자막에서 강조색으로 칠할 토큰의 정규식 소스.
 * 숫자+단위와 주제 용어를 하나의 캡처 그룹으로 묶어 split 결과의 홀수 항목이 강조 대상이 된다.
 */
export function buildHighlightSource(terms: string[]): string | null {
  const words = terms.filter((t) => t.length >= 2).map(escapeRegExp);
  const parts = [
    "\\d[\\d,.]*\\s?(?:%|배|초|번|개|년|억|만|조|톤|mm|cm|km|m|nm|도|℃|°C|Hz|kHz|MHz|GHz|kW|W|kV|V|mA|A|rpm)?",
    ...words,
  ];
  const source = parts.join("|");
  return source.length > 0 ? source : null;
}
