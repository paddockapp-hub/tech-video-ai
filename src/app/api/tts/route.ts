import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";
export const maxDuration = 30;

// 무상태 TTS: NVIDIA NIM(Magpie TTS Multilingual) HTTP API 사용.
// NVIDIA_API_KEY 만 있으면 Vercel/로컬 어디서나 동작한다. (WAV 22.05kHz 모노 반환)
const DEFAULT_ENDPOINT =
  "https://877104f7-e885-42b9-8de8-f6e4c6303969.invocation.api.nvcf.nvidia.com/v1/audio/synthesize";

const KOREAN_VOICE = "Magpie-Multilingual.KO-KR.Aria";
const ENGLISH_VOICE = "Magpie-Multilingual.EN-US.Aria";

/** 한국어 음절이 하나라도 있으면 한국어 음성으로 읽는다 */
function pickVoice(text: string): { voice: string; language: string } {
  return /[\u3131-\uD79D]/.test(text)
    ? { voice: KOREAN_VOICE, language: "ko-KR" }
    : { voice: ENGLISH_VOICE, language: "en-US" };
}

/** .env 의 NVIDIA_TTS_MODEL 값 (모델 id 또는 음성 이름) */
function ttsModel(): string {
  return (process.env.NVIDIA_TTS_MODEL ?? "").trim();
}

/** 값이 음성 이름(Magpie-Multilingual.KO-KR.Aria)이면 그대로 쓴다 */
function modelAsVoice(model: string, language: string): string {
  if (!/^Magpie-Multilingual\./i.test(model)) return "";
  return model.toUpperCase().includes(`.${language.toUpperCase()}.`) ? model : "";
}

async function synthesize(key: string, body: FormData): Promise<Response> {
  const endpoint = process.env.NVIDIA_TTS_ENDPOINT || DEFAULT_ENDPOINT;
  for (let attempt = 0; attempt < 2; attempt++) {
    // 제공자가 응답 없이 매달려도 요청이 무한정 열려 있지 않게 20초 상한을 둔다
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, Accept: "audio/wav" },
        body,
        signal: controller.signal,
      });
      if (res.ok) return res;
      // 일시적 혼잡(429/5xx)만 한 번 재시도
      if (res.status !== 429 && res.status < 500) return res;
      if (attempt === 1) return res;
    } finally {
      clearTimeout(timer);
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  throw new Error("unreachable");
}

// Lovable 앱(다른 출처)도 같은 음성 API를 쓸 수 있게 한다.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

/** 준비 상태 확인: 스튜디오가 음성 배지에 NVIDIA를 바로 표시한다. */
export async function GET() {
  const ready = Boolean(process.env.NVIDIA_API_KEY);
  return NextResponse.json(
    { ok: ready, engine: ready ? "nvidia" : null },
    { status: ready ? 200 : 503, headers: CORS },
  );
}

export async function POST(req: Request) {
  const key = process.env.NVIDIA_API_KEY;
  if (!key) return NextResponse.json({ error: "TTS 설정 없음" }, { status: 503, headers: CORS });

  const payload = await req.json().catch(() => ({ text: "" }));
  const text = payload?.text;
  if (typeof text !== "string" || !text.trim() || text.length > 1000)
    return NextResponse.json({ error: "text는 1~1000자" }, { status: 400, headers: CORS });

  // 음성 우선순위: 요청이 보낸 음성 → .env 의 음성 이름 → 언어별 기본 음성
  const picked = pickVoice(text);
  const requestedVoice = typeof payload?.voice === "string" ? payload.voice.trim() : "";
  const envVoice = modelAsVoice(ttsModel(), picked.language);
  const voice = requestedVoice || envVoice || picked.voice;

  const form = new FormData();
  form.append("text", text.trim());
  form.append("language", picked.language);
  form.append("voice", voice);
  form.append("encoding", "LINEAR_PCM");
  form.append("sample_rate_hz", "22050");
  // .env 의 NVIDIA_TTS_MODEL 은 모델 id 일 때만 form 에 넣는다 (음성 이름이면 위에서 썼다)
  const model = ttsModel();
  if (model && !/^Magpie-Multilingual\./i.test(model)) form.append("model", model);

  let res: Response;
  try {
    res = await synthesize(key, form);
  } catch {
    return NextResponse.json({ error: "TTS 제공자 연결 실패" }, { status: 502, headers: CORS });
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    logger.warn("[TTS] NVIDIA 오류", detail.slice(0, 200), {
      "http.response.status_code": res.status,
    });
    return NextResponse.json({ error: "TTS 제공자 오류" }, { status: 502, headers: CORS });
  }

  return new Response(await res.arrayBuffer(), {
    headers: {
      ...CORS,
      "Content-Type": "audio/wav",
      "Cache-Control": "no-store",
    },
  });
}
