import { NextRequest, NextResponse } from "next/server";

// NVIDIA Cosmos3-nano hosted API. Requires the account to have the
// "Public API Endpoints" permission; otherwise the endpoint returns 404.
const COSMOS_URL = "https://ai.api.nvidia.com/v1/cosmos/nvidia/cosmos3-nano";

export const runtime = "nodejs";
export const maxDuration = 300;

interface CosmosBody {
  prompt?: string;
  mode?: "text2video" | "text2image";
}

export async function POST(req: NextRequest) {
  const key = process.env.NVIDIA_API_KEY;
  if (!key) {
    return NextResponse.json(
      { error: "NVIDIA_API_KEY가 설정되지 않았습니다." },
      { status: 503 },
    );
  }

  let body: CosmosBody = {};
  try {
    body = (await req.json()) as CosmosBody;
  } catch {
    body = {};
  }
  const prompt = (body.prompt ?? "").trim();
  if (!prompt) {
    return NextResponse.json({ error: "prompt가 필요합니다." }, { status: 400 });
  }
  const mode = body.mode === "text2image" ? "text2image" : "text2video";

  const payload =
    mode === "text2image"
      ? { model_mode: "text2image", prompt }
      : {
          model_mode: "text2video",
          prompt,
          resolution: "480_16_9",
          num_frames: 25,
          num_inference_steps: 20,
          fps: 24,
        };

  try {
    const res = await fetch(COSMOS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });

    const text = await res.text();
    if (!res.ok) {
      if (res.status === 404) {
        return NextResponse.json(
          {
            error:
              "Cosmos 엔드포인트에 접근할 수 없습니다(404). NVIDIA 계정 설정에서 'Public API Endpoints' 권한을 활성화한 뒤 다시 시도해 주세요.",
          },
          { status: 502 },
        );
      }
      return NextResponse.json(
        { error: `Cosmos 요청 실패 (${res.status}): ${text.slice(0, 200)}` },
        { status: 502 },
      );
    }

    let data: { b64_video?: string; b64_image?: string } = {};
    try {
      data = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "Cosmos 응답 파싱 실패" }, { status: 502 });
    }

    if (mode === "text2video") {
      if (!data.b64_video) {
        return NextResponse.json({ error: "Cosmos 영상 데이터가 없습니다." }, { status: 502 });
      }
      return NextResponse.json({ ok: true, mode, b64: data.b64_video, ext: "mp4" });
    }
    if (!data.b64_image) {
      return NextResponse.json({ error: "Cosmos 이미지 데이터가 없습니다." }, { status: 502 });
    }
    return NextResponse.json({ ok: true, mode, b64: data.b64_image, ext: "jpg" });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "알 수 없는 오류";
    return NextResponse.json({ error: `Cosmos 요청 오류: ${reason}` }, { status: 502 });
  }
}
