// 대본 문장 분할 유틸 (장면 매핑은 diagram-scene.ts 의 pickDiagram 이 담당)
export function splitSentences(script: string): string[] {
  return script
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
