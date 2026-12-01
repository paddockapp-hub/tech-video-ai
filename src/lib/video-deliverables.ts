import { splitSentences } from "./sceneMapper";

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

export function createTikTokPackage(
  title: string,
  script: string,
  durationSec: number,
  category: "education" | "engineering"
): TikTokPackage {
  const sentences = splitSentences(script);
  const hook = sentences[0] || title.trim();
  const normalizedTitle = title.trim() || hook;
  const topicTags = normalizedTitle
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter((word) => word.length >= 2)
    .slice(0, 3)
    .map((word) => `#${word}`);
  const tags = [...new Set(["#틱톡", "#지식", ...topicTags])].join(" ");

  return {
    caption: `${normalizedTitle}\n${hook}\n끝까지 보고 도움이 됐다면 저장해두세요!\n${tags}`,
    musicGuidance:
      category === "engineering"
        ? "TikTok 음원 라이브러리에서 '시네마틱 일렉트로닉' 또는 '테크 비트'를 검색하고, 게시 시점의 인기 음원을 확인하세요."
        : "TikTok 음원 라이브러리에서 '업비트 로파이' 또는 '설명형 비트'를 검색하고, 게시 시점의 인기 음원을 확인하세요.",
    subtitles: createSubtitles(script, durationSec),
  };
}
