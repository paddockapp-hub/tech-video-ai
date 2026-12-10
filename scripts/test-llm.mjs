// 로컬 .env의 NVIDIA_API_KEY로 LLM 엔드포인트가 답하는지 확인한다.
// 키 값은 출력하지 않는다.
import fs from "fs";
import path from "path";

const envPath = path.join(process.cwd(), ".env");
if (!fs.existsSync(envPath)) {
  console.log("NO .env");
  process.exit(1);
}

const env = {};
for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (!m) continue;
  env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const key = env.NVIDIA_API_KEY;
if (!key) {
  console.log("NO NVIDIA_API_KEY");
  process.exit(1);
}

const endpoint = env.NVIDIA_LLM_ENDPOINT || "https://integrate.api.nvidia.com/v1/chat/completions";
const model = env.NVIDIA_LLM_MODEL || "nvidia/nemotron-3-ultra-550b-a55b";

const res = await fetch(endpoint, {
  method: "POST",
  headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    model,
    messages: [
      { role: "system", content: "JSON만 출력한다. 형식: {\"ok\":true}" },
      { role: "user", content: "확인" },
    ],
    temperature: 0.3,
    max_tokens: 40,
    chat_template_kwargs: { enable_thinking: false },
  }),
});

const text = await res.text();
console.log("status:", res.status);
console.log("body:", text.slice(0, 300));
