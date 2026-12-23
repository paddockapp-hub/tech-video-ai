import { NextResponse } from "next/server";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";
export const maxDuration = 30;

// 무상태 TTS: NVIDIA NIM(Magpie TTS Multilingual) HTTP API 사용.
// NVIDIA_API_KEY 만 있으면 Vercel/로컬 어디서나 동작한다. (WAV 22.05kHz 모노 반환)
const DEFAULT_ENDPOINT =
  "https://877104f7-e885-42b9-8de8-f6e4c6303969.invocation.api.nvcf.nvidia.com/v1/audio/synthesize";

const KOREAN_VOICE = "Magpie-Multilingual.KO-KR.Aria";
const ENGLISH_VOICE = "Magpie-Multilingual.EN-US.Aria";

// 기본 음성: Microsoft Edge 신경망 음성(키 불필요, 서버에서만 호출).
// NVIDIA Magpie 가 실패해도 나레이션이 실제로 들리도록 한다.
const EDGE_KOREAN_VOICE = "ko-KR-SunHiNeural";
const EDGE_ENGLISH_VOICE = "en-US-AriaNeural";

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

// NVCF 는 기본 5초만 블록하고 이후 202 + reqid 를 돌려준다. 폴링으로 결과를
// 받아오기 위해 헤더를 명시적으로 설정한다.
const POLL_SECONDS = "5";
const POLL_STATUS_BASE = "https://api.nvcf.nvidia.com/v2/nvcf/pexec/status";

/** 실패 캐시: 최근 실패 시점. 준비 상태 GET 이 거짓 양성을 내지 않도록 한다. */
let lastFailureAt = 0;
const FAILURE_TTL_MS = 2 * 60 * 1000;

function markFailure(): void {
  lastFailureAt = Date.now();
}

function markSuccess(): void {
  lastFailureAt = 0;
}

function recentlyFailed(): boolean {
  return lastFailureAt > 0 && Date.now() - lastFailureAt < FAILURE_TTL_MS;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** XML 특수문자를 이스케이프한다 (Edge TTS 는 SSML 로 보낸다). */
function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Edge 신경망 TTS. MP3(24kHz 모노) 를 돌려주거나 null. */
async function synthesizeEdge(text: string, language: string): Promise<Response | null> {
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 8_000, synthesisTimeoutMs: 15_000 });
  try {
    const voice = language === "ko-KR" ? EDGE_KOREAN_VOICE : EDGE_ENGLISH_VOICE;
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escapeXml(text));
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on("data", (d: Buffer) => chunks.push(Buffer.from(d)));
      audioStream.on("error", reject);
      audioStream.on("close", () => resolve());
      audioStream.on("end", () => resolve());
    });
    const audio = Buffer.concat(chunks);
    if (!audio.length) return null;
    return new Response(audio, { status: 200, headers: { "Content-Type": "audio/mpeg" } });
  } catch (err) {
    logger.warn("[TTS] Edge 오류", err instanceof Error ? err.message : String(err));
    return null;
  } finally {
    try {
      tts.close();
    } catch {
      // 연결이 이미 닫혔을 수 있다
    }
  }
}

/** NVCF 비동기 결과를 폴링으로 받아온다. 오디오 Response 를 돌려주거나 null. */
async function pollResult(key: string, reqid: string, deadline: number): Promise<Response | null> {
  while (Date.now() < deadline) {
    try {
      const res = await fetchWithTimeout(
        `${POLL_STATUS_BASE}/${reqid}`,
        { method: "GET", headers: { Authorization: `Bearer ${key}`, "NVCF-POLL-SECONDS": "10" } },
        15_000,
      );
      if (res.status === 200) return res;
      if (res.status === 202) {
        await sleep(1000);
        continue;
      }
      // 4xx/5xx → 실패
      return res;
    } catch {
      await sleep(1000);
    }
  }
  return null;
}

