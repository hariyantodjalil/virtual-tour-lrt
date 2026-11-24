import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, type UserRole } from "@/lib/auth";
import { parseJsonRequest } from "@/lib/api-validation";
import { getRenoCatalogContext } from "@/lib/reno-catalog.server";
import { consumeRateLimit, rateLimitHeaders } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const roles: UserRole[] = ["MITRA", "ADMIN", "EDITOR"];
const privateHeaders = { "Cache-Control": "private, no-store" };

const renoContextRequestSchema = z.object({
  matchIds: z.array(z.string().trim().min(1).max(64)).max(3).default([]),
  focusId: z.string().trim().min(1).max(64).optional(),
}).strict();

/**
 * API khusus konteks Reno — reload inventori server-side (preferredUses, description, utilitas).
 * Klien cukup kirim ID; field lengkap tidak dipercaya dari browser.
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, roles);
  if ("error" in auth) {
    return NextResponse.json({ error: "LOGIN_REQUIRED" }, { status: auth.status, headers: privateHeaders });
  }

  const limit = consumeRateLimit(request, "reno-context", {
    limit: 30,
    windowMs: 60_000,
    subject: auth.user.userId,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "RATE_LIMIT" },
      { status: 429, headers: { ...privateHeaders, ...rateLimitHeaders(limit) } },
    );
  }

  const parsed = await parseJsonRequest(request, renoContextRequestSchema, 4_096);
  if (!parsed.success) return parsed.response;

  const catalog = await getRenoCatalogContext(parsed.data.matchIds, parsed.data.focusId);
  return NextResponse.json({
    matchContext: catalog.matchContext,
    unitFocus: catalog.unitFocus,
    coverage: catalog.coverage,
  }, { headers: privateHeaders });
}
