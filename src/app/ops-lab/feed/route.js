import { NextResponse } from "next/server";
import { DEMO_ADMIN_COOKIE, isAdminSession, snapshot } from "@/lib/trade-lab";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const headers = { "Cache-Control": "no-store" };
  const session = request.cookies.get(DEMO_ADMIN_COOKIE)?.value;
  if (!(await isAdminSession(session))) {
    return NextResponse.json({ error: "Sign in." }, { status: 401, headers });
  }
  return NextResponse.json(await snapshot(undefined, true), { headers });
}