async function synthesize(key: string, body: FormData): Promise<Response | null> {
  const endpoint = process.env.NVIDIA_TTS_ENDPOINT || DEFAULT_ENDPOINT;
  let res: Response | null = null;
  try {
    res = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, Accept: "audio/wav", "NVCF-POLL-SECONDS": POLL_SECONDS },
        body,
      },
      10_000,
    );
  } catch {
    res = null;
  }

  if (!res) return null;

  // 동기 성공
  if (res.status === 200) return res;

  // 비동기: 폴링
  if (res.status === 202) {
    const reqid = res.headers.get("nvcf-reqid");
    if (reqid) {
      const polled = await pollResult(key, reqid, Date.now() + 15_000);
      if (polled && polled.status === 200) return polled;
      if (polled) res = polled;
    }
  }

  // 429 만 한 번 더 시도
  if (res.status === 429) {
    await sleep(700);
    try {
      const retry = await fetchWithTimeout(
        endpoint,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, Accept: "audio/wav", "NVCF-POLL-SECONDS": POLL_SECONDS },
          body,
        },
        10_000,
      );
      if (retry.status === 200) return retry;
      res = retry;
    } catch {
      // fall through to failure
    }
  }

  // 4xx/5xx 는 백엔드 실패로 간주
  if (res.status < 200 || res.status >= 300) {
    markFailure();
    return null;
  }
  return res;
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

/** 준비 상태 확인: 스튜디오가 음성 배지에 실제 엔진(EDGE/NVIDIA)을 표시한다. */
export async function GET() {
  // POST 는 Edge 를 먼저 시도하고 실패할 때만 NVIDIA 로 간다. 배지는 실제 순서대로 알린다.
  return NextResponse.json({ ok: true, engine: "edge" }, { status: 200, headers: CORS });
}

async function synthesizeNvidia(key: string, text: string, language: string, requestedVoice: string): Promise<Response | null> {
  // 음성 우선순위: 요청이 보낸 음성 → .env 의 음성 이름 → 언어별 기본 음성
  const picked = pickVoice(text);
  const envVoice = modelAsVoice(ttsModel(), picked.language);
  const voice = requestedVoice || envVoice || picked.voice;

  const form = new FormData();
  form.append("text", text);
  form.append("language", language);
  form.append("voice", voice);
  form.append("encoding", "LINEAR_PCM");
  form.append("sample_rate_hz", "22050");
  // .env 의 NVIDIA_TTS_MODEL 은 모델 id 일 때만 form 에 넣는다 (음성 이름이면 위에서 썼다)
  const model = ttsModel();
  if (model && !/^Magpie-Multilingual\./i.test(model)) form.append("model", model);

  const res = await synthesize(key, form);
  if (!res) return null;
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    logger.warn("[TTS] NVIDIA 오류", detail.slice(0, 200), {
      "http.response.status_code": res.status,
    });
    markFailure();
    return null;
  }
  markSuccess();
  const audio = await res.arrayBuffer();
  return new Response(audio, { status: 200, headers: { "Content-Type": "audio/wav" } });
}

export async function POST(req: Request) {
  const payload = await req.json().catch(() => ({ text: "" }));
  const text = payload?.text;
  if (typeof text !== "string" || !text.trim() || text.length > 1000)
    return NextResponse.json({ error: "text는 1~1000자" }, { status: 400, headers: CORS });

  const clean = text.trim();
  const language = pickVoice(clean).language;
  const requestedVoice = typeof payload?.voice === "string" ? payload.voice.trim() : "";

  // 1) Edge 신경망 TTS (빠르고 키 불필요)
  let audio = await synthesizeEdge(clean, language);
  let engine = "edge";

  // 2) Edge 실패 시 NVIDIA Magpie
  if (!audio) {
    const key = process.env.NVIDIA_API_KEY;
    if (key) {
      audio = await synthesizeNvidia(key, clean, language, requestedVoice);
      engine = "nvidia";
    }
  }

  if (!audio) {
    return NextResponse.json({ error: "TTS 제공자 연결 실패" }, { status: 502, headers: CORS });
  }

  return new Response(await audio.arrayBuffer(), {
    headers: {
      ...CORS,
      "Content-Type": audio.headers.get("Content-Type") || "audio/mpeg",
      "x-tts-engine": engine,
      "Cache-Control": "no-store",
    },
  });
}
