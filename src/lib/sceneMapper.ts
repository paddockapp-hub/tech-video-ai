// 대본 문장 -> 3D 씬 종류 매핑 (영상 내용에 맞는 3D)
export type SceneKind =
  | "chip"
  | "network"
  | "robot"
  | "rocket"
  | "code"
  | "energy"
  | "mechanical"
  | "aerospace"
  | "math"
  | "physics"
  | "chemistry"
  | "economics"
  | "education"
  | "generic";

const RULES: [RegExp, SceneKind][] = [
  [/차동기어|디퍼렌셜|피스톤|실린더|변속기|터보차저|크랭크축|기어|토크/i, "mechanical"],
  [/날개|양력|베르누이|터보팬|제트.?엔진|충격파|소닉붐|로켓.?노즐|추력/i, "aerospace"],
  [/MOSFET|칩|반도체|GPU|NPU|CPU|프로세서|트랜지스터|나노/i, "chip"],
  [/네트워크|서버|클라우드|데이터센터|5G|6G|인터넷|통신/i, "network"],
  [/로봇|휴머노이드|자동화|드론|PID|역기구학|모터/i, "robot"],
  [/우주|로켓|위성|달|화성|발사|궤도|RCS/i, "rocket"],
  [/코드|개발|프로그래|API|AI|인공지능|모델|알고리즘|LLM|어텐션|TCP|해시/i, "code"],
  [/배터리|전기|에너지|전력|태양광|충전|원자력/i, "energy"],
  [/빈칸 추론|비문학|오답 소거|지문|선택지/i, "education"],
  [/푸리에|베이즈|사후확률|선형대수|미적분|오일러|수학|그래프/i, "math"],
  [/나비에|스토크스|유체/i, "physics"],
  [/미적분|오일러|고유값|고유벡터|함수|방정식|수식/i, "math"],
  [/물리|상대성이론|시간지연|양자|터널링|힘|운동|중력/i, "physics"],
  [/화학|분자|원자|CRISPR|유전자|이온|전해질|반응/i, "chemistry"],
  [/경제|금리|채권|인플레이션|통화|양적완화|환율|시장/i, "economics"],
];

export function pickScene(
  text: string,
  category?: string,
  subcategoryId?: string
): SceneKind {
  for (const [re, kind] of RULES) if (re.test(text)) return kind;
  if (subcategoryId === "mechanical-automotive") return "mechanical";
  if (subcategoryId === "aerospace") return "aerospace";
  if (subcategoryId === "electrical-electronics") return "chip";
  if (subcategoryId === "robotics-control") return "robot";
  if (subcategoryId === "cs-ai") return "code";
  if (subcategoryId === "chemical-materials") return "chemistry";
  if (subcategoryId === "math") return "math";
  if (subcategoryId === "physics") return "physics";
  if (subcategoryId === "chemistry") return "chemistry";
  if (subcategoryId === "economics-society") return "economics";
  if (subcategoryId === "sat-college") return "education";
  if (subcategoryId === "college-deep") return "math";
  if (category === "engineering") return "mechanical";
  return "generic";
}

// 씬별 색/카메라 프리셋: 3D 컴포넌트에서 이 값을 읽어 오브젝트·조명을 바꾸면 됨
export const SCENE_PRESETS: Record<SceneKind, { color: string; accent: string; camera: [number, number, number] }> = {
  chip:    { color: "#0ea5e9", accent: "#22d3ee", camera: [0, 3, 6] },
  network: { color: "#8b5cf6", accent: "#a78bfa", camera: [4, 2, 6] },
  robot:   { color: "#f97316", accent: "#fdba74", camera: [0, 1.5, 5] },
  rocket:  { color: "#ef4444", accent: "#fca5a5", camera: [0, -1, 8] },
  code:    { color: "#22c55e", accent: "#86efac", camera: [-3, 2, 6] },
  energy:  { color: "#eab308", accent: "#fde047", camera: [3, 1, 5] },
  mechanical: { color: "#f97316", accent: "#fdba74", camera: [0, 1.5, 5] },
  aerospace: { color: "#38bdf8", accent: "#bae6fd", camera: [0, 0, 7] },
  math: { color: "#a78bfa", accent: "#ddd6fe", camera: [0, 2, 7] },
  physics: { color: "#22d3ee", accent: "#a5f3fc", camera: [0, 2, 7] },
  chemistry: { color: "#34d399", accent: "#a7f3d0", camera: [0, 2, 7] },
  economics: { color: "#fbbf24", accent: "#fde68a", camera: [0, 2, 7] },
  education: { color: "#f472b6", accent: "#fbcfe8", camera: [0, 2, 7] },
  generic: { color: "#64748b", accent: "#cbd5e1", camera: [0, 2, 7] },
};

export function splitSentences(script: string): string[] {
  return script
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
