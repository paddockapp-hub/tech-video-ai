import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { checkUserCredits, deductCredit, refundCredit } from "@/lib/credits";
import { DB } from "@/lib/db";

export const dynamic = "force-dynamic";

const MIN_JOB_ID_LENGTH = 8;

interface Body {
  action?: "reserve" | "settle" | "refund";
  jobId?: string;
  title?: string;
  category?: string;
  subcategory?: string;
  durationSec?: number;
}

function parseJobId(value: unknown): string | null {
  return typeof value === "string" && value.length >= MIN_JOB_ID_LENGTH ? value : null;
}

/** 로그인 여부와 잔여 크레딧만 돌려준다 (영상 제작 화면의 사전 확인용) */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ authenticated: false });

  const credits = checkUserCredits(user.id);
  return NextResponse.json({ authenticated: true, credits }, { headers: { "cache-control": "no-store" } });
}

/**
 * 브라우저 영상 제작의 크레딧 게이트.
 * 렌더 전에 reserve로 1회를 차감하고, 렌더가 실패하면 refund로 되돌린다.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "로그인 후 영상을 만들 수 있습니다.", code: "AUTH_REQUIRED" },
      { status: 401 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as Body;
  const jobId = parseJobId(body.jobId);
  if (!jobId) {
    return NextResponse.json({ error: "작업 ID가 올바르지 않습니다.", code: "BAD_JOB_ID" }, { status: 400 });
  }

  if (body.action === "reserve") {
    // 차감을 먼저 시도한다. 같은 jobId 재시도는 멱등 처리되므로,
    // 잔여가 0이 된 뒤 네트워크 재시도로 들어와도 결제된 렌더를 막지 않는다.
    const deducted = await deductCredit(user.id, 1, jobId);
    if (!deducted.success) {
      const after = checkUserCredits(user.id);
      return NextResponse.json(
        {
          error: after.reason || deducted.error || "잔여 생성 크레딧이 부족합니다.",
          code: "NO_CREDITS",
          credits: after,
        },
        { status: 402 }
      );
    }
    const check = checkUserCredits(user.id);

    return NextResponse.json({
      ok: true,
      remainingCredits: deducted.remainingCredits ?? check.remainingCredits,
    });
  }

  if (body.action === "refund") {
    const refunded = await refundCredit(user.id, 1, "브라우저 렌더 실패로 인한 자동 환불", jobId);
    DB.addVideoLog({
      userId: user.id,
      title: (body.title || "").slice(0, 120),
      category: body.category || "",
      subcategory: body.subcategory || "",
      durationSec: Math.max(0, Math.round(body.durationSec || 0)),
      creditCost: 0,
      status: "failed",
      costEstimatedKRW: 0,
    });
    return NextResponse.json({
      ok: refunded.success,
      error: refunded.success ? undefined : refunded.error,
      remainingCredits: refunded.remainingCredits,
    });
  }

  if (body.action === "settle") {
    DB.addVideoLog({
      userId: user.id,
      title: (body.title || "").slice(0, 120),
      category: body.category || "",
      subcategory: body.subcategory || "",
      durationSec: Math.max(0, Math.round(body.durationSec || 0)),
      creditCost: 1,
      status: "success",
      costEstimatedKRW: 0,
    });
    const credits = checkUserCredits(user.id);
    return NextResponse.json({ ok: true, credits });
  }

  return NextResponse.json({ error: "알 수 없는 요청입니다." }, { status: 400 });
}
