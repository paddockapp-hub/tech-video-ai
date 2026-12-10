import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { getCategoryById, getSubcategoryById } from "@/lib/categories";
import { generateScriptPlan } from "@/lib/script-generator-llm";
import { generateScriptTemplate } from "@/lib/script-generator";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * 주제 · 대본 생성 API.
 * topic을 비우면 모델이 그 분야에서 새 주제를 골라 대본까지 쓴다.
 * LLM이 없거나 실패하면 서버가 템플릿 대본으로 폴백해 화면이 비지 않게 한다.
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const category = typeof body.category === "string" ? body.category : "";
  const subcategory = typeof body.subcategory === "string" ? body.subcategory : "";
  const topic = typeof body.topic === "string" ? body.topic.slice(0, 120).trim() : "";
  const durationSec = Number.isFinite(body.durationSec) ? Number(body.durationSec) : 45;
  const avoid = Array.isArray(body.avoid)
    ? body.avoid.filter((t: unknown) => typeof t === "string").slice(0, 8)
    : [];

  if (!getCategoryById(category) || !getSubcategoryById(category, subcategory)) {
    return NextResponse.json({ error: "올바르지 않은 분야입니다." }, { status: 400 });
  }

  try {
    const plan = await generateScriptPlan({
      category,
      subcategory,
      topic,
      durationSec,
      avoid,
    });
    return NextResponse.json({ ok: true, ...plan });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "알 수 없는 오류";
    logger.warn("[Script] LLM 실패, 템플릿으로 폴백: " + reason, error);

    const fallback = generateScriptTemplate({
      category,
      subcategory,
      customTopic: topic || undefined,
      targetDurationSec: durationSec,
    });

    return NextResponse.json({
      ok: true,
      title: fallback.title,
      script: fallback.narrationScript,
      source: "template",
      warning: "AI 생성이 지연되어 기본 대본으로 대체했습니다. 다시 시도해 주세요.",
    });
  }
}
