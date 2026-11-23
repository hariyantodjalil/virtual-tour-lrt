import { NextRequest, NextResponse } from "next/server";
import { requireRole, type UserRole } from "@/lib/auth";
import { consumeSmartMatchQuota, getSmartMatchQuota } from "@/lib/smart-match-quota.server";
import { parseJsonRequest } from "@/lib/api-validation";
import { prisma } from "@/lib/prisma";
import { consumeRateLimit, rateLimitHeaders } from "@/lib/rate-limit";
import { readMatchCriteria } from "@/lib/smart-match-criteria";
import { consumeAiProviderBudget } from "@/lib/ai-usage-budget.server";
import { rankMatchUnits, smartMatchInput } from "@/lib/smart-match";
import { rerankMatchUnits } from "@/lib/smart-match-ai";
import { resolveRuntimeSmartMatchAi } from "@/lib/smart-match-ai-settings";

const roles: UserRole[] = ["MITRA", "ADMIN", "EDITOR"];
const privateHeaders = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, roles);
  const quota = "error" in auth ? null : await getSmartMatchQuota(auth.user.userId, auth.user.role);
  return NextResponse.json({ quota }, { headers: privateHeaders });
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, roles);
  if ("error" in auth) {
    return NextResponse.json({ error: "LOGIN_REQUIRED" }, { status: auth.status, headers: privateHeaders });
  }
  const limit = consumeRateLimit(request, "smart-match", { limit: 8, windowMs: 60_000, subject: auth.user.userId });
  if (!limit.allowed) {
    return NextResponse.json({ error: "RATE_LIMIT" }, { status: 429, headers: rateLimitHeaders(limit) });
  }

  const parsed = await parseJsonRequest(request, smartMatchInput, 3072);
  if (!parsed.success) return parsed.response;

  // Peek dulu — jangan konsumsi kuota jika query/ranking gagal.
  const peek = await getSmartMatchQuota(auth.user.userId, auth.user.role);
  if (!peek.unlimited && peek.remaining <= 0) {
    const retryAfter = Math.max(1, Math.ceil((Date.parse(peek.resetsAt) - Date.now()) / 1000));
    return NextResponse.json(
      { error: "DAILY_LIMIT", quota: peek },
      { status: 429, headers: { ...privateHeaders, "Retry-After": String(retryAfter) } },
    );
  }

  const stations = parsed.data.notes || parsed.data.stations.length > 0
    ? await prisma.station.findMany({ where: { isActive: true }, select: { slug: true, name: true } })
    : [];
  const criteria = readMatchCriteria(parsed.data, stations);
  const input = {
    ...parsed.data,
    categories: criteria.categories.length > 0
      ? criteria.categories
      : parsed.data.categories,
    category: criteria.category
      ?? (criteria.categories.length === 1 ? criteria.categories[0] : parsed.data.category),
    notes: undefined,
    minArea: criteria.minArea,
    maxRent: criteria.maxRent,
    zone: criteria.zone,
    needsPower: criteria.needsPower,
    needsWater: criteria.needsWater,
  };
  const areaFilter = {
    ...(input.minArea !== undefined ? { gte: input.minArea } : {}),
    ...(criteria.maxArea !== undefined ? { lte: criteria.maxArea } : {}),
  };
  // Model lab dari CMS settings (local/dev saja).
  const aiOptions = await resolveRuntimeSmartMatchAi();
  const units = await prisma.commercialSpace.findMany({
    where: {
      status: "TERSEDIA",
      occupancy: null,
      type: { in: ["KIOS", "RUKO", "ATM", "VENDING"] },
      station: {
        isActive: true,
        ...(input.stations.length > 0
          ? { slug: { in: input.stations } }
          : criteria.stations.length > 0
            ? { slug: { in: criteria.stations.map((station) => station.slug) } }
            : {}),
      },
      ...(Object.keys(areaFilter).length > 0 ? { area: areaFilter } : {}),
      ...(input.maxRent !== undefined ? { monthlyRent: { gt: 0, lte: input.maxRent } } : {}),
      ...(input.needsWater ? { waterAccess: true } : {}),
      ...(criteria.needsAc ? { airConditioning: true } : {}),
    },
    select: {
      id: true, code: true, name: true, type: true, area: true, monthlyRent: true,
      location: true, panoramaUrl: true, preferredUses: true, powerSupply: true, waterAccess: true,
      floor: true, nearestExit: true, nearbyFacilities: true, airConditioning: true,
      concourseSlot: { select: { access: true } }, station: { select: { slug: true, name: true } },
    },
  });

  const ranked = rankMatchUnits(units, input, criteria);
  // Model may reorder only a group with the same strength of evidence.
  const firstGroup = ranked.filter(unit => (unit.match === "review") === (ranked[0]?.match === "review")).slice(0, 6);
  const canRerank = (process.env.OLLAMA_API_KEY?.trim() || process.env.OPEN_ROUTER_API_KEY?.trim()) && firstGroup.length >= 2
    && consumeRateLimit(request, "smart-match-cloud", { subject: "global", limit: 20, windowMs: 60_000 }).allowed;
  const reordered = canRerank
    ? await rerankMatchUnits(
      firstGroup,
      input,
      {
        criteria,
        signal: request.signal,
        ai: aiOptions,
        reserveProvider: async provider => {
          try {
            return (await consumeAiProviderBudget(provider)).allowed;
          } catch {
            return false;
          }
        },
      },
    )
    : null;

  const { allowed, ...quota } = await consumeSmartMatchQuota(auth.user.userId, auth.user.role);
  if (!allowed) {
    const retryAfter = Math.max(1, Math.ceil((Date.parse(quota.resetsAt) - Date.now()) / 1000));
    return NextResponse.json(
      { error: "DAILY_LIMIT", quota },
      { status: 429, headers: { ...privateHeaders, "Retry-After": String(retryAfter) } },
    );
  }

  return NextResponse.json({
    matches: (reordered ? [...reordered.units, ...ranked.slice(firstGroup.length)] : ranked).slice(0, 3),
    criteria,
    quota,
  }, { headers: privateHeaders });
}
