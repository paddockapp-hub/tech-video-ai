import { createTikTokPackage } from "../src/lib/video-deliverables";

interface Check {
  name: string;
  passed: boolean;
  details: string;
}

const checks: Check[] = [];

function assert(name: string, passed: boolean, details: string) {
  checks.push({ name, passed, details });
  console.log(`${passed ? "PASS" : "FAIL"} · ${name} · ${details}`);
}

const engineeringScript = `디퍼렌셜 기어, 안에서 무슨 일이 벌어질까요?
코너를 돌 때 안쪽 바퀴와 바깥 바퀴는 서로 다른 거리를 이동합니다.
차동기어는 입력축의 회전을 케이스와 피니언 기어로 전달합니다.`;

const engineering = createTikTokPackage(
  "디퍼렌셜 기어 작동 원리",
  engineeringScript,
  45,
  "engineering"
);
const education = createTikTokPackage(
  "미적분 그래프 읽기",
  "미적분 그래프 문제는 식을 계산하기 전에 축과 구간부터 확인합니다.\n함수의 높이는 함숫값을, 접선의 기울기는 순간 변화율을 나타냅니다.",
  30,
  "education"
);

const engineeringLead = engineering.caption.split("\n")[0];
const educationLead = education.caption.split("\n")[0];

assert(
  "모든 첫 줄이 리셀러를 부른다",
  ["리셀러", "리셀러용", "리셀러는", "리셀러 필독"].some((prefix) =>
    engineeringLead.startsWith(prefix)
  ),
  engineeringLead
);
assert(
  "첫 줄은 42자 이내",
  [...engineeringLead].length <= 42 && [...educationLead].length <= 42,
  `engineering=${[...engineeringLead].length}자, education=${[...educationLead].length}자`
);
assert(
  "해시태그 줄에 리셀 태그가 포함된다",
  ["#리셀", "#리셀러"].every((tag) => engineering.caption.includes(tag)),
  engineering.caption.split("\n")[3]
);
assert(
  "카테고리별 해시태그가 다르다",
  engineering.caption.includes("#매입팁") && education.caption.includes("#리셀꿀팁"),
  `engineering=#매입팁 / education=#리셀꿀팁`
);
assert(
  "캡션은 4줄 구조다",
  engineering.caption.split("\n").length === 4,
  `${engineering.caption.split("\n").length}줄`
);
assert(
  "대본 첫 문장이 두 번째 줄에 그대로 남는다",
  engineering.caption.split("\n")[1] ===
    "디퍼렌셜 기어, 안에서 무슨 일이 벌어질까요?",
  engineering.caption.split("\n")[1]
);

const leads = [
  "디퍼렌셜 기어 작동 원리",
  "터보팬 엔진 추력",
  "MOSFET 스위칭",
  "PID 제어 루프",
  "트랜스포머 어텐션",
]
  .map((title) => createTikTokPackage(title, "", 20, "engineering").caption.split("\n")[0]);
assert(
  "주제에 따라 다른 리셀러 문구가 선택된다",
  new Set(leads).size >= 3,
  `${new Set(leads).size}종: ${leads.join(" / ")}`
);

const emptyScript = createTikTokPackage("빈 대본 테스트", "", 20, "education");
assert(
  "대본이 없으면 제목을 그대로 두 번째 줄에 쓴다",
  emptyScript.caption.split("\n")[1] === "빈 대본 테스트",
  emptyScript.caption.split("\n")[1]
);

assert(
  "SRT 자막이 대본 문장 수와 일치한다",
  engineering.subtitles.split("\n\n").length === 3,
  `${engineering.subtitles.split("\n\n").length}개 큐`
);
const srtEndTimes = [
  ...engineering.subtitles.matchAll(/--> (\d{2}:\d{2}:\d{2},\d{3})/g),
].map((m) => m[1]);
assert(
  "SRT 마지막 종료 시각이 영상 길이와 같다",
  srtEndTimes[srtEndTimes.length - 1] === "00:00:45,000",
  srtEndTimes.join(" / ")
);
assert(
  "SRT 시간이 감소하지 않는다",
  (() => {
    const times = [...engineering.subtitles.matchAll(/(\d{2}):(\d{2}):(\d{2}),(\d{3})/g)].map(
      (m) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000
    );
    return times.every((t, i) => i === 0 || t >= times[i - 1]);
  })(),
  `최대 ${[...engineering.subtitles.matchAll(/(\d{2}):(\d{2}):(\d{2}),(\d{3})/g)].length}개 타임스탬프`
);

const failed = checks.filter((c) => !c.passed);
console.log(
  `\n${checks.length - failed.length}/${checks.length} passed${
    failed.length ? ` · FAILED: ${failed.map((f) => f.name).join(", ")}` : ""
  }`
);
process.exit(failed.length === 0 ? 0 : 1);
