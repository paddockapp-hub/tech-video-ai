import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth";
import { withPersistedDb } from "@/lib/db-persistence";

async function POSTHandler() {
  await clearSessionCookie();
  return NextResponse.json({ success: true, message: "로그아웃되었습니다." });
}




export const POST = withPersistedDb(POSTHandler);