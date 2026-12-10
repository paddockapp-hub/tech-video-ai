// 후보 모델의 지연 시간을 같은 5막 대본 작업으로 비교한다.
import fs from "fs";
import path from "path";

const envPath = path.join(process.cwd(), ".env");
const env = {};
for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const key = env.NVIDIA_API_KEY;
if (!key) {
  console.log("NO KEY");
  process.exit(1);
}

const endpoint = "https://integrate.api.nvidia.com/v1/chat/completions";

const system = `한국어 공학 다큐 숏츠 대본 작가. 5막(후킹,한계,파손,원인,해결) 구조.
각 막 narration은 45~70자 두 문장, 숫자와 단위 포함. JSON만 출력.
형식: {"topic":"...","title":"...","acts":[{"label":"후킹","title":"...","narration":"..."}, ... 5개]}`;

const models = process.argv.slice(2);

for (const model of models) {
  const started = Date.now();
  let status = 0;
  let valid = false;
  let note = "";
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: "분야: 기계·자동차\n주제: 터보팬 블레이드의 진동 한계. 5막 대본을 써 주세요." },
        ],
        temperature: 0.8,
        max_tokens: 900,
        chat_template_kwargs: { enable_thinking: false },
      }),
    });
    status = res.status;
    const text = await res.text();
    if (res.ok) {
      const data = JSON.parse(text);
      const content = data.choices?.[0]?.message?.content ?? "";
      const start = content.indexOf("{");
      const end = content.lastIndexOf("}");
      try {
        const parsed = JSON.parse(content.slice(start, end + 1));
        valid = Array.isArray(parsed.acts) && parsed.acts.length >= 5;
        note = `acts=${parsed.acts?.length ?? 0} narration0=${(parsed.acts?.[0]?.narration ?? "").length}`;
      } catch {
        note = "bad json";
      }
    } else {
      note = text.slice(0, 120);
    }
  } catch (err) {
    note = `fetch error: ${err.message}`;
  }
  console.log(`${model} -> status ${status}, ${((Date.now() - started) / 1000).toFixed(1)}s, valid=${valid} ${note}`);
}
