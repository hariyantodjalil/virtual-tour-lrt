import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { clearRateLimitStore } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }
  const auth = await requireRole(request, ["ADMIN"]);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  clearRateLimitStore("auth-login");
  return NextResponse.json({ ok: true, cleared: "auth-login*" });
}
