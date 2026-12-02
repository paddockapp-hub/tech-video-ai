import { splitSentences } from "./sceneMapper";

export type VideoCategory = "education" | "engineering";

export interface TikTokPackage {
  caption: string;
  musicGuidance: string;
  subtitles: string;
}

function formatSrtTime(seconds: number): string {
  const milliseconds = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  const wholeSeconds = Math.floor((milliseconds % 60_000) / 1000);
  const remainder = milliseconds % 1000;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(wholeSeconds).padStart(2, "0")},${String(remainder).padStart(3, "0")}`;
}

function createSubtitles(script: string, durationSec: number): string {
  const sentences = splitSentences(script);
  if (sentences.length === 0 || !Number.isFinite(durationSec) || durationSec <= 0) {
    return "";
  }

  return sentences
    .map((sentence, index) => {
      const start = (durationSec * index) / sentences.length;
      const end = (durationSec * (index + 1)) / sentences.length;
      return `${index + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${sentence}`;
    })
    .join("\n\n");
}

const LEAD_MAX_LENGTH = 42;
const TOPIC_MAX_LENGTH = 18;

const RESELLER_LEAD_TAGS = ["#리셀", "#리셀러", "#중고리셀", "#시세체크"];
const RESELLER_CATEGORY_TAGS: Record<VideoCategory, string[]> = {
  engineering: ["#구조원리", "#매입팁"],
  education: ["#개념정리", "#리셀꿀팁"],
};

const RESELLER_LEADS = [
  (topic: string) => `리셀러가 ${topic} 알아야 하는 이유`,
  (topic: string) => `리셀러용 ${topic}, 매입 전 30초`,
  (topic: string) => `리셀러는 ${topic}부터 봅니다`,
  (topic: string) => `리셀러 필독 ${topic} 한 방 정리`,
];

const RESELLER_CALLS_TO_ACTION = [
  "저장해두고 다음 매입·판매 때 바로 꺼내보세요.",
  "공감하면 시세 이야기, 댓글로 나눠요.",
  "팔로우하면 리셀에 쓸 원리 하나 더 드립니다.",
];

function clamp(text: string, maxLength: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, Math.max(1, maxLength - 1))}…`;
}

function pickStable<T>(items: readonly T[], seed: string): T {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 1_000_003;
  }
  return items[hash % items.length];
}

export function createTikTokPackage(
  title: string,
  script: string,
  durationSec: number,
  category: VideoCategory
): TikTokPackage {
  const sentences = splitSentences(script);
  const hook = sentences[0] || title.trim();
  const normalizedTitle = title.trim() || hook;
  const topic = clamp(normalizedTitle, TOPIC_MAX_LENGTH);
  const topicTags = normalizedTitle
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter((word) => word.length >= 2)
    .slice(0, 3)
    .map((word) => `#${word}`);
  const tags = [
    ...new Set([
      ...RESELLER_LEAD_TAGS,
      ...RESELLER_CATEGORY_TAGS[category],
      ...topicTags,
    ]),
  ].join(" ");

  const lead = clamp(
    pickStable(RESELLER_LEADS, normalizedTitle)(topic),
    LEAD_MAX_LENGTH
  );
  const callToAction = pickStable(RESELLER_CALLS_TO_ACTION, normalizedTitle);

  return {
    caption: `${lead}\n${hook}\n${callToAction}\n${tags}`,
    musicGuidance:
      category === "engineering"
        ? "TikTok 음원 라이브러리에서 '시네마틱 일렉트로닉' 또는 '테크 비트'를 검색하고, 게시 시점의 인기 음원을 확인하세요."
        : "TikTok 음원 라이브러리에서 '업비트 로파이' 또는 '설명형 비트'를 검색하고, 게시 시점의 인기 음원을 확인하세요.",
    subtitles: createSubtitles(script, durationSec),
  };
}
